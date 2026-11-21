import PropTypes from "prop-types";

export const propTypes = {
    // Interval in ms between two checks while the app is open (0: only at
    // start-up and when the app comes back to the foreground).
    checkInterval: PropTypes.number,
    // SmartAuth route listing the notices; acknowledging posts to
    // `${endpoint}/{id}/ack`.
    endpoint: PropTypes.string,
    labels: PropTypes.shape({
        title: PropTypes.string,
        message: PropTypes.oneOfType([PropTypes.func, PropTypes.string]),
        hint: PropTypes.string,
        acknowledgeButton: PropTypes.string,
    }),
    // Called with each notice when it is shown.
    onNotice: PropTypes.func,
};

// 15 minutes, in milliseconds.
export const DEFAULT_CHECK_INTERVAL = 15 * 60 * 1000;

export const DEFAULT_ENDPOINT = "account/device-notices";

export const DEFAULT_LABELS = {
    title: "New device on your account",
    message: (device, pairedBy, date) => `The device "${device}" was added to your account by ${pairedBy} on ${date}.`,
    hint: "If you did not expect it, tell your manager.",
    acknowledgeButton: "I understand",
};
