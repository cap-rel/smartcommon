// Browser paths of the DataTable column filters, one per mode: keyboard
// only, real time zones, a reload, and a server reached through a
// transport that strips tags.
import path from "node:path";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { chromium } from "playwright";
import { createServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { listServer, stripTags } from "./listServer";
import { pagesPort } from "./ports";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

let server;
let browser;

beforeAll(async () => {
    server = await createServer({
        configFile: false,
        root: path.join(root, "test/browser/harness"),
        plugins: [react(), tailwindcss(), listServer()],
        resolve: { alias: { lib: path.join(root, "src/lib") } },
        server: { host: "127.0.0.1", port: pagesPort(), strictPort: true, fs: { allow: [root] } },
        logLevel: "warn",
    });
    await server.listen();
    browser = await chromium.launch();
});

afterAll(async () => {
    await browser?.close();
    await server?.close();
});

const baseUrl = () => `http://127.0.0.1:${pagesPort()}`;

const openPage = async (which, timezoneId = "Europe/Paris") => {
    const context = await browser.newContext({ timezoneId, locale: "fr-FR" });
    const page = await context.newPage();
    const failures = [];
    page.on("pageerror", (error) => failures.push(String(error)));
    await page.goto(`${baseUrl()}/?case=${which}`);
    await page.waitForSelector("tbody tr[data-ref]", { timeout: 60000 });
    return { page, context, failures };
};

const refs = (page) => page.locator("tbody tr[data-ref]")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-ref")));

const filterBox = (page, label) => page.getByLabel(`Filtrer ${label}`, { exact: true });

const applyFilter = async (page, label, text) => {
    const box = filterBox(page, label);
    await box.focus();
    await box.fill(text);
    await page.keyboard.press("Enter");
};

const focusedLabel = (page) => page.evaluate(() => (
    document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent
));

describe("client mode", () => {
    it("sorts and filters from the keyboard, and keeps it across a reload", async () => {
        const { page, context, failures } = await openPage("client");

        await page.locator("[data-sort-key='total_ht']").focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("ArrowDown");
        expect(await focusedLabel(page)).toBe("Filtrer Amount excl. tax");
        await page.keyboard.type("<100");
        await page.keyboard.press("Enter");

        const under100 = ["AV2603-0001", "FA2604-0002", "FA2603-0010", "FA2603-0002", "FA2604-0004"];
        await expect.poll(() => refs(page)).toEqual(under100);
        expect(await page.getByRole("status").first().textContent()).toBe("5 sur 10 lignes");

        await page.keyboard.press("Escape");
        expect(await page.evaluate(() => document.activeElement?.dataset.sortKey)).toBe("total_ht");

        await page.reload();
        await expect.poll(() => refs(page)).toEqual(under100);
        expect(await filterBox(page, "Amount excl. tax").inputValue()).toBe("<100");
        expect(await page.locator("th[aria-sort='ascending']").textContent()).toContain("Amount excl. tax");

        // "0" under VAT keeps the 0 % rows only.
        await applyFilter(page, "VAT", "0");
        await expect.poll(() => refs(page)).toEqual(["FA2604-0002"]);

        // Delete on the header clears that column's filter.
        await page.locator("[data-sort-key='total_ht']").focus();
        await page.keyboard.press("Delete");
        await expect.poll(() => refs(page)).toEqual(["FA2604-0002", "FA2603-0003"]);

        expect(failures).toEqual([]);
        await context.close();
    });

    for (const timezoneId of ["America/Los_Angeles", "Pacific/Auckland"]) {
        it(`filters dates on the right day in ${timezoneId}`, async () => {
            const { page, context, failures } = await openPage("client", timezoneId);

            await applyFilter(page, "Date", "<15/03/2026");
            await expect.poll(() => refs(page)).toEqual(["FA2603-0001", "FA2603-0002", "FA2603-0003"]);
            await applyFilter(page, "Date", "15/03/2026");
            await expect.poll(() => refs(page)).toEqual(["FA2603-0004"]);
            await applyFilter(page, "Date", "04/2026");
            await expect.poll(() => refs(page)).toEqual(["FA2604-0001", "FA2604-0002", "FA2604-0003", "FA2604-0004"]);

            expect(failures).toEqual([]);
            await context.close();
        });
    }

    it("filters a status on several ticked values", async () => {
        const { page, context, failures } = await openPage("client");

        await filterBox(page, "Status").click();
        await page.getByRole("checkbox", { name: "Validated" }).check();
        await page.getByRole("checkbox", { name: "Paid" }).check();
        await expect.poll(() => refs(page)).toEqual([
            "FA2603-0001", "FA2603-0002", "FA2603-0003", "FA2603-0010",
            "AV2603-0001", "FA2604-0002", "FA2604-0003",
        ]);

        expect(failures).toEqual([]);
        await context.close();
    });
});

describe("server mode", () => {
    it("loses a comparison written in the value, as the transport strips tags", () => {
        expect(stripTags("<50")).toBe("");
        expect(stripTags(">=1000")).toBe(">=1000");
    });

    it("sends <50 and >=1000 with the operator in the parameter name", async () => {
        const { page, context, failures } = await openPage("server");
        const queries = [];
        page.on("request", (request) => {
            if (request.url().includes("/api/invoices")) queries.push(decodeURIComponent(new URL(request.url()).search));
        });

        await applyFilter(page, "Amount excl. tax", "<50");
        await expect.poll(() => refs(page)).toEqual(["FA2603-0002", "FA2603-0010", "AV2603-0001", "FA2604-0002"]);
        expect(queries.at(-1)).toBe("?filter[total_ht][lt]=50");
        expect(await page.getByRole("status").first().textContent()).toBe("4 ligne(s)");

        await applyFilter(page, "Amount excl. tax", ">=1000");
        await expect.poll(() => refs(page)).toEqual(["FA2603-0001", "FA2603-0004", "FA2604-0003"]);
        expect(queries.at(-1)).toBe("?filter[total_ht][gte]=1000");

        await filterBox(page, "Status").click();
        await page.getByRole("checkbox", { name: "Validated" }).check();
        await expect.poll(() => refs(page)).toEqual(["FA2604-0003"]);
        await page.keyboard.press("Escape");

        await page.locator("[data-sort-key='total_ht']").click();
        await page.locator("[data-sort-key='total_ht']").click();
        await expect.poll(() => queries.at(-1)).toBe(
            "?filter[total_ht][gte]=1000&filter[status][in][]=1&sort=total_ht&order=desc"
        );

        expect(failures).toEqual([]);
        await context.close();
    });
});
