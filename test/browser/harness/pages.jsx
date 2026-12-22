// Lists driven by the browser tests: ClientList filters invoices in the
// page, ServerList asks /api/invoices (test/browser/listServer.js).
import { useEffect, useState } from "react";

import "lib/assets/styles/export.css";
import { DataTable } from "lib/components/others/DataTable";
import { columnFiltersToQueryParams } from "lib/columnFilters";
import { fr } from "lib/locales";

import { invoiceColumns, invoices } from "lib/components/others/DataTable/stories/sampleData";

const common = {
    columns: invoiceColumns,
    mode: "table",
    sortable: true,
    allowUnsort: true,
    filterable: true,
    pageSize: 0,
    locale: "fr-FR",
    labels: fr.DataTable,
    rowProps: (row) => ({ "data-ref": row.ref }),
};

export const ClientList = () => (
    <DataTable {...common} data={invoices} storageKey="browser-test.invoices" />
);

export const ServerList = () => {
    const [filters, setFilters] = useState([]);
    const [sortBy, setSortBy] = useState(null);
    const [page, setPage] = useState({ items: [], total: 0 });
    const [error, setError] = useState(null);

    useEffect(() => {
        const query = new URLSearchParams(columnFiltersToQueryParams({ filters, sort: sortBy }));
        let cancelled = false;
        fetch(`/api/invoices?${query}`)
            .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
            .then((body) => {
                if (!cancelled) setPage(body);
            })
            .catch((failure) => {
                if (!cancelled) setError(String(failure));
            });
        return () => {
            cancelled = true;
        };
    }, [filters, sortBy]);

    return (
        <>
            <DataTable
                {...common}
                data={page.items}
                totalCount={page.total}
                filterMode="server"
                filters={filters}
                onFiltersChange={setFilters}
                sortBy={sortBy}
                onSortChange={setSortBy}
            />
            {error && <p role="alert">{error}</p>}
        </>
    );
};
