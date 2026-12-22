import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { orderBy as lodashOrderBy } from "lodash";

import { Button, Input, Spinner } from "lib/components";
import { ViewportContext } from "lib/components/app/ViewportProvider/context";
import { applyFunctionIfNotNil, twMerge } from "lib/utils";
import { applyColumnView, useColumnFilters } from "lib/columnFilters";
import { isFilterableColumn, isTypedColumn, resolveColumnFamilies } from "lib/columnFilters/operators";
import { countDataRows } from "lib/columnFilters/view";

import { DEFAULT_LABELS, defaultProps, propTypes } from "./props";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";
import { ColumnFilterControl } from "./filters";
import { columnName, describeColumnFilters, optionsForColumn } from "./filterHelpers";

const SEARCH_DEBOUNCE_MS = 250;

// Stable empty list: a fresh [] on each render would recompute the sorted rows
// of every table that does not use column filters.
const NO_FILTERS = [];

// Stringify a single cell value for the case-insensitive search filter. We
// intentionally only consider primitive-ish values: render functions returning
// JSX cannot be reliably stringified, so search relies on the raw row value
// for that column key.
const cellToSearchString = (value) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "object") {
        try {
            return JSON.stringify(value);
        } catch {
            return "";
        }
    }
    return String(value);
};

const matchesSearch = (row, columns, term) => {
    const needle = term.toLowerCase();
    for (const col of columns) {
        const haystack = cellToSearchString(row?.[col.key]).toLowerCase();
        if (haystack.includes(needle)) return true;
    }
    return false;
};

// Detect whether a click event originated inside an element marked with
// data-row-action. Used to skip onRowClick on interactive children.
const isRowActionTarget = (event) => {
    const t = event?.target;
    if (!t || typeof t.closest !== "function") return false;
    return Boolean(t.closest("[data-row-action]"));
};

// Keyboard focus ring of a clickable row or card.
const ROW_FOCUS_CLASS = "outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset";

const alignClass = (align) => {
    if (align === "center") return "text-center";
    if (align === "right") return "text-right";
    return "text-left";
};

