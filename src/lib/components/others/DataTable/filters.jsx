import { useEffect, useId, useMemo, useRef, useState } from "react";

import { createLogger, twMerge } from "lib/utils";
import { formatColumnFilterInput, parseColumnFilterInput } from "lib/columnFilters";
import { columnType, isDateType, isFilterableColumn, isNumericType } from "lib/columnFilters/operators";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";

import { CONTROL_CLASS, columnName, optionsForColumn } from "./filterHelpers";
import { DEFAULT_LABELS } from "./props";

const log = createLogger("DataTable");

const hintFor = (column, labels) => {
    const type = columnType(column);
    if (isNumericType(type)) return labels.filterHintNumber;
    if (isDateType(type)) return labels.filterHintDate;
    return labels.filterHintText;
};

const labelOf = (labels, key, ...args) => (
    typeof labels[key] === "function" ? labels[key](...args) : labels[key]
);

/**
 * Typed filter box: the text is parsed when Enter is pressed, never on each
 * key (half a number is another filter, and in server mode each key would
 * be a request). Escape drops the typed text, a second Escape (or ArrowUp)
 * goes back to the column header.
 */
export const QuickFilterInput = ({ column, filters, onApply, onLeave, locale, labels }) => {
    const applied = formatColumnFilterInput(filters, column, { locale });
    const [draft, setDraft] = useState(applied);
    const [error, setError] = useState(false);
    const [shownApplied, setShownApplied] = useState(applied);

    // A filter changed from outside (chip removed, reset, restored state)
    // replaces what is in the box.
    if (applied !== shownApplied) {
        setShownApplied(applied);
        setDraft(applied);
        setError(false);
    }

    const pending = draft.trim() !== applied.trim();
    const name = columnName(column);

    const apply = () => {
        const result = parseColumnFilterInput(draft, column, { locale });
        if (result.error) {
            log.debug(`filter "${draft}" on "${column.key}" not understood, not applied`);
            setError(true);
            return;
        }
        setError(false);
        onApply(result.filters);
    };

    const onKeyDown = (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            apply();
        } else if (event.key === "Escape") {
            if (pending || error) {
                event.preventDefault();
                setDraft(applied);
                setError(false);
            } else {
                onLeave?.();
            }
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            onLeave?.();
        }
    };

    let title = hintFor(column, labels);
    if (error) title = `${labels.filterInvalid}. ${title}`;
    else if (pending) title = `${labels.filterPending}. ${title}`;

    return (
        <input
            type="text"
            data-filter-control={column.key}
            value={draft}
            onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError(false);
            }}
            onKeyDown={onKeyDown}
            aria-label={labelOf(labels, "filterFor", name)}
            aria-invalid={error || undefined}
            title={title}
            autoComplete="off"
            className={twMerge(
                CONTROL_CLASS,
                pending ? "border-dashed border-primary" : "",
                error ? "border-error text-error" : ""
            )}
        />
    );
};

/** Yes / no / not applicable picker of a boolean column, applied on change. */
export const BooleanFilter = ({ column, filters, onApply, onLeave, labels }) => {
    const own = filters.find((filter) => filter.key === column.key);
    let current = "";
    if (own?.op === "empty") current = "empty";
    else if (own?.op === "eq") current = own.value ? "true" : "false";

    const onChange = (event) => {
        const { value } = event.target;
        if (value === "") onApply([]);
        else if (value === "empty") onApply([{ key: column.key, op: "empty" }]);
        else onApply([{ key: column.key, op: "eq", value: value === "true" }]);
    };

    return (
        <select
            data-filter-control={column.key}
            value={current}
            onChange={onChange}
            onKeyDown={(event) => {
                if (event.key === "Escape") onLeave?.();
            }}
            aria-label={labelOf(labels, "filterFor", columnName(column))}
            className={CONTROL_CLASS}
        >
            <option value="">{labels.filterAll}</option>
            <option value="true">{labels.filterYes}</option>
            <option value="false">{labels.filterNo}</option>
            <option value="empty">{labels.filterNotApplicable}</option>
        </select>
    );
};

/**
 * Checkbox list of the values of an enum (in) or multi (any) column, in a
 * popover. Each tick applies at once.
 */
