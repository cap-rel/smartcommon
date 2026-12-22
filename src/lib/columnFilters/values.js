// Value helpers shared by the column filter predicates, the comparators and
// the quick-syntax parser. Pure functions, no React, no DOM.

const MS_PER_DAY = 86400000;

// Below this absolute value a numeric timestamp is read as seconds (Dolibarr
// and PHP APIs), above it as milliseconds (JavaScript). 1e11 seconds is the
// year 5138, 1e11 milliseconds is March 1973.
const SECONDS_TIMESTAMP_LIMIT = 1e11;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const SQL_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/;

/**
 * A cell is empty when it holds nothing a user could filter on: null,
 * undefined, a blank string or an empty array. 0 and false are values.
 */
export const isEmptyCell = (value) => {
    if (value === null || value === undefined) return true;
    if (typeof value === "string") return value.trim() === "";
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === "number") return Number.isNaN(value);
    return false;
};

/**
 * Case and accent insensitive form of a text, used on both sides of every
 * text comparison ("Élise" matches "elise").
 */
export const normalizeText = (value) => String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/**
 * Text a cell is searched on. Arrays are joined, objects serialised (the
 * column should provide a filterValue for those).
 */
export const cellToText = (value) => {
    if (isEmptyCell(value)) return "";
    if (Array.isArray(value)) return value.map(cellToText).join(" ");
    if (typeof value === "object") {
        try {
            return JSON.stringify(value);
        } catch {
            return "";
        }
    }
    return String(value);
};

const separatorCache = new Map();

/** Decimal separator of a locale ("," for fr, "." for en). */
export const getDecimalSeparator = (locale) => {
    const cacheKey = locale || "";
    if (!separatorCache.has(cacheKey)) {
        let separator = ".";
        try {
            const part = new Intl.NumberFormat(locale || undefined)
                .formatToParts(1.5)
                .find((p) => p.type === "decimal");
            if (part) separator = part.value;
        } catch {
            separator = ".";
        }
        separatorCache.set(cacheKey, separator);
    }
    return separatorCache.get(cacheKey);
};

/**
 * Parse a number typed by a user: "1 234,56", "1234.56", "-3", "5,5 %",
 * "1,000" (en). Returns null when the text holds no number.
 *
 * Both separators are accepted whatever the locale. When both appear, the
 * last one is the decimal separator. When only one kind appears once, it is
 * a decimal separator, except when it is not the locale's decimal separator
 * and exactly three digits follow it ("1,000" in English, "1.000" in French).
 */
export const parseUserNumber = (input, locale) => {
    if (typeof input === "number") return Number.isFinite(input) ? input : null;
    if (input === null || input === undefined) return null;
    let text = String(input).replace(/[\s\u00a0\u202f'%]/g, "");
    text = text.replace(/[^0-9.,+-]/g, "");
    if (!/\d/.test(text)) return null;

    const hasDot = text.includes(".");
    const hasComma = text.includes(",");
    if (hasDot && hasComma) {
        const decimal = text.lastIndexOf(".") > text.lastIndexOf(",") ? "." : ",";
        const group = decimal === "." ? "," : ".";
        text = text.split(group).join("").replace(decimal, ".");
    } else if (hasDot || hasComma) {
        const separator = hasDot ? "." : ",";
        const parts = text.split(separator);
        if (parts.length > 2) {
            text = parts.join("");
        } else {
            const localeDecimal = getDecimalSeparator(locale);
            const isGroup = separator !== localeDecimal && parts[1].length === 3;
            text = isGroup ? parts.join("") : parts.join(".");
        }
    }
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
    const result = Number(text);
    return Number.isFinite(result) ? result : null;
};

/**
 * Number held by a cell (API data, not user input): numbers as is, numeric
 * strings with a dot decimal, booleans as 0 / 1. null when not a number.
 */
export const cellToNumber = (value) => {
    if (isEmptyCell(value)) return null;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "boolean") return value ? 1 : 0;
    const result = Number(String(value).trim());
    return Number.isFinite(result) ? result : null;
};

const TRUE_WORDS = ["1", "true", "yes", "y", "on", "oui", "vrai"];
const FALSE_WORDS = ["0", "false", "no", "n", "off", "non", "faux"];

/** true, false or null (no value, "not applicable") for a boolean cell. */
export const cellToBoolean = (value) => {
    if (value === true || value === false) return value;
    if (isEmptyCell(value)) return null;
    const text = String(value).trim().toLowerCase();
    if (TRUE_WORDS.includes(text)) return true;
    if (FALSE_WORDS.includes(text)) return false;
    return null;
};

/** Day number (days since 1970-01-01) of a calendar date. */
export const dayNumber = (year, month, day) => Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);

/** Day number of an ISO day "YYYY-MM-DD", null when invalid. */
export const isoToDayNumber = (iso) => {
    const match = ISO_DAY.exec(String(iso ?? ""));
    if (!match) return null;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const result = dayNumber(year, month, day);
    // Reject 2026-02-31 and the like, which Date.UTC silently rolls over.
    return dayNumberToIso(result) === `${match[1]}-${match[2]}-${match[3]}` ? result : null;
};

/** ISO day "YYYY-MM-DD" of a day number. */
export const dayNumberToIso = (days) => new Date(days * MS_PER_DAY).toISOString().slice(0, 10);

