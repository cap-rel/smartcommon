import PropTypes from "prop-types";

export const propTypes = {
    open: PropTypes.bool.isRequired,
    // (file, { framed, width, height }) => void. `framed` is false when the
    // photo comes from the file picker fallback: it is then handed over as
    // picked, not cropped.
    onCapture: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    // Frame width / height when the frame is upright. The rotate button swaps
    // it between portrait and landscape.
    ratio: PropTypes.number,
    // Free space around the frame on screen, as a share of the smaller side
    inset: PropTypes.number,
    // Share of the frame size kept on each side of the photo, so a subject
    // slightly out of the frame is not cut
    margin: PropTypes.number,
    // Longer side cap of the photo, in px
    maxSide: PropTypes.number,
    // JPEG quality, 0..1
    quality: PropTypes.number,
    // MediaTrackConstraints of the video. Default: rear camera, up to 4K.
    videoConstraints: PropTypes.object,
    labels: PropTypes.shape({
        title: PropTypes.string,
        hint: PropTypes.string,
        capture: PropTypes.string,
        rotateFrame: PropTypes.string,
        pickFile: PropTypes.string,
        close: PropTypes.string,
        cameraPermissionDenied: PropTypes.string,
        cameraError: PropTypes.string,
        captureError: PropTypes.string,
    }),
};

export const defaultProps = {
    ratio: 3 / 4,
    inset: 0.06,
    margin: 0.05,
    maxSide: 2400,
    quality: 0.9,
    labels: {},
};

export const DEFAULT_LABELS = {
    title: "Take a photo",
    hint: "Fit the document inside the frame",
    // Accessible name of the shutter button
    capture: "Take the photo",
    rotateFrame: "Rotate the frame",
    pickFile: "Choose a photo",
    // Accessible name and tooltip of the icon-only close button
    close: "Close",
    cameraPermissionDenied: "Camera permission denied. Allow access in your browser settings, or choose a photo.",
    cameraError: "Cannot access the camera. Choose a photo instead.",
    captureError: "The photo could not be taken. Try again.",
};

export const DEFAULT_VIDEO_CONSTRAINTS = {
    facingMode: { ideal: "environment" },
    width: { ideal: 3840 },
    height: { ideal: 2160 },
};
