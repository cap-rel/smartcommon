import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

// Same stubs as index.test.jsx: the lib/components barrel cycle can shadow
// the form primitives under Vitest.
vi.mock("lib/components", async () => {
    const real = await vi.importActual("lib/components");
    return {
        ...real,
        Input: ({ name, type = "text", value, onChange, placeholder }) => (
            <input name={name} type={type} value={value ?? ""} onChange={(e) => onChange?.(e.target.value)} placeholder={placeholder} />
        ),
        Button: ({ label, disabled, onClick, children }) => (
            <button type="button" disabled={disabled} onClick={onClick}>{label || children}</button>
        ),
        Spinner: () => <div data-testid="spinner" />,
    };
});

import { DataTable } from "./index";
import { DEFAULT_LABELS } from "./props";

const columns = [
    { key: "ref", label: "Ref", type: "code", sortable: true },
    { key: "vat", label: "VAT", type: "percent", align: "right" },
    { key: "amount", label: "Amount", type: "amount", sortable: true },
    {
        key: "status",
        label: "Status",
        type: "enum",
        options: [
            { value: "open", label: "Open" },
            { value: "validated", label: "Validated" },
            { value: "exported", label: "Exported" },
        ],
        render: (row) => ({ open: "Open", validated: "Validated", exported: "Exported" })[row.status],
    },
    { key: "paid", label: "Paid", type: "boolean", render: (row) => (row.paid ? "yes" : "no") },
    { key: "actions", label: "", filterable: false, render: () => null },
];

const data = [
    { id: 1, ref: "FA001", vat: 0, amount: "1500.00", status: "open", paid: 1 },
    { id: 2, ref: "FA002", vat: 20, amount: "49.90", status: "validated", paid: 0 },
    { id: 3, ref: "AV001", vat: 5.5, amount: "200", status: "exported", paid: 1 },
    { id: 4, ref: "FA010", vat: 20, amount: "-12", status: "open", paid: null },
];

const refs = (container) => Array.from(container.querySelectorAll("tbody tr"))
    .map((tr) => tr.querySelectorAll("td")[0]?.textContent);

const filterBox = (name) => screen.getByLabelText(DEFAULT_LABELS.filterFor(name));

const typeAndApply = (name, text) => {
    const box = filterBox(name);
    fireEvent.change(box, { target: { value: text } });
    fireEvent.keyDown(box, { key: "Enter" });
    return box;
};

const renderTable = (props = {}) => render(
    <DataTable columns={columns} data={data} mode="table" pageSize={0} filterable sortable {...props} />
);

beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { vi.clearAllMocks(); });

