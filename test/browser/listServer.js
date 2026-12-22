// Stand-in for a server-side list endpoint, as a Vite plugin: reads the
// filter[...] parameters back into filters, filters and sorts the sample
// invoices and answers { items, total, query }.
//
// Every value goes through stripTags first, like smartauth's
// InputSanitizer::sanitizeString(): an operator written in the value ("<50")
// would be lost, the parameter name keeps it.

// Loaded by the test process (Vitest resolves "lib" and the CommonJS
// lodash), not by the page server.
import { applyColumnFilters, sortColumnRows } from "lib/columnFilters";
import { invoiceColumns, invoices } from "lib/components/others/DataTable/stories/sampleData";

// PHP strip_tags(): a "<" with no closing ">" drops the rest of the string.
export const stripTags = (value) => value.replace(/<[^>]*(>|$)/g, "");

const FILTER_PARAM = /^filter\[([^\]]+)\]\[([^\]]+)\](\[\])?$/;

export const queryToState = (searchParams) => {
    const byKeyAndOp = new Map();
    for (const [name, raw] of searchParams) {
        const match = FILTER_PARAM.exec(name);
        if (!match) continue;
        const [, key, op, isList] = match;
        const value = stripTags(raw);
        const id = `${key}|${op}`;
        if (!byKeyAndOp.has(id)) byKeyAndOp.set(id, { key, op, value: isList ? [] : value });
        if (isList) byKeyAndOp.get(id).value.push(value);
    }
    const filters = Array.from(byKeyAndOp.values()).map((filter) => {
        if (filter.op === "empty" || filter.op === "notEmpty") return { key: filter.key, op: filter.op };
        return filter;
    });
    const sortKey = searchParams.get("sort");
    const sort = sortKey ? { key: sortKey, dir: searchParams.get("order") === "desc" ? "desc" : "asc" } : null;
    return { filters, sort };
};

export const listServer = () => ({
    name: "smartcommon-test-list-server",
    configureServer(server) {
        server.middlewares.use("/api/invoices", (req, res) => {
            try {
                const url = new URL(req.url, "http://localhost");
                const { filters, sort } = queryToState(url.searchParams);
                const filtered = applyColumnFilters(invoices, invoiceColumns, filters);
                const items = sort ? sortColumnRows(filtered, invoiceColumns, sort) : filtered;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ items, total: items.length, query: url.search }));
            } catch (error) {
                server.config.logger.error(`list server failed: ${error.stack || error}`);
                res.statusCode = 500;
                res.end(JSON.stringify({ error: String(error) }));
            }
        });
    },
});
