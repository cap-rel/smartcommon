import { useMemo, useState } from "react";

import { applyColumnFilters, columnFiltersToQueryParams, sortColumnRows } from "../../../../columnFilters";

import { DataTable } from "../";

import { invoiceColumns, invoices } from "./sampleData";

// Stands for the API of a server-side list: filters and sorts what the
// query string asks for, and returns one page with the total.
const fakeServer = (state, columns) => {
    const filtered = applyColumnFilters(invoices, columns, state.filters);
    const sorted = state.sort ? sortColumnRows(filtered, columns, state.sort) : filtered;
    return { items: sorted.slice(0, 5), total: sorted.length };
};

export const ServerList = (args) => {
    const [filters, setFilters] = useState([]);
    const [sortBy, setSortBy] = useState(null);
    const page = useMemo(() => fakeServer({ filters, sort: sortBy }, invoiceColumns), [filters, sortBy]);
    const query = new URLSearchParams(columnFiltersToQueryParams({ filters, sort: sortBy })).toString();

    return (
        <div className="flex w-full max-w-5xl flex-col gap-3">
            <DataTable
                {...args}
                data={page.items}
                totalCount={page.total}
                filters={filters}
                onFiltersChange={setFilters}
                sortBy={sortBy}
                onSortChange={setSortBy}
            />
            <code className="break-all text-xs text-medium-text">GET invoices?{decodeURIComponent(query)}</code>
        </div>
    );
};
