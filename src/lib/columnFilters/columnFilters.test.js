import { afterEach, describe, expect, it } from "vitest";

import {
    applyColumnFilters,
    applyColumnView,
    columnFiltersToQueryParams,
    columnFiltersToRangeParams,
    formatColumnFilterInput,
    matchesColumnFilter,
    parseColumnFilterInput,
    resolveColumnFamilies,
    sanitizeColumnFilters,
    sortColumnRows,
} from "./index";
import { cellToDayNumber, isoToDayNumber, parseUserDate, parseUserNumber } from "./values";

const keys = (rows) => rows.map((row) => row.id);
const parse = (text, column, locale = "fr-FR") => parseColumnFilterInput(text, column, { locale });

describe("parseUserNumber", () => {
    it("reads comma and dot decimals whatever the locale", () => {
        expect(parseUserNumber("16,6", "fr-FR")).toBe(16.6);
        expect(parseUserNumber("16.6", "fr-FR")).toBe(16.6);
        expect(parseUserNumber("16.6", "en-US")).toBe(16.6);
        expect(parseUserNumber("16,6", "en-US")).toBe(16.6);
    });

    it("reads group separators", () => {
        expect(parseUserNumber("1 234,56", "fr-FR")).toBe(1234.56);
        expect(parseUserNumber("1 234,56", "fr-FR")).toBe(1234.56);
        expect(parseUserNumber("1,234.56", "en-US")).toBe(1234.56);
        expect(parseUserNumber("1.234,56", "de-DE")).toBe(1234.56);
        expect(parseUserNumber("1,000", "en-US")).toBe(1000);
        expect(parseUserNumber("1.000.000", "fr-FR")).toBe(1000000);
    });

    it("reads signs, percents and rejects non numbers", () => {
        expect(parseUserNumber("-3", "fr-FR")).toBe(-3);
        expect(parseUserNumber("5,5 %", "fr-FR")).toBe(5.5);
        expect(parseUserNumber("0", "fr-FR")).toBe(0);
        expect(parseUserNumber("abc", "fr-FR")).toBeNull();
        expect(parseUserNumber("", "fr-FR")).toBeNull();
        expect(parseUserNumber("1-2", "fr-FR")).toBeNull();
    });
});

