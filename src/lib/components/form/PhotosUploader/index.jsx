import { FaCamera, FaFileImport, FaTrashCan, FaImage } from "react-icons/fa6";
import { useRef, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { GiSaveArrow } from "react-icons/gi";
import { isNil, isEmpty } from "lodash";

import { useFile, useStates, useField, useVariantMerger, useUpload, useUploadQueue } from "lib/hooks";
import { Popup, Button, Label, Input, Textarea } from "lib/components";
import { applyFunctionIfNotNil, locate, splitFileExtension, isEmptyValue } from "lib/utils";

import { DEFAULT_LABELS, propTypes } from "./props";
import { createLogger } from "lib/utils/functions/consoleLogs";

const logger = createLogger("PhotosUploader");

export const PhotosUploader = (props) => {
    const { variantProps, mergeProps } = useVariantMerger("PhotosUploader", props);

    const {
        id,
        name,
        value,
        defaultValue,
        onChange = () => {},


        required,
        disabled,
        readOnly,
        min,
        exact,
        max,

        multiple,
        accept = "image/*",

        compressOptions,

        // Output format:
        //   - "base64" (default, legacy): inlines a base64 string in value.src
        //   - "blob": keeps a Blob+previewUrl in value, caller assembles
        //     the upload itself (used by dsd today, kept for compat)
        //   - "upload": POSTs each photo to the smartauth /upload route
        //     and stores the returned upload_id in value.uploadId. The
        //     business module then references that id from its own JSON
        //     payload (server-side: SmartAuth\Api\UploadHelper).
        outputFormat = "base64",

        // For outputFormat="upload" only: optional override of the
        // upload endpoint path (default: "upload"). Useful when the
        // module re-exposes the route under its own prefix.
        uploadEndpoint,

        // For outputFormat="upload" only: optional callback invoked
        // when an upload fails. Receives the underlying error.
        onUploadError,

        // For outputFormat="upload" only: route the upload through the
        // offline-first queue (useUploadQueue). When true, an upload
        // that fails offline or due to network/5xx is persisted in
        // IndexedDB and retried automatically; the photo is stored with
        // a pendingId (no uploadId yet) and a "Envoi..." badge is shown.
        // When the queue resolves it, pendingId is swapped for uploadId
        // and the badge disappears.
        queue: queueMode = false,

        // Optional render function (photo, index) => node, painted at the
        // bottom of each thumbnail. Lets a wrapper attach per-photo actions
        // (e.g. AnnotatedPhotosUploader's annotate button) without
        // re-implementing the grid. A click inside it does NOT open the
        // photo popup.
        renderPhotoExtra,

        loadSrc,

        labels: userLabels = {},
    } = variantProps;

    const labels = { ...DEFAULT_LABELS, ...userLabels };

    const errors = (currentValue) => ({
        required: {
            condition: required && isEmptyValue(currentValue),
            message: labels.requiredError,
        },
        min: {
            condition: !isNil(min) && multiple && (currentValue?.length ?? 0) < min,
            message: labels.minError(min),
        },
        max: {
            condition: !isNil(max) && multiple && (currentValue?.length ?? 0) > max,
            message: labels.maxError(max),
        },
        exact: {
            condition: !isNil(exact) && multiple && (currentValue?.length ?? 0) !== exact,
            message: labels.exactError(exact),
        },
    });

    const { currentValue, setValue, isFormSubmitted, isFormSubmitting, filteredErrors } = useField({ name, defaultValue, value, onChange, errors, formSubmitted: variantProps.formSubmitted, onError: variantProps.onError });

    const initialStates = {
        // isPanelOpen: false,
        isInputInCaptureMode: false,
        isPhotoLoading: false,
        isPhotoSelected: false, // from simple photo
        selectedPhotoIndex: null, // for multiple photos
    };

    const { states, set } = useStates({ initialStates, debug: false });

    const { isPanelOpen, isInputInCaptureMode, isPhotoLoading, isPhotoSelected, selectedPhotoIndex } = states;

    // In multiple mode, `max` used to be a submit-time error only: the user
    // could keep shooting and was then asked to delete photos. Once the limit
    // is reached, capture and import are disabled instead.
    const isMaxReached = multiple && !isNil(max) && (currentValue?.length ?? 0) >= max;

    // const selectedPhoto = multiple ? currentValue[selectedPhotoIndex] : currentValue;

    const inputRef = useRef(null);

    // Ref to track input click timeout for proper cleanup
    const inputClickTimeoutRef = useRef(null);

    // Cleanup timeout on unmount to prevent memory leaks and setState on unmounted component
    useEffect(() => {
        return () => {
            if (inputClickTimeoutRef.current) {
                clearTimeout(inputClickTimeoutRef.current);
            }
        };
    }, []);

    // Cleanup preview URLs on unmount (blob and upload modes)
    useEffect(() => {
        return () => {
            if ((outputFormat === "blob" || outputFormat === "upload") && currentValue) {
                const photos = multiple ? (currentValue ?? []) : [currentValue];
                photos.forEach(photo => {
                    if (photo?.previewUrl) {
                        URL.revokeObjectURL(photo.previewUrl);
                    }
                });
            }
        };
    }, []);

    const capturePhoto = () => {
        set("isInputInCaptureMode", true);
        // Clear any pending timeout to avoid race conditions on rapid clicks
        if (inputClickTimeoutRef.current) {
            clearTimeout(inputClickTimeoutRef.current);
        }
        inputClickTimeoutRef.current = setTimeout(() => inputRef.current.click(), 0);
    };

    const importPhoto = () => {
        set("isInputInCaptureMode", false);
        // Clear any pending timeout to avoid race conditions on rapid clicks
        if (inputClickTimeoutRef.current) {
            clearTimeout(inputClickTimeoutRef.current);
        }
        inputClickTimeoutRef.current = setTimeout(() => inputRef.current.click(), 0);
    };

    const deletePhoto = index => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            let newValue;
            let photoToDelete;

            if (multiple) {
                photoToDelete = (currentValue ?? [])[index];
                newValue = [...(currentValue ?? []).slice(0, index), ...(currentValue ?? []).slice(index + 1)];
                set("selectedPhotoIndex", null);
            } else {
                photoToDelete = currentValue;
                newValue = null;
                set("isPhotoSelected", false);
            }

            // Revoke preview URL to free memory (blob and upload modes).
            if (photoToDelete?.previewUrl) {
                URL.revokeObjectURL(photoToDelete.previewUrl);
            }

            // Best-effort cleanup of the staged upload server-side.
            // Failure is non-fatal: the staging directory is GC'd on TTL.
            if (outputFormat === "upload" && photoToDelete?.uploadId) {
                cancelUpload(photoToDelete.uploadId).catch(err => {
                    logger.warning("PhotosUploader: failed to cancel staged upload", err);
                });
            }

            setValue(newValue);
        }
    }

    // Full-size images fetched by loadSrc, keyed by photo uid, else by its
    // thumbnailSrc. The index is a last resort only: it shifts when a photo
    // is removed or the value is replaced, and would then show another
    // photo's image. Kept OUT of the value: showing a photo must never make
    // the form dirty. The URLs belong to the caller, who revokes them.
    const [loadedSrcs, setLoadedSrcs] = useState({});
    const loadingSrcKeysRef = useRef(new Set());
    const photoSrcKey = (photo, index) => photo?.uid ?? photo?.thumbnailSrc ?? index;

    // A photo known by its thumbnail only (thumbnailSrc, no previewUrl nor
    // src: typically a server photo) gets its full-size image when the user
    // opens it, never before: a list of 20 photos must not cost 20
    // full-size downloads just to be displayed.
    const loadFullSrc = (photo, index) => {
        if (typeof loadSrc !== "function" || !photo || photo.previewUrl || photo.src) {
            return;
        }
        const key = photoSrcKey(photo, index);
        if (!isNil(loadedSrcs[key]) || loadingSrcKeysRef.current.has(key)) {
            return;
        }
        loadingSrcKeysRef.current.add(key);
        Promise.resolve()
            .then(() => loadSrc(photo, index))
            .then(url => {
                if (url) {
                    setLoadedSrcs(prev => ({ ...prev, [key]: url }));
                }
            })
            .catch(err => {
                logger.error("loadSrc failed for photo", key, err);
            })
            .finally(() => {
                loadingSrcKeysRef.current.delete(key);
            });
    };

    const selectPhoto = index => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            loadFullSrc(multiple ? currentValue?.[index] : currentValue, index);
            if (multiple) {
                set("selectedPhotoIndex", index);
            } else {
                set("isPhotoSelected", true);
            }
        }
    };

    const { resizeImage } = useFile();
    const { uploadFile, cancelUpload } = useUpload({ endpoint: uploadEndpoint, queue: queueMode });
    // Subscribe to the queue's resolution stream so we can patch back the
    // uploadId once a previously-pending photo lands on the server. The
    // hook is only mounted when queueMode is on so legacy users keep paying
    // zero IDB cost.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const uploadQueue = queueMode ? useUploadQueue({ endpoint: uploadEndpoint }) : null;

    // currentValue is read inside the onResolved callback (which is a
    // long-lived subscription), so we keep a ref to avoid stale closure.
    const currentValueRef = useRef(currentValue);
    useEffect(() => { currentValueRef.current = currentValue; }, [currentValue]);

    useEffect(() => {
        if (!queueMode || !uploadQueue) return undefined;
        return uploadQueue.onResolved(({ pending_id, upload_id }) => {
            const value = currentValueRef.current;
            const patch = (photo) => (
                photo?.pendingId === pending_id
                    ? { ...photo, pendingId: null, uploadId: upload_id }
                    : photo
            );
            if (multiple) {
                if (!Array.isArray(value)) return;
                if (!value.some(p => p?.pendingId === pending_id)) return;
                setValue(value.map(patch));
            } else if (value?.pendingId === pending_id) {
                setValue(patch(value));
            }
        });
    }, [queueMode, uploadQueue, multiple, setValue]);

    // Build one photo value from a picked file: compress, then upload /
    // keep the blob / inline base64 depending on outputFormat. Returns null
    // when the upload failed (already reported).
    const buildPhoto = async (file, gpsPoints) => {
        const title = splitFileExtension(file.name)[0];
        let newPhoto;

        // Resize/compress the file before upload to avoid hitting
        // server upload limits. EXIF (orientation, GPS, etc.) is
        // preserved by browser-image-compression for JPEG output.
        // Pass compressOptions={ skip: true } to opt out.
        const shouldCompress = file?.type?.startsWith("image/")
            && compressOptions?.skip !== true;

        if (outputFormat === "upload") {
            // Upload mode: POST the binary to smartauth /upload,
            // keep an upload_id for the form payload and a local
            // previewUrl for rendering. The business module then
            // references newPhoto.uploadId from its own JSON
            // payload. Server-side, it consumes the staged file
            // via SmartAuth\Api\UploadHelper::consumeUpload().
            const fileToSend = shouldCompress
                ? await resizeImage(file, { ...compressOptions, outputType: "file" })
                : file;
            const previewUrl = URL.createObjectURL(fileToSend);
            let uploadResult;
            try {
                uploadResult = await uploadFile(fileToSend);
            } catch (err) {
                URL.revokeObjectURL(previewUrl);
                // Always log: silent failures hide regressions.
                logger.error("PhotosUploader upload failed:", err);
                if (onUploadError) {
                    onUploadError(err);
                } else {
                    toast.error(labels.uploadError);
                }
                return null;
            }
            newPhoto = {
                uploadId: uploadResult?.upload_id ?? null,
                // When queueMode is on and the POST was offline /
                // network-failed / 5xx, the result carries a
                // pendingId instead. The useUploadQueue.onResolved
                // subscription above will swap it for the real
                // uploadId once the server acknowledges.
                pendingId: uploadResult?.pending_id ?? null,
                previewUrl,
                gpsPoints,
                title,
                description: "",
                capture: isInputInCaptureMode,
                mimeType: uploadResult?.mime ?? fileToSend.type,
                filename: uploadResult?.filename ?? fileToSend.name,
                size: uploadResult?.size,
                sha256: uploadResult?.sha256,
            };
        } else if (outputFormat === "blob") {
            // Blob mode: store compressed file/blob with preview URL.
            const fileToStore = shouldCompress
                ? await resizeImage(file, { ...compressOptions, outputType: "file" })
                : file;
            const previewUrl = URL.createObjectURL(fileToStore);
            newPhoto = {
                blob: fileToStore,
                previewUrl,
                gpsPoints,
                title,
                description: "",
                capture: isInputInCaptureMode,
                mimeType: fileToStore.type,
                filename: fileToStore.name
            };
        } else {
            // Base64 mode: legacy behavior
            const base64 = shouldCompress
                ? await resizeImage(file, compressOptions)
                : await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = () => reject(reader.error);
                    reader.readAsDataURL(file);
                });
            newPhoto = {
                src: base64,
                gpsPoints,
                title,
                description: "",
                capture: isInputInCaptureMode
            };
        }

        return newPhoto;
    };

    // Add the picked files. The gallery may hand several at once (input
    // `multiple`): in multiple mode they are all added, up to `max`, with a
    // single value update at the end. Built from currentValueRef, as the
    // awaits above let the value move (queue resolution).
    const addPhotos = async fileList => {
        if (disabled || readOnly || isFormSubmitting) {
            return;
        }
        let files = Array.from(fileList ?? []).filter(Boolean);
        if (!multiple) {
            files = files.slice(0, 1);
        } else if (!isNil(max)) {
            const room = Math.max(0, max - (currentValueRef.current?.length ?? 0));
            if (files.length > room) {
                toast.error(labels.selectionTruncated(room, max));
                files = files.slice(0, room);
            }
        }
        if (files.length === 0) {
            return;
        }

        set("isPhotoLoading", true);
        try {
            let gpsPoints = [null, null];

            if (isInputInCaptureMode) {
                // Await the geolocation: locate() is callback-based and async, so
                // the previous fire-and-forget left gpsPoints almost always at
                // [null, null] (the photo was built before the coords arrived).
                gpsPoints = await new Promise((resolve) => {
                    locate(
                        (coords) => resolve(coords),
                        () => { toast.error(labels.geolocationError); resolve([null, null]); }
                    );
                });
            }

            const newPhotos = [];
            for (const file of files) {
                // A file the browser cannot decode or compress is skipped,
                // so that it does not cost the user the rest of the batch.
                try {
                    const photo = await buildPhoto(file, gpsPoints);
                    if (photo) {
                        newPhotos.push(photo);
                    }
                } catch (err) {
                    logger.error("PhotosUploader could not process a photo:", file?.name, err);
                    toast.error(labels.processingError(file?.name ?? ""));
                }
            }
            if (newPhotos.length > 0) {
                setValue(multiple ? [...(currentValueRef.current ?? []), ...newPhotos] : newPhotos[0]);
            }
        } finally {
            set("isPhotoLoading", false);
        }
    };

    const updatePhotoInfo = (prop, value) => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            let newValue;

            if (multiple) {
                // Copy the photo instead of assigning in place: mutating the
                // object also changed currentValue, so useField saw two equal
                // values and dropped the edit in controlled mode.
                newValue = (currentValue ?? []).map((photo, index) => (
                    index === selectedPhotoIndex && photo ? { ...photo, [prop]: value } : photo
                ));
            } else {
                newValue = { ...currentValue, [prop]: value };
            }

            setValue(newValue);
        }
    };

    const Photo = (photo, index) => {
        return (
            <>
                {/* Hidden inputs for form submission (base64 mode only) */}
                {outputFormat === "base64" && (
                    <>
                        <input
                            name={name}
                            value={photo?.src}
                            onChange={() => {}}
                            hidden
                        />
                        <input
                            name={name}
                            value={photo?.capture}
                            onChange={() => {}}
                            hidden
                        />
                        <input
                            name={name}
                            value={photo?.gpsPoints?.[0]}
                            onChange={() => {}}
                            hidden
                        />
                        <input
                            name={name}
                            value={photo?.gpsPoints?.[1]}
                            onChange={() => {}}
                            hidden
                        />
                    </>
                )}
                <div { ...mergeProps("photo", props => ({
                    ...props,
                    onClick: e => {
                        e.preventDefault();
                        selectPhoto(index);
                        applyFunctionIfNotNil(props.onClick, e);
                    },
                    className: `self-start max-w-30 flex flex-col gap-app-xs ${!disabled ? "active:brightness-soft" : ""}
                    rounded-app-md bg-strong-bg p-app-sm duration-(--quick)`
                }))}>
                    {(photo?.previewUrl || photo?.src || photo?.thumbnailSrc)
                        ? <img { ...mergeProps("img", props => ({
                            ...props,
                            src: photo?.previewUrl || photo?.src || photo?.thumbnailSrc,
                            className: "border border-border"
                        }))} />
                        : (
                            <div className="flex flex-col items-center gap-app-xxs">
                                <FaImage className="text-soft-text text-[80px]" />
                                <div className="text-app-xs italic text-center text-medium-text">
                                    {labels.clickToShow}
                                </div>
                            </div>
                        )
                    }
                    {/* "Envoi..." badge shown until the queue resolves the
                        pending upload into an uploadId. Only ever set when
                        outputFormat="upload" + queue=true. */}
                    {photo?.pendingId && (
                        <div { ...mergeProps("pendingBadge", props => ({
                            ...props,
                            className: "text-app-xs italic text-center text-medium-text"
                        }))}>
                            {labels.pendingBadge}
                        </div>
                    )}

                    <div { ...mergeProps("title", props => ({
                        ...props,
                        className: "truncate text-app-xs text-medium-text italic text-center"
                    }))}>
                        {photo?.title}
                    </div>

                    {renderPhotoExtra && (
                        <div
                            { ...mergeProps("photoExtra", props => ({
                                ...props,
                                className: "flex justify-center"
                            }))}
                            onClick={e => e.stopPropagation()}
                        >
                            {renderPhotoExtra(photo, index)}
                        </div>
                    )}
                </div>
            </>
        );
    };

    const PhotoPopup = (photo, index) => {
        // The thumbnail stands in until loadSrc has fetched the full image.
        const popupSrc = photo?.previewUrl || photo?.src || loadedSrcs[photoSrcKey(photo, index)] || photo?.thumbnailSrc;
        return (
            <Popup { ...mergeProps("Popup", props => ({
                closeButton: true,
                title: multiple ? labels.photoPopupTitle(index) : labels.photoPopupTitleSingle,
                zIndex: 60,
                ...props,
                // On a wide screen Popup caps its height at 3/5 of the
                // screen, which leaves the photo a strip once the form is
                // laid out: this popup takes the height of its content, up
                // to the whole screen. A className from Popup.popupProps
                // still wins (twMerge).
                popupProps: {
                    ...props.popupProps,
                    className: "lg:h-auto lg:max-h-full",
                },
                close: () => {
                    if (multiple) {
                        set("selectedPhotoIndex", null);
                    } else {
                        set("isPhotoSelected", false);
                    }
                    applyFunctionIfNotNil(props.close);
                },
                isOpen: multiple ? selectedPhotoIndex === index : isPhotoSelected,
            }))}>
                {/* The photo is the part of the popup that shrinks, down to
                    80px: it takes the room the title, description and action
                    buttons leave, and is shown whole (object-contain). The
                    thumbnail stands in until loadSrc has fetched the full
                    image (popupSrc). */}
                <div className="w-full flex min-h-20">
                    {popupSrc
                    ? <img { ...mergeProps("popupImg", props => ({
                        ...props,
                        src: popupSrc,
                        className: `w-full max-h-full object-contain border border-border`
                    }))} />
                    : <FaImage className="w-full text-soft-text text-[80px]" />
                }
                </div>
                <Input { ...mergeProps("TitleInput", props => ({
                    label: labels.titleField,
                    ...props,
                    name: name,
                    value: photo?.title,
                    onChange: value => {
                        updatePhotoInfo("title", value);
                        applyFunctionIfNotNil(props.onChange, value);
                    }
                }))} />
                <Textarea { ...mergeProps("DescriptionTextarea", props => ({
                    label: labels.descriptionField,
                    ...props,
                    name: name,
                    value: photo?.description,
                    onChange: value => {
                        updatePhotoInfo("description", value);
                        applyFunctionIfNotNil(props.onChange, value);
                    }
                }))} />
                {/* No action in read-only mode: consulting a photo must never
                    offer a destructive action, and save would be a no-op
                    (updatePhotoInfo guards on readOnly). Same order as the
                    other dialogs of the library: the destructive action on
                    the left, the main one on the right. */}
                {!readOnly && (
                <div { ...mergeProps("popupActions", props => ({
                    ...props,
                    className: `flex gap-app-sm`
                }))}>
                    <Button { ...mergeProps("DeleteButton", props => ({
                        icon: FaTrashCan,
                        ...props,
                        onClick: e => {
                            e.preventDefault();
                            deletePhoto(index);
                            applyFunctionIfNotNil(props.onClick ?? props.buttonProps?.onClick, e);
                        },
                        buttonProps: {
                            "aria-label": labels.deleteButton,
                            title: labels.deleteButton,
                            ...props.buttonProps,
                            className: `shrink-0 bg-soft-bg text-error border border-error`
                        },
                        iconProps: {
                            ...props.iconProps,
                            className: "text-app-xl"
                        }
                    }))} />
                    <Button { ...mergeProps("SaveButton", props => ({
                        label: labels.saveButton,
                        icon: GiSaveArrow,
                        ...props,
                        onClick: e => {
                            e.preventDefault();
                            if (multiple) {
                                set("selectedPhotoIndex", null);
                            } else {
                                set("isPhotoSelected", false);
                            }
                            applyFunctionIfNotNil(props.onClick ?? props.buttonProps?.onClick, e);
                        },
                        buttonProps: {
                            ...props.buttonProps,
                            className: `flex-1 bg-success`,
                        },
                        iconProps: {
                            ...props.iconProps,
                            className: "text-app-xl"
                        }
                    }))} />
                </div>
                )}
            </Popup>
        );
    }
    
    return (
        <Label
            { ...variantProps}
            showErrors={isFormSubmitted}
            errors={filteredErrors}
            mergeProps={mergeProps}
        >
            <input
                accept={accept} // let the dev choose an image type
                ref={inputRef}
                type={`file`}
                capture={isInputInCaptureMode}
                // The gallery may pick several photos at once in multiple
                // mode; the camera always returns one.
                multiple={!!multiple && !isInputInCaptureMode}
                onChange={e => {
                    const files = Array.from(e.target.files ?? []);
                    // Cleared so that picking the same file again fires change.
                    e.target.value = "";
                    addPhotos(files);
                }}
                // Stable E2E hook so tests can call setInputFiles on this
                // specific input regardless of the surrounding DOM. Scoped
                // by the consumer via a parent wrapper (e.g. formfield-X).
                data-testid="photos-uploader-input"
                hidden
            />
            {/* <Button { ...mergeProps("FloatingButton", props => ({
                icon: <FaCamera />,
                ...props,
                badge: multiple ? (currentValue?.length ?? 0) : (!isNil(currentValue) ? 1 : null),
                buttonProps: {
                    ...props.buttonProps,
                    className: "p-app-base fixed right-app-base bottom-app-base",
                    onClick: e => {
                        e.preventDefault();
                        applyFunctionIfNotNil(props.buttonProps?.onClick, e);
                        set("isPanelOpen", true);
                    }
                }
            }))} /> */}

            {/* <Panel { ...mergeProps("Panel", props => ({
                ...props,
                isOpen: isPanelOpen,
                close: () => {
                    applyFunctionIfNotNil(props.close);
                    set("isPanelOpen", false)
                },
                panelProps: {
                    ...props.panelProps,
                    className: ""
                }
            }))}> */}
            <div { ...mergeProps("photosAndButtonContainer", props => ({
                ...props,
                className: "flex flex-col gap-app-sm w-full"
            }))}>
                <div { ...mergeProps("photosContainer", props => ({
                    ...props,
                    className: `flex flex-wrap justify-center gap-app-xs p-app-xs ${disabled ? "brightness-soft" : ""}
                    overflow-y-auto max-h-50 rounded-app-md bg-strong-bg inset-shadow-sm`
                }))}>
                    {!isEmpty(currentValue)
                        ?   (multiple
                                ?   (currentValue ?? []).map(Photo)
                                :   Photo(currentValue)
                            )
                        :   <div { ...mergeProps("emptyPhoto", props => ({
                                ...props,
                                className: "italic text-medium-text text-app-base text-center truncate"
                            }))}>
                                {labels.emptyState}
                            </div>
                    }
                   
                </div>
                {/* Capture/import controls are hidden in read-only mode: a
                    consult view only shows the photo (clickable to enlarge),
                    never the camera/import buttons. */}
                {!readOnly && (
                <div  { ...mergeProps("buttonsContainer", props => ({
                    ...props,
                    // Stable E2E hook: this capture/import controls container is
                    // rendered ONLY in editable mode (gated by !readOnly), so its
                    // absence is the load-bearing signal that a photo field is in
                    // read-only / consult mode (no "take a new photo" / "import").
                    "data-testid": "photos-capture-controls",
                    className: "flex items-center gap-app-base",
                    // border-t pt-4 border-border
                }))}>
                    <Button { ...mergeProps("CaptureButton", props => ({
                        icon: FaCamera,
                        loading: isInputInCaptureMode && isPhotoLoading,
                        ...props,
                        disabled: disabled || isPhotoLoading || isMaxReached,
                        onClick: e => {
                            e.preventDefault();
                            capturePhoto();
                            applyFunctionIfNotNil(props.onClick, e);
                        },
                        buttonProps: {
                            ...props.buttonProps,
                            className: "p-app-base rounded-app-xl text-app-lg",
                        }
                    }))} />
                    <Button { ...mergeProps("ImportButton", props => ({
                        icon: FaFileImport,
                        loading: !isInputInCaptureMode && isPhotoLoading,
                        ...props,
                        disabled: disabled || isPhotoLoading || isMaxReached,
                        onClick: e => {
                            e.preventDefault();
                            importPhoto();
                            applyFunctionIfNotNil(props.onClick, e);
                        },
                        buttonProps: {
                            ...props.buttonProps,
                            className: "p-app-base bg-secondary rounded-app-xl text-app-lg",
                        }
                    }))} />
                </div>
                )}
            </div>
            {/* </Panel> */}

            {multiple
                ?   (currentValue ?? []).map(PhotoPopup)
                :   PhotoPopup(currentValue)
            }
        </Label>
    );
};

PhotosUploader.propTypes = propTypes;