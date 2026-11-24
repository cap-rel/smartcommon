import { useRef, useEffect } from "react";
import { FaFile } from "react-icons/fa6";
import { RiCloseLargeFill } from "react-icons/ri";
import { isNil, isEmpty } from "lodash";

import { Button, Label } from "lib/components";
import { splitFileExtension, twMerge, createLogger } from "lib/utils";
import { useStates } from "lib/hooks";

import { DEFAULT_LABELS, propTypes } from "./props";

const logger = createLogger("FilesUploader");

// IDEA Add GpsPoints and AddressInput

export const FilesUploader = ({
    label,
    // Accepted for compatibility but without effect: Label has no row layout.
    labelRow: _labelRow,
    help,
    multiple = false,
    onValueChange = () => {},
    
    containerProps,
    labelContainerProps,
    labelProps,
    // Star slot: Label reads `starProps`; `requiredStarProps` is its former name.
    starProps,
    requiredStarProps,
    helpProps,
    inputProps,
    listAndButtonsContainerProps,
    listProps,
    listItemProps,
    urlInputProps,
    // Slots of the former edit panel, accepted without effect.
    typeInputProps,
    iconProps,
    titleProps,
    typeProps,
    deleteButtonProps,
    deleteButtonIconProps,
    panelProps,
    fileProps,
    titleInputProps,
    descriptionInputProps,
    buttonProps,
    buttonSpinnerProps,
    buttonIconProps,
    buttonLabelProps,
    labels: userLabels,
    ...props
}) => {
    const labels = { ...DEFAULT_LABELS, ...userLabels };
    const inputPs = { ...props, ...inputProps };
    // The file value lives in state, not on the <input type="file">: a browser
    // refuses any value on it but "" (InvalidStateError).
    const { value: _fileValue, defaultValue: _fileDefaultValue, ...fileInputPs } = inputPs;

    const { required, readOnly, disabled, id, defaultValue, value, name } = inputPs;
  
    const inputPsForLabel = { required, readOnly, disabled, id };
    const allLabelPs = { label, help, containerProps, labelContainerProps, labelProps, starProps: starProps ?? requiredStarProps, helpProps, ...inputPsForLabel };
    
    const inputRef = useRef(null);

    const emptyFile = { url: "", type: "", title: "", description: "" };

    const initialStates = {
        localValue: defaultValue ?? (multiple ? [] : emptyFile),
    };

    const { states, set } = useStates({ initialStates, debug: false });

    const { localValue } = states;

    // Index of the file being replaced (retake), null when adding one. A ref:
    // it is read in the change handler right after the picker closes.
    const replaceIndexRef = useRef(null);

    const isLocked = disabled || readOnly;

    // Track created object URLs for cleanup
    const objectUrlsRef = useRef([]);

    // Cleanup object URLs on unmount to prevent memory leaks
    useEffect(() => {
        return () => {
            objectUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
            objectUrlsRef.current = [];
        };
    }, []);

    const realValue = value ?? localValue

    const isRealValueEmpty = multiple ? isEmpty(realValue) : isEmpty(realValue?.url);

    const commit = (newValue) => {
        if (isNil(value)) {
            set("localValue", newValue);
        } else {
            onValueChange(newValue);
        }
    };

    const revoke = (file) => {
        if (file?.url?.startsWith("blob:")) {
            URL.revokeObjectURL(file.url);
            objectUrlsRef.current = objectUrlsRef.current.filter(u => u !== file.url);
        }
    };

    const handleFilesUploaderOnChange = (e) => {
        const file = e.target.files?.[0];
        const replaceIndex = replaceIndexRef.current;
        replaceIndexRef.current = null;
        // Emptied so that picking the same file again still fires a change
        // (a re-import after a delete, or a retake of the same file).
        e.target.value = "";

        if (!file) {
            // Picker closed without a file: nothing to add.
            logger.debug("File picker closed without a file");
            return;
        }

        const url = URL.createObjectURL(file);
        objectUrlsRef.current.push(url);
        const newFile = { url, title: splitFileExtension(file.name)[0], description: "", type: file.type };

        if (!isNil(replaceIndex)) {
            // Retake: the new file takes the place, title and description of
            // the old one are kept only if it had some.
            const files = multiple ? [...(realValue ?? [])] : [realValue];
            const previous = files[replaceIndex];
            revoke(previous);
            files[replaceIndex] = {
                ...newFile,
                title: isEmpty(previous?.title) ? newFile.title : previous.title,
                description: previous?.description ?? "",
            };
            commit(multiple ? files : files[0]);
            return;
        }

        commit(multiple ? [...(realValue ?? []), newFile] : newFile);
    };

    const deleteFile = (e, index) => {
        e.preventDefault();
        e.stopPropagation();
        if (isLocked) return;

        revoke(multiple ? realValue?.[index] : realValue);
        commit(multiple ? [...(realValue ?? []).slice(0, index), ...(realValue ?? []).slice(index + 1)] : emptyFile);
    };

    const pickFile = (replaceIndex) => {
        if (isLocked) return;
        replaceIndexRef.current = replaceIndex;
        inputRef.current?.click();
    };

    const importFile = (e) => {
        e.preventDefault();
        pickFile(null);
    };

    const replaceFile = (e, index) => {
        e.preventDefault();
        pickFile(multiple ? index : 0);
    };

    const renderFile = (file, index) => {
        const title = isEmpty(file?.title) ? labels.emptyTitle : file.title;

        return (
            <li
                key={file?.url || index}
                { ...listItemProps}
                className={twMerge(`first:rounded-t-md gap-4 p-2 row-v-center bg-strong`, listItemProps?.className)}
            >
                <input
                    { ...urlInputProps}
                    name={name}
                    onChange={() => {}}
                    value={file?.url ?? ""}
                    className={twMerge(`hidden`, urlInputProps?.className)}
                />
                {/* Tapping the file picks another one in its place (retake). */}
                <button
                    type="button"
                    disabled={isLocked}
                    aria-label={labels.replaceFile(title)}
                    onClick={e => replaceFile(e, index)}
                    className="flex items-center gap-4 grow min-w-0 text-left not-disabled:active:brightness-soft duration-100"
                >
                    <FaFile
                        { ...iconProps}
                        className={twMerge(`text-xl text-primary shrink-0`, iconProps?.className)}
                    />
                    <span
                        { ...titleProps}
                        className={twMerge(`truncate grow`, titleProps?.className)}
                    >
                        {title}
                    </span>
                </button>
                <Button
                    icon={RiCloseLargeFill}
                    { ...deleteButtonProps}
                    disabled={isLocked}
                    onClick={e => deleteFile(e, index)}
                    buttonProps={{
                        "aria-label": labels.deleteFile(title),
                        ...deleteButtonProps?.buttonProps,
                    }}
                    className={twMerge(`rounded-full bg-strong text-soft-text`, deleteButtonProps?.className)}
                />
            </li>
        );
    };

    return (
        <Label { ...allLabelPs}>
            <input
                { ...fileInputPs}
                name={null}
                ref={inputRef}
                type={`file`}
                onChange={handleFilesUploaderOnChange}
                className={twMerge(`hidden`, fileInputPs?.className)}
            />
            <div 
                { ...listAndButtonsContainerProps}
                className={twMerge(`rounded-md bg-strong col`, listAndButtonsContainerProps?.className)}
            >
                <ul 
                    { ...listProps}
                    className={twMerge(`divide-y col rounded-t-md divide-soft-border ${!isRealValueEmpty ? "border border-b-0 border-soft-border" : ""}`, listProps?.className)}
                >
                    {
                        multiple
                            ?   !isEmpty(realValue) && (realValue ?? []).map((file, FI) => renderFile(file, FI))
                            :   !isEmpty(realValue?.url) && renderFile(realValue, 0)

                    }
                </ul>
                <Button 
                    { ...buttonProps}
                    onClick={importFile}
                    disabled={isLocked}
                    className={twMerge(`w-full p-2 gap-1 rounded-none rounded-b-md bg-primary col-h-center ${isRealValueEmpty ? "rounded-t-md" :  "rounded-t-none"}`, buttonProps?.className)}
                >
                    <FaFile
                        { ...buttonIconProps}
                        className={twMerge(`text-3xl`, buttonIconProps?.className)}
                    />
                    <div
                        { ...buttonLabelProps}
                        className={twMerge(`italic font-semibold`, buttonLabelProps?.className)}
                    >
                        {labels.importButton}
                    </div>
                </Button>
            </div>
        </Label>
    );
};

FilesUploader.propTypes = propTypes;