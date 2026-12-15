import "fake-indexeddb/auto";

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The upload queue pulls useApi from the hooks barrel; the outbox engine only
// needs its module-level onUploadResolved, so the barrel is stubbed.
vi.mock("lib/hooks", () => ({ useApi: () => ({}) }));

import Dexie from "dexie";

import { getLogoutEntries } from "lib/logout/registry";

import {
    OUTBOX_STATUS,
    OUTBOX_ERROR_CLASS,
    OUTBOX_STOP_REASON,
    OUTBOX_DRAIN_LOCK,
    OUTBOX_DB_NAME,
    classifyOutboxError,
    countOutbox,
    discardOutbox,
    drainOutbox,
    enqueueOutbox,
    failOutboxUpload,
    getOutboxRecords,
    getOutboxSnapshot,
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

// A sender whose calls wait until the test releases them, one by one.
const gatedSender = () => {
    const releases = [];
    const sender = vi.fn((record) => new Promise((resolve, reject) => {
        releases.push({ record, resolve, reject });
    }));
    return { sender, releases };
};

const outboxLogoutEntry = () => getLogoutEntries().find((entry) => entry.id === "smartcommon.outbox");

describe("classifyOutboxError - errors a retry cannot fix", () => {
    it("marks a bug in the sender as permanent", () => {
        expect(classifyOutboxError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(OUTBOX_ERROR_CLASS.PERMANENT);
        expect(classifyOutboxError(new ReferenceError("x is not defined"))).toBe(OUTBOX_ERROR_CLASS.PERMANENT);
        expect(classifyOutboxError(Object.assign(new Error("could not be cloned"), { name: "DataCloneError" }))).toBe(OUTBOX_ERROR_CLASS.PERMANENT);
    });

    it("keeps the fetch failures of every browser and the useApi blocks transient", () => {
        for (const message of ["Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"]) {
            expect(classifyOutboxError(new TypeError(message))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
        }
        expect(classifyOutboxError(Object.assign(new Error("Circuit breaker open - requests blocked"), { circuitOpen: true }))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
        expect(classifyOutboxError(new Error("No internet connection"))).toBe(OUTBOX_ERROR_CLASS.TRANSIENT);
    });
});

describe("drainOutbox - robustness", () => {
    it("does not let a sender bug block the records behind it", async () => {
        const sender = vi.fn()
            .mockImplementationOnce(async (record) => record.payload.missing.id)
            .mockResolvedValue(null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });
        await enqueueOutbox({ kind: "t", key: "b", payload: {} });

        const summary = await drainOutbox();

        expect(summary).toEqual({ sent: 1, failed: 1, skipped: 0, stopped: null });
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.ERROR);
        expect(await statusOf("b")).toBe(OUTBOX_STATUS.SYNCED);
    });

    it("keeps a record synced when its sender returns a value IndexedDB cannot store", async () => {
        registerOutboxSender("t", async () => ({ id: 1, read: () => 1 }));
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });

        const summary = await drainOutbox();

        expect(summary.sent).toBe(1);
        const [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.SYNCED);
        expect(record.result).toBeNull();
    });

    it("never sends a record discarded during the drain", async () => {
        const { sender, releases } = gatedSender();
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: { n: 1 } });
        await enqueueOutbox({ kind: "t", key: "b", payload: { n: 2 } });

        const run = drainOutbox();
        await vi.waitFor(() => expect(releases).toHaveLength(1));
        expect(await discardOutbox("b")).toBe(true);
        releases[0].resolve(null);
        const summary = await run;

        expect(sender).toHaveBeenCalledTimes(1);
        expect(summary.sent).toBe(1);
        expect((await getOutboxRecords()).map((r) => r.key)).toEqual(["a"]);
    });

    it("sends the replacement of a record re-enqueued during the drain", async () => {
        const { sender, releases } = gatedSender();
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: { v: 1 } });
        await enqueueOutbox({ kind: "t", key: "b", payload: { v: 1 } });

        const run = drainOutbox();
        await vi.waitFor(() => expect(releases).toHaveLength(1));
        await enqueueOutbox({ kind: "t", key: "b", payload: { v: 2 } });
        releases[0].resolve(null);
        await vi.waitFor(() => expect(releases).toHaveLength(2));
        expect(releases[1].record.payload).toEqual({ v: 2 });
        releases[1].resolve(null);
        await run;

        const b = (await getOutboxRecords()).find((r) => r.key === "b");
        expect(b.status).toBe(OUTBOX_STATUS.SYNCED);
        expect(b.payload).toEqual({ v: 2 });
    });

    it("sends in the same run a record enqueued while it was running", async () => {
        const { sender, releases } = gatedSender();
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });

        const run = drainOutbox();
        await vi.waitFor(() => expect(releases).toHaveLength(1));
        await enqueueOutbox({ kind: "t", key: "b", payload: {} });
        // What the work listeners of useOutbox do on enqueue.
        expect(drainOutbox()).toBe(run);
        releases[0].resolve(null);
        await vi.waitFor(() => expect(releases).toHaveLength(2));
        releases[1].resolve(null);

        expect(await run).toEqual({ sent: 2, failed: 0, skipped: 0, stopped: null });
        expect(await statusOf("b")).toBe(OUTBOX_STATUS.SYNCED);
    });

    it("counts a record without sender once, whatever the passes", async () => {
        const { sender, releases } = gatedSender();
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "unknown", key: "u", payload: {} });
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });

        const run = drainOutbox();
        await vi.waitFor(() => expect(releases).toHaveLength(1));
        drainOutbox();
        releases[0].resolve(null);

        expect((await run).skipped).toBe(1);
    });

    it("lets the next session drain at once when the previous one is purged mid-send", async () => {
        const { sender, releases } = gatedSender();
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });

        const oldRun = drainOutbox();
        await vi.waitFor(() => expect(releases).toHaveLength(1));
        // What lib/logout does: the module purge, then the database deleted.
        await outboxLogoutEntry().purge();
        await Dexie.delete(OUTBOX_DB_NAME);

        // Next account: a fresh run, not the previous account's.
        await enqueueOutbox({ kind: "t", key: "b", payload: {} });
        const newRun = drainOutbox();
        expect(newRun).not.toBe(oldRun);
        await vi.waitFor(() => expect(releases).toHaveLength(2));
        releases[1].resolve(null);
        expect((await newRun).sent).toBe(1);

        // The old send settles late: no trace in the new session.
        releases[0].resolve(null);
        await oldRun;
        await new Promise((r) => setTimeout(r, 20));
        expect(getOutboxSnapshot().lastDrain).toEqual(expect.objectContaining({ sent: 1 }));
        expect(await statusOf("a")).toBeUndefined();
    });
});

