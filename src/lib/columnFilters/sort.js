// Comparators by column type. Empty values always go last, whatever the
// direction, so a descending sort does not open on a screen of blanks.

import { columnType, getSortValue, isDateType, isNumericType } from "./operators";
import { cellToBoolean, cellToDayNumber, cellToNumber, cellToText, cellToTime, isEmptyCell } from "./values";

const collators = new Map();

const getCollator = (locale, numeric) => {
    const cacheKey = `${locale || ""}|${numeric ? 1 : 0}`;
    if (!collators.has(cacheKey)) {
        let collator;
        try {
            collator = new Intl.Collator(locale || undefined, { sensitivity: "base", numeric });
        } catch {
            collator = new Intl.Collator(undefined, { sensitivity: "base", numeric });
        }
        collators.set(cacheKey, collator);
    }
    return collators.get(cacheKey);
};

// Historical DataTable order (lodash.orderBy) for columns with no type.
const legacyCompare = (a, b) => {
    if (a === b) return 0;
    return a < b ? -1 : a > b ? 1 : 0;
};

/**
 * Key extractor and comparator of a column: { toKey(row), compare(a, b) }.
 * toKey returns null for an empty value.
 */
const columnSorter = (column, locale) => {
    const type = columnType(column);
    const raw = (row) => getSortValue(row, column);

    if (isNumericType(type)) {
        return {
            toKey: (row) => {
                const number = cellToNumber(raw(row));
                return number === 0 && column?.zeroIsEmpty ? null : number;
            },
            compare: (a, b) => a - b,
        };
    }
    if (type === "date") {
        return { toKey: (row) => cellToDayNumber(raw(row), "date"), compare: (a, b) => a - b };
    }
    if (isDateType(type)) {
        return { toKey: (row) => cellToTime(raw(row)), compare: (a, b) => a - b };
    }
    if (type === "enum") {
        // A status sorts on the order its options are declared in (business
        // order), never on its code. Unknown values go after, by text.
        const options = Array.isArray(column?.options) ? column.options : [];
        const rank = new Map(options.map((option, index) => [String(option?.value), index]));
        const collator = getCollator(locale, false);
        return {
            toKey: (row) => {
                const value = raw(row);
                if (isEmptyCell(value)) return null;
                const position = rank.get(String(value));
                return { position: position === undefined ? Infinity : position, text: String(value) };
            },
            compare: (a, b) => (a.position - b.position) || (a.position === Infinity ? collator.compare(a.text, b.text) : 0),
        };
    }
    if (type === "boolean") {
        return {
            toKey: (row) => {
                const value = cellToBoolean(raw(row));
                return value === null ? null : Number(value);
            },
            compare: (a, b) => a - b,
        };
    }
    if (type === "text" && !column?.type && typeof column?.sortValue !== "function") {
        return {
            toKey: (row) => {
                const value = raw(row);
                return value === null || value === undefined ? null : value;
            },
            compare: legacyCompare,
        };
    }
    // text, code, multi. A code sorts as text ("401000" before "4011", as an
    // account plan), or naturally ("FA2-9" before "FA2-10") with naturalSort.
    const collator = getCollator(locale, type === "code" && Boolean(column?.naturalSort));
    return {
        toKey: (row) => {
            const value = raw(row);
            return isEmptyCell(value) ? null : cellToText(value);
        },
        compare: (a, b) => collator.compare(a, b),
    };
};

/** Normalise one sort entry: { key, dir } or the DataTable { key, direction }. */
export const normalizeSort = (sort) => {
    if (!sort || typeof sort.key !== "string") return null;
    const dir = (sort.dir ?? sort.direction) === "desc" ? "desc" : "asc";
    return { key: sort.key, dir };
};

/**
 * Rows sorted by one or several columns, stable (equal rows keep their
 * order). sorts: [{ key, dir }] or a single { key, dir | direction }.
 */
export const sortColumnRows = (rows, columns, sorts, options = {}) => {
    const list = Array.isArray(rows) ? rows : [];
    const entries = (Array.isArray(sorts) ? sorts : [sorts]).map(normalizeSort).filter(Boolean);
    const byKey = new Map((columns || []).map((column) => [column.key, column]));
    const sorters = entries
        .filter((entry) => byKey.has(entry.key))
        .map((entry) => ({
            ...columnSorter(byKey.get(entry.key), options.locale),
            sign: entry.dir === "desc" ? -1 : 1,
        }));
    if (sorters.length === 0) return list;

    const decorated = list.map((row, index) => ({
        row,
        index,
        keys: sorters.map((sorter) => sorter.toKey(row)),
    }));
    decorated.sort((a, b) => {
        for (let i = 0; i < sorters.length; i += 1) {
            const left = a.keys[i];
            const right = b.keys[i];
            if (left === null && right === null) continue;
            if (left === null) return 1;
            if (right === null) return -1;
            const result = sorters[i].compare(left, right);
            if (result !== 0) return result * sorters[i].sign;
        }
        return a.index - b.index;
    });
    return decorated.map((item) => item.row);
};
