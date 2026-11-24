import { useId } from "react";
import { isObject } from "lodash";

import { useField, useVariantMerger } from "lib/hooks";
import { Label } from "lib/components";
import { applyFunctionIfNotNil, isEmptyValue } from "lib/utils";

import { propTypes, DEFAULT_LABELS } from "./props";

// "#ABC" and "#aabbcc" name the same color: swatches are compared lowercased.
const sameColor = (a, b) => !isEmptyValue(a) && !isEmptyValue(b) && globalThis.String(a).toLowerCase() === globalThis.String(b).toLowerCase();

export const ColorPicker = (props) => {
    const { variantProps, mergeProps, mergeQuickProps } = useVariantMerger("ColorPicker", props);

    const {
        id,
        name,
        defaultValue,
        value,
        onChange,

        required,
        disabled,
        readOnly,
        swatches = [],
        labels: userLabels = {},
    } = variantProps;

    const labels = { ...DEFAULT_LABELS, ...userLabels };

    // Same id on the <label htmlFor> and on the <input>, generated when the
    // consumer passes none (as Input does).
    const generatedId = useId();
    const inputId = id ?? generatedId;

    const errors = (currentValue) => ( {
        required: {
            condition: required && isEmptyValue(currentValue),
            message: labels.requiredError
        },
    });

    const { currentValue, setValue, isFormSubmitted, isFormSubmitting, filteredErrors } = useField({ name, defaultValue, value, onChange, errors, formSubmitted: variantProps.formSubmitted, onError: variantProps.onError });

    const isLocked = disabled || readOnly || isFormSubmitting;

    const handleColorOnChange = (e) => {
        if (!isLocked) {
            setValue(e.target.value);
        }
    };

    return (
        <Label
            { ...variantProps}
            id={inputId}
            showErrors={isFormSubmitted}
            errors={filteredErrors}
            mergeProps={mergeProps}
        >
            <div { ...mergeProps("pickerContainer", props => ({
                ...props,
                className: `flex flex-wrap items-center gap-app-xs`
            }))}>
                <input { ...mergeProps("input", props => ({
                    ...props,
                    ...mergeQuickProps(props, ["name", "disabled", "readOnly", "onFocus", "onBlur"]),
                    id: inputId,
                    type: "color",
                    onChange: e => {
                        handleColorOnChange(e);
                        applyFunctionIfNotNil(props.onChange, e);
                    },
                    value: currentValue ?? "",
                    className: `size-6 border-border duration-(--really-quick) ${disabled ? "brightness-soft" : "active:brightness-soft"}`,
                }), { forwardAttributes: true })} />

                {/* Preset colors (a brand or Tailwind palette, as #rrggbb: the
                    native picker reads no other format), picked in one tap. */}
                {swatches.map((swatch) => {
                    const { value: swatchValue, label: swatchLabel } = isObject(swatch) ? swatch : { value: swatch, label: swatch };
                    const isSelected = sameColor(swatchValue, currentValue);

                    return (
                        <button key={swatchValue} { ...mergeProps("swatch", props => ({
                            ...props,
                            type: "button",
                            disabled: isLocked,
                            "aria-label": labels.swatch(swatchLabel),
                            "aria-pressed": isSelected ? "true" : "false",
                            style: { backgroundColor: swatchValue, ...props.style },
                            onClick: e => {
                                if (!isLocked) {
                                    setValue(swatchValue);
                                }
                                applyFunctionIfNotNil(props.onClick, e);
                            },
                            className: `size-6 rounded-full border border-border duration-(--really-quick) not-disabled:active:brightness-soft disabled:brightness-soft
                                ${isSelected ? "ring-2 ring-primary ring-offset-1" : ""}`,
                        }))} />
                    );
                })}
            </div>
        </Label>
    );
};

ColorPicker.propTypes = propTypes;
