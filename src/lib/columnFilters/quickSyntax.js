// Quick syntax of a filter cell: what a user types in the box under a column
// header, turned into structured filters { key, op, value } (and back).
//
// Every type:   "="  empty         "!="  not empty
// text, code:   words (all present)   a|b (or)   =abc (equals)
//               abc* (starts with)    *abc (ends with)    a*b (pattern)
//               A code column starts with by default ("401" finds "4011").
// numbers:      10   =10   !=10   <10   <=10   >10   >=10   10..20
//               several conditions AND together: ">=10 <20"
// dates:        15/03/2026   2026-03-15   03/2026 (a month)   2026 (a year)
//               with the same operators and ranges: "<15/03/2026", "01/03/2026..15/03/2026"
//
// The operator is parsed here, on the device, and stored apart from the
// value: nothing downstream ever reparses "<50".

import { columnType, isDateType, isNumericType, isTextType } from "./operators";
import { formatIsoDay, formatUserNumber, parseUserDate, parseUserNumber } from "./values";

const OPERATOR_TOKENS = [
    ["<=", "lte"],
    [">=", "gte"],
    ["!=", "neq"],
    ["<>", "neq"],
    ["<", "lt"],
    [">", "gt"],
    ["=", "eq"],
];

const OPERATOR_SYMBOLS = { lte: "<=", gte: ">=", neq: "!=", lt: "<", gt: ">", eq: "" };

// Split ">=10 <20" into [">=10", "<20"], keeping "1 000" in one piece: a
// new condition starts only where an operator starts.
// A character the tokenizer skips (a lone "!") makes the whole text invalid:
// [null] marks it.
const splitConditions = (text) => {
    const tokens = Array.from(
        text.matchAll(/(<=|>=|!=|<>|<|>|=)?\s*([^<>=!]*)/g),
        (match) => match[0].trim(),
    ).filter(Boolean);
    const compact = (value) => value.replace(/\s/g, "");
    return compact(tokens.join("")) === compact(text) ? tokens : [null];
};

const readOperator = (token) => {
    for (const [symbol, op] of OPERATOR_TOKENS) {
        if (token.startsWith(symbol)) return { op, rest: token.slice(symbol.length).trim() };
    }
    return { op: null, rest: token };
};

const parseRangeCondition = (token, key, parseBound) => {
    if (token === null) return null;
    const { op, rest } = readOperator(token);
    if (!op && rest.includes("..")) {
        const [low, high] = rest.split("..").map((part) => part.trim());
        const lowValue = low === "" ? null : parseBound(low, "low");
        const highValue = high === "" ? null : parseBound(high, "high");
        if ((low !== "" && lowValue === null) || (high !== "" && highValue === null)) return null;
        if (lowValue === null && highValue === null) return null;
        return { key, op: "between", value: [lowValue, highValue] };
    }
    if (rest === "") return null;
    return parseBound(rest, op ?? "eq", key);
};

const parseNumberConditions = (text, key, locale) => splitConditions(text).map((token) => (
    parseRangeCondition(token, key, (value, opOrSide) => {
        const number = parseUserNumber(value, locale);
        if (number === null) return null;
        if (opOrSide === "low" || opOrSide === "high") return number;
        return { key, op: opOrSide, value: number };
    })
));

// A date designates a range of days (one day, a month, a year): each
// operator takes the end of that range that makes it mean what it says.
const dateCondition = (key, op, range) => {
    if (range.from === range.to) return { key, op, value: range.from };
    switch (op) {
        case "eq": return { key, op: "between", value: [range.from, range.to] };
        case "lt": return { key, op: "lt", value: range.from };
        case "gte": return { key, op: "gte", value: range.from };
        case "gt": return { key, op: "gt", value: range.to };
        case "lte": return { key, op: "lte", value: range.to };
        default: return null;
    }
};

