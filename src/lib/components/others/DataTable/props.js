import PropTypes from "prop-types";

// Default labels are in English (source of truth). Translations live in
// `src/lib/locales/<lang>.js` and consumers override via the `labels` prop.
export const DEFAULT_LABELS = {
    empty: "No data to display",
    searchPlaceholder: "Search...",
    page: "Page",
    of: "of",
    previous: "Previous",
    next: "Next",
    sortAscending: "Sort ascending",
    sortDescending: "Sort descending",
    rowsSelected: (n) => `${n} row(s) selected`,
    filterFor: (column) => `Filter ${column}`,
    filterHintText: "Words, a|b (or), abc* (starts), *abc (ends), =abc (equals), = (empty), != (not empty). Enter applies.",
    filterHintNumber: "10, >10, <=10, !=10, 10..20, >=10 <20, = (empty), != (not empty). Enter applies.",
    filterHintDate: "2026-03-15, 2026-03 (month), 2026 (year), <2026-03-15, >=2026-03-01, 2026-03-01..2026-03-15, = (empty). Enter applies.",
    filterInvalid: "Filter not understood, it is not applied",
    filterPending: "Press Enter to apply this filter",
    filterAll: "All",
    filterYes: "Yes",
    filterNo: "No",
    filterNotApplicable: "N/A",
    filterEmpty: "empty",
    filterNotEmpty: "not empty",
    filterSelected: (n) => `${n} selected`,
    activeFilters: "Active filters",
    removeFilter: (column) => `Remove the filter on ${column}`,
    clearFilters: "Clear filters",
    rowCount: (shown, total) => `${shown} of ${total} rows`,
    rowsFound: (n) => `${n} row(s)`,
    filtersButton: (n) => (n > 0 ? `Filters (${n})` : "Filters"),
    sortBy: "Sort by",
    sortNone: "No sort",
    sortOption: (column, direction) => `${column} (${direction === "desc" ? "descending" : "ascending"})`,
    resetView: "Reset view",
};

const optionShape = PropTypes.shape({
    value: PropTypes.oneOfType([PropTypes.string, PropTypes.number, PropTypes.bool]),
    label: PropTypes.node,
});

const columnShape = PropTypes.shape({
    key: PropTypes.string.isRequired,
    label: PropTypes.node,
    render: PropTypes.func,
    sortable: PropTypes.bool,
    // Name of an entry of `columnFamilies` the column takes its keys from.
    family: PropTypes.string,
    // Column filters (columnFilters module, docs/data-table.md)
    type: PropTypes.oneOf(["text", "code", "date", "datetime", "amount", "percent", "integer", "enum", "boolean", "multi"]),
    filterable: PropTypes.bool,
    filterValue: PropTypes.func,
    sortValue: PropTypes.func,
    options: PropTypes.arrayOf(optionShape),
    precision: PropTypes.number,
    zeroIsEmpty: PropTypes.bool,
    naturalSort: PropTypes.bool,
    filterLabel: PropTypes.string,
    width: PropTypes.string,
    align: PropTypes.oneOf(["left", "center", "right"]),
    headerClassName: PropTypes.string,
    cellClassName: PropTypes.string,
});

const sortByShape = PropTypes.shape({
    key: PropTypes.string.isRequired,
    direction: PropTypes.oneOf(["asc", "desc"]).isRequired,
});

export const propTypes = {
    columns: PropTypes.arrayOf(columnShape).isRequired,
    data: PropTypes.array.isRequired,
    keyField: PropTypes.string,

    // Sorting
    sortable: PropTypes.bool,
    sortBy: sortByShape,
    // Sort the screen opens with when nothing is kept, and "Reset view" goes back to.
    defaultSortBy: sortByShape,
    onSortChange: PropTypes.func,
    // Third click on a sorted header removes the sort (asc -> desc -> none).
    allowUnsort: PropTypes.bool,

    // Pagination
    pageSize: PropTypes.number,
    page: PropTypes.number,
    onPageChange: PropTypes.func,

    // Search
    searchable: PropTypes.bool,
    search: PropTypes.string,
    onSearchChange: PropTypes.func,

    // Column filters
    filterable: PropTypes.bool,
    filters: PropTypes.arrayOf(PropTypes.shape({
        key: PropTypes.string.isRequired,
        op: PropTypes.string.isRequired,
        value: PropTypes.any,
    })),
    defaultFilters: PropTypes.array,
    onFiltersChange: PropTypes.func,
    // "client": DataTable filters and sorts `data`. "server": it only emits
    // filters / sort, `data` is the page the server returned.
    filterMode: PropTypes.oneOf(["client", "server"]),
    // Server total shown in the filter bar in server mode.
    totalCount: PropTypes.number,
    // localStorage key: keeps the filters (and the uncontrolled sort) of the screen.
    storageKey: PropTypes.string,
    // Locale of the number / date parsing and of the text collation.
    locale: PropTypes.string,
    // (row) => "data" | "group" | "subtotal" | "total"
    getRowKind: PropTypes.func,
    // (summaryRow, shownDataRows) => row: recomputes a subtotal / total under a filter.
    summarize: PropTypes.func,
    // { name: partial column }: type, accessors, options... shared by the
    // columns that declare `family: name` (one column per month, per year...).
    columnFamilies: PropTypes.objectOf(PropTypes.object),

    // Selection
    selectable: PropTypes.bool,
    selectedKeys: PropTypes.array,
    onSelectionChange: PropTypes.func,

    // Display
    // "auto": cards on a phone, table on a tablet or desktop, read from the
    // session viewport (ViewportProvider); without a provider, CSS md: switch.
    mode: PropTypes.oneOf(["auto", "table", "cards"]),
    loading: PropTypes.bool,
    empty: PropTypes.node,
    // (row, index): makes rows focusable (tabIndex 0) and opened by Enter
    // and Space as well as by a click.
    onRowClick: PropTypes.func,

    // i18n
    labels: PropTypes.object,

    // Styling slots
    containerProps: PropTypes.object,
    searchProps: PropTypes.object,
    tableProps: PropTypes.object,
    headerProps: PropTypes.object,
    headerCellProps: PropTypes.object,
    // Same props for every row, or (row, index) => props for per-row
    // attributes (data-testid...). Also applied to the cards.
    rowProps: PropTypes.oneOfType([PropTypes.object, PropTypes.func]),
    cellProps: PropTypes.object,
    paginationProps: PropTypes.object,
    cardProps: PropTypes.object,
    selectionBarProps: PropTypes.object,
    filterRowProps: PropTypes.object,
    filterBarProps: PropTypes.object,
    // Filter and sort panel of the cards mode.
    filterPanelProps: PropTypes.object,
};

export const defaultProps = {
    keyField: "id",
    sortable: false,
    allowUnsort: false,
    pageSize: 25,
    searchable: false,
    filterable: false,
    filterMode: "client",
    selectable: false,
    mode: "auto",
    loading: false,
    labels: {},
};