describe("drainOutbox - one drain across tabs", () => {
    const setLocks = (locks) => {
        Object.defineProperty(window.navigator, "locks", { configurable: true, value: locks });
    };

    afterEach(() => {
        setLocks(undefined);
    });

    it("skips the run when another tab holds the drain lock", async () => {
        const request = vi.fn((name, options, callback) => callback(null));
        setLocks({ request });
        const sender = vi.fn(async () => null);
        registerOutboxSender("t", sender);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });

        const summary = await drainOutbox();

        expect(summary.stopped).toBe(OUTBOX_STOP_REASON.BUSY);
        expect(sender).not.toHaveBeenCalled();
        expect(request).toHaveBeenCalledWith(OUTBOX_DRAIN_LOCK, { ifAvailable: true }, expect.any(Function));
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.PENDING);
    });

    it("sends under the lock when it is free", async () => {
        setLocks({ request: vi.fn((name, options, callback) => callback({ name })) });
        registerOutboxSender("t", async () => null);
        await enqueueOutbox({ kind: "t", key: "a", payload: {} });

        expect((await drainOutbox()).sent).toBe(1);
    });
});

describe("uploads - transactions and failures", () => {
    it("never leaves a record blocked when its upload resolves while it is enqueued", async () => {
        // The upload is acknowledged right when enqueueOutbox looks it up:
        // before its record is written, after the lookup found nothing.
        const realGet = IDBObjectStore.prototype.get;
        let racing = null;
        const spy = vi.spyOn(IDBObjectStore.prototype, "get").mockImplementation(function (key) {
            const request = realGet.call(this, key);
            if (racing === null && this.name === "uploads" && key === "p-race") {
                // Right when the lookup has answered "not uploaded yet", from
                // a plain IndexedDB event (outside Dexie's transaction zone),
                // as the upload queue's own callback would run.
                racing = new Promise((resolve, reject) => {
                    request.addEventListener("success", () => {
                        resolveOutboxUpload("p-race", "u-race").then(resolve, reject);
                    });
                });
            }
            return request;
        });
        try {
            await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p-race"] });
            expect(racing).not.toBeNull();
            await racing;
        } finally {
            spy.mockRestore();
        }

        const [record] = await getOutboxRecords();
        expect(record.uploads).toEqual({ "p-race": "u-race" });
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
    });

    it("sets a record to error when its upload fails, and revives it when the file goes through after all", async () => {
        await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1", "p2"] });
        await resolveOutboxUpload("p1", "u1");

        await failOutboxUpload("p2", "max_retries (500 boom)");
        let [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.ERROR);
        expect(record.uploadErrors).toEqual({ p2: "max_retries (500 boom)" });
        expect(record.lastError).toContain("p2");

        await resolveOutboxUpload("p2", "u2");
        [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
        expect(record.uploads).toEqual({ p1: "u1", p2: "u2" });
        expect(record.uploadErrors).toEqual({});
        expect(record.lastError).toBeNull();
    });

    it("does not revive a record the server refused when one of its uploads resolves again", async () => {
        registerOutboxSender("dlc", async () => {
            throw httpError(422);
        });
        await resolveOutboxUpload("p1", "u1");
        await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1"] });
        await drainOutbox();
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.ERROR);

        await resolveOutboxUpload("p1", "u1");
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.ERROR);
    });

    it("sets a record to error when the upload was acknowledged without an upload_id", async () => {
        await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1"] });
        await resolveOutboxUpload("p1", null);
        const [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.ERROR);
        expect(record.uploadErrors.p1).toContain("upload_id");
    });

    it("sets to error a record enqueued after its upload failed", async () => {
        await failOutboxUpload("p1", "http_4xx (413 too big)");
        const record = await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1"] });
        expect(record.status).toBe(OUTBOX_STATUS.ERROR);
        expect(record.uploadErrors).toEqual({ p1: "http_4xx (413 too big)" });
    });

    it("ignores a failure reported for an upload already resolved", async () => {
        await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1"] });
        await resolveOutboxUpload("p1", "u1");
        await failOutboxUpload("p1", "cancelled");
        expect(await statusOf("a")).toBe(OUTBOX_STATUS.PENDING);
    });

    it("makes a record wait for its file again on retry", async () => {
        await enqueueOutbox({ kind: "dlc", key: "a", payload: {}, uploads: ["p1"] });
        await failOutboxUpload("p1", "cancelled");

        await retryOutbox("a");
        let [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.BLOCKED);
        expect(record.uploadErrors).toEqual({});

        // The failure is forgotten: the file uploaded again unblocks it.
        await resolveOutboxUpload("p1", "u1");
        [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
    });
});