describe("dates", () => {
    const originalTz = process.env.TZ;
    afterEach(() => { process.env.TZ = originalTz; });

    it("rejects impossible days", () => {
        expect(isoToDayNumber("2026-02-31")).toBeNull();
        expect(isoToDayNumber("2026-02-28")).not.toBeNull();
    });

    it("parses days, months and years in the locale order", () => {
        expect(parseUserDate("15/03/2026", "fr-FR")).toEqual({ from: "2026-03-15", to: "2026-03-15" });
        expect(parseUserDate("03/15/2026", "en-US")).toEqual({ from: "2026-03-15", to: "2026-03-15" });
        expect(parseUserDate("15.03.26", "de-DE")).toEqual({ from: "2026-03-15", to: "2026-03-15" });
        expect(parseUserDate("2026-03-15", "en-US")).toEqual({ from: "2026-03-15", to: "2026-03-15" });
        expect(parseUserDate("02/2026", "fr-FR")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
        expect(parseUserDate("2024-02", "fr-FR")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
        expect(parseUserDate("2026", "fr-FR")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
        expect(parseUserDate("31/02/2026", "fr-FR")).toBeNull();
        expect(parseUserDate("hier", "fr-FR")).toBeNull();
    });

    // A Dolibarr day is a midnight UTC timestamp: it must stay the same day
    // east and west of Greenwich.
    for (const tz of ["America/Los_Angeles", "Europe/Paris", "Pacific/Auckland"]) {
        it(`keeps a midnight UTC day on its day in ${tz}`, () => {
            process.env.TZ = tz;
            const midnightUtc = Date.UTC(2026, 2, 15) / 1000;
            expect(cellToDayNumber(midnightUtc, "date")).toBe(isoToDayNumber("2026-03-15"));
            expect(cellToDayNumber(midnightUtc * 1000, "date")).toBe(isoToDayNumber("2026-03-15"));
            expect(cellToDayNumber("2026-03-15", "date")).toBe(isoToDayNumber("2026-03-15"));
            expect(cellToDayNumber(new Date(Date.UTC(2026, 2, 15)), "date")).toBe(isoToDayNumber("2026-03-15"));

            const column = { key: "d", type: "date" };
            const rows = [
                { id: 1, d: Date.UTC(2026, 2, 14) / 1000 },
                { id: 2, d: midnightUtc },
                { id: 3, d: Date.UTC(2026, 2, 16) / 1000 },
            ];
            expect(keys(applyColumnFilters(rows, [column], parse("15/03/2026", column).filters))).toEqual([2]);
            expect(keys(applyColumnFilters(rows, [column], parse("<15/03/2026", column).filters))).toEqual([1]);
            expect(keys(applyColumnFilters(rows, [column], parse(">=15/03/2026", column).filters))).toEqual([2, 3]);
        });
    }

    it("filters a datetime on the local day the user sees", () => {
        process.env.TZ = "Europe/Paris";
        const column = { key: "at", type: "datetime" };
        // 23:30 UTC on the 14th is 00:30 on the 15th in Paris.
        const rows = [{ id: 1, at: "2026-03-14T23:30:00Z" }, { id: 2, at: "2026-03-14 10:00:00" }];
        expect(keys(applyColumnFilters(rows, [column], parse("15/03/2026", column).filters))).toEqual([1]);
    });
});

describe("text and code filters", () => {
    const label = { key: "label" };
    const code = { key: "account", type: "code" };
    const rows = [
        { id: 1, label: "Élise Dupont", account: "401000" },
        { id: 2, label: "Facture électricité", account: "4011" },
        { id: 3, label: "Avoir client", account: "411000" },
        { id: 4, label: "", account: null },
        { id: 5, label: "FA2611-0891", account: "512" },
    ];
    const run = (text, column) => keys(applyColumnFilters(rows, [label, code], parse(text, column).filters));

    it("contains every word, case and accent insensitive", () => {
        expect(run("elise", label)).toEqual([1]);
        expect(run("FACTURE elec", label)).toEqual([2]);
        expect(run("dupont elise", label)).toEqual([1]);
    });

    it("ORs alternatives with |", () => {
        expect(run("avoir|élise", label)).toEqual([1, 3]);
    });

    it("starts with, ends with and patterns with *", () => {
        expect(run("fact*", label)).toEqual([2]);
        expect(run("*0891", label)).toEqual([5]);
        expect(run("fa*-0891", label)).toEqual([5]);
        expect(run("*voi*", label)).toEqual([3]);
    });

    it("matches a code by prefix by default", () => {
        expect(run("401", code)).toEqual([1, 2]);
        expect(run("*000", code)).toEqual([1, 3]);
        expect(run("=4011", code)).toEqual([2]);
    });

    it("treats null and blank strings as empty", () => {
        expect(run("=", label)).toEqual([4]);
        expect(run("=", code)).toEqual([4]);
        expect(run("!=", code)).toEqual([1, 2, 3, 5]);
    });
});

describe("numeric filters", () => {
    const vat = { key: "vat", type: "percent" };
    const amount = { key: "amount", type: "amount" };
    const rows = [
        { id: 1, vat: 0, amount: 16.6 },
        { id: 2, vat: 5.5, amount: 1000 },
        { id: 3, vat: 20, amount: 49.99 },
        { id: 4, vat: null, amount: -12 },
        { id: 5, vat: "10", amount: "1500.00" },
    ];
    const run = (text, column) => keys(applyColumnFilters(rows, [vat, amount], parse(text, column).filters));

    it("keeps only the 0 % rows when 0 is typed: 0 is a value, not a blank", () => {
        expect(run("0", vat)).toEqual([1]);
        expect(run("=", vat)).toEqual([4]);
    });

    it("compares with operators and ranges", () => {
        expect(run("<50", amount)).toEqual([1, 3, 4]);
        expect(run(">=1000", amount)).toEqual([2, 5]);
        expect(run(">=10 <20", vat)).toEqual([5]);
        expect(run("5,5..10", vat)).toEqual([2, 5]);
        expect(run("..5,5", vat)).toEqual([1, 2]);
        expect(run("!=20", vat)).toEqual([1, 2, 5]);
        expect(run("1 000", amount)).toEqual([2]);
    });

    it("compares amounts at the cent, so a double 16.6 equals 16,60", () => {
        const floaty = [{ id: 1, amount: 0.1 + 0.2 }, { id: 2, amount: 16.599999999 }];
        expect(keys(applyColumnFilters(floaty, [amount], parse("0,3", amount).filters))).toEqual([1]);
        expect(keys(applyColumnFilters(floaty, [amount], parse("16,60", amount).filters))).toEqual([2]);
    });

    it("lets a column show a zero as a blank", () => {
        const debit = { key: "debit", type: "amount", zeroIsEmpty: true };
        const lines = [{ id: 1, debit: 0 }, { id: 2, debit: 30 }];
        // A credit line (debit 0) is not "under 50" by its empty debit.
        expect(keys(applyColumnFilters(lines, [debit], parse("<50", debit).filters))).toEqual([2]);
        expect(keys(applyColumnFilters(lines, [debit], parse("=", debit).filters))).toEqual([1]);
    });

    it("flags what it cannot read instead of dropping it", () => {
        expect(parse("<abc", amount)).toEqual({ filters: [], error: true });
        expect(parse("!5", amount)).toEqual({ filters: [], error: true });
        expect(parse("", amount)).toEqual({ filters: [], error: false });
    });

    it("accepts the operator and the value as separate state", () => {
        const row = { id: 1, amount: 30 };
        expect(matchesColumnFilter(row, { key: "amount", op: "lt", value: "50" }, amount, { locale: "fr-FR" })).toBe(true);
        expect(matchesColumnFilter(row, { key: "amount", op: "gte", value: 1000 }, amount)).toBe(false);
    });
});

describe("enum, boolean and multi filters", () => {
    const status = {
        key: "status",
        type: "enum",
        options: [{ value: "open", label: "Ouverte" }, { value: "validated", label: "Validée" }, { value: "exported", label: "Exportée" }],
    };
    const active = { key: "active", type: "boolean" };
    const issues = { key: "issues", type: "multi" };
    const rows = [
        { id: 1, status: "open", active: 1, issues: ["vat", "date"] },
        { id: 2, status: "validated", active: "0", issues: [] },
        { id: 3, status: "exported", active: null, issues: ["account"] },
        { id: 4, status: null, active: true, issues: null },
    ];
    const run = (filters) => keys(applyColumnFilters(rows, [status, active, issues], filters));

    it("filters a status on several checked values", () => {
        expect(run([{ key: "status", op: "in", value: ["open", "exported"] }])).toEqual([1, 3]);
        expect(run([{ key: "status", op: "in", value: [] }])).toEqual([1, 2, 3, 4]);
    });

    it("filters yes, no and not applicable", () => {
        expect(run([{ key: "active", op: "eq", value: true }])).toEqual([1, 4]);
        expect(run([{ key: "active", op: "eq", value: false }])).toEqual([2]);
        expect(run([{ key: "active", op: "empty" }])).toEqual([3]);
    });

    it("keeps a multi-valued row holding any of the values", () => {
        expect(run([{ key: "issues", op: "any", value: ["account", "date"] }])).toEqual([1, 3]);
        expect(run([{ key: "issues", op: "empty" }])).toEqual([2, 4]);
    });

    it("filters a composite cell on the value the column declares", () => {
        const proposed = { key: "proposed", type: "code", filterValue: (row) => row.proposed?.number };
        const lines = [{ id: 1, proposed: { id: 7, number: "607000", label: "Achats" } }, { id: 2, proposed: null }];
        expect(keys(applyColumnFilters(lines, [proposed], parse("607", proposed).filters))).toEqual([1]);
    });

    it("ANDs filters on several columns and skips unknown ones", () => {
        expect(run([
            { key: "status", op: "in", value: ["open", "validated"] },
            { key: "active", op: "eq", value: true },
            { key: "gone", op: "eq", value: 1 },
        ])).toEqual([1]);
    });
});

describe("sortColumnRows", () => {
    it("sorts text with the locale collation, empties last both ways", () => {
        const column = { key: "name", type: "text" };
        const rows = [{ id: 1, name: "émile" }, { id: 2, name: null }, { id: 3, name: "Zoé" }, { id: 4, name: "adam" }];
        expect(keys(sortColumnRows(rows, [column], { key: "name", dir: "asc" }, { locale: "fr" }))).toEqual([4, 1, 3, 2]);
        expect(keys(sortColumnRows(rows, [column], { key: "name", direction: "desc" }, { locale: "fr" }))).toEqual([3, 1, 4, 2]);
    });

    it("sorts accounts as text and references naturally on request", () => {
        const account = { key: "account", type: "code" };
        const ref = { key: "ref", type: "code", naturalSort: true };
        const accounts = [{ id: 1, account: "4011" }, { id: 2, account: "401000" }, { id: 3, account: "41" }];
        expect(keys(sortColumnRows(accounts, [account], { key: "account", dir: "asc" }))).toEqual([2, 1, 3]);
        const refs = [{ id: 1, ref: "FA2-10" }, { id: 2, ref: "FA2-9" }];
        expect(keys(sortColumnRows(refs, [ref], { key: "ref", dir: "asc" }))).toEqual([2, 1]);
    });

    it("sorts numbers held as strings numerically", () => {
        const column = { key: "amount", type: "amount" };
        const rows = [{ id: 1, amount: "100" }, { id: 2, amount: "9.5" }, { id: 3, amount: -3 }];
        expect(keys(sortColumnRows(rows, [column], { key: "amount", dir: "asc" }))).toEqual([3, 2, 1]);
    });

    it("sorts a status on its declared order, not its code", () => {
        const column = {
            key: "status",
            type: "enum",
            options: [{ value: "inProgress" }, { value: "done" }, { value: "canceled" }],
        };
        const rows = [{ id: 1, status: "canceled" }, { id: 2, status: "done" }, { id: 3, status: "inProgress" }];
        expect(keys(sortColumnRows(rows, [column], { key: "status", dir: "asc" }))).toEqual([3, 2, 1]);
    });

    it("sorts on sortValue and stays stable", () => {
        const column = { key: "city", sortValue: (row) => row.zip };
        const rows = [{ id: 1, zip: "75002" }, { id: 2, zip: "13001" }, { id: 3, zip: "13001" }];
        expect(keys(sortColumnRows(rows, [column], { key: "city", dir: "asc" }))).toEqual([2, 3, 1]);
    });

    it("sorts dates whatever their encoding", () => {
        const column = { key: "d", type: "date" };
        const rows = [
            { id: 1, d: "2026-03-15" },
            { id: 2, d: Date.UTC(2026, 0, 1) / 1000 },
            { id: 3, d: Date.UTC(2026, 5, 1) },
        ];
        expect(keys(sortColumnRows(rows, [column], { key: "d", dir: "asc" }))).toEqual([2, 1, 3]);
    });
});

describe("applyColumnView with group and total rows", () => {
    const columns = [{ key: "label" }, { key: "amount", type: "amount" }];
    const kind = (row) => row.kind;
    const rows = [
        { id: "g6", kind: "group", label: "Classe 6" },
        { id: 1, label: "Achats", amount: 100 },
        { id: 2, label: "Services", amount: 30 },
        { id: "s6", kind: "subtotal", amount: 130 },
        { id: "g7", kind: "group", label: "Classe 7" },
        { id: 3, label: "Ventes", amount: 500 },
        { id: "s7", kind: "subtotal", amount: 500 },
        { id: "t", kind: "total", amount: 630 },
    ];
    const summarize = (row, dataRows) => ({ ...row, amount: dataRows.reduce((sum, r) => sum + r.amount, 0) });

    it("returns the list untouched with no filter and no sort", () => {
        expect(applyColumnView(rows, columns, { getRowKind: kind })).toBe(rows);
    });

    it("sorts inside each group and keeps headers and totals in place", () => {
        const result = applyColumnView(rows, columns, { sort: { key: "amount", dir: "asc" }, getRowKind: kind });
        expect(keys(result)).toEqual(["g6", 2, 1, "s6", "g7", 3, "s7", "t"]);
    });

    it("drops emptied groups and recomputes the totals", () => {
        const result = applyColumnView(rows, columns, {
            filters: [{ key: "amount", op: "lt", value: 200 }],
            getRowKind: kind,
            summarize,
        });
        expect(keys(result)).toEqual(["g6", 1, 2, "s6", "t"]);
        expect(result.find((row) => row.id === "t").amount).toBe(130);
    });

    it("hides totals it cannot recompute rather than showing them false", () => {
        const result = applyColumnView(rows, columns, {
            filters: [{ key: "amount", op: "lt", value: 200 }],
            getRowKind: kind,
        });
        expect(keys(result)).toEqual(["g6", 1, 2]);
    });
});

describe("quick syntax round trip", () => {
    const cases = [
        [{ key: "a", type: "amount" }, ">=1000 <2000,5"],
        [{ key: "a", type: "amount" }, "10..20"],
        [{ key: "a", type: "percent" }, "0"],
        [{ key: "d", type: "date" }, "<15/03/2026"],
        [{ key: "d", type: "date" }, "01/03/2026..31/03/2026"],
        [{ key: "t" }, "fact*"],
        [{ key: "t" }, "*0891"],
        [{ key: "t" }, "=Facture"],
        [{ key: "t" }, "a|b"],
        [{ key: "c", type: "code" }, "401"],
        [{ key: "t" }, "="],
        [{ key: "t" }, "!="],
    ];
    for (const [column, text] of cases) {
        it(`formats back "${text}"`, () => {
            const { filters, error } = parse(text, column);
            expect(error).toBe(false);
            expect(formatColumnFilterInput(filters, column, { locale: "fr-FR" })).toBe(text);
        });
    }

    it("turns a month into a range and shows it as a range", () => {
        const column = { key: "d", type: "date" };
        const { filters } = parse("03/2026", column);
        expect(filters).toEqual([{ key: "d", op: "between", value: ["2026-03-01", "2026-03-31"] }]);
        expect(parse(">03/2026", column).filters).toEqual([{ key: "d", op: "gt", value: "2026-03-31" }]);
    });
});

describe("transport and persistence of the state", () => {
    it("puts the operator in the parameter name, never in the value", () => {
        const pairs = columnFiltersToQueryParams({
            filters: [
                { key: "amount", op: "lt", value: 50 },
                { key: "d", op: "between", value: ["2026-03-01", "2026-03-31"] },
                { key: "status", op: "in", value: ["open", "validated"] },
                { key: "ref", op: "empty" },
                { key: "x", op: "eq", value: "" },
            ],
            sort: { key: "amount", direction: "desc" },
        });
        expect(pairs).toEqual([
            ["filter[amount][lt]", "50"],
            ["filter[d][between][]", "2026-03-01"],
            ["filter[d][between][]", "2026-03-31"],
            ["filter[status][in][]", "open"],
            ["filter[status][in][]", "validated"],
            ["filter[ref][empty]", "1"],
            ["sort", "amount"],
            ["order", "desc"],
        ]);
        expect(pairs.every(([, value]) => !/[<>]/.test(value))).toBe(true);
    });

    it("maps ranges to the dolipocket endpoint format", () => {
        const columns = [{ key: "d", type: "date" }, { key: "amount", type: "amount" }, { key: "name" }];
        expect(columnFiltersToRangeParams({
            filters: [
                { key: "d", op: "between", value: ["2026-03-01", "2026-03-31"] },
                { key: "amount", op: "gte", value: 100 },
                { key: "name", op: "contains", value: "acme" },
            ],
            sort: { key: "name", dir: "asc" },
        }, columns)).toEqual({
            "filter[d_from]": "2026-03-01",
            "filter[d_to]": "2026-03-31",
            "filter[amount_min]": "100",
            "filter[name]": "acme",
            sort: "name",
            order: "asc",
        });
    });

    it("turns strict bounds into inclusive ones the range format can carry", () => {
        const columns = [
            { key: "d", type: "date" },
            { key: "qty", type: "integer" },
            { key: "amount", type: "amount" },
            { key: "ref", type: "code" },
            { key: "status", type: "enum" },
        ];
        expect(columnFiltersToRangeParams({
            filters: [
                { key: "d", op: "gt", value: "2026-02-28" },
                { key: "qty", op: "lt", value: 10 },
                { key: "amount", op: "gt", value: 100 },
                { key: "ref", op: "startsWith", value: "FA26" },
                { key: "status", op: "in", value: [1, 2] },
            ],
        }, columns)).toEqual({
            "filter[d_from]": "2026-03-01",
            "filter[qty_max]": "9",
            "filter[amount_min]": "100",
            "filter[ref]": "FA26",
        });
    });

    it("drops restored filters that no longer fit the columns", () => {
        const columns = [{ key: "amount", type: "amount" }, { key: "locked", filterable: false }];
        expect(sanitizeColumnFilters([
            { key: "amount", op: "gte", value: 1 },
            { key: "amount", op: "contains", value: "1" },
            { key: "locked", op: "eq", value: "x" },
            { key: "removed", op: "eq", value: "x" },
        ], columns)).toEqual([{ key: "amount", op: "gte", value: 1 }]);
    });
});

describe("column families", () => {
    // One column per month, built at run time: the family says how to read it.
    const families = {
        month: {
            type: "amount",
            filterValue: (row, column) => row.months?.[column.key.slice(2)],
            align: "right",
        },
    };
    const columns = resolveColumnFamilies([
        { key: "account", label: "Account", type: "code" },
        { key: "m_01", label: "January", family: "month" },
        { key: "m_02", label: "February", family: "month", align: "left" },
    ], families);
    const rows = [
        { id: 1, account: "401", months: { "01": "10.00", "02": "0" } },
        { id: 2, account: "411", months: { "01": "250", "02": "-5" } },
        { id: 3, account: "512", months: { "01": null, "02": "40" } },
    ];

    it("lays the family under its columns, the column's own keys win", () => {
        expect(columns[1].type).toBe("amount");
        expect(columns[1].align).toBe("right");
        expect(columns[2].align).toBe("left");
        expect(columns[0]).not.toHaveProperty("align");
    });

    it("gives the column to the shared accessors", () => {
        const filtered = applyColumnFilters(rows, columns, [{ key: "m_01", op: "gt", value: "100" }]);
        expect(keys(filtered)).toEqual([2]);
        expect(keys(applyColumnFilters(rows, columns, [{ key: "m_02", op: "eq", value: "0" }]))).toEqual([1]);
        expect(keys(sortColumnRows(rows, columns, [{ key: "m_02", dir: "desc" }]))).toEqual([3, 1, 2]);
    });

    it("returns the same list when no column has a known family", () => {
        const plain = [{ key: "a" }, { key: "b", family: "unknown" }];
        expect(resolveColumnFamilies(plain, families)).toBe(plain);
        expect(resolveColumnFamilies(plain, undefined)).toBe(plain);
        expect(resolveColumnFamilies(null, families)).toEqual([]);
    });
});
