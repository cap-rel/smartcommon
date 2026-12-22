// Filter and sort a list that mixes data rows with group headers, subtotals
// and totals, without losing them nor leaving them wrong.
//
// getRowKind(row) returns:
//   "data"     (default) an ordinary row, filtered and sorted
//   "group"    a group header: starts a group, kept while its group still
//              has data rows, never sorted away from them
//   "subtotal" closes the current group, stays at its end
//   "total"    a grand total, stays at the very end
//
// Data rows are filtered and sorted inside their group. While a filter is
// active, subtotals and totals no longer add up: summarize(row, dataRows)
// rebuilds one from the rows still shown; without summarize they are
// hidden rather than shown false.

import { applyColumnFilters } from "./predicates";
import { isActiveFilter } from "./operators";
import { normalizeSort, sortColumnRows } from "./sort";

const SUMMARY_KINDS = ["subtotal", "total"];

const kindOf = (getRowKind, row) => {
    const kind = typeof getRowKind === "function" ? getRowKind(row) : "data";
    return ["group", "subtotal", "total"].includes(kind) ? kind : "data";
};

/**
 * Rows to show for the given filters and sort.
 *
 * @param {Array<object>} rows
 * @param {Array<object>} columns
 * @param {object} view
 * @param {Array<{ key, op, value }>} [view.filters]
 * @param {Array<{ key, dir }>|{ key, dir }|null} [view.sort]
 * @param {(row) => string} [view.getRowKind]
 * @param {(row, dataRows) => object} [view.summarize]
 * @param {string} [view.locale]
 */
export const applyColumnView = (rows, columns, view = {}) => {
    const list = Array.isArray(rows) ? rows : [];
    const { filters = [], sort = null, getRowKind, summarize, locale } = view;
    const options = { locale };
    const filtering = (Array.isArray(filters) ? filters : []).some(isActiveFilter);
    const sorting = (Array.isArray(sort) ? sort : [sort]).map(normalizeSort).some(Boolean);

    if (typeof getRowKind !== "function") {
        const filtered = filtering ? applyColumnFilters(list, columns, filters, options) : list;
        return sorting ? sortColumnRows(filtered, columns, sort, options) : filtered;
    }
    if (!filtering && !sorting) return list;

    // Cut the list into groups: [group header?, data rows, subtotals].
    const groups = [];
    const totals = [];
    let current = { header: null, data: [], summaries: [] };
    const closeGroup = () => {
        if (current.header || current.data.length || current.summaries.length) groups.push(current);
    };
    for (const row of list) {
        const kind = kindOf(getRowKind, row);
        if (kind === "group") {
            closeGroup();
            current = { header: row, data: [], summaries: [] };
        } else if (kind === "total") {
            totals.push(row);
        } else if (kind === "subtotal") {
            current.summaries.push(row);
        } else {
            current.data.push(row);
        }
    }
    closeGroup();

    const summarizeRows = (summaryRows, dataRows) => {
        if (!filtering) return summaryRows;
        if (typeof summarize !== "function") return [];
        return summaryRows.map((row) => summarize(row, dataRows));
    };

    const result = [];
    const shownData = [];
    for (const group of groups) {
        const filtered = filtering ? applyColumnFilters(group.data, columns, filters, options) : group.data;
        const sorted = sorting ? sortColumnRows(filtered, columns, sort, options) : filtered;
        // A group emptied by the filter disappears with its header.
        if (filtering && group.header && sorted.length === 0) continue;
        if (group.header) result.push(group.header);
        result.push(...sorted, ...summarizeRows(group.summaries, sorted));
        shownData.push(...sorted);
    }
    result.push(...summarizeRows(totals, shownData));
    return result;
};

/** Number of data rows in a list (group headers and totals excluded). */
export const countDataRows = (rows, getRowKind) => {
    const list = Array.isArray(rows) ? rows : [];
    if (typeof getRowKind !== "function") return list.length;
    return list.filter((row) => !["group", ...SUMMARY_KINDS].includes(kindOf(getRowKind, row))).length;
};
