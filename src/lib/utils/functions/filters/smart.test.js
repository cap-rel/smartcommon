import { describe, it, expect } from "vitest";

// useFilter calls no React hook: a plain function under a hook-like name.
import { useFilter as createFilter } from "./smart";

const search = (attributes, list, text) => createFilter(attributes).searchBarFilter(list, text, text);

describe("useFilter - search bar", () => {
    it("finds an item by a text field, case and spaces ignored", () => {
        const list = [{ name: "Dupont et fils" }, { name: "Martin" }];
        expect(search({ name: { type: "varchar" } }, list, "dupontET")).toEqual([list[0]]);
    });

    it("leaves out a field whose searchall is off, Dolibarr style", () => {
        const list = [{ ref: "PR001", note: "PR001" }];
        expect(search({ ref: { type: "varchar", searchall: 0 }, note: { type: "text", searchall: false } }, list, "PR001")).toEqual([]);
        expect(search({ ref: { type: "varchar", searchall: 1 } }, list, "PR001")).toEqual(list);
    });

    it("searches the Dolibarr real and pricecy types", () => {
        const list = [{ rate: 12.5, amount: "10:EUR" }];
        expect(search({ rate: { type: "real" } }, list, "12.5")).toEqual(list);
        expect(search({ amount: { type: "pricecy" } }, list, "10EUR")).toEqual(list);
        expect(search({ amount: { type: "pricecy" } }, list, "10")).toEqual(list);
    });

    it("does not crash on null fields or a numeric double", () => {
        const list = [{ name: null, tags: null, size: 3.2, amount: null }];
        const attributes = { name: { type: "varchar" }, tags: { type: "array" }, size: { type: "double" }, amount: { type: "pricecy" } };
        expect(search(attributes, list, "3.2")).toEqual(list);
    });

    it("searches every part of a multi-valued field", () => {
        const list = [{ tags: ["urgent", "client"] }];
        expect(search({ tags: { type: "multiSelect" } }, list, "client")).toEqual(list);
    });

    it("keeps unknown and secret types out of the search", () => {
        const list = [{ custom: "abc", secret: "abc" }];
        expect(search({ custom: { type: "custom" }, secret: { type: "password" } }, list, "abc")).toEqual([]);
    });
});
