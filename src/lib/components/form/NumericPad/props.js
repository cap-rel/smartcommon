import PropTypes from "prop-types";

export const DEFAULT_LABELS = {
    confirm: "Confirm",
    backspace: "Backspace",
    decimalSeparator: "Decimal separator",
    toggleSign: "Change sign",
    digit: (key) => `Digit ${key}`,
};

export const propTypes = {
    value: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired,
    onConfirm: PropTypes.func,
    // The value is a pre-filled one, shown selected: the first digit or comma
    // replaces it. Owned by the caller, set back to false in onChange.
    prefilled: PropTypes.bool,
    mode: PropTypes.oneOf(["integer", "decimal"]),
    // Adds a +/- key that flips the sign of the value (temperatures below zero)
    signed: PropTypes.bool,
    label: PropTypes.string,
    labels: PropTypes.object,
    backspaceIcon: PropTypes.node,
    confirmIcon: PropTypes.node,
    className: PropTypes.string,
    containerProps: PropTypes.object,
};

export const defaultProps = {
    onConfirm: null,
    prefilled: false,
    mode: "integer",
    signed: false,
    label: "",
    labels: {},
    backspaceIcon: undefined,
    confirmIcon: undefined,
    className: "",
};
