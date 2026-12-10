/**
 * Offline outbox: business writes made without network, replayed later.
 *
 * Every record is persisted in its own IndexedDB database
 * (smartcommon-outbox) BEFORE enqueueOutbox() resolves, then sent in the
 * background by the sender the app registered for its `kind`. The record
 * `key` is a stable idempotency key (a UUID by default): the sender passes it
 * to the backend (client_uuid, Idempotency-Key header...) so that replaying a
 * record whose response was lost never creates a second object server-side.
 *
 * The transport is NOT this module's business: each app registers a sender per
 * kind (registerOutboxSender("temperature", fn)), which calls its own business
 * route. That keeps the business rules (numbering, checks, statuses) on the
 * server, where they belong, instead of in a generic sync/push.
 *
 * Statuses:
 *   blocked  waits for photos/files still in the upload queue (useUploadQueue)
 *   pending  ready to send
 *   syncing  being sent (reset to pending at start-up: the process died mid-send)
 *   synced   acknowledged by the server, kept a few days then pruned
 *   error    rejected for good by the server (4xx): never retried on its own,
 *            the app shows it and offers retryOutbox() or discardOutbox()
 *
 * Drain rules (drainOutbox):
 *   - records are sent one at a time, oldest first, so a later record never
 *     overtakes an earlier one;
 *   - a transient failure (network, timeout, 408, 425, 429, 5xx) leaves the
 *     record pending and STOPS the drain: the connection is likely gone;
 *   - 401 stops the drain too (the session must be refreshed first);
 *   - 403 stops the drain (a firewall may be counting the refusals);
 *   - any other 4xx marks that record `error` and the drain goes on.
 *
 * Framework-agnostic: React binding in useOutbox.jsx.
 */

import Dexie from "dexie";

import { createLogger } from "lib/utils/functions/consoleLogs";
import { registerLogoutPurge } from "lib/logout/registry";
import { onUploadResolved } from "lib/hooks/global/useUploadQueue";

const logger = createLogger("outbox");

export const OUTBOX_DB_NAME = "smartcommon-outbox";

export const OUTBOX_STATUS = Object.freeze({
    BLOCKED: "blocked",
    PENDING: "pending",
    SYNCING: "syncing",
    SYNCED: "synced",
    ERROR: "error",
});

export const OUTBOX_ERROR_CLASS = Object.freeze({
    TRANSIENT: "transient",
    AUTH: "auth",
    FORBIDDEN: "forbidden",
    PERMANENT: "permanent",
});

/** Synced records and upload results are kept this long, then pruned. */
export const OUTBOX_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const state = {
    db: null,
    dbPromise: null,
    senders: new Map(),
    // Notified on every change (React snapshot).
    listeners: new Set(),
    // Notified only when there is NEW work to send (enqueue, upload resolved,
    // retry). The drain's own status writes do not notify them, otherwise a
    // transient failure would re-trigger a drain at once, in a hot loop.
    workListeners: new Set(),
    draining: null,
    lastDrain: null,
    api: null,
    // Bumped by the logout purge: a send in flight must not write its record
    // back into the emptied database when it settles.
    generation: 0,
    snapshot: Object.freeze({ records: Object.freeze([]), isDraining: false, lastDrain: null }),
};

const now = () => Date.now();

const notify = (set) => {
    for (const listener of set) {
        try {
            listener();
        } catch (err) {
            logger.error("a listener threw", err);
        }
    }
};

