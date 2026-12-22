// Filter state: transport to a server and persistence per screen.

import { createLogger } from "lib/utils";

import { COLUMN_OPERATORS, LIST_OPERATORS, columnType, isActiveFilter, isDateType } from "./operators";
import { normalizeSort } from "./sort";
import { dayNumberToIso, isoToDayNumber } from "./values";

const log = createLogger("columnFilters");

const STATE_VERSION = 1;

const toParamValue = (value) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "boolean") return value ? "1" : "0";
    return String(value);
};

/**
 * Query parameters for a server-side list, as [name, value] pairs (accepted
 * by URLSearchParams and by ky's searchParams):
 *
 *   filter[amount][gte]=1000         one pair per scalar condition
 *   filter[date][between][]=2026-03-01  one pair per bound or listed value
 *   filter[ref][empty]=1             valueless operators
 *   sort=amount&order=desc           first sort entry, Dolibarr naming
 *
 * The operator lives in the parameter name, never in the value: a
 * sanitizer that strips tags cannot eat "<50".
 */
export const columnFiltersToQueryParams = ({ filters = [], sort = null } = {}) => {
    const pairs = [];
    for (const filter of (Array.isArray(filters) ? filters : []).filter(isActiveFilter)) {
        const base = `filter[${filter.key}][${filter.op}]`;
        if (filter.op === "empty" || filter.op === "notEmpty") {
            pairs.push([base, "1"]);
        } else if (LIST_OPERATORS.includes(filter.op)) {
            const values = Array.isArray(filter.value) ? filter.value : [filter.value];
            for (const value of values) pairs.push([`${base}[]`, toParamValue(value)]);
        } else {
            pairs.push([base, toParamValue(filter.value)]);
        }
    }
    const first = (Array.isArray(sort) ? sort : [sort]).map(normalizeSort).find(Boolean);
    if (first) {
        pairs.push(["sort", first.key], ["order", first.dir]);
    }
    return pairs;
};

// The range format only has inclusive bounds: a strict one moves to the next
// (gt) or previous (lt) day or integer. An amount keeps its value, inclusive.
const inclusiveBound = (value, op, type, key) => {
    let step = 0;
    if (op === "gt") step = 1;
    else if (op === "lt") step = -1;
    if (step === 0) return value;
    if (isDateType(type)) {
        const day = isoToDayNumber(value);
        if (day !== null) return dayNumberToIso(day + step);
    } else if (type === "integer") {
        const number = Number(value);
        if (Number.isFinite(number)) return number + step;
    }
    log.debug(`range params send "${op}" on "${key}" as an inclusive bound`);
    return value;
};

/**
 * Filters in the range format of the dolipocket list endpoints
 * (PaginatedListTrait): { "filter[col]": v, "filter[col_from]": ..., "filter[col_to]": ...,
 * "filter[col_min]": ..., "filter[col_max]": ... }. Kept for the screens that
 * talk to those endpoints until they read the operator format.
 *
 * The format has inclusive bounds and a "contains" text match only: a strict
 * bound on a date or an integer moves by one, "starts with" / "ends with"
 * are sent as "contains" (the server returns more rows, never fewer). Other
 * conditions (several listed values, wildcards, empty) are left out and
 * logged.
 */
export const columnFiltersToRangeParams = ({ filters = [], sort = null } = {}, columns = []) => {
    const params = {};
    const byKey = new Map((columns || []).map((column) => [column.key, column]));
    for (const filter of (Array.isArray(filters) ? filters : []).filter(isActiveFilter)) {
        const type = columnType(byKey.get(filter.key));
        const [low, high] = type === "date" || type === "datetime" ? ["_from", "_to"] : ["_min", "_max"];
        const { key, op, value } = filter;
        if (op === "between") {
            const [from, to] = Array.isArray(value) ? value : [];
            if (from !== null && from !== undefined && from !== "") params[`filter[${key}${low}]`] = toParamValue(from);
            if (to !== null && to !== undefined && to !== "") params[`filter[${key}${high}]`] = toParamValue(to);
        } else if (op === "gte" || op === "gt") {
            params[`filter[${key}${low}]`] = toParamValue(inclusiveBound(value, op, type, key));
        } else if (op === "lte" || op === "lt") {
            params[`filter[${key}${high}]`] = toParamValue(inclusiveBound(value, op, type, key));
        } else if ((op === "eq" || op === "contains") && !Array.isArray(value)) {
            params[`filter[${key}]`] = toParamValue(value);
        } else if ((op === "startsWith" || op === "endsWith") && !Array.isArray(value)) {
            log.warn(`range params send "${op}" on "${key}" as "contains": the server returns more rows`);
            params[`filter[${key}]`] = toParamValue(value);
        } else if (op === "in" && Array.isArray(value) && value.length === 1) {
            params[`filter[${key}]`] = toParamValue(value[0]);
        } else {
            log.warn(`range params cannot carry "${op}" on "${key}", condition left out`);
        }
    }
    const first = (Array.isArray(sort) ? sort : [sort]).map(normalizeSort).find(Boolean);
    if (first) {
        params.sort = first.key;
        params.order = first.dir;
    }
    return params;
};

/**
 * Keep the filters that still make sense for the columns: known column,
 * filterable, operator of its type, active. Used on a restored state, which
 * may predate a column change.
 */
export const sanitizeColumnFilters = (filters, columns) => {
    const byKey = new Map((columns || []).map((column) => [column.key, column]));
    return (Array.isArray(filters) ? filters : []).filter((filter) => {
        const column = byKey.get(filter?.key);
        if (!column || column.filterable === false || !isActiveFilter(filter)) return false;
        return COLUMN_OPERATORS[columnType(column)].includes(filter.op);
    });
};

const getStorage = () => {
    try {
        return typeof window !== "undefined" ? window.localStorage : null;
    } catch {
        return null;
    }
};

/**
 * Restore the filters and sort saved for a screen. null when nothing is
 * saved or the saved state is unreadable.
 */
export const loadColumnViewState = (storageKey) => {
    const storage = getStorage();
    if (!storageKey || !storage) return null;
    try {
        const raw = storage.getItem(storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed?.v !== STATE_VERSION) {
            log.info(`saved view "${storageKey}" has an unknown version, ignored`);
            return null;
        }
        return {
            filters: Array.isArray(parsed.filters) ? parsed.filters : [],
            sort: normalizeSort(parsed.sort),
        };
    } catch (error) {
        log.warn(`saved view "${storageKey}" is unreadable, ignored`, error);
        return null;
    }
};

/** Save the filters and sort of a screen. Returns false when it could not. */
export const saveColumnViewState = (storageKey, { filters = [], sort = null } = {}) => {
    const storage = getStorage();
    if (!storageKey || !storage) return false;
    try {
        storage.setItem(storageKey, JSON.stringify({
            v: STATE_VERSION,
            filters: (Array.isArray(filters) ? filters : []).filter(isActiveFilter),
            sort: normalizeSort(sort),
        }));
        return true;
    } catch (error) {
        log.warn(`view "${storageKey}" could not be saved`, error);
        return false;
    }
};

/** Forget the saved state of a screen (the "reset" of a list). */
export const clearColumnViewState = (storageKey) => {
    const storage = getStorage();
    if (!storageKey || !storage) return;
    try {
        storage.removeItem(storageKey);
    } catch (error) {
        log.warn(`view "${storageKey}" could not be cleared`, error);
    }
};