const parseDateConditions = (text, key, locale) => splitConditions(text).map((token) => (
    parseRangeCondition(token, key, (value, opOrSide) => {
        const range = parseUserDate(value, locale);
        if (!range) return null;
        if (opOrSide === "low") return range.from;
        if (opOrSide === "high") return range.to;
        return dateCondition(key, opOrSide, range);
    })
));

const parseTextCondition = (text, key, type) => {
    if (text.startsWith("=")) {
        const value = text.slice(1).trim();
        return value ? { key, op: "eq", value } : null;
    }
    if (text.includes("*")) {
        const inner = text.slice(1, -1);
        const starts = text.endsWith("*") && !text.slice(0, -1).includes("*");
        const ends = text.startsWith("*") && !text.slice(1).includes("*");
        if (starts && text.length > 1) return { key, op: "startsWith", value: text.slice(0, -1) };
        if (ends && text.length > 1) return { key, op: "endsWith", value: text.slice(1) };
        if (text.startsWith("*") && text.endsWith("*") && inner && !inner.includes("*")) {
            return { key, op: "contains", value: inner };
        }
        return { key, op: "like", value: text };
    }
    return { key, op: type === "code" ? "startsWith" : "contains", value: text };
};

/**
 * Parse what a user typed in the filter cell of a column.
 *
 * @returns {{ filters: Array<{ key, op, value }>, error: boolean }} filters
 *   is empty for a blank text; error is true when part of the text is not
 *   understood (nothing is applied then).
 */
export const parseColumnFilterInput = (input, column, options = {}) => {
    const key = column?.key;
    const text = String(input ?? "").trim();
    if (!key || text === "") return { filters: [], error: false };
    if (text === "=") return { filters: [{ key, op: "empty" }], error: false };
    if (text === "!=" || text === "<>") return { filters: [{ key, op: "notEmpty" }], error: false };

    const type = columnType(column);
    let filters;
    if (isNumericType(type)) filters = parseNumberConditions(text, key, options.locale);
    else if (isDateType(type)) filters = parseDateConditions(text, key, options.locale);
    else if (isTextType(type) || type === "multi") filters = [parseTextCondition(text, key, type)];
    else return { filters: [], error: true };

    if (filters.length === 0 || filters.some((filter) => filter === null)) return { filters: [], error: true };
    return { filters, error: false };
};

const formatBound = (value, type, locale) => {
    if (value === null || value === undefined || value === "") return "";
    if (isDateType(type)) return formatIsoDay(value, locale);
    return formatUserNumber(value, locale);
};

const formatTextFilter = (filter, type) => {
    switch (filter.op) {
        case "eq": return `=${filter.value}`;
        case "startsWith": return type === "code" ? String(filter.value) : `${filter.value}*`;
        case "endsWith": return `*${filter.value}`;
        case "contains": return type === "code" ? `*${filter.value}*` : String(filter.value);
        case "like": return String(filter.value);
        default: return "";
    }
};

/**
 * Text of the filter cell of a column, the inverse of parseColumnFilterInput:
 * shows a restored or programmatic filter the way a user would type it.
 */
export const formatColumnFilterInput = (filters, column, options = {}) => {
    const type = columnType(column);
    const own = (Array.isArray(filters) ? filters : []).filter((filter) => filter?.key === column?.key);
    return own.map((filter) => {
        if (filter.op === "empty") return "=";
        if (filter.op === "notEmpty") return "!=";
        if (isNumericType(type) || isDateType(type)) {
            if (filter.op === "between") {
                const [low, high] = Array.isArray(filter.value) ? filter.value : [];
                return `${formatBound(low, type, options.locale)}..${formatBound(high, type, options.locale)}`;
            }
            const symbol = OPERATOR_SYMBOLS[filter.op];
            return symbol === undefined ? "" : `${symbol}${formatBound(filter.value, type, options.locale)}`;
        }
        if (Array.isArray(filter.value)) return filter.value.join("|");
        return formatTextFilter(filter, type);
    }).filter(Boolean).join(" ");
};
