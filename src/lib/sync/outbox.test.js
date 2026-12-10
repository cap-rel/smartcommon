import "fake-indexeddb/auto";

import { describe, it, expect, vi, beforeEach } from "vitest";

// The upload queue pulls useApi from the hooks barrel; the outbox engine only
// needs its module-level onUploadResolved, so the barrel is stubbed.
vi.mock("lib/hooks", () => ({ useApi: () => ({}) }));

import {
    OUTBOX_STATUS,
    OUTBOX_ERROR_CLASS,
    classifyOutboxError,
    countOutbox,
    discardOutbox,
    drainOutbox,
    enqueueOutbox,
    getOutboxRecords,
    pruneOutbox,
    registerOutboxSender,
    resolveOutboxUpload,
    retryOutbox,
    setOutboxApi,
    subscribeOutboxWork,
    __resetOutboxForTests,
} from "./outbox";

const httpError = (status, message = "boom") => {
    const err = new Error(message);
    err.response = { status };
    return err;
};

const statusOf = async (key) => (await getOutboxRecords()).find((record) => record.key === key)?.status;

beforeEach(async () => {
    await __resetOutboxForTests();
});

describe("classifyOutboxError", () => {
    it("treats a missing status, aborts and timeouts as transient", () => {
        expect(classifyOutboxError(new TypeError("Failed to fetch"))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
        expect(classifyOutboxError(Object.assign(new Error("x"), { name: "AbortError" }))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
        expect(classifyOutboxError(Object.assign(new Error("x"), { name: "TimeoutError" }))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
    });

    it("sorts the HTTP statuses", () => {
        expect(classifyOutboxError(httpError(401))).toBe(OUTBOX_ERROR_CLASS.AUTH);
        expect(classifyOutboxError(httpError(403))).toBe(OUTBOX_ERROR_CLASS.FORBIDDEN);
        for (const status of [408, 425, 429, 500, 502, 503]) {
            expect(classifyOutboxError(httpError(status))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
        }
        for (const status of [400, 404, 409, 422]) {
            expect(classifyOutboxError(httpError(status))).toBe(OUTBOX_ERROR_CLASS.PERMANENT);
        }
        expect(classifyOutboxError({ status: 400 })).toBe(OUTBOX_ERROR_CLASS.PERMANENT);
    });

    it("lets a sender force the class", () => {
        const err = Object.assign(httpError(409), { outboxClass: OUTBOX_ERROR_CLASS.TRANSIENT });
        expect(classifyOutboxError(err)).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
    });
});

describe("enqueueOutbox", () => {
    it("persists a pending record with a generated key", async () => {
        const record = await enqueueOutbox({ kind: "temperature", payload: { t: 3 } });
        expect(record.key).toMatch(/^[0-9a-f-]{36}$/);
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
        const stored = await getOutboxRecords();
        expect(stored).toHaveLength(1);
        expect(stored[0].payload).toEqual({ t: 3 });
    });

    it("requires a kind", async () => {
        await expect(enqueueOutbox({ payload: {} })).rejects.toThrow(TypeError);
    });

    it("replaces a pending record enqueued again with the same key", async () => {
        const first = await enqueueOutbox({ kind: "dlc", key: "k1", payload: { v: 1 } });
        const second = await enqueueOutbox({ kind: "dlc", key: "k1", payload: { v: 2 } });
        expect(second.createdAt).toBe(first.createdAt);
        const stored = await getOutboxRecords();
        expect(stored).toHaveLength(1);
        expect(stored[0].payload).toEqual({ v: 2 });
    });

    it("never resurrects a synced record", async () => {
        registerOutboxSender("dlc", async () => ({ id: 7 }));
        await enqueueOutbox({ kind: "dlc", key: "k1", payload: { v: 1 } });
        await drainOutbox();
        const again = await enqueueOutbox({ kind: "dlc", key: "k1", payload: { v: 2 } });
        expect(again.status).toBe(OUTBOX_STATUS.SYNCED);
        expect(again.payload).toEqual({ v: 1 });
    });

    it("notifies the work listeners only for a sendable record", async () => {
        const work = vi.fn();
        subscribeOutboxWork(work);
        await enqueueOutbox({ kind: "dlc", payload: {}, uploads: ["p1"] });
        await new Promise((r) => setTimeout(r, 20));
        expect(work).not.toHaveBeenCalled();
        await enqueueOutbox({ kind: "dlc", payload: {} });
        await vi.waitFor(() => expect(work).toHaveBeenCalledTimes(1));
    });
});

describe("drainOutbox", () => {
    it("sends the pending records oldest first and stores the result", async () => {
        const order = [];
        registerOutboxSender("t", async (record) => {
            order.push(record.payload.n);
            return { id: record.payload.n * 10 };
        });
        await enqueueOutbox({ kind: "t", key: "a", payload: { n: 1 } });
        await enqueueOutbox({ kind: "t", key: "b", payload: { n: 2 } });

        const summary = await drainOutbox();

        expect(summary).toEqual({ sent: 2, failed: 0, skipped: 0, stopped: null });
        expect(order).toEqual([1, 2]);
        const records = await getOutboxRecords();
        expect(records.map((r) => r.status)).toEqual([OUTBOX_STATUS.SYNCED, OUTBOX_STATUS.SYNCED]);
        expect(records[0].result).toEqual({ id: 10 });
        expect(records[0].syncedAt).toBeTypeOf("number");
    });

    it("hands the api to the sender", async () => {
        const api = { marker: true };
        setOutboxApi(api);
        const sender = vi.fn(async () => null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", payload: {} });
        await drainOutbox();
        expect(sender.mock.calls[0][1]).toEqual({ api });
    });

    it("stops on a transient failure and keeps the order", async () => {
        const sender = vi.fn()
            .mockRejectedValueOnce(httpError(503))
            .mockResolvedValue(null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });
        await enqueueOutbox({ kind: "t", key: "b", payload: {} });

        const summary = await drainOutbox();

        expect(summary.stopped).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
        expect(sender).toHaveBeenCalledTimes(1);
        const [a, b] = await getOutboxRecords();
        expect(a.status).toBe(OUTBOX_STATUS.PENDING);
        expect(a.attempts).toBe(1);
        expect(a.lastError).toContain("503");
        expect(b.status).toBe(OUTBOX_STATUS.PENDING);
        expect(b.attempts).toBe(0);

        const next = await drainOutbox();
        expect(next.sent).toBe(2);
    });

    it("stops on 401 and 403 without marking the record in error", async () => {
        for (const [status, expected] of [[401, OUTBOX_ERROR_CLASS.AUTH], [403, OUTBOX_ERROR_CLASS.FORBIDDEN]]) {
            await __resetOutboxForTests();
            registerOutboxSender("t", async () => {
                throw httpError(status);
            });
            await enqueueOutbox({ kind: "t", key: "a", payload: {} });
            const summary = await drainOutbox();
            expect(summary.stopped).toBe(expected);
            expect(await statusOf("a")).toBe(OUTBOX_STATUS.PENDING);
        }
    });

    it("marks a rejected record in error and goes on with the next one", async () => {
        const sender = vi.fn()
            .mockRejectedValueOnce(httpError(422, "temperature missing"))
            .mockResolvedValue(null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });
        await enqueueOutbox({ kind: "t", key: "b", payload: {} });

        const summary = await drainOutbox();

        expect(summary).toEqual({ sent: 1, failed: 1, skipped: 0, stopped: null });
        const [a, b] = await getOutboxRecords();
        expect(a.status).toBe(OUTBOX_STATUS.ERROR);
        expect(a.lastStatus).toBe(422);
        expect(a.lastError).toBe("422 temperature missing");
        expect(b.status).toBe(OUTBOX_STATUS.SYNCED);

        // An error record is never retried on its own.
        await drainOutbox();
        expect(sender).toHaveBeenCalledTimes(2);
    });

    it("leaves a record pending when its kind has no sender", async () => {
        await enqueueOutbox({ kind: "unknown", key: "a", payload: {} });
        const summary = await drainOutbox();
        expect(summary.skipped).toBe(1);
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.PENDING);
    });

    it("shares one run between concurrent calls", async () => {
        let release;
        const sender = vi.fn(() => new Promise((resolve) => {
            release = resolve;
        }));
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", payload: {} });

        const first = drainOutbox();
        const second = drainOutbox();
        expect(second).toBe(first);
        await vi.waitFor(() => expect(sender).toHaveBeenCalledTimes(1));
        expect(await getOutboxRecords()).toEqual([expect.objectContaining({ status: OUTBOX_STATUS.SYNCING })]);
        release(null);
        await first;
        expect(sender).toHaveBeenCalledTimes(1);
    });
});

describe("uploads", () => {
    it("blocks a record until every upload is resolved, then sends the upload ids", async () => {
        const sender = vi.fn(async () => null);
        registerOutboxSender("dlc", sender);
        await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1", "p2"] });
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.BLOCKED);

        await drainOutbox();
        expect(sender).not.toHaveBeenCalled();

        await resolveOutboxUpload("p1", "u1");
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.BLOCKED);
        await resolveOutboxUpload("p2", "u2");
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.PENDING);

        await drainOutbox();
        expect(sender.mock.calls[0][0].uploads).toEqual({ p1: "u1", p2: "u2" });
    });

    it("uses an upload resolved before the record was enqueued", async () => {
        await resolveOutboxUpload("p1", "u1");
        const record = await enqueueOutbox({ kind: "dlc", payload: {}, uploads: ["p1"] });
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
        expect(record.uploads).toEqual({ p1: "u1" });
    });
});

describe("retry, discard, prune, count", () => {
    it("retries an error record", async () => {
        const sender = vi.fn().mockRejectedValueOnce(httpError(400)).mockResolvedValue(null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });
        await drainOutbox();
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.ERROR);

        await retryOutbox("a");
        const [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
        expect(record.attempts).toBe(0);

        await drainOutbox();
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.SYNCED);
    });

    it("discards a record", async () => {
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });
        expect(await discardOutbox("a")).toBe(true);
        expect(await getOutboxRecords()).toEqual([]);
    });

    it("prunes the old synced records only", async () => {
        registerOutboxSender("t", async () => null);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });
        await drainOutbox();
        await enqueueOutbox({ kind: "t", key: "b", payload: {} });

        expect(await pruneOutbox(60 * 1000)).toBe(0);
        await new Promise((r) => setTimeout(r, 5));
        expect(await pruneOutbox(1)).toBe(1);
        expect((await getOutboxRecords()).map((r) => r.key)).toEqual(["b"]);
    });

    it("counts every status", () => {
        expect(countOutbox([{ status: "pending" }, { status: "error" }, { status: "pending" }])).toEqual({
            blocked: 0,
            pending: 2,
            syncing: 0,
            synced: 0,
            error: 1,
        });
    });
});