export const DataTable = (props) => {
    const {
        keyField = "id",

        sortable = false,
        sortBy: sortByProp,
        defaultSortBy = null,
        onSortChange,
        allowUnsort = false,

        pageSize = 25,
        page: pageProp,
        onPageChange,

        searchable = false,
        search: searchProp,
        onSearchChange,

        filterable = false,
        filters: filtersProp,
        defaultFilters,
        onFiltersChange,
        filterMode = "client",
        totalCount,
        storageKey,
        locale,
        getRowKind,
        summarize,
        columnFamilies,

        selectable = false,
        selectedKeys: selectedKeysProp,
        onSelectionChange,

        mode = "auto",
        loading = false,
        empty,
        onRowClick,

        labels: userLabels = {},

        containerProps = {},
        searchProps = {},
        tableProps = {},
        headerProps = {},
        headerCellProps = {},
        rowProps = {},
        cellProps = {},
        paginationProps = {},
        cardProps = {},
        selectionBarProps = {},
        filterRowProps = {},
        filterBarProps = {},
        filterPanelProps = {},
    } = props;

    // Coerce to arrays: React 19 ignores function-component defaultProps, and a
    // consumer / story / Storybook control (mid-edit) may pass a non-array or
    // omit these entirely. Never let `columns.map` / `data.length` throw.
    const rawColumns = Array.isArray(props.columns) ? props.columns : [];
    // Columns built at run time take their type and accessors from their family.
    const columns = useMemo(
        () => resolveColumnFamilies(rawColumns, columnFamilies),
        [rawColumns, columnFamilies]
    );
    const data = Array.isArray(props.data) ? props.data : [];

    const labels = { ...DEFAULT_LABELS, ...useComponentLabels("DataTable", userLabels) };

    // ----- Column filters and sort state (controlled or uncontrolled) -----
    // Kept by useColumnFilters, which also restores and saves them under
    // `storageKey`.
    const sortIsControlled = sortByProp !== undefined;
    const view = useColumnFilters({
        columns,
        filters: filtersProp,
        defaultFilters,
        onFiltersChange,
        sort: sortIsControlled ? sortByProp : undefined,
        defaultSort: defaultSortBy,
        onSortChange,
        storageKey,
    });
    const effectiveSortBy = view.sort;
    const { setSort, setColumnFilters, clearFilters, resetView } = view;
    const activeFilters = filterable ? view.activeFilters : NO_FILTERS;

    const handleHeaderClick = useCallback((col) => {
        if (!col?.sortable) return;
        // In uncontrolled mode the sortable flag at the component level must
        // also be enabled; in controlled mode we always defer to the caller.
        if (!sortIsControlled && !sortable) return;

        const current = effectiveSortBy;
        const currentDirection = current?.direction ?? current?.dir;
        let next;
        if (!current || current.key !== col.key) {
            next = { key: col.key, direction: "asc" };
        } else if (currentDirection !== "desc") {
            next = { key: col.key, direction: "desc" };
        } else {
            // asc -> desc -> none with allowUnsort, else asc -> desc -> asc.
            next = allowUnsort ? null : { key: col.key, direction: "asc" };
        }

        setSort(next);
    }, [effectiveSortBy, sortIsControlled, sortable, setSort, allowUnsort]);

    // ----- Search (controlled or uncontrolled) with debounce -----
    const searchIsControlled = searchProp !== undefined;
    const [internalSearchInput, setInternalSearchInput] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");

    // Live (un-debounced) value shown in the input field. In controlled mode
    // we show the caller value directly; in uncontrolled mode we show our
    // internal buffer.
    const liveSearch = searchIsControlled ? (searchProp ?? "") : internalSearchInput;

    // Debounce - applies to both modes uniformly for the filtering step. In
    // controlled mode the parent has presumably already done its own
    // debouncing too, but the extra layer is harmless and keeps the data
    // path identical.
    const debounceRef = useRef(null);
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            setDebouncedSearch(liveSearch);
        }, SEARCH_DEBOUNCE_MS);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [liveSearch]);

    const handleSearchChange = useCallback((value) => {
        // Smartcommon <Input> forwards the parsed value (string). Plain HTML
        // <input> in test stubs also forwards a string. Coerce to be safe.
        const next = value == null ? "" : String(value);
        if (!searchIsControlled) setInternalSearchInput(next);
        onSearchChange?.(next);
    }, [onSearchChange, searchIsControlled]);

    // ----- Filter -> sort -----
    const filteredData = useMemo(() => {
        if (!searchable || !debouncedSearch.trim()) return data;
        const term = debouncedSearch.trim();
        return data.filter((row) => matchesSearch(row, columns, term));
    }, [data, columns, searchable, debouncedSearch]);

    const sortedData = useMemo(() => {
        // Server mode: `data` is the page the server filtered and sorted.
        if (filterable && filterMode === "server") return filteredData;
        // A stale controlled sortBy on a missing column is ignored.
        const sortCol = effectiveSortBy
            ? columns.find((c) => c.key === effectiveSortBy.key)
            : null;
        const sort = sortCol
            ? { key: sortCol.key, dir: effectiveSortBy.direction ?? effectiveSortBy.dir }
            : null;
        // Typed columns, column filters and group / total rows go through
        // the columnFilters view; anything else keeps the historical sort.
        if (activeFilters.length > 0 || getRowKind || (sortCol && isTypedColumn(sortCol))) {
            return applyColumnView(filteredData, columns, {
                filters: activeFilters,
                sort,
                getRowKind,
                summarize,
                locale,
            });
        }
        if (!sortCol) return filteredData;
        return lodashOrderBy(filteredData, [sort.key], [sort.dir]);
    }, [filteredData, columns, effectiveSortBy, activeFilters, filterable, filterMode, getRowKind, summarize, locale]);

    // ----- Pagination -----
    const paginationEnabled = pageSize > 0;
    const totalPages = paginationEnabled
        ? Math.max(1, Math.ceil(sortedData.length / pageSize))
        : 1;

    const pageIsControlled = pageProp !== undefined;
    const [internalPage, setInternalPage] = useState(0);
    const rawPage = pageIsControlled ? pageProp : internalPage;
    // Clamp page into [0, totalPages-1] - protects against stale controlled
    // values after the dataset shrinks.
    const currentPage = Math.min(Math.max(0, rawPage || 0), totalPages - 1);

    const goToPage = useCallback((next) => {
        const clamped = Math.min(Math.max(0, next), totalPages - 1);
        if (!pageIsControlled) setInternalPage(clamped);
        onPageChange?.(clamped);
    }, [onPageChange, pageIsControlled, totalPages]);

    // A filter that shrinks the dataset below the current page needs no state
    // write-back: `currentPage` above already clamps into [0, totalPages-1] on
    // every render, and goToPage() clamps what it stores. Normalising
    // `internalPage` from an effect only added a second render pass.

    const visibleRows = useMemo(() => {
        if (!paginationEnabled) return sortedData;
        const start = currentPage * pageSize;
        return sortedData.slice(start, start + pageSize);
    }, [sortedData, paginationEnabled, currentPage, pageSize]);

    // ----- Selection (controlled or uncontrolled) -----
    const selectionIsControlled = selectedKeysProp !== undefined;
    const [internalSelected, setInternalSelected] = useState([]);
    const selectedKeys = selectionIsControlled ? selectedKeysProp : internalSelected;
    const selectedSet = useMemo(() => new Set(selectedKeys || []), [selectedKeys]);

    const emitSelection = useCallback((nextKeys) => {
        if (!selectionIsControlled) setInternalSelected(nextKeys);
        onSelectionChange?.(nextKeys);
    }, [onSelectionChange, selectionIsControlled]);

    const toggleRow = useCallback((row) => {
        const id = row?.[keyField];
        if (id == null) return;
        const next = selectedSet.has(id)
            ? selectedKeys.filter((k) => k !== id)
            : [...(selectedKeys || []), id];
        emitSelection(next);
    }, [selectedKeys, selectedSet, keyField, emitSelection]);

    // Toggle header checkbox: affects only the currently visible (filtered +
    // paginated) rows, per spec. If every visible row is already selected,
    // we unselect those; otherwise we add them.
    const visibleIds = useMemo(
        () => visibleRows.map((r) => r?.[keyField]).filter((k) => k != null),
        [visibleRows, keyField]
    );
    const allVisibleSelected = visibleIds.length > 0
        && visibleIds.every((id) => selectedSet.has(id));

    const toggleAllVisible = useCallback(() => {
        if (allVisibleSelected) {
            const remove = new Set(visibleIds);
            emitSelection((selectedKeys || []).filter((k) => !remove.has(k)));
        } else {
            const merged = new Set([...(selectedKeys || []), ...visibleIds]);
            emitSelection(Array.from(merged));
        }
    }, [allVisibleSelected, visibleIds, selectedKeys, emitSelection]);

    // ----- Display mode -----
    // "auto" follows the session viewport (docs/viewport.md): cards on a
    // phone, table on a tablet or a desktop. Without a ViewportProvider it
    // falls back to rendering both and toggling them with Tailwind's md:
    // prefix, the historical behaviour.
    const viewport = useContext(ViewportContext);
    const autoFromViewport = mode === "auto" && viewport?.viewport
        ? (viewport.isMobile ? "cards" : "table")
        : null;
    const effectiveMode = autoFromViewport ?? mode;
    const cssAuto = effectiveMode === "auto";
    const renderTable = effectiveMode === "table" || cssAuto;
    const renderCards = effectiveMode === "cards" || cssAuto;
    const tableVisibilityClass = cssAuto ? "hidden md:table" : "table";
    const cardsVisibilityClass = cssAuto ? "md:hidden" : "";

    // ----- Row click handler -----
    const handleRowClick = useCallback((row, index, event) => {
        if (!onRowClick) return;
        if (isRowActionTarget(event)) return;
        onRowClick(row, index);
    }, [onRowClick]);

    // Enter or Space on a focused clickable row opens it, like a click. Keys
    // pressed on a control inside the row (checkbox, button) are left alone.
    const handleRowKeyDown = useCallback((row, index, event) => {
        if (!onRowClick || event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onRowClick(row, index);
    }, [onRowClick]);

    // Per-row attributes: `rowProps` is either the same object for every row
    // (styling slot) or a function (row, index) => object (data-testid...).
    const resolveRowProps = (row, index) => {
        const resolved = typeof rowProps === "function" ? rowProps(row, index) : rowProps;
        return resolved || {};
    };

    // Event handlers and focusability shared by table rows and cards.
    const rowInteractionProps = (row, index, extra) => ({
        onClick: (e) => {
            applyFunctionIfNotNil(extra.onClick, e);
            handleRowClick(row, index, e);
        },
        onKeyDown: (e) => {
            applyFunctionIfNotNil(extra.onKeyDown, e);
            handleRowKeyDown(row, index, e);
        },
        ...(onRowClick ? { tabIndex: extra.tabIndex ?? 0 } : {}),
    });

    // ----- Column filters UI -----
    const filterColumns = useMemo(
        () => (filterable ? columns.filter(isFilterableColumn) : []),
        [filterable, columns]
    );
    // The filter row sits under the table header; cards get a filter panel.
    const showFilterRow = filterable && renderTable && filterColumns.length > 0;
    const sortColumns = useMemo(
        () => columns.filter((col) => col.sortable && (sortIsControlled || sortable)),
        [columns, sortIsControlled, sortable]
    );
    const showFilterPanel = filterable && renderCards
        && (filterColumns.length > 0 || sortColumns.length > 0);
    const [panelOpen, setPanelOpen] = useState(false);
    const panelId = useId();
    const filterOptions = useMemo(() => {
        const result = new Map();
        for (const col of filterColumns) {
            if (col.type === "enum" || col.type === "multi") result.set(col.key, optionsForColumn(col, data));
        }
        return result;
    }, [filterColumns, data]);

    // Move the focus between a column header and its filter control, inside
    // this table only (several DataTables may share a page).
    const focusInTable = (fromElement, selector) => {
        const root = fromElement?.closest?.("[data-component=\"DataTable\"]");
        const target = root?.querySelector(selector);
        if (target) target.focus();
    };

    // A new filter shows its first page of results.
    const applyFilters = (key, next) => {
        setColumnFilters(key, next);
        goToPage(0);
    };
    const resetFilters = () => {
        clearFilters();
        goToPage(0);
    };
    const resetAll = () => {
        resetView();
        goToPage(0);
    };
    // "Reset view" undoes what was kept for this screen: shown when there is
    // something kept, i.e. a storageKey and a view away from its defaults.
    const showReset = filterable && Boolean(storageKey) && !view.isDefaultView;

    const handleHeaderKeyDown = (col, event) => {
        if (!filterable || !isFilterableColumn(col)) return;
        if (event.key === "ArrowDown") {
            event.preventDefault();
            focusInTable(event.currentTarget, `[data-filter-control="${col.key}"]`);
        } else if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            applyFilters(col.key, []);
        }
    };

    // `onLeave`: where Escape / ArrowUp in the control sends the focus.
    const renderFilterControl = (col, onLeave) => (
        <ColumnFilterControl
            column={col}
            filters={activeFilters}
            onApply={(next) => applyFilters(col.key, next)}
            onLeave={onLeave}
            options={filterOptions.get(col.key)}
            locale={locale}
            labels={labels}
        />
    );
    const leaveToHeader = (col) => () => focusInTable(
        document.activeElement,
        `[data-sort-key="${col.key}"]`
    );
    const leaveToPanelButton = () => focusInTable(document.activeElement, "[data-filter-panel-toggle]");

    const sortSelectValue = effectiveSortBy && sortColumns.some((col) => col.key === effectiveSortBy.key)
        ? `${effectiveSortBy.key}:${(effectiveSortBy.direction ?? effectiveSortBy.dir) === "desc" ? "desc" : "asc"}`
        : "";
    const handleSortSelect = (event) => {
        const { value } = event.target;
        if (!value) {
            setSort(null);
            return;
        }
        const split = value.lastIndexOf(":");
        setSort({ key: value.slice(0, split), direction: value.slice(split + 1) });
    };

    const columnsByKey = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns]);
    const filteredKeys = Array.from(new Set(activeFilters.map((f) => f.key)))
        .filter((key) => columnsByKey.has(key));
    const label = (key, ...args) => (typeof labels[key] === "function" ? labels[key](...args) : labels[key]);
    let rowCountText = null;
    if (filterable && filterMode === "server") {
        rowCountText = label("rowsFound", totalCount ?? data.length);
    } else if (filterable && activeFilters.length > 0) {
        rowCountText = label("rowCount", countDataRows(sortedData, getRowKind), countDataRows(data, getRowKind));
    }

    // ----- Empty state -----
    const isEmpty = !loading && visibleRows.length === 0;
    const emptyContent = empty !== undefined ? empty : labels.empty;

    // ----- Render helpers -----
    const renderHeaderSortIndicator = (col) => {
        if (!col.sortable) return null;
        const active = effectiveSortBy && effectiveSortBy.key === col.key;
        if (!active) return <span aria-hidden className="ml-1 text-soft-text">^v</span>;
        return (
            <span
                aria-label={effectiveSortBy.direction === "asc"
                    ? labels.sortAscending : labels.sortDescending}
                className="ml-1 text-strong-text"
            >
                {effectiveSortBy.direction === "asc" ? "^" : "v"}
            </span>
        );
    };

    // Table-mode rows
    const tableRows = visibleRows.map((row, index) => {
        const id = row?.[keyField];
        const reactKey = id != null ? id : `__idx_${index}`;
        const isSelected = id != null && selectedSet.has(id);
        const extraRowProps = resolveRowProps(row, index);

        return (
            <tr
                key={reactKey}
                {...extraRowProps}
                {...rowInteractionProps(row, index, extraRowProps)}
                className={twMerge(
                    "border-b border-border",
                    onRowClick ? `cursor-pointer hover:bg-medium-bg ${ROW_FOCUS_CLASS}` : "",
                    isSelected ? "bg-primary/10" : "",
                    extraRowProps.className
                )}
            >
                {selectable && (
                    <td
                        data-row-action
                        className="px-3 py-2 w-8"
                    >
                        <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRow(row)}
                            aria-label={`select-row-${reactKey}`}
                        />
                    </td>
                )}
                {columns.map((col) => {
                    const value = row?.[col.key];
                    const content = col.render
                        ? col.render(row, { index, column: col })
                        : value;
                    return (
                        <td
                            key={col.key}
                            {...cellProps}
                            className={twMerge(
                                "px-3 py-2 text-sm text-strong-text",
                                alignClass(col.align),
                                col.cellClassName,
                                cellProps.className
                            )}
                        >
                            {content}
                        </td>
                    );
                })}
            </tr>
        );
    });

    // Cards-mode rows
    const cardRows = visibleRows.map((row, index) => {
        const id = row?.[keyField];
        const reactKey = id != null ? id : `__idx_${index}`;
        const isSelected = id != null && selectedSet.has(id);
        const ownRowProps = resolveRowProps(row, index);
        const extraRowProps = { ...ownRowProps, ...cardProps };

        return (
            <div
                key={reactKey}
                {...extraRowProps}
                {...rowInteractionProps(row, index, extraRowProps)}
                className={twMerge(
                    "rounded-lg border border-border p-3 bg-medium-bg",
                    "flex flex-col gap-1",
                    onRowClick ? `cursor-pointer hover:brightness-soft ${ROW_FOCUS_CLASS}` : "",
                    isSelected ? "ring-1 ring-primary" : "",
                    ownRowProps.className,
                    cardProps.className
                )}
            >
                {selectable && (
                    <label
                        data-row-action
                        className="flex items-center gap-2 text-sm text-strong-text"
                    >
                        <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRow(row)}
                            aria-label={`select-row-${reactKey}`}
                        />
                    </label>
                )}
                {columns.map((col) => {
                    const value = row?.[col.key];
                    const content = col.render
                        ? col.render(row, { index, column: col })
                        : value;
                    // Per spec: skip columns whose rendered content is
                    // null/undefined to keep cards compact.
                    if (content === null || content === undefined) return null;
                    return (
                        <div
                            key={col.key}
                            {...cellProps}
                            className={twMerge(
                                "flex justify-between gap-3 text-sm",
                                col.cellClassName,
                                cellProps.className
                            )}
                        >
                            <span className="text-medium-text">
                                {col.label}
                            </span>
                            <span
                                className={twMerge(
                                    "font-medium text-strong-text",
                                    alignClass(col.align)
                                )}
                            >
                                {content}
                            </span>
                        </div>
                    );
                })}
            </div>
        );
    });

    const selectionCount = selectedKeys ? selectedKeys.length : 0;

    return (
        <div
            data-component="DataTable"
            {...containerProps}
            className={twMerge(
                "w-full flex flex-col gap-3",
                containerProps.className
            )}
        >
            {searchable && (
                <Input
                    type="search"
                    name="datatable-search"
                    value={liveSearch}
                    onChange={handleSearchChange}
                    placeholder={labels.searchPlaceholder}
                    {...searchProps}
                />
            )}

            {(rowCountText !== null || showReset) && (
                <div
                    data-filter-bar
                    {...filterBarProps}
                    className={twMerge(
                        "flex flex-wrap items-center gap-2 text-sm text-medium-text",
                        filterBarProps.className
                    )}
                >
                    {filteredKeys.length > 0 && (
                        <ul aria-label={labels.activeFilters} className="flex flex-wrap items-center gap-2">
                            {filteredKeys.map((key) => {
                                const col = columnsByKey.get(key);
                                const name = columnName(col);
                                return (
                                    <li
                                        key={key}
                                        className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-3 pr-1 text-primary"
                                    >
                                        <span>
                                            {name}: {describeColumnFilters(col, activeFilters, {
                                                locale,
                                                labels,
                                                options: filterOptions.get(key),
                                            })}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => applyFilters(key, [])}
                                            aria-label={label("removeFilter", name)}
                                            className="rounded-full px-1.5 leading-none hover:bg-primary/20 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            x
                                        </button>
                                    </li>
                                );
                            })}
                            <li>
                                <button
                                    type="button"
                                    onClick={resetFilters}
                                    className="rounded px-2 py-0.5 underline outline-none hover:text-strong-text focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    {labels.clearFilters}
                                </button>
                            </li>
                        </ul>
                    )}
                    {showReset && (
                        <button
                            type="button"
                            onClick={resetAll}
                            className="rounded px-2 py-0.5 underline outline-none hover:text-strong-text focus-visible:ring-2 focus-visible:ring-primary"
                        >
                            {labels.resetView}
                        </button>
                    )}
                    <span role="status" className="ml-auto">{rowCountText}</span>
                </div>
            )}

            {selectable && selectionCount > 0 && (
                <div
                    role="status"
                    {...selectionBarProps}
                    className={twMerge(
                        "px-3 py-2 rounded-md bg-primary/10 text-sm text-primary",
                        selectionBarProps.className
                    )}
                >
                    {typeof labels.rowsSelected === "function"
                        ? labels.rowsSelected(selectionCount)
                        : labels.rowsSelected}
                </div>
            )}

            {/* Table mode */}
            {renderTable && (
                <div className={cssAuto ? "hidden md:block" : "block"}>
                    <table
                        {...tableProps}
                        className={twMerge(
                            "w-full border-collapse",
                            tableVisibilityClass,
                            tableProps.className
                        )}
                    >
                        <thead
                            {...headerProps}
                            className={twMerge(
                                "bg-medium-bg",
                                headerProps.className
                            )}
                        >
                            <tr>
                                {selectable && (
                                    <th
                                        data-row-action
                                        className="px-3 py-2 w-8 text-left"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={allVisibleSelected}
                                            onChange={toggleAllVisible}
                                            aria-label="select-all-visible"
                                        />
                                    </th>
                                )}
                                {columns.map((col) => {
                                    const clickable = col.sortable
                                        && (sortIsControlled || sortable);
                                    const sortedHere = effectiveSortBy && effectiveSortBy.key === col.key;
                                    const direction = effectiveSortBy?.direction ?? effectiveSortBy?.dir;
                                    let ariaSort;
                                    if (clickable) {
                                        ariaSort = "none";
                                        if (sortedHere) ariaSort = direction === "desc" ? "descending" : "ascending";
                                    }
                                    return (
                                        <th
                                            key={col.key}
                                            {...headerCellProps}
                                            aria-sort={ariaSort}
                                            style={{
                                                ...(headerCellProps.style || {}),
                                                ...(col.width ? { width: col.width } : {}),
                                            }}
                                            className={twMerge(
                                                "px-3 py-2 text-sm font-semibold text-strong-text",
                                                alignClass(col.align),
                                                clickable ? "select-none" : "",
                                                col.headerClassName,
                                                headerCellProps.className
                                            )}
                                        >
                                            {clickable ? (
                                                <button
                                                    type="button"
                                                    data-sort-key={col.key}
                                                    onClick={() => handleHeaderClick(col)}
                                                    onKeyDown={(event) => handleHeaderKeyDown(col, event)}
                                                    className="inline-flex cursor-pointer items-center rounded font-semibold outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                >
                                                    {col.label}
                                                    {renderHeaderSortIndicator(col)}
                                                </button>
                                            ) : (
                                                <>
                                                    {col.label}
                                                    {renderHeaderSortIndicator(col)}
                                                </>
                                            )}
                                        </th>
                                    );
                                })}
                            </tr>
                            {showFilterRow && (
                                <tr
                                    data-filter-row
                                    {...filterRowProps}
                                    className={twMerge("bg-medium-bg", filterRowProps.className)}
                                >
                                    {selectable && <td className="px-3 pb-2 w-8" />}
                                    {columns.map((col) => (
                                        <td key={col.key} className="px-3 pb-2 align-top">
                                            {renderFilterControl(col, leaveToHeader(col))}
                                        </td>
                                    ))}
                                </tr>
                            )}
                        </thead>
                        <tbody>
                            {loading && (
                                <tr>
                                    <td
                                        colSpan={columns.length + (selectable ? 1 : 0)}
                                        className="py-8"
                                    >
                                        <div className="flex justify-center">
                                            <Spinner size={6} />
                                        </div>
                                    </td>
                                </tr>
                            )}
                            {!loading && isEmpty && (
                                <tr>
                                    <td
                                        colSpan={columns.length + (selectable ? 1 : 0)}
                                        className="py-8 text-center text-sm text-medium-text"
                                    >
                                        {emptyContent}
                                    </td>
                                </tr>
                            )}
                            {!loading && !isEmpty && tableRows}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Cards mode */}
            {renderCards && (
                <div
                    className={twMerge(
                        "flex flex-col gap-2",
                        cardsVisibilityClass
                    )}
                >
                    {showFilterPanel && (
                        <div
                            data-filter-panel
                            {...filterPanelProps}
                            className={twMerge("flex flex-col gap-2", filterPanelProps.className)}
                        >
                            <button
                                type="button"
                                data-filter-panel-toggle
                                aria-expanded={panelOpen}
                                aria-controls={panelOpen ? panelId : undefined}
                                onClick={() => setPanelOpen((value) => !value)}
                                className="self-start rounded border border-border bg-soft-bg px-3 py-1 text-sm text-strong-text outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                                {label("filtersButton", filteredKeys.length)}
                            </button>
                            {panelOpen && (
                                <div
                                    id={panelId}
                                    className="flex flex-col gap-2 rounded-lg border border-border bg-medium-bg p-3"
                                >
                                    {sortColumns.length > 0 && (
                                        <label className="flex flex-col gap-1 text-sm text-medium-text">
                                            {labels.sortBy}
                                            <select
                                                value={sortSelectValue}
                                                onChange={handleSortSelect}
                                                onKeyDown={(event) => {
                                                    if (event.key === "Escape") leaveToPanelButton();
                                                }}
                                                className="w-full rounded border border-border bg-soft-bg px-2 py-1 text-sm text-strong-text outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            >
                                                <option value="">{labels.sortNone}</option>
                                                {sortColumns.flatMap((col) => ["asc", "desc"].map((direction) => (
                                                    <option key={`${col.key}:${direction}`} value={`${col.key}:${direction}`}>
                                                        {label("sortOption", columnName(col), direction)}
                                                    </option>
                                                )))}
                                            </select>
                                        </label>
                                    )}
                                    {filterColumns.map((col) => (
                                        <div key={col.key} className="flex flex-col gap-1 text-sm text-medium-text">
                                            <span aria-hidden>{columnName(col)}</span>
                                            {renderFilterControl(col, leaveToPanelButton)}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    {loading && (
                        <div className="py-8 flex justify-center">
                            <Spinner size={6} />
                        </div>
                    )}
                    {!loading && isEmpty && (
                        <div className="py-8 text-center text-sm text-medium-text">
                            {emptyContent}
                        </div>
                    )}
                    {!loading && !isEmpty && cardRows}
                </div>
            )}

            {/* Pagination - hidden if the filtered set fits in one page. */}
            {paginationEnabled && totalPages > 1 && !loading && (
                <div
                    {...paginationProps}
                    className={twMerge(
                        "flex items-center justify-between gap-2 pt-2",
                        paginationProps.className
                    )}
                >
                    <Button
                        label={labels.previous}
                        disabled={currentPage <= 0}
                        onClick={() => goToPage(currentPage - 1)}
                    />
                    <span className="text-sm text-medium-text">
                        {labels.page} {currentPage + 1} {labels.of} {totalPages}
                    </span>
                    <Button
                        label={labels.next}
                        disabled={currentPage >= totalPages - 1}
                        onClick={() => goToPage(currentPage + 1)}
                    />
                </div>
            )}
        </div>
    );
};

DataTable.propTypes = propTypes;
DataTable.defaultProps = defaultProps;

// Public under a specific name, like PRINT_DEFAULT_LABELS: a bare
// DEFAULT_LABELS at the package top level would not say whose labels they are.
export { DEFAULT_LABELS as DATATABLE_DEFAULT_LABELS } from "./props";

// Filter control of one column, for grids that draw their own header.
export { ColumnFilterControl } from "./filters";