const ensureDb = () => {
    if (state.db) {
        return Promise.resolve(state.db);
    }
    if (state.dbPromise) {
        return state.dbPromise;
    }
    state.dbPromise = (async () => {
        const db = new Dexie(OUTBOX_DB_NAME);
        db.version(1).stores({
            records: "key, status, kind, createdAt",
            uploads: "pending_id, resolvedAt",
        });
        await db.open();
        // A record left "syncing" means the app was closed while sending it:
        // nothing is in flight anymore. The key makes the replay safe.
        const stuck = await db.records.where("status").equals(OUTBOX_STATUS.SYNCING).toArray();
        for (const record of stuck) {
            logger.warning(`record ${record.key} (${record.kind}) was left syncing, set back to pending`);
            await db.records.put({ ...record, status: OUTBOX_STATUS.PENDING, updatedAt: now() });
        }
        state.db = db;
        return db;
    })();
    state.dbPromise.catch((err) => {
        logger.error("cannot open the outbox database", err);
        state.dbPromise = null;
    });
    return state.dbPromise;
};

const refreshSnapshot = async () => {
    const generation = state.generation;
    const db = await ensureDb();
    const records = await db.records.orderBy("createdAt").toArray();
    if (generation !== state.generation) {
        return;
    }
    state.snapshot = Object.freeze({
        records: Object.freeze(records),
        isDraining: state.draining !== null,
        lastDrain: state.lastDrain,
    });
    notify(state.listeners);
};

const changed = ({ newWork = false } = {}) => {
    refreshSnapshot()
        .catch((err) => logger.error("cannot refresh the outbox snapshot", err))
        .finally(() => {
            if (newWork) {
                notify(state.workListeners);
            }
        });
};

const newKey = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    // crypto.randomUUID needs a secure context: fall back on getRandomValues.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const allUploadsResolved = (uploads) => Object.values(uploads).every((uploadId) => uploadId !== null && uploadId !== undefined);

/**
 * Sorts a failure into what the drain must do with it.
 *
 * A sender can force the class by setting `err.outboxClass` to one of
 * OUTBOX_ERROR_CLASS (a business 409 it knows to be final, for instance).
 *
 * @param {*} err
 * @returns {string} one of OUTBOX_ERROR_CLASS
 */
export const classifyOutboxError = (err) => {
    if (err && Object.values(OUTBOX_ERROR_CLASS).includes(err.outboxClass)) {
        return err.outboxClass;
    }
    if (err?.name === "AbortError" || err?.name === "TimeoutError") {
        return OUTBOX_ERROR_CLASS.TRANSIENT;
    }
    const status = err?.response?.status ?? err?.status ?? null;
    if (typeof status !== "number") {
        // No HTTP status: the request never reached the server.
        return OUTBOX_ERROR_CLASS.TRANSIENT;
    }
    if (status === 401) {
        return OUTBOX_ERROR_CLASS.AUTH;
    }
    if (status === 403) {
        return OUTBOX_ERROR_CLASS.FORBIDDEN;
    }
    if (status === 408 || status === 425 || status === 429 || status >= 500) {
        return OUTBOX_ERROR_CLASS.TRANSIENT;
    }
    if (status >= 400) {
        return OUTBOX_ERROR_CLASS.PERMANENT;
    }
    return OUTBOX_ERROR_CLASS.TRANSIENT;
};

const describeError = (err) => {
    const status = err?.response?.status ?? err?.status ?? null;
    const message = err?.apiMessage || err?.message || String(err);
    return { lastError: status ? `${status} ${message}` : message, lastStatus: status };
};

/**
 * Registers the function that sends the records of one kind.
 *
 * The sender receives the record and a context, and must throw on failure
 * (the useApi client throws on any non-2xx). Its resolved value is stored on
 * the record as `result` (keep it small: an id, a ref).
 *
 *   registerOutboxSender("temperature", async (record, { api }) =>
 *       api.private.post("fridgetemperature", {
 *           json: { ...record.payload, client_uuid: record.key },
 *       }).json());
 *
 * `record.uploads` maps every pending_id given to enqueueOutbox() to the
 * upload_id the server returned for it (all resolved when the sender runs).
 *
 * @param {string} kind
 * @param {Function} sender async (record, { api }) => result
 * @returns {Function} unregister
 */