describe("DataTable column filters - client mode", () => {
    it("shows no filter row unless filterable", () => {
        const { container } = render(<DataTable columns={columns} data={data} mode="table" pageSize={0} />);
        expect(container.querySelector("[data-filter-row]")).toBeNull();
        expect(screen.queryByLabelText(DEFAULT_LABELS.filterFor("VAT"))).toBeNull();
    });

    it("keeps only the 0 % rows when 0 is typed in the VAT box, on Enter only", () => {
        const { container } = renderTable();
        const box = filterBox("VAT");
        fireEvent.change(box, { target: { value: "0" } });
        // Typing alone filters nothing.
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
        fireEvent.keyDown(box, { key: "Enter" });
        expect(refs(container)).toEqual(["FA001"]);
        expect(screen.getByRole("status").textContent).toBe(DEFAULT_LABELS.rowCount(1, 4));
    });

    it("filters amounts with operators", () => {
        const { container } = renderTable();
        typeAndApply("Amount", "<50");
        expect(refs(container)).toEqual(["FA002", "FA010"]);
        typeAndApply("Amount", ">=200");
        expect(refs(container)).toEqual(["FA001", "AV001"]);
    });

    it("matches a code by prefix and ANDs columns", () => {
        const { container } = renderTable();
        typeAndApply("Ref", "fa");
        expect(refs(container)).toEqual(["FA001", "FA002", "FA010"]);
        typeAndApply("VAT", "20");
        expect(refs(container)).toEqual(["FA002", "FA010"]);
    });

    it("flags a filter it cannot read and applies nothing", () => {
        const { container } = renderTable();
        const box = typeAndApply("Amount", "<abc");
        expect(box.getAttribute("aria-invalid")).toBe("true");
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
    });

    it("filters a status on several checked values", () => {
        const { container } = renderTable();
        const statusButton = screen.getByRole("button", { name: DEFAULT_LABELS.filterFor("Status") });
        fireEvent.click(statusButton);
        const list = screen.getByRole("group", { name: DEFAULT_LABELS.filterFor("Status") });
        fireEvent.click(within(list).getByLabelText("Open"));
        expect(refs(container)).toEqual(["FA001", "FA010"]);
        fireEvent.click(within(list).getByLabelText("Exported"));
        expect(refs(container)).toEqual(["FA001", "AV001", "FA010"]);
        expect(statusButton.textContent).toBe(DEFAULT_LABELS.filterSelected(2));
    });

    it("filters yes, no and not applicable", () => {
        const { container } = renderTable();
        fireEvent.change(filterBox("Paid"), { target: { value: "false" } });
        expect(refs(container)).toEqual(["FA002"]);
        fireEvent.change(filterBox("Paid"), { target: { value: "empty" } });
        expect(refs(container)).toEqual(["FA010"]);
    });

    it("lists active filters as chips, removable one by one or all at once", () => {
        const { container } = renderTable();
        typeAndApply("Ref", "fa");
        typeAndApply("VAT", "20");
        const chips = screen.getByRole("list", { name: DEFAULT_LABELS.activeFilters });
        expect(chips.textContent).toContain("Ref: fa");
        expect(chips.textContent).toContain("VAT: 20");

        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.removeFilter("VAT") }));
        expect(refs(container)).toEqual(["FA001", "FA002", "FA010"]);
        expect(filterBox("VAT").value).toBe("");

        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.clearFilters }));
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
        expect(filterBox("Ref").value).toBe("");
        expect(container.querySelector("[data-filter-bar]")).toBeNull();
    });

    it("sorts a typed column on its value, not its text", () => {
        const { container } = renderTable();
        fireEvent.click(screen.getByText("Amount"));
        expect(refs(container)).toEqual(["FA010", "FA002", "AV001", "FA001"]);
    });

    it("leaves the column header names alone", () => {
        renderTable();
        expect(screen.getByRole("columnheader", { name: /^VAT$/ })).toBeDefined();
        const header = screen.getByRole("columnheader", { name: /Amount/ });
        expect(header.getAttribute("aria-sort")).toBe("none");
        fireEvent.click(screen.getByText("Amount"));
        expect(header.getAttribute("aria-sort")).toBe("ascending");
    });
});

describe("DataTable column filters - keyboard", () => {
    it("goes from a header to its filter and back", () => {
        renderTable();
        const sortButton = screen.getByRole("button", { name: /^Amount/ });
        sortButton.focus();
        fireEvent.keyDown(sortButton, { key: "ArrowDown" });
        const box = filterBox("Amount");
        expect(document.activeElement).toBe(box);

        // Escape first drops the typed text, then goes back to the header.
        fireEvent.change(box, { target: { value: ">10" } });
        fireEvent.keyDown(box, { key: "Escape" });
        expect(box.value).toBe("");
        expect(document.activeElement).toBe(box);
        fireEvent.keyDown(box, { key: "Escape" });
        expect(document.activeElement).toBe(sortButton);
    });

    it("clears the filter of a column from its header", () => {
        const { container } = renderTable();
        typeAndApply("Amount", "<50");
        const sortButton = screen.getByRole("button", { name: /^Amount/ });
        fireEvent.keyDown(sortButton, { key: "Delete" });
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
    });
});

describe("DataTable column filters - server mode", () => {
    it("emits a serialisable state with the operator apart and filters nothing", () => {
        const onFiltersChange = vi.fn();
        const { container } = renderTable({ filterMode: "server", onFiltersChange, totalCount: 1234 });
        typeAndApply("Amount", "<50");
        expect(onFiltersChange).toHaveBeenLastCalledWith([{ key: "amount", op: "lt", value: 50 }]);
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
        expect(screen.getByRole("status").textContent).toBe(DEFAULT_LABELS.rowsFound(1234));
    });

    it("does not resort the page the server returned", () => {
        const onSortChange = vi.fn();
        const { container } = renderTable({ filterMode: "server", onSortChange });
        fireEvent.click(screen.getByText("Amount"));
        expect(onSortChange).toHaveBeenCalledWith({ key: "amount", direction: "asc" });
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
    });

    it("shows controlled filters in the boxes", () => {
        renderTable({ filters: [{ key: "amount", op: "between", value: [10, 20] }] });
        expect(filterBox("Amount").value).toBe("10..20");
    });
});

