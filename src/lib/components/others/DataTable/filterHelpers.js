import { formatColumnFilterInput } from "lib/columnFilters";
import { columnType, getFilterValue, isDateType } from "lib/columnFilters/operators";
import { cellToText, formatIsoDay } from "lib/columnFilters/values";

export const CONTROL_CLASS = "w-full min-w-0 rounded border border-border bg-soft-bg px-2 py-1 text-sm font-normal text-strong-text outline-none focus-visible:ring-2 focus-visible:ring-primary";

/** Plain text name of a column, for accessible labels and chips. */
export const columnName = (column) => {
    if (typeof column?.filterLabel === "string") return column.filterLabel;
    if (typeof column?.label === "string" || typeof column?.label === "number") return String(column.label);
    return column?.key ?? "";
};

/**
 * Options of an enum or multi column: the declared ones, else the distinct
 * values found in the rows.
 */
export const optionsForColumn = (column, rows) => {
    if (Array.isArray(column.options) && column.options.length > 0) {
        return column.options.map((option) => ({
            value: option?.value,
            label: option?.label ?? String(option?.value ?? ""),
        }));
    }
    const seen = new Map();
    for (const row of rows) {
        const raw = getFilterValue(row, column);
        const values = Array.isArray(raw) ? raw : [raw];
        for (const value of values) {
            const text = cellToText(value);
            if (text !== "" && !seen.has(text)) seen.set(text, { value, label: text });
        }
    }
    return Array.from(seen.values()).sort((a, b) => a.label.localeCompare(b.label));
};

/** Short text of the filters of one column, for its chip. */
export const describeColumnFilters = (column, filters, { locale, labels, options }) => {
    const own = filters.filter((filter) => filter.key === column.key);
    const type = columnType(column);
    return own.map((filter) => {
        if (filter.op === "empty") return type === "boolean" ? labels.filterNotApplicable : labels.filterEmpty;
        if (filter.op === "notEmpty") return labels.filterNotEmpty;
        if (type === "boolean") return filter.value ? labels.filterYes : labels.filterNo;
        if (filter.op === "in" || filter.op === "any") {
            const values = Array.isArray(filter.value) ? filter.value : [];
            return values.map((value) => {
                const option = options?.find((candidate) => String(candidate.value) === String(value));
                return option && typeof option.label === "string" ? option.label : String(value);
            }).join(", ");
        }
        if (isDateType(type) && filter.op === "eq") return formatIsoDay(filter.value, locale);
        return formatColumnFilterInput([filter], column, { locale });
    }).filter(Boolean).join(" ");
};
