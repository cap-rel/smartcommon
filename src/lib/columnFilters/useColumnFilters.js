import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isActiveFilter } from "./operators";
import { applyColumnView } from "./view";
import {
    clearColumnViewState,
    loadColumnViewState,
    sanitizeColumnFilters,
    saveColumnViewState,
} from "./state";

const EMPTY = [];

// A restored sort carries both spellings: { key, dir } for the filter module,
// { key, direction } for DataTable.
const restoredSort = (sort) => (sort ? { key: sort.key, dir: sort.dir, direction: sort.dir } : null);

// Sorts compared by column and direction, whatever their spelling.
const sameSort = (a, b) => {
    if (!a || !b) return !a && !b;
    return a.key === b.key && (a.dir ?? a.direction ?? "asc") === (b.dir ?? b.direction ?? "asc");
};

// Filter lists compared by content: the defaults are often a literal written
// in the caller's render, a new array each time.
const sameFilters = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Filter and sort state of a list, for DataTable or any grid of its own.
 *
 * Filters and sort are each controlled (pass `filters` / `sort` and the
 * change callback) or kept here. Kept here, they are restored from and saved
 * to localStorage under `storageKey`.
 *
 * mode "client": `rows` is filtered and sorted here (returned as `rows`).
 * mode "server": nothing is filtered here, `rows` comes back untouched; send
 * `filters` and `sort` to the API (columnFiltersToQueryParams).
 *
 * @param {object} options
 * @param {Array<object>} options.columns Column descriptors
 * @param {Array<object>} [options.rows] Rows to filter (omit to only manage state)
 * @param {"client"|"server"} [options.mode]
 * @param {Array<object>} [options.filters] Controlled filters
 * @param {Array<object>} [options.defaultFilters] Initial filters when nothing is saved
 * @param {(filters) => void} [options.onFiltersChange]
 * @param {object|null} [options.sort] Controlled sort { key, dir } or { key, direction }
 * @param {object|null} [options.defaultSort]
 * @param {(sort) => void} [options.onSortChange]
 * @param {string} [options.storageKey] localStorage key of this screen. Nothing is
 *   kept while the view is the default one, so a later change of the defaults
 *   in the code reaches the users.
 * @param {string} [options.locale]
 * @param {(row) => string} [options.getRowKind] See applyColumnView
 * @param {(row, dataRows) => object} [options.summarize] See applyColumnView
 */
export const useColumnFilters = ({
    columns = EMPTY,
    rows,
    mode = "client",
    filters: filtersProp,
    defaultFilters = EMPTY,
    onFiltersChange,
    sort: sortProp,
    defaultSort = null,
    onSortChange,
    storageKey,
    locale,
    getRowKind,
    summarize,
} = {}) => {
    const filtersControlled = filtersProp !== undefined;
    const sortControlled = sortProp !== undefined;

    // Read the saved state once, on mount.
    const [saved] = useState(() => loadColumnViewState(storageKey));

    const [internalFilters, setInternalFilters] = useState(() => (
        saved ? sanitizeColumnFilters(saved.filters, columns) : defaultFilters
    ));
    const [internalSort, setInternalSort] = useState(() => (
        saved && saved.sort ? restoredSort(saved.sort) : defaultSort
    ));

    const filters = filtersControlled ? (Array.isArray(filtersProp) ? filtersProp : EMPTY) : internalFilters;
    const sort = sortControlled ? sortProp : internalSort;

    const setFilters = useCallback((next) => {
        const list = (Array.isArray(next) ? next : []).filter(isActiveFilter);
        if (!filtersControlled) setInternalFilters(list);
        onFiltersChange?.(list);
    }, [filtersControlled, onFiltersChange]);

    // Replace the filters of one column, keep the others.
    const setColumnFilters = useCallback((key, columnFilters) => {
        const others = filters.filter((filter) => filter.key !== key);
        setFilters([...others, ...(Array.isArray(columnFilters) ? columnFilters : [])]);
    }, [filters, setFilters]);

    const clearFilters = useCallback(() => setFilters([]), [setFilters]);

    const setSort = useCallback((next) => {
        if (!sortControlled) setInternalSort(next ?? null);
        onSortChange?.(next ?? null);
    }, [sortControlled, onSortChange]);

    const activeFilters = useMemo(() => filters.filter(isActiveFilter), [filters]);
    const activeDefaultFilters = useMemo(
        () => (Array.isArray(defaultFilters) ? defaultFilters : EMPTY).filter(isActiveFilter),
        [defaultFilters]
    );
    const isDefaultView = sameFilters(activeFilters, activeDefaultFilters) && sameSort(sort, defaultSort);

    // Back to the filters and sort the screen opens with, saved state dropped.
    const resetView = useCallback(() => {
        setFilters(activeDefaultFilters);
        setSort(defaultSort);
        if (storageKey) clearColumnViewState(storageKey);
    }, [setFilters, setSort, activeDefaultFilters, defaultSort, storageKey]);

    // Save what this hook owns. Controlled values are the caller's to keep.
    const firstSaveRef = useRef(true);
    useEffect(() => {
        if (!storageKey) return;
        if (firstSaveRef.current) {
            firstSaveRef.current = false;
            return;
        }
        const ownFilters = filtersControlled ? EMPTY : internalFilters.filter(isActiveFilter);
        const ownSort = sortControlled ? null : internalSort;
        const ownDefaultFilters = filtersControlled ? EMPTY : activeDefaultFilters;
        const ownDefaultSort = sortControlled ? null : defaultSort;
        if (sameFilters(ownFilters, ownDefaultFilters) && sameSort(ownSort, ownDefaultSort)) {
            clearColumnViewState(storageKey);
            return;
        }
        saveColumnViewState(storageKey, { filters: ownFilters, sort: ownSort });
        // The defaults are compared by content: their identity is left out on
        // purpose, a new literal each render must not trigger a write.
    }, [storageKey, filtersControlled, sortControlled, internalFilters, internalSort]);

    const viewRows = useMemo(() => {
        if (!Array.isArray(rows)) return undefined;
        if (mode === "server") return rows;
        return applyColumnView(rows, columns, {
            filters: activeFilters,
            sort,
            getRowKind,
            summarize,
            locale,
        });
    }, [rows, mode, columns, activeFilters, sort, getRowKind, summarize, locale]);

    return {
        filters,
        activeFilters,
        setFilters,
        setColumnFilters,
        clearFilters,
        sort,
        setSort,
        isDefaultView,
        resetView,
        rows: viewRows,
    };
};
