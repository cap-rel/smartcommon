import { useCallback } from "react";
import { FaDeleteLeft, FaCheck } from "react-icons/fa6";

import { useVariantMerger } from "lib/hooks";

import { DEFAULT_LABELS, defaultProps, propTypes } from "./props";

const KEYS_ROW_1 = ["7", "8", "9"];
const KEYS_ROW_2 = ["4", "5", "6"];
const KEYS_ROW_3 = ["1", "2", "3"];

/**
 * Reusable numeric keypad for quantity / price / PIN input. Supports integer
 * and decimal modes. Controlled component: caller owns `value` / `onChange`.
 *
 * `signed` adds a +/- key flipping the sign of the value ("18" <-> "-18"); it
 * may be pressed before the digits, the value is then "-" until one is typed.
 * Phone keyboards cannot do this: the numeric keypad of iOS has no minus sign.
 *
 * `prefilled` (also owned by the caller) shows the value selected: the first
 * digit or comma replaces it instead of appending (a total of "86,40" becomes
 * "5" then "50"). The caller sets it back to false in its onChange.
 */
export const NumericPad = (props) => {
    const { mergeProps } = useVariantMerger("NumericPad", props);
    const {
        value,
        onChange,
        onConfirm,
        prefilled = false,
        // React 19 ignores function-component defaultProps: defaults live here.
        mode = "integer",
        signed = false,
        label = "",
        labels: labelsProp,
        backspaceIcon,
        confirmIcon,
    } = props;

    const labels = { ...DEFAULT_LABELS, ...(labelsProp || {}) };

    const handleKey = useCallback(
        (key) => {
            if (key === "backspace") {
                // A pre-filled value is edited, not replaced. "-5" goes back
                // to "-", which still remembers the sign.
                const newVal = value.slice(0, -1);
                onChange(newVal || "0");
                return;
            }
            if (key === "sign") {
                if (!signed) return;
                // A pre-filled value keeps its digits: only its sign changes
                if (value.startsWith("-")) {
                    onChange(value.slice(1) || "0");
                    return;
                }
                onChange(value === "" || value === "0" ? "-" : `-${value}`);
                return;
            }
            // A pre-filled value is shown selected: the first digit or comma
            // replaces it, as typing over a selected field would.
            const base = prefilled ? "0" : value;
            // Sign kept apart: the rules below apply to the digits
            const sign = signed && base.startsWith("-") ? "-" : "";
            const digits = sign ? base.slice(1) : base;
            if (key === ",") {
                // Only allow one decimal separator in decimal mode
                if (mode !== "decimal" || digits.includes(",")) return;
                onChange(sign + (digits === "" ? "0" : digits) + ",");
                return;
            }
            // Replace leading zero with the typed digit
            if (digits === "0" || digits === "") {
                onChange(sign + key);
                return;
            }
            // Limit decimal places to 2
            if (mode === "decimal" && digits.includes(",")) {
                const decimals = digits.split(",")[1];
                if (decimals && decimals.length >= 2) return;
            }
            onChange(sign + digits + key);
        },
        [value, onChange, mode, prefilled, signed]
    );

    const handleConfirm = useCallback(() => {
        if (onConfirm) onConfirm(value);
    }, [onConfirm, value]);

    const renderKey = (key, content, ariaLabel) => (
        <button
            key={key}
            type="button"
            aria-label={ariaLabel}
            onClick={() => handleKey(key)}
            className={`flex items-center justify-center h-14 rounded-xl text-xl font-semibold
                bg-strong-bg text-strong-text
                active:brightness-soft transition-colors`}
        >
            {content ?? key}
        </button>
    );

    const resolvedBackspaceIcon = backspaceIcon ?? <FaDeleteLeft className="text-lg" />;
    const resolvedConfirmIcon = confirmIcon ?? <FaCheck />;

    return (
        <div
            {...mergeProps("container", (p) => ({
                ...p,
                "data-component": "NumericPad",
            }))}
        >
            {label && (
                <div className="text-sm font-medium text-medium-text mb-2">
                    {label}
                </div>
            )}

            {/* Display */}
            <div
                aria-live="polite"
                className="text-3xl font-bold text-center py-4 px-3 bg-medium-bg rounded-xl mb-3 text-strong-text min-h-[3.5rem] flex items-center justify-center"
            >
                <span
                    data-prefilled={prefilled ? "true" : "false"}
                    className={prefilled ? "px-2 rounded bg-primary/25" : undefined}
                >
                    {value || "0"}
                </span>
            </div>

            {/* Keys grid */}
            <div className="grid grid-cols-3 gap-2">
                {KEYS_ROW_1.map((k) => renderKey(k, null, labels.digit(k)))}
                {KEYS_ROW_2.map((k) => renderKey(k, null, labels.digit(k)))}
                {KEYS_ROW_3.map((k) => renderKey(k, null, labels.digit(k)))}

                {/* Bottom row: the free cell of the integer mode takes the sign */}
                {mode === "decimal"
                    ? renderKey(",", ",", labels.decimalSeparator)
                    : signed
                        ? renderKey("sign", "+/-", labels.toggleSign)
                        : <div />
                }
                {renderKey("0", null, labels.digit("0"))}
                {renderKey("backspace", resolvedBackspaceIcon, labels.backspace)}

                {/* Decimal mode: no free cell, the sign gets its own row */}
                {mode === "decimal" && signed && (
                    <div className="col-span-3 grid">
                        {renderKey("sign", "+/-", labels.toggleSign)}
                    </div>
                )}
            </div>

            {/* Confirm button */}
            {onConfirm && (
                <button
                    type="button"
                    aria-label={labels.confirm}
                    onClick={handleConfirm}
                    className="mt-3 w-full h-14 rounded-xl bg-primary text-white font-bold text-lg
                        flex items-center justify-center gap-2 active:brightness-90 transition-colors"
                >
                    {resolvedConfirmIcon}
                </button>
            )}
        </div>
    );
};

NumericPad.propTypes = propTypes;
NumericPad.defaultProps = defaultProps;