describe("DataTable column filters - persistence", () => {
    it("restores the filters and the sort of a screen", () => {
        const first = renderTable({ storageKey: "test.invoices", sortable: true });
        typeAndApply("Ref", "fa");
        fireEvent.click(screen.getByText("Amount"));
        first.unmount();

        const { container } = renderTable({ storageKey: "test.invoices", sortable: true });
        expect(filterBox("Ref").value).toBe("fa");
        expect(refs(container)).toEqual(["FA010", "FA002", "FA001"]);
    });
});

describe("DataTable group and total rows", () => {
    it("filters inside groups and recomputes the total", () => {
        const cols = [{ key: "label", label: "Label" }, { key: "amount", label: "Amount", type: "amount" }];
        const rows = [
            { id: "g", kind: "group", label: "Class 6" },
            { id: 1, label: "Purchases", amount: 100 },
            { id: 2, label: "Services", amount: 30 },
            { id: "t", kind: "total", label: "Total", amount: 130 },
        ];
        const { container } = render(
            <DataTable
                columns={cols}
                data={rows}
                mode="table"
                pageSize={0}
                filterable
                getRowKind={(row) => row.kind}
                summarize={(row, shown) => ({ ...row, amount: shown.reduce((sum, r) => sum + r.amount, 0) })}
            />
        );
        typeAndApply("Amount", "<50");
        expect(refs(container)).toEqual(["Class 6", "Services", "Total"]);
        const totalRow = container.querySelectorAll("tbody tr")[2];
        expect(totalRow.querySelectorAll("td")[1].textContent).toBe("30");
        expect(screen.getByRole("status").textContent).toBe(DEFAULT_LABELS.rowCount(1, 2));
    });
});

describe("DataTable column filters - pagination", () => {
    it("goes back to the first page when a filter changes", () => {
        const onPageChange = vi.fn();
        const { container } = renderTable({ pageSize: 2, onPageChange });
        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.next }));
        expect(refs(container)).toEqual(["AV001", "FA010"]);
        typeAndApply("Ref", "fa");
        expect(onPageChange).toHaveBeenLastCalledWith(0);
        expect(refs(container)).toEqual(["FA001", "FA002"]);
    });
});

describe("DataTable sort cycle", () => {
    const amountHeader = () => screen.getByRole("button", { name: /^Amount/ });
    const amountTh = (container) => container.querySelector("th[aria-sort]:nth-of-type(3)");

    it("removes the sort on the third click with allowUnsort", () => {
        const { container } = renderTable({ allowUnsort: true });
        fireEvent.click(amountHeader());
        expect(refs(container)).toEqual(["FA010", "FA002", "AV001", "FA001"]);
        fireEvent.click(amountHeader());
        expect(amountTh(container).getAttribute("aria-sort")).toBe("descending");
        fireEvent.click(amountHeader());
        expect(amountTh(container).getAttribute("aria-sort")).toBe("none");
        expect(refs(container)).toEqual(["FA001", "FA002", "AV001", "FA010"]);
    });

    it("keeps the historical asc / desc toggle without it", () => {
        const { container } = renderTable();
        fireEvent.click(amountHeader());
        fireEvent.click(amountHeader());
        fireEvent.click(amountHeader());
        expect(amountTh(container).getAttribute("aria-sort")).toBe("ascending");
    });
});