export const ListFilter = ({ column, filters, onApply, onLeave, options, labels }) => {
    const [open, setOpen] = useState(false);
    const wrapperRef = useRef(null);
    const buttonRef = useRef(null);
    const listId = useId();
    const op = columnType(column) === "multi" ? "any" : "in";
    const own = filters.find((filter) => filter.key === column.key && filter.op === op);
    const checked = new Set((Array.isArray(own?.value) ? own.value : []).map(String));
    const name = columnName(column);

    useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setOpen(false);
        };
        document.addEventListener("mousedown", onPointerDown);
        return () => document.removeEventListener("mousedown", onPointerDown);
    }, [open]);

    const toggle = (value) => {
        const next = new Set(checked);
        const keyOf = String(value);
        if (next.has(keyOf)) next.delete(keyOf);
        else next.add(keyOf);
        // Keep the option values (not their string form) in the state.
        const values = options.filter((option) => next.has(String(option.value))).map((option) => option.value);
        onApply(values.length ? [{ key: column.key, op, value: values }] : []);
    };

    let summary = labels.filterAll;
    if (checked.size === 1) {
        const only = options.find((option) => checked.has(String(option.value)));
        summary = only ? only.label : labelOf(labels, "filterSelected", 1);
    } else if (checked.size > 1) {
        summary = labelOf(labels, "filterSelected", checked.size);
    }

    return (
        <div ref={wrapperRef} className="relative">
            <button
                ref={buttonRef}
                type="button"
                data-filter-control={column.key}
                aria-label={labelOf(labels, "filterFor", name)}
                aria-haspopup="true"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                onClick={() => setOpen((value) => !value)}
                onKeyDown={(event) => {
                    if (event.key === "Escape") {
                        if (open) {
                            event.preventDefault();
                            setOpen(false);
                        } else {
                            onLeave?.();
                        }
                    } else if (event.key === "ArrowUp" && !open) {
                        event.preventDefault();
                        onLeave?.();
                    } else if (event.key === "ArrowDown" && !open) {
                        event.preventDefault();
                        setOpen(true);
                    }
                }}
                className={twMerge(CONTROL_CLASS, "truncate text-left", checked.size ? "border-primary" : "")}
            >
                {typeof summary === "string" ? summary : String(summary ?? "")}
            </button>
            {open && (
                <div
                    id={listId}
                    role="group"
                    aria-label={labelOf(labels, "filterFor", name)}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            event.preventDefault();
                            setOpen(false);
                            buttonRef.current?.focus();
                        }
                    }}
                    className="absolute left-0 top-full z-20 mt-1 flex max-h-64 min-w-full flex-col gap-1 overflow-auto rounded border border-border bg-soft-bg p-2 shadow-lg"
                >
                    {options.map((option, index) => (
                        <label
                            key={String(option.value)}
                            className="flex items-center gap-2 whitespace-nowrap text-sm font-normal text-strong-text"
                        >
                            <input
                                type="checkbox"
                                checked={checked.has(String(option.value))}
                                onChange={() => toggle(option.value)}
                                autoFocus={index === 0}
                            />
                            {option.label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
};

const NO_ROWS = [];

/**
 * Filter control of one column, chosen by its type: a typed text box, a
 * yes / no / not applicable picker, or a checkbox list. DataTable puts one
 * under each header; a grid of its own can do the same.
 *
 * @param {object} props
 * @param {object} props.column Column descriptor (key, type, options...)
 * @param {Array<object>} props.filters Filters of the whole list
 * @param {(columnFilters: Array<object>) => void} props.onApply New filters of
 *   this column ([] clears them), to give to setColumnFilters(column.key, ...)
 * @param {() => void} [props.onLeave] Escape or ArrowUp: give the focus back
 * @param {Array<{value, label}>} [props.options] Values of an enum / multi
 *   column, else its declared options, else the distinct values of `rows`
 * @param {Array<object>} [props.rows]
 * @param {string} [props.locale]
 * @param {object} [props.labels] DataTable labels
 */
export const ColumnFilterControl = ({
    column,
    filters,
    onApply,
    onLeave,
    options,
    rows = NO_ROWS,
    locale,
    labels: userLabels,
}) => {
    const labels = { ...DEFAULT_LABELS, ...useComponentLabels("DataTable", userLabels) };
    const type = columnType(column);
    const isList = type === "enum" || type === "multi";
    const listOptions = useMemo(
        () => (isList && !options && column ? optionsForColumn(column, rows) : options),
        [isList, options, column, rows]
    );
    if (!isFilterableColumn(column)) return null;

    const controlProps = {
        column,
        filters: Array.isArray(filters) ? filters : NO_ROWS,
        onApply,
        onLeave,
        locale,
        labels,
    };
    if (type === "boolean") return <BooleanFilter {...controlProps} />;
    if (isList) return <ListFilter {...controlProps} options={listOptions ?? []} />;
    return <QuickFilterInput {...controlProps} />;
};
