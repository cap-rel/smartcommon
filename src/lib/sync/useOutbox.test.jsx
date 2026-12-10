import "fake-indexeddb/auto";

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const apiMock = { private: { post: vi.fn() } };

vi.mock("lib/hooks", () => ({ useApi: () => apiMock }));

import { useOutbox } from "./useOutbox";
import { OUTBOX_STATUS, OUTBOX_STOP_REASON, enqueueOutbox, registerOutboxSender, __resetOutboxForTests } from "./outbox";

const setOnline = (value) => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });
};

const httpError = (status) => Object.assign(new Error("boom"), { response: { status } });

beforeEach(async () => {
    setOnline(true);
    await __resetOutboxForTests();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("useOutbox", () => {
    it("sends what was pending at mount and exposes the counts", async () => {
        const sender = vi.fn(async (record, { api }) => {
            expect(api).toBe(apiMock);
            return { id: 1 };
        });
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", payload: { a: 1 } });

        const { result } = renderHook(() => useOutbox({ pollMs: 0 }));

        await waitFor(() => expect(result.current.counts[OUTBOX_STATUS.SYNCED]).toBe(1));
        expect(sender).toHaveBeenCalledTimes(1);
        expect(result.current.pendingCount).toBe(0);
        expect(result.current.lastDrain).toEqual(expect.objectContaining({ sent: 1, stopped: null }));
    });

    it("sends a record as soon as it is enqueued", async () => {
        const sender = vi.fn(async () => null);
        registerOutboxSender("t", sender);
        const { result } = renderHook(() => useOutbox({ pollMs: 0 }));

        await act(async () => {
            await result.current.enqueue({ kind: "t", payload: {} });
        });

        await waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(result.current.counts[OUTBOX_STATUS.SYNCED]).toBe(1));
    });

    it("waits for the network, then sends on the online event", async () => {
        setOnline(false);
        const sender = vi.fn(async () => null);
        registerOutboxSender("t", sender);
        const { result } = renderHook(() => useOutbox({ pollMs: 0 }));

        await act(async () => {
            await result.current.enqueue({ kind: "t", payload: {} });
        });
        await waitFor(() => expect(result.current.pendingCount).toBe(1));
        expect(sender).not.toHaveBeenCalled();

        setOnline(true);
        act(() => {
            window.dispatchEvent(new Event("online"));
        });

        await waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
    });

    it("does not loop on a transient failure, the poll retries it", async () => {
        const sender = vi.fn()
            .mockRejectedValueOnce(httpError(503))
            .mockResolvedValue(null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", payload: {} });

        const { result } = renderHook(() => useOutbox({ pollMs: 400, jitterMs: 0 }));

        await waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(result.current.lastDrain?.stopped).toBe("transient"));
        // No immediate re-drain from the drain's own writes.
        await new Promise((r) => setTimeout(r, 150));
        expect(sender).toHaveBeenCalledTimes(1);

        await waitFor(() => expect(sender).toHaveBeenCalledTimes(2), { timeout: 2000 });
        await waitFor(() => expect(result.current.counts[OUTBOX_STATUS.SYNCED]).toBe(1));
    });

    it("tells drainNow callers that nothing was tried offline", async () => {
        setOnline(false);
        const sender = vi.fn(async () => null);
        registerOutboxSender("t", sender);
        const { result } = renderHook(() => useOutbox({ autoDrain: false }));

        let summary;
        await act(async () => {
            summary = await result.current.drainNow();
        });

        expect(summary.stopped).toBe(OUTBOX_STOP_REASON.OFFLINE);
        expect(sender).not.toHaveBeenCalled();
    });

    it("does not send with autoDrain off", async () => {
        const sender = vi.fn(async () => null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", payload: {} });

        const { result } = renderHook(() => useOutbox({ autoDrain: false }));

        await waitFor(() => expect(result.current.pendingCount).toBe(1));
        await new Promise((r) => setTimeout(r, 20));
        expect(sender).not.toHaveBeenCalled();

        await act(async () => {
            await result.current.drainNow();
        });
        expect(sender).toHaveBeenCalledTimes(1);
    });
});
