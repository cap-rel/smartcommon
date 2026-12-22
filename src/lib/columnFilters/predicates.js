// Filter predicates: does a row pass a filter { key, op, value }? Pure
// functions, the same grammar a server can compile into SQL.

import { createLogger } from "lib/utils";

import {
    columnPrecision,
    columnType,
    getFilterValue,
    isActiveFilter,
    isDateType,
    isNumericType,
} from "./operators";
import {
    cellToBoolean,
    cellToDayNumber,
    cellToNumber,
    cellToText,
    isEmptyCell,
    isoToDayNumber,
    normalizeText,
    parseUserNumber,
} from "./values";

const log = createLogger("columnFilters");

const escapeRegExp = (text) => text.replace(/[.+?^${}()[\]\\]/g, "\\$&");

const globToRegExp = (pattern) => new RegExp(`^${escapeRegExp(pattern).replace(/\*/g, ".*")}$`);

// "a|b" is an OR of alternatives, in every text operator.
const alternatives = (value) => String(value)
    .split("|")
    .map((alt) => normalizeText(alt))
    .filter((alt) => alt !== "");

const matchesText = (cell, op, value) => {
    const haystack = normalizeText(cellToText(cell));
    const alts = alternatives(value);
    if (alts.length === 0) return true;
    return alts.some((alt) => {
        switch (op) {
            case "contains":
                // Words separated by spaces must all be present, in any order.
                return alt.split(/\s+/).every((word) => haystack.includes(word));
            case "startsWith":
                return haystack.startsWith(alt);
            case "endsWith":
                return haystack.endsWith(alt);
            case "eq":
                return haystack === alt;
            case "like":
                return globToRegExp(alt).test(haystack);
            default:
                return false;
        }
    });
};

const filterNumber = (value, locale) => (
    typeof value === "string" ? parseUserNumber(value, locale) : cellToNumber(value)
);

const rounder = (precision) => (
    precision === undefined
        ? (n) => n
        : (n) => Math.round(n * 10 ** precision)
);

const compareRange = (subject, op, value, toBound) => {
    if (op === "between") {
        const [low, high] = Array.isArray(value) ? value : [];
        const lowBound = low === null || low === undefined || low === "" ? null : toBound(low);
        const highBound = high === null || high === undefined || high === "" ? null : toBound(high);
        if (lowBound === null && highBound === null) return true;
        if (lowBound !== null && subject < lowBound) return false;
        if (highBound !== null && subject > highBound) return false;
        return true;
    }
    const bound = toBound(value);
    if (bound === null) return true;
    switch (op) {
        case "eq": return subject === bound;
        case "neq": return subject !== bound;
        case "lt": return subject < bound;
        case "lte": return subject <= bound;
        case "gt": return subject > bound;
        case "gte": return subject >= bound;
        default: return false;
    }
};

const numericCell = (cell, column) => {
    const number = cellToNumber(cell);
    if (number === 0 && column?.zeroIsEmpty) return null;
    return number;
};

const matchesNumber = (cell, op, value, column, locale) => {
    const number = numericCell(cell, column);
    if (number === null) return false;
    const round = rounder(columnPrecision(column));
    return compareRange(round(number), op, value, (bound) => {
        const parsed = filterNumber(bound, locale);
        return parsed === null ? null : round(parsed);
    });
};

const matchesDate = (cell, op, value, type) => {
    const day = cellToDayNumber(cell, type);
    if (day === null) return false;
    return compareRange(day, op, value, (bound) => isoToDayNumber(bound));
};

const matchesList = (cell, value) => {
    const wanted = new Set((Array.isArray(value) ? value : [value]).map((v) => String(v)));
    const items = Array.isArray(cell) ? cell : [cell];
    return items.some((item) => !isEmptyCell(item) && wanted.has(String(item)));
};

const isEmptyForColumn = (cell, column, type) => {
    if (type === "boolean") return cellToBoolean(cell) === null;
    if (isNumericType(type)) return numericCell(cell, column) === null;
    if (isDateType(type)) return cellToDayNumber(cell, type) === null;
    return isEmptyCell(cell);
};

/**
 * True when the row passes the filter. An inactive filter (no value) lets
 * every row through. A cell with no value never passes a comparison: only
 * "empty" keeps it, as SQL does with NULL.
 *
 * @param {object} row
 * @param {{ key: string, op: string, value?: any }} filter
 * @param {object} column Column descriptor { key, type, filterValue, precision, zeroIsEmpty }
 * @param {{ locale?: string }} [options]
 */
export const matchesColumnFilter = (row, filter, column, options = {}) => {
    if (!isActiveFilter(filter)) return true;
    const type = columnType(column);
    const cell = getFilterValue(row, column);
    const { op, value } = filter;

    if (op === "empty") return isEmptyForColumn(cell, column, type);
    if (op === "notEmpty") return !isEmptyForColumn(cell, column, type);

    if (isNumericType(type)) return matchesNumber(cell, op, value, column, options.locale);
    if (isDateType(type)) return matchesDate(cell, op, value, type);
    if (type === "enum") return op === "in" && matchesList(cell, value);
    if (type === "multi") return op === "any" && matchesList(cell, value);
    if (type === "boolean") {
        const current = cellToBoolean(cell);
        return op === "eq" && current !== null && current === cellToBoolean(value);
    }
    return matchesText(cell, op, value);
};

/**
 * Rows passing every active filter (AND). A filter on a key no column
 * declares is skipped: a stale persisted filter must not empty the list.
 */
export const applyColumnFilters = (rows, columns, filters, options = {}) => {
    const list = Array.isArray(rows) ? rows : [];
    const active = (Array.isArray(filters) ? filters : []).filter(isActiveFilter);
    if (active.length === 0) return list;

    const byKey = new Map((columns || []).map((column) => [column.key, column]));
    const checks = [];
    for (const filter of active) {
        const column = byKey.get(filter.key);
        if (!column) {
            log.debug(`filter on unknown column "${filter.key}" skipped`);
            continue;
        }
        checks.push({ filter, column });
    }
    if (checks.length === 0) return list;
    return list.filter((row) => checks.every(({ filter, column }) => (
        matchesColumnFilter(row, filter, column, options)
    )));
};
