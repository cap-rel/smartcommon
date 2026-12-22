// Sample invoices of the column filter stories. Dates are days at midnight
// UTC in seconds, the way a Dolibarr API sends them.

const day = (iso) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 1000;

export const invoiceStatuses = [
    { value: 0, label: "Draft" },
    { value: 1, label: "Validated" },
    { value: 2, label: "Paid" },
    { value: 3, label: "Abandoned" },
];

const statusLabel = (value) => invoiceStatuses.find((status) => status.value === value)?.label ?? "";

const formatDay = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 10);

const formatAmount = (value) => Number(value).toFixed(2);

export const invoiceColumns = [
    { key: "ref", label: "Ref", type: "code", sortable: true, width: "130px" },
    { key: "thirdparty", label: "Customer", type: "text", sortable: true },
    { key: "date", label: "Date", type: "date", sortable: true, width: "130px", render: (row) => formatDay(row.date) },
    { key: "total_ht", label: "Amount excl. tax", type: "amount", sortable: true, align: "right", width: "140px", render: (row) => formatAmount(row.total_ht) },
    { key: "vat_rate", label: "VAT", type: "percent", sortable: true, align: "right", width: "90px", render: (row) => `${row.vat_rate} %` },
    { key: "status", label: "Status", type: "enum", sortable: true, options: invoiceStatuses, width: "150px", render: (row) => statusLabel(row.status) },
    { key: "sent", label: "Sent", type: "boolean", width: "110px", render: (row) => (row.sent ? "yes" : "no") },
];

export const invoices = [
    { id: 1, ref: "FA2603-0001", thirdparty: "Élise Martin SARL", date: day("2026-03-02"), total_ht: "1250.00", vat_rate: 20, status: 2, sent: 1 },
    { id: 2, ref: "FA2603-0002", thirdparty: "Boulangerie Durand", date: day("2026-03-05"), total_ht: "48.50", vat_rate: 5.5, status: 1, sent: 1 },
    { id: 3, ref: "FA2603-0003", thirdparty: "Association Les Amis", date: day("2026-03-09"), total_ht: "300.00", vat_rate: 0, status: 1, sent: 0 },
    { id: 4, ref: "FA2603-0004", thirdparty: "Garage Lefèvre", date: day("2026-03-15"), total_ht: "2780.40", vat_rate: 20, status: 0, sent: null },
    { id: 5, ref: "FA2603-0010", thirdparty: "Élise Martin SARL", date: day("2026-03-20"), total_ht: "16.60", vat_rate: 10, status: 2, sent: 1 },
    { id: 6, ref: "AV2603-0001", thirdparty: "Boulangerie Durand", date: day("2026-03-21"), total_ht: "-48.50", vat_rate: 5.5, status: 1, sent: 1 },
    { id: 7, ref: "FA2604-0001", thirdparty: "Café du Port", date: day("2026-04-01"), total_ht: "999.99", vat_rate: 20, status: 3, sent: 0 },
    { id: 8, ref: "FA2604-0002", thirdparty: "Association Les Amis", date: day("2026-04-03"), total_ht: "0.00", vat_rate: 0, status: 2, sent: 1 },
    { id: 9, ref: "FA2604-0003", thirdparty: "Pharmacie Centrale", date: day("2026-04-10"), total_ht: "5400.00", vat_rate: 20, status: 1, sent: 1 },
    { id: 10, ref: "FA2604-0004", thirdparty: "Café du Port", date: day("2026-04-12"), total_ht: "75.00", vat_rate: 10, status: 0, sent: null },
];

export const balanceColumns = [
    { key: "account", label: "Account", type: "code", sortable: true, width: "120px" },
    { key: "label", label: "Label", type: "text", sortable: true },
    { key: "balance", label: "Balance", type: "amount", sortable: true, align: "right", width: "140px", render: (row) => formatAmount(row.balance) },
];

// A trial balance with class headers, class subtotals and a grand total.
export const balanceRows = [
    { id: "class-6", kind: "group", account: "Class 6", label: "Expenses" },
    { id: 601, account: "601000", label: "Purchases of goods", balance: 12450.3 },
    { id: 606, account: "606100", label: "Energy", balance: 1830.75 },
    { id: 625, account: "625100", label: "Travel", balance: 412.0 },
    { id: "subtotal-6", kind: "subtotal", account: "", label: "Total class 6", balance: 14693.05 },
    { id: "class-7", kind: "group", account: "Class 7", label: "Income" },
    { id: 706, account: "706000", label: "Services sold", balance: 30120.0 },
    { id: 707, account: "707000", label: "Goods sold", balance: 8700.5 },
    { id: "subtotal-7", kind: "subtotal", account: "", label: "Total class 7", balance: 38820.5 },
    { id: "total", kind: "total", account: "", label: "Grand total", balance: 53513.55 },
];

export const balanceRowKind = (row) => row.kind ?? "data";

export const summarizeBalance = (row, shownRows) => ({
    ...row,
    balance: Math.round(shownRows.reduce((sum, item) => sum + item.balance, 0) * 100) / 100,
});

// One column per month, built at run time: the "month" family says how to
// read, filter and show them.
export const monthKeys = ["01", "02", "03"];
const monthNames = { "01": "Janvier", "02": "Février", "03": "Mars" };

export const monthFamilies = {
    month: {
        type: "amount",
        align: "right",
        sortable: true,
        filterValue: (row, column) => row.months[column.month],
        render: (row, { column }) => (row.months[column.month] == null ? "" : formatAmount(row.months[column.month])),
    },
};

export const monthColumns = [
    { key: "account", label: "Compte", type: "code", sortable: true },
    { key: "label", label: "Libellé", type: "text" },
    ...monthKeys.map((month) => ({ key: `m_${month}`, month, label: monthNames[month], family: "month" })),
];

export const monthRows = [
    { id: 1, account: "401000", label: "Fournisseurs", months: { "01": -1250.4, "02": 0, "03": -310 } },
    { id: 2, account: "411000", label: "Clients", months: { "01": 4200, "02": 3150.75, "03": null } },
    { id: 3, account: "512000", label: "Banque", months: { "01": 980.1, "02": 1200, "03": 455.5 } },
    { id: 4, account: "606100", label: "Fournitures", months: { "01": 45.9, "02": 0, "03": 120 } },
    { id: 5, account: "706000", label: "Prestations", months: { "01": -5400, "02": -2980, "03": -3100 } },
];
