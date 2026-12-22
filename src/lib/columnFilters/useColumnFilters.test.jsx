import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { loadColumnViewState, useColumnFilters } from "./index";

const columns = [
    { key: "ref", type: "code" },
    { key: "amount", type: "amount" },
];
const rows = [
    { id: 1, ref: "FA1", amount: "10" },
    { id: 2, ref: "FA2", amount: "200" },
];
const KEY = "test.view";
const defaultFilters = [{ key: "amount", op: "gt", value: "5" }];
const defaultSort = { key: "ref", dir: "asc" };

const mount = (options = {}) => renderHook(() => useColumnFilters({
    columns,
    rows,
    storageKey: KEY,
    defaultFilters,
    defaultSort,
    ...options,
}));

beforeEach(() => { window.localStorage.clear(); });

describe("useColumnFilters view reset", () => {
    it("keeps nothing while the view is the default one", () => {
        const { result } = mount();
        expect(result.current.isDefaultView).toBe(true);
        act(() => result.current.setSort({ key: "ref", dir: "desc" }));
        expect(result.current.isDefaultView).toBe(false);
        expect(loadColumnViewState(KEY)?.sort).toEqual({ key: "ref", dir: "desc" });
        act(() => result.current.setSort({ key: "ref", direction: "asc" }));
        expect(result.current.isDefaultView).toBe(true);
        expect(loadColumnViewState(KEY)).toBeNull();
    });

    it("goes back to the default filters and sort and drops the kept state", () => {
        const { result, unmount } = mount();
        act(() => result.current.setColumnFilters("ref", [{ key: "ref", op: "startsWith", value: "FA2" }]));
        act(() => result.current.setSort({ key: "amount", dir: "desc" }));
        expect(result.current.rows.map((row) => row.id)).toEqual([2]);
        unmount();

        // Reloaded: the kept state comes back, then the reset drops it.
        const second = mount();
        expect(second.result.current.filters).toHaveLength(2);
        expect(second.result.current.sort.key).toBe("amount");
        act(() => second.result.current.resetView());
        expect(second.result.current.filters).toEqual(defaultFilters);
        expect(second.result.current.sort).toEqual(defaultSort);
        expect(second.result.current.isDefaultView).toBe(true);
        expect(loadColumnViewState(KEY)).toBeNull();
    });
});