export const registerOutboxSender = (kind, sender) => {
    if (typeof kind !== "string" || kind === "" || typeof sender !== "function") {
        logger.error("registerOutboxSender: a non-empty kind and a function are required, ignored", kind);
        return () => {};
    }
    state.senders.set(kind, sender);
    return () => {
        if (state.senders.get(kind) === sender) {
            state.senders.delete(kind);
        }
    };
};

/**
 * The useApi client handed to the senders. Set by the useOutbox hook; can be
 * set by hand when draining outside React.
 */
export const setOutboxApi = (api) => {
    state.api = api ?? null;
};

/**
 * Queues a write. Resolves once the record is safely in IndexedDB.
 *
 * @param {Object} entry
 * @param {string} entry.kind sender to use (see registerOutboxSender)
 * @param {*} entry.payload what the sender needs, must be structured-cloneable
 * @param {string} [entry.key] idempotency key, a UUID when omitted. Pass the
 *   same key again to replace a record that was not sent yet.
 * @param {Array<string>} [entry.uploads] pending_ids from useUploadQueue that
 *   must be uploaded before this record can be sent
 * @param {string} [entry.label] short human description, for the UI
 * @returns {Promise<Object>} the stored record
 */
export const enqueueOutbox = async ({ kind, payload, key, uploads = [], label = "" } = {}) => {
    if (typeof kind !== "string" || kind === "") {
        throw new TypeError("enqueueOutbox: kind is required");
    }
    const db = await ensureDb();
    const recordKey = key || newKey();

    const existing = await db.records.get(recordKey);
    if (existing && existing.status !== OUTBOX_STATUS.BLOCKED && existing.status !== OUTBOX_STATUS.PENDING) {
        // Being sent, already sent, or rejected: replacing it now could lose
        // or duplicate the write. The caller must use a new key.
        logger.warning(`enqueueOutbox: record ${recordKey} is ${existing.status}, left unchanged`);
        return existing;
    }

    const uploadMap = {};
    for (const pendingId of uploads) {
        const known = await db.uploads.get(pendingId);
        uploadMap[pendingId] = known ? known.upload_id : null;
    }

    const ts = now();
    const record = {
        key: recordKey,
        kind,
        label,
        payload,
        uploads: uploadMap,
        status: allUploadsResolved(uploadMap) ? OUTBOX_STATUS.PENDING : OUTBOX_STATUS.BLOCKED,
        attempts: 0,
        lastError: null,
        lastStatus: null,
        result: null,
        createdAt: existing?.createdAt ?? ts,
        updatedAt: ts,
        syncedAt: null,
    };
    await db.records.put(record);
    changed({ newWork: record.status === OUTBOX_STATUS.PENDING });
    return record;
};

/**
 * Records that an upload of the queue was acknowledged by the server, and
 * unblocks the records that were waiting for it. Wired to useUploadQueue at
 * module load; exported for apps that upload by other means.
 *
 * @param {string} pendingId
 * @param {string} uploadId
 */
export const resolveOutboxUpload = async (pendingId, uploadId) => {
    if (!pendingId || !uploadId) {
        logger.error("resolveOutboxUpload: pending_id and upload_id are required, ignored", { pendingId, uploadId });
        return;
    }
    const db = await ensureDb();
    // Kept even when no record waits for it yet: the form may be submitted
    // after its photo was already uploaded.
    await db.uploads.put({ pending_id: pendingId, upload_id: uploadId, resolvedAt: now() });

    let unblocked = 0;
    const blocked = await db.records.where("status").equals(OUTBOX_STATUS.BLOCKED).toArray();
    for (const record of blocked) {
        if (!Object.prototype.hasOwnProperty.call(record.uploads, pendingId)) {
            continue;
        }
        const uploads = { ...record.uploads, [pendingId]: uploadId };
        const status = allUploadsResolved(uploads) ? OUTBOX_STATUS.PENDING : OUTBOX_STATUS.BLOCKED;
        if (status === OUTBOX_STATUS.PENDING) {
            unblocked += 1;
        }
        await db.records.put({ ...record, uploads, status, updatedAt: now() });
    }
    changed({ newWork: unblocked > 0 });
};

