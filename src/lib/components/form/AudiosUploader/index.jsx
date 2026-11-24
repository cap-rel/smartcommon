import { FaFileAudio, FaFileImport, FaMicrophoneLines, FaTrashCan } from "react-icons/fa6";
import { useEffect, useRef } from "react";
import toast from "react-hot-toast";
import { isNil, isEmpty } from "lodash";

import { useStates, useField, useVariantMerger } from "lib/hooks";
import { Popup, Button, Textarea, Input, Label } from "lib/components";
import { applyFunctionIfNotNil, locate, splitFileExtension, isEmptyValue, createLogger } from "lib/utils";

import { DEFAULT_LABELS, propTypes } from "./props";

const logger = createLogger("AudiosUploader");

export const AudiosUploader = (props) => {
    const { variantProps, mergeProps } = useVariantMerger("AudiosUploader", props);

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
        accept = "audio/*",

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

    const { currentValue, setValue, isFormSubmitting, isFormSubmitted, filteredErrors } = useField({ name, defaultValue, value, onChange, errors, formSubmitted: variantProps.formSubmitted, onError: variantProps.onError }); // multiple ? [] : null;

    // addAudio awaits the geolocation: by then the value of its closure may
    // be stale (another file added meanwhile), the ref holds the latest one.
    const currentValueRef = useRef(currentValue);
    useEffect(() => { currentValueRef.current = currentValue; }, [currentValue]);

    const initialStates = {
        // isPanelOpen: false,
        isInputInCaptureMode: false,
        isAudioLoading: false,
        isAudioSelected: false, // from simple audio
        selectedAudioIndex: null, // for multiple audios
    };

    const { states, set } = useStates({ initialStates, debug: false });

    const { isPanelOpen, isInputInCaptureMode, isAudioLoading, isAudioSelected, selectedAudioIndex } = states;

    const inputRef = useRef(null);

    const audioRefs = useRef(multiple ? [] : null)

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

    // Track the latest value so the unmount cleanup can revoke every
    // object URL (a []-dep effect would only see the first render's value).
    const audioValueRef = useRef(currentValue);
    useEffect(() => { audioValueRef.current = currentValue; }, [currentValue]);
    useEffect(() => () => {
        const items = multiple ? (audioValueRef.current ?? []) : [audioValueRef.current];
        items.forEach(a => { if (a?.previewUrl) { URL.revokeObjectURL(a.previewUrl); } });
    }, [multiple]);

    const captureAudio = () => {
        set("isInputInCaptureMode", true);
        // Clear any pending timeout to avoid race conditions on rapid clicks
        if (inputClickTimeoutRef.current) {
            clearTimeout(inputClickTimeoutRef.current);
        }
        inputClickTimeoutRef.current = setTimeout(() => inputRef.current.click(), 0);
    };

    const importAudio = () => {
        set("isInputInCaptureMode", false);
        // Clear any pending timeout to avoid race conditions on rapid clicks
        if (inputClickTimeoutRef.current) {
            clearTimeout(inputClickTimeoutRef.current);
        }
        inputClickTimeoutRef.current = setTimeout(() => inputRef.current.click(), 0);
    };

    const deleteAudio = index => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            let newValue;
            let audioToDelete;

            if (multiple) {
                audioToDelete = (currentValue ?? [])[index];
                newValue = [...(currentValue ?? []).slice(0, index), ...(currentValue ?? []).slice(index + 1)];
                set("selectedAudioIndex", null);
            } else {
                audioToDelete = currentValue;
                newValue = null;
                set("isAudioSelected", false);
            }

            // Free the object URL so the blob can be GC'd.
            if (audioToDelete?.previewUrl) {
                URL.revokeObjectURL(audioToDelete.previewUrl);
            }

            setValue(newValue);
        }
    }

    const selectAudio = index => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            if (multiple) {
                set("selectedAudioIndex", index);
            } else {
                set("isAudioSelected", true);
            }
        }
    };

    const addAudio = async file => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            set("isAudioLoading", true);

            let gpsPoints = [null, null];

            if (isInputInCaptureMode) {
                // Await the coordinates: locate() answers asynchronously, and
                // the audio used to be built before they arrived, so its
                // gpsPoints stayed [null, null]. A failure keeps them empty.
                gpsPoints = await new Promise((resolve) => {
                    try {
                        locate(
                            (coords) => resolve(coords),
                            () => { toast.error(labels.geolocationError); resolve([null, null]); }
                        );
                    } catch (err) {
                        logger.error("AudiosUploader could not start the geolocation", err);
                        toast.error(labels.geolocationError);
                        resolve([null, null]);
                    }
                });
            }

            // Keep the binary as a Blob and render the player from an object
            // URL. base64 for audio would bloat the form state; consumers that
            // need to upload read newAudio.blob. previewUrl is revoked on
            // delete and on unmount.
            const previewUrl = URL.createObjectURL(file);
            const newAudio = {
                blob: file,
                src: previewUrl,
                previewUrl,
                gpsPoints,
                title: splitFileExtension(file.name)[0],
                description: "",
                capture: isInputInCaptureMode,
            };
            const newValue = multiple ? [...(currentValueRef.current ?? []), newAudio] : newAudio;
            setValue(newValue);
            set("isAudioLoading", false);
        }
    };

    const updateAudioInfo = (prop, value) => {
        if (!disabled && !readOnly && !isFormSubmitting) {
            let newValue;

            if (multiple) {
                // Copy the audio instead of assigning in place: mutating the
                // object also changed currentValue, so useField saw two equal
                // values and dropped the edit in controlled mode.
                newValue = (currentValue ?? []).map((audio, index) => (
                    index === selectedAudioIndex && audio ? { ...audio, [prop]: value } : audio
                ));
            } else {
                newValue = { ...currentValue, [prop]: value };
            }

            setValue(newValue);
        }
    };

    const closePopup = (index) => {
        if (multiple) {
            audioRefs.current?.[index]?.pause?.();
            if (audioRefs.current?.[index]) {
                audioRefs.current[index].currentTime = 0;
            }
            set("selectedAudioIndex", null);
        } else {
            audioRefs.current?.pause?.();
            if (audioRefs.current) {
                audioRefs.current.currentTime = 0;
            }
            set("isAudioSelected", false);
        }
    };

    const Audio = (audio, index) => {
        return (
            <>
                <input
                    name={name}
                    value={audio?.src}
                    onChange={() => {}}
                    hidden
                />
                <input
                    name={name}
                    value={audio?.capture}
                    onChange={() => {}}
                    hidden
                />
                <input
                    name={name}
                    value={audio?.gpsPoints?.[0]}
                    onChange={() => {}}
                    hidden
                />
                <input
                    name={name}
                    value={audio?.gpsPoints?.[1]}
                    onChange={() => {}}
                    hidden
                />
                <div { ...mergeProps("audio", props => ({
                    ...props,
                    onClick: e => {
                        selectAudio(index);
                        applyFunctionIfNotNil(props.onClick, e);
                    },
                    className: `self-start max-w-30 flex flex-col items-center gap-app-xs
                    rounded-app-md bg-strong-bg p-app-sm active:brightness-soft duration-100`
                }))}>
                    <FaFileAudio { ...mergeProps("img", props => ({
                        ...props,
                        className: `text-app-4xl text-medium-text`
                    }))} />
                    <div { ...mergeProps("title", props => ({
                        ...props,
                        className: "truncate text-app-xs text-medium-text italic"
                    }))}>
                        {audio?.title}
                    </div>
                </div>
            </>
        );
    };

    const AudioPopup = (audio, index) => {
        return (
            <Popup { ...mergeProps("Popup", props => ({
                closeButton: true,
                title: multiple ? labels.audioPopupTitle(index) : labels.audioPopupTitleSingle,
                zIndex: 60,
                ...props,
                close: () => {
                    closePopup(index)
                    applyFunctionIfNotNil(props.close);
                },
                isOpen: multiple ? selectedAudioIndex === index : isAudioSelected,
            }))}>
                <FaFileAudio { ...mergeProps("popupImg", props => ({
                    ...props,
                    className: `w-full text-app-6xl text-strong-text`
                }))} />
                 <audio { ...mergeProps("audioPlayer", props => ({
                    ...props,
                    ref: el => { if (multiple) { audioRefs.current[index] = el; } else { audioRefs.current = el; } },
                    src: audio?.src,
                    controls: true,
                    // onLoadedMetadata={(e) => {
                    //     const newValue = [...value];
                    //     newValue[selectedAudioIndex] = { ...newValue[selectedAudioIndex], duration: e.target.duration };
                    //     onChange(newValue);
                    // }} 
                    className: `w-full rounded-app-xl`
                 }))}></audio>
                <Input { ...mergeProps("TitleInput", props => ({
                    label: labels.titleField,
                    ...props,
                    name: name,
                    value: audio?.title,
                    onChange: value => {
                        updateAudioInfo("title", value);
                        applyFunctionIfNotNil(props.onChange, value);
                    }
                }))} />
                <Textarea { ...mergeProps("DescriptionTextarea", props => ({
                    label: labels.descriptionField,
                    ...props,
                    name: name,
                    value: audio?.description,
                    onChange: value => {
                        updateAudioInfo("description", value);
                        applyFunctionIfNotNil(props.onChange, value);
                    }
                }))} />
                <Button { ...mergeProps("DeleteButton", props => ({
                    icon: FaTrashCan,
                    ...props,
                    className: `w-full`,
                    onClick: e => {
                        e.preventDefault();
                        deleteAudio(index);
                        applyFunctionIfNotNil(props.onClick ?? props.buttonProps?.onClick, e);
                    }
                }))} >
                    {labels.deleteButton}
                </Button>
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
                accept={accept ?? "audio/*"} // let the dev choose an image type
                ref={inputRef}
                type={`file`}
                capture={isInputInCaptureMode}
                onChange={e => addAudio(e.target.files[0])}
                hidden
            />
            <div { ...mergeProps("audiosAndButtonContainer", props => ({
                ...props,
                className: "flex flex-col gap-app-sm w-full"
            }))}>
                <div { ...mergeProps("audiosContainer", props => ({
                    ...props,
                    className: `flex flex-wrap gap justify-center gap-app-xs p-app-xs
                    overflow-y-auto max-h-50 rounded-app-md bg-strong-bg inset-shadow-sm`
                }))}>
                    {!isEmpty(currentValue)
                        ?   (multiple
                                ?   (currentValue ?? []).map(Audio)
                                :   Audio(currentValue)
                            )
                        :   <div { ...mergeProps("emptyAudio", props => ({
                                ...props,
                                className: "italic text-medium-text text-app-base text-center truncate"
                            }))}>
                                {labels.emptyState}
                            </div>
                    }
                   
                </div>
                <div  { ...mergeProps("buttonsContainer", props => ({
                    ...props,
                    className: "flex items-center gap-app-base",
                    // border-t pt-4 border-border
                }))}>
                    <Button { ...mergeProps("CaptureButton", props => ({
                        icon: FaMicrophoneLines,
                        loading: isInputInCaptureMode && isAudioLoading,
                        ...props,
                        disabled: isAudioLoading,
                        onClick: e => {
                            e.preventDefault();
                            captureAudio();
                            applyFunctionIfNotNil(props.onClick ?? props.buttonProps?.onClick, e);
                        },
                        buttonProps: {
                            ...props.buttonProps,
                            className: "p-app-base rounded-app-xl text-app-lg",
                        }
                    }))} />
                    <Button { ...mergeProps("ImportButton", props => ({
                        icon: FaFileImport,
                        loading: !isInputInCaptureMode && isAudioLoading,
                        ...props,
                        disabled: isAudioLoading,
                        onClick: e => {
                            e.preventDefault();
                            importAudio();
                            applyFunctionIfNotNil(props.onClick ?? props.buttonProps?.onClick, e);
                        },
                        buttonProps: {
                            ...props.buttonProps,
                            className: "p-app-base bg-secondary rounded-app-xl text-app-lg",
                        }
                    }))} />
                </div>
            </div>

            {multiple
                ?   (currentValue ?? []).map(AudioPopup)
                :   AudioPopup(currentValue)
            }
        </Label>
    );
};

AudiosUploader.propTypes = propTypes;