import { useId } from "react";
import { castArray, isNil, isObject, isEmpty } from "lodash";

import { Label } from "lib/components";
import { getFieldErrorAria } from "lib/components/form/tools/Label/fieldErrors";
import { useField, useVariantMerger } from "lib/hooks";
import { applyFunctionIfNotNil, isEmptyValue, twMerge } from "lib/utils";

import { DEFAULT_LABELS, propTypes } from "./props";

export const Select = (props) => {
  const { variantProps, mergeProps, mergeQuickProps } = useVariantMerger("Select", props);

  const {
    id,
    name,
    label,
    value,
    defaultValue,
    onChange = () => {},


    required,
    disabled,
    readOnly,
    min,
    exact,
    max,
    placeholder,

    multiple,
    options = [],

    labels: userLabels = {},
    error,
  } = variantProps;

  const labels = { ...DEFAULT_LABELS, ...userLabels };

  // Stable id to wire the <label htmlFor> to the <select id>, same as Input.
  // Without it the control has no accessible name: a screen reader announces
  // "combobox" alone, and getByLabel() finds nothing in a test.
  const generatedId = useId();
  const selectId = id ?? generatedId;

  const errors = (currentValue) => ({
    required: {
      condition: required && isEmptyValue(currentValue),
      message: labels.requiredError,
    },
    min: {
      condition: !isNil(min) && multiple && currentValue?.length < min,
      message: labels.minError(min),
    },
    max: {
      condition: !isNil(max) && multiple && currentValue?.length > max,
      message: labels.maxError(max),
    },
    exact: {
      condition: !isNil(exact) && multiple && currentValue?.length !== exact,
      message: labels.exactError(exact),
    },
    notAnOption: {
      // Options may be plain values or { value, label } objects, and the DOM
      // hands back strings: compare stringified option values.
      condition: !isEmptyValue(currentValue) && !castArray(currentValue).every(selected =>
        options.some(option => String(isObject(option) ? option.value : option) === String(selected))
      ),
      message: labels.notAnOptionError,
    }
  });

  const { currentValue, setValue, isFormSubmitted, isFormSubmitting, filteredErrors } = useField({ name, defaultValue, value, onChange, errors, formSubmitted: variantProps.formSubmitted, onError: variantProps.onError });

  const handleSelectOnChange = e => {
    if (!disabled && !readOnly && !isFormSubmitting) {
      const newValue = multiple ? Array.from(e.target.selectedOptions, option => option.value) : e.target.value;
      setValue(newValue);
    }
  };

  return (
    <Label
      { ...variantProps}
      id={selectId}
      showErrors={isFormSubmitted}
      errors={filteredErrors}
      mergeProps={mergeProps}
    >
      {/* <div 
        { ...selectContainerProps}
        className={twMerge(`relative`, selectContainerProps?.className)}
      > */}
        <select { ...mergeProps("select", props => ({
          // Without a visible label the control has no accessible name, so fall
          // back to the placeholder. A consumer-provided aria-label still wins
          // thanks to the `...props` spread below. Mirrors Input.
          "aria-label": label ? undefined : placeholder,
          ...props,
          // aria-invalid + aria-describedby pointing at the messages Label renders.
          ...getFieldErrorAria({ id: selectId, showErrors: isFormSubmitted, errors: filteredErrors, error }, props),
          ...mergeQuickProps(props, ["name", "multiple", "disabled", "readOnly", "onBlur", "onFocus"]),
          id: selectId,
          value: currentValue ?? (multiple ? [] : ""),
          onChange: e => {
            handleSelectOnChange(e);
            applyFunctionIfNotNil(props.onChange, e);
          },
          className: `py-2 pr-7 pl-2 w-full truncate whitespace-nowrap overflow-hidden rounded-app-md border border-border truncate
          outline-none ${disabled ? "brightness-soft" : "active:brightness-soft"} duration-(--really-quick) bg-strong-bg inset-shadow-sm`
        }), { forwardAttributes: true })}>
          {/* The blank choice lets an optional field be emptied, and shows the
              placeholder while nothing is picked. A required field that holds
              a value must not offer it. */}
          {(!required || isEmptyValue(currentValue)) &&
            <option value="">{placeholder}</option>
          }
          {/* Use optionValue as key since it should be unique within options list.
              Avoids React reconciliation issues with index-based keys. */}
          {!isEmpty(options) &&
            options.map((option) => {
              // An option is a plain value or { value, label, disabled, props }:
              // `props` lands on this <option> only (title, data-*...), over
              // the optionProps slot shared by every option.
              const {
                value: optionValue,
                label: optionLabel,
                disabled: optionDisabled,
                props: ownProps = {},
              } = isObject(option) ? option : { value: option, label: option };

              return (
                <option key={optionValue} { ...mergeProps("option", props => ({
                  ...props,
                  ...ownProps,
                  value: optionValue,
                  disabled: optionDisabled ?? ownProps.disabled ?? props.disabled,
                  className: twMerge(`truncate`, ownProps.className)
                }))}>
                  {optionLabel}
                </option>
              );
            })
          }
        </select>
        {/* <IoIosArrowDown
          { ...iconProps}
          className={twMerge(`right-2 z-10 pointer-events-none absolute-v-center`, iconProps?.className)}
        /> */}
      {/* </div> */}
    </Label>
  );
};

Select.propTypes = propTypes;