/**
 * Sends every pending record once, oldest first (see the rules at the top).
 * Concurrent calls share the same run.
 *
 * @returns {Promise<{ sent: number, failed: number, skipped: number, stopped: ?string }>}
 *   `stopped` is the OUTBOX_ERROR_CLASS that ended the run early, or null
 */
export const drainOutbox = () => {
    if (state.draining) {
        return state.draining;
    }
    state.draining = (async () => {
        const generation = state.generation;
        const summary = { sent: 0, failed: 0, skipped: 0, stopped: null };
        const db = await ensureDb();
        const pending = await db.records.where("status").equals(OUTBOX_STATUS.PENDING).sortBy("createdAt");

        for (const record of pending) {
            const sender = state.senders.get(record.kind);
            if (!sender) {
                logger.warning(`no sender registered for kind "${record.kind}", record ${record.key} left pending`);
                summary.skipped += 1;
                continue;
            }

            await db.records.put({ ...record, status: OUTBOX_STATUS.SYNCING, updatedAt: now() });
            changed();

            try {
                const result = await sender(record, { api: state.api });
                if (generation !== state.generation) {
                    logger.info(`record ${record.key} settled after the outbox was purged, dropped`);
                    return summary;
                }
                await db.records.put({
                    ...record,
                    status: OUTBOX_STATUS.SYNCED,
                    attempts: record.attempts + 1,
                    lastError: null,
                    lastStatus: null,
                    result: result ?? null,
                    updatedAt: now(),
                    syncedAt: now(),
                });
                summary.sent += 1;
                changed();
            } catch (err) {
                if (generation !== state.generation) {
                    logger.info(`record ${record.key} failed after the outbox was purged, dropped`);
                    return summary;
                }
                const errorClass = classifyOutboxError(err);
                const { lastError, lastStatus } = describeError(err);
                const permanent = errorClass === OUTBOX_ERROR_CLASS.PERMANENT;
                await db.records.put({
                    ...record,
                    status: permanent ? OUTBOX_STATUS.ERROR : OUTBOX_STATUS.PENDING,
                    attempts: record.attempts + 1,
                    lastError,
                    lastStatus,
                    updatedAt: now(),
                });
                changed();
                if (permanent) {
                    logger.error(`record ${record.key} (${record.kind}) rejected by the server, set to error: ${lastError}`, err);
                    summary.failed += 1;
                    continue;
                }
                logger.warning(`record ${record.key} (${record.kind}) not sent (${errorClass}), drain stopped: ${lastError}`);
                summary.stopped = errorClass;
                break;
            }
        }
        return summary;
    })();

    const run = state.draining;
    changed();
    run.then(
        (summary) => {
            state.lastDrain = { ...summary, at: now() };
        },
        (err) => {
            logger.error("the outbox drain failed", err);
            state.lastDrain = { sent: 0, failed: 0, skipped: 0, stopped: OUTBOX_ERROR_CLASS.TRANSIENT, at: now() };
        },
    ).finally(() => {
        state.draining = null;
        changed();
    });
    return run;
};

/** Sets an `error` record back to pending, attempts reset. */
export const retryOutbox = async (key) => {
    const db = await ensureDb();
    const record = await db.records.get(key);
    if (!record) {
        logger.warning(`retryOutbox: no record ${key}`);
        return;
    }
    if (record.status !== OUTBOX_STATUS.ERROR) {
        logger.info(`retryOutbox: record ${key} is ${record.status}, nothing to retry`);
        return;
    }
    await db.records.put({ ...record, status: OUTBOX_STATUS.PENDING, attempts: 0, lastError: null, lastStatus: null, updatedAt: now() });
    changed({ newWork: true });
};

