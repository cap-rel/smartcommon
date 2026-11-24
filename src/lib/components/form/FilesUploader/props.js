import PropTypes from "prop-types";

export const propTypes = {
    label: PropTypes.string,
    help: PropTypes.string,
    multiple: PropTypes.bool,
    name: PropTypes.string,
    // multiple: a list of { url, type, title, description }, else one of them.
    value: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
    defaultValue: PropTypes.oneOfType([PropTypes.array, PropTypes.object]),
    required: PropTypes.bool,
    disabled: PropTypes.bool,
    readOnly: PropTypes.bool,
    onValueChange: PropTypes.func,
    
    containerProps: PropTypes.object,
    labelContainerProps: PropTypes.object,
    labelProps: PropTypes.object,
    starProps: PropTypes.object,
    // Former name of starProps, still applied when starProps is absent.
    requiredStarProps: PropTypes.object,
    helpProps: PropTypes.object,
    inputProps: PropTypes.object,
    listAndButtonsContainerProps: PropTypes.object,
    listProps: PropTypes.object,
    listItemProps: PropTypes.object,
    urlInputProps: PropTypes.object,
    typeInputProps: PropTypes.object,
    iconProps: PropTypes.object,
    titleProps: PropTypes.object,
    typeProps: PropTypes.object,
    deleteButtonProps: PropTypes.object,
    deleteButtonIconProps: PropTypes.object,
    panelProps: PropTypes.object,
    fileProps: PropTypes.object,
    titleInputProps: PropTypes.object,
    descriptionInputProps: PropTypes.object,
    buttonProps: PropTypes.object,
    buttonSpinnerProps: PropTypes.object,
    buttonIconProps: PropTypes.object,
    buttonLabelProps: PropTypes.object,
    // i18n: merged shallowly over DEFAULT_LABELS (see the locale bundles).
    labels: PropTypes.object,
};

export const DEFAULT_LABELS = {
    // Shown for a file without a title.
    emptyTitle: "Untitled",
    importButton: "Import files",
    // Accessible names of the row button (picks a file in its place) and
    // of the delete button, from the file title.
    replaceFile: (title) => `Replace ${title}`,
    deleteFile: (title) => `Delete ${title}`,
};