describe("DataTable reset view", () => {
    it("offers a reset once the kept view differs from the defaults", () => {
        const { container } = renderTable({
            storageKey: "invoices.list",
            defaultSortBy: { key: "ref", direction: "asc" },
        });
        expect(screen.queryByRole("button", { name: DEFAULT_LABELS.resetView })).toBeNull();
        typeAndApply("VAT", "20");
        fireEvent.click(screen.getByRole("button", { name: /^Amount/ }));
        expect(window.localStorage.getItem("invoices.list")).not.toBeNull();

        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.resetView }));
        expect(refs(container)).toEqual(["AV001", "FA001", "FA002", "FA010"]);
        expect(filterBox("VAT").value).toBe("");
        expect(window.localStorage.getItem("invoices.list")).toBeNull();
        expect(screen.queryByRole("button", { name: DEFAULT_LABELS.resetView })).toBeNull();
    });

    it("has no reset without a storageKey", () => {
        renderTable();
        typeAndApply("VAT", "20");
        expect(screen.queryByRole("button", { name: DEFAULT_LABELS.resetView })).toBeNull();
    });
});

describe("DataTable cards mode filter panel", () => {
    const cardRefs = (container) => Array.from(container.querySelectorAll("[data-testid^='card-']"))
        .map((card) => card.getAttribute("data-testid").slice(5));
    const renderCards = (props = {}) => render(
        <DataTable
            columns={columns}
            data={data}
            mode="cards"
            pageSize={0}
            filterable
            sortable
            rowProps={(row) => ({ "data-testid": `card-${row.ref}` })}
            {...props}
        />
    );

    it("filters and sorts the cards from a folded panel", () => {
        const { container } = renderCards();
        const toggle = screen.getByRole("button", { name: DEFAULT_LABELS.filtersButton(0) });
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
        expect(screen.queryByLabelText(DEFAULT_LABELS.filterFor("VAT"))).toBeNull();

        fireEvent.click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("true");
        typeAndApply("VAT", "20");
        expect(cardRefs(container)).toEqual(["FA002", "FA010"]);
        expect(screen.getByRole("button", { name: DEFAULT_LABELS.filtersButton(1) })).toBe(toggle);

        fireEvent.change(screen.getByLabelText(DEFAULT_LABELS.sortBy), {
            target: { value: "amount:desc" },
        });
        expect(cardRefs(container)).toEqual(["FA002", "FA010"]);
        fireEvent.change(screen.getByLabelText(DEFAULT_LABELS.sortBy), {
            target: { value: "amount:asc" },
        });
        expect(cardRefs(container)).toEqual(["FA010", "FA002"]);
        fireEvent.change(screen.getByLabelText(DEFAULT_LABELS.sortBy), { target: { value: "" } });
        expect(cardRefs(container)).toEqual(["FA002", "FA010"]);
    });

    it("lists only the sortable columns and sends Escape back to the toggle", () => {
        renderCards();
        const toggle = screen.getByRole("button", { name: DEFAULT_LABELS.filtersButton(0) });
        fireEvent.click(toggle);
        const options = Array.from(screen.getByLabelText(DEFAULT_LABELS.sortBy).options).map((o) => o.value);
        expect(options).toEqual(["", "ref:asc", "ref:desc", "amount:asc", "amount:desc"]);

        const box = filterBox("Ref");
        box.focus();
        fireEvent.keyDown(box, { key: "Escape" });
        expect(document.activeElement).toBe(toggle);
    });

    it("shows no panel when the table is not filterable", () => {
        renderCards({ filterable: false });
        expect(screen.queryByRole("button", { name: DEFAULT_LABELS.filtersButton(0) })).toBeNull();
    });
});

describe("DataTable column families", () => {
    it("filters columns built at run time through their family", () => {
        const months = ["01", "02"];
        const familyColumns = [
            { key: "account", label: "Account", type: "code" },
            ...months.map((month) => ({ key: `m_${month}`, label: `Month ${month}`, family: "month" })),
        ];
        const columnFamilies = {
            month: {
                type: "amount",
                filterValue: (row, column) => row.months[column.key.slice(2)],
                render: (row, { column }) => row.months[column.key.slice(2)],
            },
        };
        const rows = [
            { id: 1, account: "401", months: { "01": 10, "02": 0 } },
            { id: 2, account: "411", months: { "01": 250, "02": 5 } },
        ];
        const { container } = render(
            <DataTable
                columns={familyColumns}
                columnFamilies={columnFamilies}
                data={rows}
                mode="table"
                pageSize={0}
                filterable
            />
        );
        expect(container.querySelector("tbody tr td:nth-child(3)").textContent).toBe("0");
        typeAndApply("Month 01", ">100");
        expect(refs(container)).toEqual(["411"]);
    });
});