/** Removes a record for good (the user gave up on it). */
export const discardOutbox = async (key) => {
    const db = await ensureDb();
    const record = await db.records.get(key);
    if (record?.status === OUTBOX_STATUS.SYNCING) {
        logger.warning(`discardOutbox: record ${key} is being sent, left in place`);
        return false;
    }
    await db.records.delete(key);
    logger.info(`record ${key} discarded`);
    changed();
    return true;
};

/**
 * Deletes the synced records and the upload results older than `olderThanMs`.
 *
 * @returns {Promise<number>} records deleted
 */
export const pruneOutbox = async (olderThanMs = OUTBOX_RETENTION_MS) => {
    const db = await ensureDb();
    const limit = now() - olderThanMs;
    const old = await db.records
        .where("status")
        .equals(OUTBOX_STATUS.SYNCED)
        .filter((record) => (record.syncedAt ?? record.updatedAt) < limit)
        .primaryKeys();
    await db.records.bulkDelete(old);
    await db.uploads.where("resolvedAt").below(limit).delete();
    if (old.length > 0) {
        changed();
    }
    return old.length;
};

/**
 * @param {Object} [filter]
 * @param {string} [filter.status]
 * @param {string} [filter.kind]
 * @returns {Promise<Array<Object>>} records, oldest first
 */
export const getOutboxRecords = async ({ status, kind } = {}) => {
    const db = await ensureDb();
    const records = await db.records.orderBy("createdAt").toArray();
    return records.filter((record) => (!status || record.status === status) && (!kind || record.kind === kind));
};

/** Counts per status, every status present (0 when none). */
export const countOutbox = (records) => {
    const counts = Object.fromEntries(Object.values(OUTBOX_STATUS).map((status) => [status, 0]));
    for (const record of records) {
        counts[record.status] = (counts[record.status] ?? 0) + 1;
    }
    return counts;
};

/** Change subscription (any write). Returns unsubscribe. */
export const subscribeOutbox = (listener) => {
    state.listeners.add(listener);
    return () => state.listeners.delete(listener);
};

/** New-work subscription (something became sendable). Returns unsubscribe. */
export const subscribeOutboxWork = (listener) => {
    state.workListeners.add(listener);
    return () => state.workListeners.delete(listener);
};

/** Latest snapshot: { records, isDraining, lastDrain }. */
export const getOutboxSnapshot = () => state.snapshot;

/** Loads the snapshot once (the hook calls it at mount). */
export const loadOutbox = () => refreshSnapshot();

// Photos and files of the upload queue: their results unblock the records.
onUploadResolved(({ pending_id: pendingId, upload_id: uploadId }) => {
    resolveOutboxUpload(pendingId, uploadId).catch((err) => logger.error(`cannot record the upload ${pendingId}`, err));
});

// Logout: lib/logout counts the unsent records and deletes the database by
// name. What lives only in memory goes here: the open connection (the
// database is about to be deleted) and the snapshot of the previous account.
const purgeMemory = () => {
    state.generation += 1;
    if (state.db) {
        state.db.close();
    }
    state.db = null;
    state.dbPromise = null;
    state.lastDrain = null;
    state.snapshot = Object.freeze({ records: Object.freeze([]), isDraining: false, lastDrain: null });
    notify(state.listeners);
};

registerLogoutPurge({
    id: "smartcommon.outbox",
    sync: () => drainOutbox(),
    purge: purgeMemory,
});

/**
 * Internal: reset the module state. Exported for tests only.
 */
export const __resetOutboxForTests = async () => {
    state.senders.clear();
    state.listeners.clear();
    state.workListeners.clear();
    state.api = null;
    state.lastDrain = null;
    if (state.draining) {
        await state.draining.catch(() => {});
    }
    state.draining = null;
    const db = await ensureDb();
    await db.records.clear();
    await db.uploads.clear();
    state.snapshot = Object.freeze({ records: Object.freeze([]), isDraining: false, lastDrain: null });
};
