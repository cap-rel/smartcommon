import PropTypes from "prop-types";

export const propTypes = {
    // i18n: merged shallowly over DEFAULT_LABELS (see the locale bundles).
    labels: PropTypes.object,
    id: PropTypes.string,

    label: PropTypes.string,
    help: PropTypes.string,
    icon: PropTypes.node,
    prefix: PropTypes.node,
    suffix: PropTypes.node,

    required: PropTypes.bool,
    disabled: PropTypes.bool,
    readOnly: PropTypes.bool,
    min: PropTypes.number,
    max: PropTypes.number,

    showSeconds: PropTypes.bool,
    // false hides the days column: the hours then count every hour of the
    // value (24 and over for a day or more).
    showDays: PropTypes.bool,
    // Minutes offered by the wheel, every minuteStep minutes (1 to 30, e.g.
    // 15 for 0, 15, 30, 45). A value between two steps is shown as is.
    minuteStep: PropTypes.number,
    maxDays: PropTypes.number,

    name: PropTypes.string,
    value: PropTypes.number,
    onChange: PropTypes.func,
    defaultValue: PropTypes.number,

    // Consumer-provided message, rendered by Label below the field (unlike
    // `errors`, which useField computes from the validation rules).
    error: PropTypes.node,
    formSubmitted: PropTypes.bool,
    onError: PropTypes.func,

    // Label slots
    containerProps: PropTypes.object,
    labelContainerProps: PropTypes.object,
    iconProps: PropTypes.object,
    labelProps: PropTypes.object,
    starProps: PropTypes.object,
    childrenContainerProps: PropTypes.object,
    prefixProps: PropTypes.object,
    suffixProps: PropTypes.object,
    helpIconProps: PropTypes.object,
    helpAndErrorsContainerProps: PropTypes.object,
    helpProps: PropTypes.object,
    errorProps: PropTypes.object,

    // Timer slots
    durationContainerProps: PropTypes.object,
    separatorProps: PropTypes.object,
    cellProps: PropTypes.object,
    dropdownProps: PropTypes.object,
    columnsContainerProps: PropTypes.object,
    columnProps: PropTypes.object,
    columnHeaderProps: PropTypes.object,
    columnListProps: PropTypes.object,
    optionProps: PropTypes.object,
    footerProps: PropTypes.object,
    okButtonProps: PropTypes.object,
};

export const DEFAULT_LABELS = {
    requiredError: "This field is required.",
    minError: (duration) => `The duration must be at least ${duration}.`,
    maxError: (duration) => `The duration must be at most ${duration}.`,
};
