import { describe, it, expect, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { renderHook, act } from "@testing-library/react";

// Only the library config is replaced: the hook reads its debug flags.
vi.mock("lib/hooks", async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useLibConfig: () => ({}) };
});

import { useNavigationContext } from "./context";

const wrapper = ({ children }) => <MemoryRouter initialEntries={["/home"]}>{children}</MemoryRouter>;

describe("useNavigationContext history", () => {
    it("starts with the current location", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        expect(result.current.history.map((l) => l.pathname)).toEqual(["/home"]);
    });

    it("records each visited location once, oldest first", () => {
        const { result, rerender } = renderHook(() => useNavigationContext(), { wrapper });

        act(() => result.current.to("/clients"));
        act(() => result.current.to("/clients/42"));
        rerender();

        expect(result.current.history.map((l) => l.pathname)).toEqual(["/home", "/clients", "/clients/42"]);
    });

    it("keeps the last 50 locations", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        for (let i = 0; i < 60; i++) {
            act(() => result.current.to(`/page/${i}`));
        }

        expect(result.current.history).toHaveLength(50);
        expect(result.current.history.at(-1).pathname).toBe("/page/59");
    });
});

describe("useNavigationContext query()", () => {
    it("navigates with the query string built from an object, nil values dropped", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        act(() => result.current.query({ page: 2, tag: ["a", "b"], empty: null }).to("/clients"));

        expect(result.current.location.pathname).toBe("/clients");
        expect(result.current.location.search).toBe("?page=2&tag=a&tag=b");
    });

    it("replaces the query of the target and keeps its hash", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        act(() => result.current.query("q=ada").to("/clients?old=1#top"));

        expect(result.current.location.search).toBe("?q=ada");
        expect(result.current.location.hash).toBe("#top");
    });

    it("clears the query with an empty object", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        act(() => result.current.to("/clients?page=3"));
        act(() => result.current.query({}).to());

        expect(result.current.location.pathname).toBe("/clients");
        expect(result.current.location.search).toBe("");
    });

    it("chains with state() and replace()", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        act(() => result.current.to("/list"));
        act(() => result.current.query({ id: 7 }).state({ from: "list" }).replace().to("/detail"));

        expect(result.current.location.search).toBe("?id=7");
        expect(result.current.location.state).toEqual({ from: "list" });
        expect(result.current.history.map((l) => l.pathname)).toEqual(["/home", "/list", "/detail"]);
    });

    it("does not leak the query into a later to() of the base builder", () => {
        const { result } = renderHook(() => useNavigationContext(), { wrapper });

        act(() => result.current.query({ id: 7 }));
        act(() => result.current.to("/clients"));

        expect(result.current.location.search).toBe("");
    });
});