const toDate = (value) => {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === "number") {
        if (!Number.isFinite(value)) return null;
        const ms = Math.abs(value) < SECONDS_TIMESTAMP_LIMIT ? value * 1000 : value;
        return new Date(ms);
    }
    const text = String(value).trim();
    if (/^-?\d+$/.test(text)) return toDate(Number(text));
    // "YYYY-MM-DD HH:MM:SS" (SQL) has no zone: read it as local time.
    const normalized = SQL_DATETIME.test(text) ? text.replace(" ", "T") : text;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Day number of a cell.
 *
 * type "date": the cell is a calendar day. A timestamp is a midnight UTC
 * (Dolibarr stores days that way) and is read with UTC getters, never
 * converted to local time, which would shift it by a day west of Greenwich.
 * A string keeps its "YYYY-MM-DD" prefix as written.
 *
 * type "datetime": the cell is an instant, its day is the local day the user
 * sees on screen.
 */
export const cellToDayNumber = (value, type = "date") => {
    if (isEmptyCell(value)) return null;
    if (type !== "datetime" && typeof value === "string") {
        const iso = isoToDayNumber(value.trim());
        if (iso !== null) return iso;
    }
    const date = toDate(value);
    if (!date) return null;
    if (type === "datetime") {
        return dayNumber(date.getFullYear(), date.getMonth() + 1, date.getDate());
    }
    return dayNumber(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

/** Millisecond timestamp of a datetime cell, null when not a date. */
export const cellToTime = (value) => {
    if (isEmptyCell(value)) return null;
    const date = toDate(value);
    return date ? date.getTime() : null;
};

const dateOrderCache = new Map();

/**
 * Order of day, month and year in the short date of a locale: "dmy" (fr,
 * de...), "mdy" (en-US) or "ymd" (ja, sv...).
 */
export const getDateOrder = (locale) => {
    const cacheKey = locale || "";
    if (!dateOrderCache.has(cacheKey)) {
        let order = "dmy";
        try {
            const parts = new Intl.DateTimeFormat(locale || undefined, {
                year: "numeric", month: "2-digit", day: "2-digit",
            }).formatToParts(new Date(Date.UTC(2026, 10, 22)));
            order = parts
                .filter((p) => ["day", "month", "year"].includes(p.type))
                .map((p) => p.type[0])
                .join("");
        } catch {
            order = "dmy";
        }
        dateOrderCache.set(cacheKey, ["dmy", "mdy", "ymd"].includes(order) ? order : "dmy");
    }
    return dateOrderCache.get(cacheKey);
};

const lastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

const fullYear = (text) => {
    const year = Number(text);
    return text.length <= 2 ? 2000 + year : year;
};

const dayRange = (year, month, day) => {
    const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return isoToDayNumber(iso) === null ? null : { from: iso, to: iso };
};

const monthRange = (year, month) => {
    if (month < 1 || month > 12) return null;
    const prefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
    return { from: `${prefix}-01`, to: `${prefix}-${String(lastDayOfMonth(year, month)).padStart(2, "0")}` };
};

/**
 * Parse a date typed by a user into the range of days it designates, as ISO
 * days { from, to }: a day ("2026-03-15", "15/03/2026", "15.03.26"), a
 * month ("2026-03", "03/2026") or a year ("2026"). Slashed and dotted dates
 * follow the locale order (day first in French, month first in American
 * English). null when the text is not a date.
 */
export const parseUserDate = (input, locale) => {
    const text = String(input ?? "").trim();
    if (!text) return null;

    let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (match) return dayRange(Number(match[1]), Number(match[2]), Number(match[3]));

    match = /^(\d{4})-(\d{1,2})$/.exec(text);
    if (match) return monthRange(Number(match[1]), Number(match[2]));

    match = /^(\d{4})$/.exec(text);
    if (match) return { from: `${match[1]}-01-01`, to: `${match[1]}-12-31` };

    match = /^(\d{1,2})[/.-](\d{4})$/.exec(text);
    if (match) return monthRange(Number(match[2]), Number(match[1]));

    match = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})$/.exec(text);
    if (match) {
        const [a, b, c] = [match[1], match[2], match[3]];
        if (a.length === 4) return dayRange(Number(a), Number(b), Number(c));
        if (c.length !== 2 && c.length !== 4) return null;
        const order = getDateOrder(locale);
        if (order === "mdy") return dayRange(fullYear(c), Number(a), Number(b));
        return dayRange(fullYear(c), Number(b), Number(a));
    }
    return null;
};

/** Short display of an ISO day in the locale order ("15/03/2026"). */
export const formatIsoDay = (iso, locale) => {
    const match = ISO_DAY.exec(String(iso ?? ""));
    if (!match) return String(iso ?? "");
    const [, year, month, day] = match;
    const order = getDateOrder(locale);
    if (order === "ymd") return `${year}-${month}-${day}`;
    if (order === "mdy") return `${month}/${day}/${year}`;
    return `${day}/${month}/${year}`;
};

/** Number shown with the locale decimal separator, without grouping. */
export const formatUserNumber = (value, locale) => {
    const separator = getDecimalSeparator(locale);
    return String(value).replace(".", separator);
};
