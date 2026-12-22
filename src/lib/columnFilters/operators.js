// Column types and the operators each one accepts.
//
// A filter is a plain serialisable object { key, op, value }: the operator
// always travels apart from the value, so a transport that strips tags
// (smartauth InputSanitizer) can never turn "<50" into an empty string.

export const COLUMN_TYPES = [
    "text",
    "code",
    "date",
    "datetime",
    "amount",
    "percent",
    "integer",
    "enum",
    "boolean",
    "multi",
];

const TEXT_OPERATORS = ["contains", "startsWith", "endsWith", "eq", "like", "empty", "notEmpty"];
const RANGE_OPERATORS = ["eq", "neq", "lt", "lte", "gt", "gte", "between", "empty", "notEmpty"];

export const COLUMN_OPERATORS = {
    text: TEXT_OPERATORS,
    code: TEXT_OPERATORS,
    date: RANGE_OPERATORS,
    datetime: RANGE_OPERATORS,
    amount: RANGE_OPERATORS,
    percent: RANGE_OPERATORS,
    integer: RANGE_OPERATORS,
    enum: ["in", "empty", "notEmpty"],
    boolean: ["eq", "empty", "notEmpty"],
    multi: ["any", "empty", "notEmpty"],
};

/** Operators that take no value. */
export const VALUELESS_OPERATORS = ["empty", "notEmpty"];

/** Operators whose value is an array. */
export const LIST_OPERATORS = ["between", "in", "any"];

const NUMERIC_TYPES = ["amount", "percent", "integer"];
const DATE_TYPES = ["date", "datetime"];

/** Decimals a numeric column is compared on, unless the column says otherwise. */
const DEFAULT_PRECISION = { amount: 2, percent: 2, integer: 0 };

/** Type of a column, "text" when it declares none or an unknown one. */
export const columnType = (column) => (COLUMN_TYPES.includes(column?.type) ? column.type : "text");

export const isNumericType = (type) => NUMERIC_TYPES.includes(type);
export const isDateType = (type) => DATE_TYPES.includes(type);
export const isTextType = (type) => type === "text" || type === "code";

/** Decimals the values of a numeric column are rounded to before comparing. */
export const columnPrecision = (column) => {
    if (Number.isInteger(column?.precision) && column.precision >= 0) return column.precision;
    return DEFAULT_PRECISION[columnType(column)];
};

/** True when the column takes part in the column filters. */
export const isFilterableColumn = (column) => Boolean(column?.key) && column.filterable !== false;

/**
 * True when a column declares how it is compared (a type or a sort value).
 * Columns without either keep the historical DataTable sort.
 */
export const isTypedColumn = (column) => Boolean(column?.type) || typeof column?.sortValue === "function";

/**
 * Value a column is filtered on: its filterValue(row, column), else row[key].
 * The column comes second so that one accessor serves a whole family of
 * columns (one per month, per year...).
 */
export const getFilterValue = (row, column) => (
    typeof column?.filterValue === "function" ? column.filterValue(row, column) : row?.[column?.key]
);

/** Value a column is sorted on: its sortValue(row, column), else its filter value. */
export const getSortValue = (row, column) => (
    typeof column?.sortValue === "function" ? column.sortValue(row, column) : getFilterValue(row, column)
);

/**
 * Columns built at run time (one per month, per year compared...) declare
 * `family: "<name>"` instead of repeating their type and accessors: the
 * family descriptor is laid under each of its columns, the column's own keys
 * win. Columns without a family, or with an unknown one, come back as they
 * are.
 *
 * @param {Array<object>} columns
 * @param {Object<string, object>} [families] { name: partial column }
 * @returns {Array<object>}
 */
export const resolveColumnFamilies = (columns, families) => {
    if (!Array.isArray(columns)) return [];
    if (!families || typeof families !== "object") return columns;
    let changed = false;
    const resolved = columns.map((column) => {
        const family = column?.family ? families[column.family] : undefined;
        if (!family) return column;
        changed = true;
        return { ...family, ...column };
    });
    return changed ? resolved : columns;
};

/**
 * True when a filter restricts something: a known operator, and a value
 * when the operator needs one.
 */
export const isActiveFilter = (filter) => {
    if (!filter || typeof filter.key !== "string" || typeof filter.op !== "string") return false;
    if (VALUELESS_OPERATORS.includes(filter.op)) return true;
    const { value } = filter;
    if (value === null || value === undefined) return false;
    if (Array.isArray(value)) {
        if (filter.op === "between") return value.some((v) => v !== null && v !== undefined && v !== "");
        return value.length > 0;
    }
    if (typeof value === "string") return value.trim() !== "";
    return true;
};
