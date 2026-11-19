import PropTypes from "prop-types";

export const propTypes = {
    id: PropTypes.string,

    label: PropTypes.string,
    help: PropTypes.string,
    icon: PropTypes.node,
    prefix: PropTypes.node,
    suffix: PropTypes.node,

    accept: PropTypes.string,

    // Output format. Three modes:
    //   - "base64" (default, legacy): value is { src: base64string, title, description, gpsPoints, capture }
    //   - "blob": value is { blob: Blob, previewUrl, title, description, gpsPoints, capture, mimeType, filename }
    //     (caller handles the upload itself)
    //   - "upload": photo is POSTed to the smartauth /upload endpoint and
    //     value becomes { uploadId, previewUrl, title, description, gpsPoints,
    //     capture, mimeType, filename, size, sha256 }. The business module
    //     references uploadId from its own JSON payload and consumes the
    //     staged file server-side via SmartAuth\Api\UploadHelper.
    outputFormat: PropTypes.oneOf(["base64", "blob", "upload"]),

    // Override of the upload endpoint path (default: "upload"). Only
    // used when outputFormat === "upload".
    uploadEndpoint: PropTypes.string,

    // Optional callback when an upload fails (outputFormat === "upload").
    // Defaults to a toast.error notification.
    onUploadError: PropTypes.func,

    // Route uploads through the offline-first queue. Only meaningful when
    // outputFormat === "upload". An upload that fails offline / network /
    // 5xx is persisted in IndexedDB; the photo carries a pendingId that
    // is later swapped for uploadId via the queue's onResolved stream.
    queue: PropTypes.bool,

    // (photo, index) => node, painted at the bottom of each thumbnail
    // (per-photo actions of a wrapper). Clicks inside it do not open the
    // photo popup.
    renderPhotoExtra: PropTypes.func,

    // (photo, index) => Promise<url> of the full-size image, called when the
    // user opens a photo that only has a `thumbnailSrc` (no previewUrl nor
    // src): the thumbnail is painted in the grid, the full image is only
    // downloaded on demand. The URL is never written in the value; the
    // caller owns it (and revokes it when it is a blob URL).
    loadSrc: PropTypes.func,

    required: PropTypes.bool,
    disabled: PropTypes.bool,
    readOnly: PropTypes.bool,
    min: PropTypes.number,
    exact: PropTypes.number,
    max: PropTypes.number,
    multiple: PropTypes.bool,

    compressOptions: PropTypes.object,

    name: PropTypes.string,
    value: PropTypes.bool,
    onChange: PropTypes.func,
    defaultValue: PropTypes.bool,

    // Consumer-provided message, rendered by Label below the field (unlike
    // `errors`, which useField computes from the validation rules).
    error: PropTypes.node,
    formSubmitted: PropTypes.bool,
    onError: PropTypes.func,

    containerProps: PropTypes.object,
    labelContainerProps: PropTypes.object,
    iconProps: PropTypes.object,
    labelProps: PropTypes.object,
    starProps: PropTypes.object,
    childrenContainerProps: PropTypes.object,
    prefixProps: PropTypes.object,
    suffixProps: PropTypes.object,
    footerProps: PropTypes.object,
    helpIconProps: PropTypes.object,
    helpAndErrorsContainerProps: PropTypes.object,
    helpProps: PropTypes.object,
    errorProps: PropTypes.object,
    
    photosAndButtonContainerProps: PropTypes.object,
    photosContainerProps: PropTypes.object,
    emptyPhotoProps: PropTypes.object,
    buttonsContainerProps: PropTypes.object,
    CaptureButton: PropTypes.object,
    ImportButton: PropTypes.object,
    photoProps: PropTypes.object,
    imgProps: PropTypes.object,
    pendingBadgeProps: PropTypes.object,
    titleProps: PropTypes.object,
    photoExtraProps: PropTypes.object,
    Popup: PropTypes.object,
    popupImgProps: PropTypes.object,
    TitleInput: PropTypes.object,
    DescriptionTextarea: PropTypes.object,
    popupActionsProps: PropTypes.object,
    DeleteButton: PropTypes.object,
    SaveButton: PropTypes.object,

    // i18n: merged shallowly over DEFAULT_LABELS. Entries are either
    // strings or functions (when interpolated values are needed).
    labels: PropTypes.object,
};

export const DEFAULT_LABELS = {
    requiredError: "You must take at least 1 photo.",
    minError: (min) => `You must take at least ${min} photos.`,
    maxError: (max) => `You cannot take more than ${max} photos. Please delete some.`,
    exactError: (exact) => `You must take exactly ${exact} photos.`,
    geolocationError: "Failed to get capture location.",
    uploadError: "Photo upload failed.",
    selectionTruncated: (kept, max) => `Only ${kept} photo(s) added: ${max} photos maximum.`,
    processingError: (name) => `Could not read the photo ${name}, it was skipped.`,
    clickToShow: "Click to view the image",
    pendingBadge: "Sending...",
    photoPopupTitle: (index) => `Photo ${index + 1}`,
    photoPopupTitleSingle: "Saved photo",
    titleField: "Title",
    descriptionField: "Description",
    saveButton: "Save",
    deleteButton: "Delete photo",
    emptyState: "No photo saved",
};