import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("lib/hooks", async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useLibConfig: () => ({}) };
});

import { local, session } from "lib/utils";

import { useGlobalStatesContext } from "./context";

describe("useGlobalStatesContext", () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
    });

    it("uses initialStates as defaults under the stored values", () => {
        local.set("global", { theme: "dark" });

        const { result } = renderHook(() => useGlobalStatesContext({ initialStates: { theme: "light", count: 0 } }));

        expect(result.current.get("theme")).toBe("dark");
        expect(result.current.get("count")).toBe(0);
    });

    it("stores the result of an updater function, not the function", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.local.set("count", 1));
        act(() => result.current.local.set("count", (prev) => prev + 1));

        expect(result.current.get("count")).toBe(2);
        expect(local.get("global")).toEqual({ count: 2 });
    });

    it("unsets a stored path without touching a sibling sharing its prefix", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.session.set("first", "a"));
        act(() => result.current.session.set("firstname", "Ada"));
        act(() => result.current.unset("first"));

        expect(session.get("global")).toEqual({ firstname: "Ada" });
        expect(result.current.get("firstname")).toBe("Ada");
    });

    it("skips the storage write when the same value is set in the same storage", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.local.set("user", { name: "Ada" }));

        const setItem = vi.spyOn(Storage.prototype, "setItem");
        const valuesBefore = result.current.values;
        act(() => result.current.local.set("user", { name: "Ada" }));

        expect(setItem).not.toHaveBeenCalled();
        expect(result.current.values).toBe(valuesBefore);
        setItem.mockRestore();
    });

    it("still writes a changed value", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.local.set("count", 1));
        act(() => result.current.local.set("count", 2));

        expect(local.get("global")).toEqual({ count: 2 });
    });

    it("moves an unchanged value to another storage", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.session.set("theme", "dark"));
        act(() => result.current.local.set("theme", "dark"));

        expect(local.get("global")).toEqual({ theme: "dark" });
        expect(session.get("global")).toEqual({});
    });

    it("drops a stored value set again in memory", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.local.set("theme", "dark"));
        act(() => result.current.set("theme", "dark"));

        expect(local.get("global")).toEqual({});
        expect(result.current.get("theme")).toBe("dark");
    });

    it("writes again when the stored copy differs from the state", () => {
        const { result } = renderHook(() => useGlobalStatesContext());

        act(() => result.current.local.set("theme", "dark"));
        local.set("global", { theme: "light" });
        act(() => result.current.local.set("theme", "dark"));

        expect(local.get("global")).toEqual({ theme: "dark" });
    });
});
