import { setDefaultStory } from "../../../../../storybook";

import { DataTable } from "../";

import { ServerList } from "./ServerList";

import {
    balanceColumns,
    balanceRowKind,
    balanceRows,
    invoiceColumns,
    invoices,
    monthColumns,
    monthFamilies,
    monthRows,
    summarizeBalance,
} from "./sampleData";

// Invoices filtered in the browser: type "0" + Enter under VAT, "<100" under
// the amount, "03/2026" under the date, or tick statuses. The view is kept
// in localStorage: "Reset view" goes back to the date sort it opens with.
export const ColumnFilters = {
    ...setDefaultStory({
        args: {
            id: "datatable-column-filters",
            columns: invoiceColumns,
            data: invoices,
            mode: "table",
            sortable: true,
            allowUnsort: true,
            defaultSortBy: { key: "date", direction: "desc" },
            storageKey: "storybook.datatable.invoices",
            filterable: true,
            pageSize: 0,
            locale: "fr-FR",
        },
        code: `
      import { DataTable, locales } from "@cap-rel/smartcommon";

      const columns = [
          { key: "ref", label: "Réf.", type: "code", sortable: true },
          { key: "thirdparty", label: "Client", type: "text", sortable: true },
          { key: "date", label: "Date", type: "date", sortable: true, render: (row) => <DateFormat value={row.date} /> },
          { key: "total_ht", label: "Montant HT", type: "amount", sortable: true, align: "right" },
          { key: "vat_rate", label: "TVA", type: "percent", align: "right" },
          { key: "status", label: "Statut", type: "enum", options: statuses, render: (row) => statusLabel(row.status) },
          { key: "sent", label: "Envoyée", type: "boolean" },
      ];

      <DataTable
          columns={columns}
          data={invoices}
          sortable
          allowUnsort
          defaultSortBy={{ key: "date", direction: "desc" }}
          filterable
          storageKey="monmodule.invoices"
          locale="fr-FR"
          labels={locales.fr.DataTable}
      />
    `,
    }),
    render: (args) => (
        <div className="w-full max-w-5xl">
            <DataTable {...args} />
        </div>
    ),
};

// Server mode: DataTable only emits the state, the screen sends it to the
// API (shown under the table) and passes the page and the total back.
export const ServerFilters = {
    ...setDefaultStory({
        args: {
            id: "datatable-server-filters",
            columns: invoiceColumns,
            mode: "table",
            sortable: true,
            filterable: true,
            filterMode: "server",
            pageSize: 0,
            locale: "fr-FR",
        },
        code: `
      import { DataTable, columnFiltersToQueryParams } from "@cap-rel/smartcommon";

      const [filters, setFilters] = useState([]);
      const [sortBy, setSortBy] = useState(null);

      useEffect(() => {
          const searchParams = columnFiltersToQueryParams({ filters, sort: sortBy });
          api.private.get("invoices", { searchParams }).then(setPage);
      }, [filters, sortBy]);

      <DataTable
          columns={columns}
          data={page.items}
          totalCount={page.total}
          filterable
          filterMode="server"
          filters={filters}
          onFiltersChange={setFilters}
          sortBy={sortBy}
          onSortChange={setSortBy}
      />
    `,
    }),
    render: (args) => <ServerList {...args} />,
};

// A trial balance: filtering or sorting keeps the class headers, drops a
// class left empty and recomputes the subtotals and the grand total.
export const GroupsAndTotals = {
    ...setDefaultStory({
        args: {
            id: "datatable-groups-totals",
            columns: balanceColumns,
            data: balanceRows,
            mode: "table",
            sortable: true,
            filterable: true,
            pageSize: 0,
            locale: "fr-FR",
            getRowKind: balanceRowKind,
            summarize: summarizeBalance,
            rowProps: (row) => (row.kind ? { className: "bg-medium-bg font-semibold" } : {}),
        },
        code: `
      <DataTable
          columns={columns}
          data={rows}
          sortable
          filterable
          getRowKind={(row) => row.kind ?? "data"}
          summarize={(row, shownRows) => ({
              ...row,
              balance: shownRows.reduce((sum, r) => sum + r.balance, 0),
          })}
      />
    `,
    }),
    render: (args) => (
        <div className="w-full max-w-3xl">
            <DataTable {...args} />
        </div>
    ),
};

// Phone layout: the "Filters" button unfolds the sort choice and one filter
// box per column above the cards.
export const CardFilters = {
    ...setDefaultStory({
        args: {
            id: "datatable-card-filters",
            columns: invoiceColumns,
            data: invoices,
            mode: "cards",
            sortable: true,
            filterable: true,
            pageSize: 0,
            locale: "fr-FR",
        },
        code: `
      <DataTable
          columns={columns}
          data={invoices}
          mode="cards"
          sortable
          filterable
          locale="fr-FR"
      />
    `,
    }),
    render: (args) => (
        <div className="w-full max-w-sm">
            <DataTable {...args} />
        </div>
    ),
};

// One column per month, declared once as a family: type ">1000" + Enter
// under a month, or sort it.
export const MonthlyColumns = {
    ...setDefaultStory({
        args: {
            id: "datatable-monthly-columns",
            columns: monthColumns,
            columnFamilies: monthFamilies,
            data: monthRows,
            mode: "table",
            sortable: true,
            filterable: true,
            pageSize: 0,
            locale: "fr-FR",
        },
        code: `
      const columnFamilies = {
          month: {
              type: "amount",
              align: "right",
              sortable: true,
              filterValue: (row, column) => row.months[column.month],
              render: (row, { column }) => formatAmount(row.months[column.month]),
          },
      };
      const columns = [
          { key: "account", label: "Compte", type: "code", sortable: true },
          { key: "label", label: "Libellé", type: "text" },
          ...months.map((month) => ({ key: \`m_\${month}\`, month, label: monthName(month), family: "month" })),
      ];

      <DataTable columns={columns} columnFamilies={columnFamilies} data={rows} sortable filterable />
    `,
    }),
    render: (args) => (
        <div className="w-full max-w-4xl">
            <DataTable {...args} />
        </div>
    ),
};
