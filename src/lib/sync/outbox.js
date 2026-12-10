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
 *   syncing  being sent (reset to pending when no drain holds the drain lock:
 *            the process died mid-send)
 *   synced   acknowledged by the server, kept a few days then pruned
 *   error    rejected for good by the server (4xx), failed in a way a retry
 *            cannot fix (a bug in the sender), or waiting for a file the upload
 *            queue gave up on (`uploadErrors`): never retried on its own, the
 *            app shows it and offers retryOutbox() or discardOutbox()
 *
 * Drain rules (drainOutbox):
 *   - records are sent one at a time, oldest first, so a later record never
 *     overtakes an earlier one;
 *   - a transient failure (network, timeout, 408, 425, 429, 5xx) leaves the
 *     record pending and STOPS the drain: the connection is likely gone;
 *   - 401 stops the drain too (the session must be refreshed first);
 *   - 403 stops the drain (a firewall may be counting the refusals);
 *   - any other 4xx, or an error a retry cannot fix (TypeError, ReferenceError,
 *     DataCloneError... thrown by the sender itself), marks that record
 *     `error` and the drain goes on;
 *   - each record is read again just before it is sent: one discarded or
 *     replaced since the drain read its list is never sent from the old copy;
 *   - work arriving during a drain (enqueue, upload resolved, drainOutbox()
 *     called again) makes the same run go through the list once more;
 *   - one drain at a time across the tabs of the origin (Web Locks): a tab
 *     that finds the lock taken skips its run (stopped: "busy").
 *
 * Framework-agnostic: React binding in useOutbox.jsx.
 */

import Dexie from "dexie";

import { createLogger } from "lib/utils/functions/consoleLogs";
import { registerLogoutPurge } from "lib/logout/registry";
import { onUploadResolved, onUploadFailed, flushUploadQueue } from "lib/hooks/global/useUploadQueue";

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

/**
 * Why a drain ended early (`stopped` of its summary): one of
 * OUTBOX_ERROR_CLASS, or OFFLINE (no network, nothing tried) or BUSY (another
 * tab is draining).
 */
export const OUTBOX_STOP_REASON = Object.freeze({
    ...OUTBOX_ERROR_CLASS,
    OFFLINE: "offline",
    BUSY: "busy",
});

/** Name of the Web Lock that makes the drain exclusive across tabs. */
export const OUTBOX_DRAIN_LOCK = "smartcommon-outbox-drain";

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
    // Set when work arrives during a drain: the run goes through the list again.
    rerun: false,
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

/**
 * Runs fn(held) under the drain lock, without waiting for it: held is false
 * when another tab (or this one) already drains. Without Web Locks (old
 * browsers, tests) the lock is always held.
 */
const withDrainLock = (fn) => {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks || typeof locks.request !== "function") {
        return fn(true);
    }
    return locks.request(OUTBOX_DRAIN_LOCK, { ifAvailable: true }, (lock) => fn(lock !== null));
};

// A record left "syncing" while the drain lock is free was being sent by a
// process that died: nothing is in flight anymore. The key makes the replay safe.
const resetStuckSyncing = async (db) => {
    const stuck = await db.records.where("status").equals(OUTBOX_STATUS.SYNCING).toArray();
    for (const record of stuck) {
        logger.warning(`record ${record.key} (${record.kind}) was left syncing, set back to pending`);
        await db.records.put({ ...record, status: OUTBOX_STATUS.PENDING, updatedAt: now() });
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
        // Only when no drain holds the lock: another tab may be sending them.
        await withDrainLock(async (held) => {
            if (held) {
                await resetStuckSyncing(db);
            } else {
                logger.info("a drain runs in another tab, its syncing records are left to it");
            }
        });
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

const hasKeys = (object) => !!object && Object.keys(object).length > 0;

// Status of a record that is not being sent, from its uploads.
const statusFromUploads = (uploads, uploadErrors) => {
    if (hasKeys(uploadErrors)) {
        return OUTBOX_STATUS.ERROR;
    }
    return allUploadsResolved(uploads) ? OUTBOX_STATUS.PENDING : OUTBOX_STATUS.BLOCKED;
};

const describeUploadErrors = (uploadErrors) =>
    Object.entries(uploadErrors).map(([pendingId, reason]) => `upload ${pendingId} failed: ${reason}`).join("; ");

// Thrown by the sender's own code, not by the network or the server: sending
// the same record again fails the same way.
const PROGRAMMING_ERRORS = new Set(["ReferenceError", "SyntaxError", "RangeError", "DataCloneError"]);

// TypeError is also what fetch throws when the request never left: "Failed to
// fetch" (Chromium), "NetworkError when attempting to fetch resource"
// (Firefox), "Load failed" (Safari).
const isFetchFailure = (err) => /fetch|network|load failed/i.test(String(err?.message ?? ""));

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
        if (PROGRAMMING_ERRORS.has(err?.name) || (err?.name === "TypeError" && !isFetchFailure(err))) {
            // A bug in the sender: retrying would block the queue behind it forever.
            return OUTBOX_ERROR_CLASS.PERMANENT;
        }
        // No HTTP status otherwise: the request never reached the server
        // (offline, useApi circuit breaker open, DNS, CORS...).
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
        logger.error("enqueueOutbox: kind is required, record refused", { kind, key });
        throw new TypeError("enqueueOutbox: kind is required");
    }
    const db = await ensureDb();
    const recordKey = key || newKey();

    // One transaction with the upload results: an upload resolved between the
    // lookup and the write would otherwise find no record to unblock, and this
    // one would stay blocked for good.
    const { record, stored } = await db.transaction("rw", db.records, db.uploads, async () => {
        const existing = await db.records.get(recordKey);
        if (existing && existing.status !== OUTBOX_STATUS.BLOCKED && existing.status !== OUTBOX_STATUS.PENDING) {
            return { record: existing, stored: false };
        }

        const uploadMap = {};
        const uploadErrors = {};
        for (const pendingId of uploads) {
            const known = await db.uploads.get(pendingId);
            uploadMap[pendingId] = known?.upload_id ?? null;
            if (known && !known.upload_id && known.error) {
                uploadErrors[pendingId] = known.error;
            }
        }

        const ts = now();
        const status = statusFromUploads(uploadMap, uploadErrors);
        const next = {
            key: recordKey,
            kind,
            label,
            payload,
            uploads: uploadMap,
            uploadErrors,
            status,
            attempts: 0,
            lastError: status === OUTBOX_STATUS.ERROR ? describeUploadErrors(uploadErrors) : null,
            lastStatus: null,
            result: null,
            createdAt: existing?.createdAt ?? ts,
            updatedAt: ts,
            syncedAt: null,
        };
        await db.records.put(next);
        return { record: next, stored: true };
    });

    if (!stored) {
        // Being sent, already sent, or rejected: replacing it now could lose
        // or duplicate the write. The caller must use a new key.
        logger.warning(`enqueueOutbox: record ${recordKey} is ${record.status}, left unchanged`);
        return record;
    }
    if (record.status === OUTBOX_STATUS.ERROR) {
        logger.error(`enqueueOutbox: record ${recordKey} (${kind}) waits for a failed upload, set to error: ${record.lastError}`);
    }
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
    if (!pendingId) {
        logger.error("resolveOutboxUpload: pending_id is required, ignored", { pendingId, uploadId });
        return;
    }
    if (!uploadId) {
        // The upload endpoint answered without an upload_id: the records
        // waiting for this file can never be sent with it.
        logger.error(`resolveOutboxUpload: upload ${pendingId} was acknowledged without an upload_id`);
        await failOutboxUpload(pendingId, "acknowledged without an upload_id");
        return;
    }
    const db = await ensureDb();
    const unblocked = await db.transaction("rw", db.records, db.uploads, async () => {
        // Kept even when no record waits for it yet: the form may be submitted
        // after its photo was already uploaded.
        await db.uploads.put({ pending_id: pendingId, upload_id: uploadId, error: null, resolvedAt: now() });

        let count = 0;
        const waiting = await db.records.where("status").anyOf(OUTBOX_STATUS.BLOCKED, OUTBOX_STATUS.ERROR).toArray();
        for (const record of waiting) {
            if (!Object.prototype.hasOwnProperty.call(record.uploads, pendingId)) {
                continue;
            }
            const previousErrors = record.uploadErrors ?? {};
            // An error record is only revived when this upload was its cause
            // (uploaded at last, after a retry); a server refusal stays.
            if (record.status === OUTBOX_STATUS.ERROR && !Object.prototype.hasOwnProperty.call(previousErrors, pendingId)) {
                continue;
            }
            const uploads = { ...record.uploads, [pendingId]: uploadId };
            const uploadErrors = { ...previousErrors };
            delete uploadErrors[pendingId];
            const status = statusFromUploads(uploads, uploadErrors);
            if (status === OUTBOX_STATUS.PENDING) {
                count += 1;
            }
            await db.records.put({
                ...record,
                uploads,
                uploadErrors,
                status,
                lastError: status === OUTBOX_STATUS.ERROR ? describeUploadErrors(uploadErrors) : null,
                lastStatus: null,
                updatedAt: now(),
            });
        }
        return count;
    });
    changed({ newWork: unblocked > 0 });
};

/**
 * Records that an upload of the queue will not go through (refused by the
 * server, out of retries, cancelled), and sets the records waiting for it to
 * `error`, with `uploadErrors[pendingId] = reason`. Wired to useUploadQueue at
 * module load; exported for apps that upload by other means.
 *
 * Such a record comes back on its own if the file is uploaded after all
 * (resolveOutboxUpload). retryOutbox() makes it wait for the file again.
 *
 * @param {string} pendingId
 * @param {string} reason
 */
export const failOutboxUpload = async (pendingId, reason) => {
    if (!pendingId) {
        logger.error("failOutboxUpload: pending_id is required, ignored", { reason });
        return;
    }
    const why = reason || "failed";
    const db = await ensureDb();
    const failed = await db.transaction("rw", db.records, db.uploads, async () => {
        const known = await db.uploads.get(pendingId);
        if (known?.upload_id) {
            logger.info(`failOutboxUpload: upload ${pendingId} was already resolved, failure ignored`);
            return 0;
        }
        // Kept for a record enqueued later with this pending_id.
        await db.uploads.put({ pending_id: pendingId, upload_id: null, error: why, resolvedAt: now() });

        let count = 0;
        const blocked = await db.records.where("status").equals(OUTBOX_STATUS.BLOCKED).toArray();
        for (const record of blocked) {
            if (!Object.prototype.hasOwnProperty.call(record.uploads, pendingId) || record.uploads[pendingId]) {
                continue;
            }
            const uploadErrors = { ...(record.uploadErrors ?? {}), [pendingId]: why };
            count += 1;
            await db.records.put({
                ...record,
                uploadErrors,
                status: OUTBOX_STATUS.ERROR,
                lastError: describeUploadErrors(uploadErrors),
                lastStatus: null,
                updatedAt: now(),
            });
        }
        return count;
    });
    if (failed > 0) {
        logger.error(`${failed} record(s) waiting for upload ${pendingId} set to error: ${why}`);
    }
    changed();
};

// Stores a successful send. A result IndexedDB cannot store (a raw Response,
// a function) must not turn an acknowledged write into a failure: it is
// dropped, the record is still synced.
const markSynced = async (db, record, result) => {
    const synced = {
        ...record,
        status: OUTBOX_STATUS.SYNCED,
        attempts: record.attempts + 1,
        lastError: null,
        lastStatus: null,
        result: result ?? null,
        updatedAt: now(),
        syncedAt: now(),
    };
    try {
        await db.records.put(synced);
    } catch (err) {
        if (err?.name !== "DataCloneError") {
            throw err;
        }
        logger.error(`record ${record.key} (${record.kind}) sent, but its sender returned a value IndexedDB cannot store: result dropped`, err);
        await db.records.put({ ...synced, result: null });
    }
};

// Marks the record syncing from a FRESH read, in one transaction: a record
// discarded or replaced (enqueue with the same key) since the drain read its
// list is not sent from the stale copy. Returns the fresh record, or null.
const claimForSending = (db, key) =>
    db.transaction("rw", db.records, async () => {
        const fresh = await db.records.get(key);
        if (!fresh || fresh.status !== OUTBOX_STATUS.PENDING) {
            return null;
        }
        await db.records.put({ ...fresh, status: OUTBOX_STATUS.SYNCING, updatedAt: now() });
        return fresh;
    });

// One pass over the pending records. Returns false when the outbox was purged
// meanwhile (the run must end without touching anything else).
const drainPass = async (db, generation, summary, skipped) => {
    const pending = await db.records.where("status").equals(OUTBOX_STATUS.PENDING).sortBy("createdAt");

    for (const candidate of pending) {
        if (generation !== state.generation) {
            return false;
        }
        if (!state.senders.get(candidate.kind)) {
            if (!skipped.has(candidate.key)) {
                skipped.add(candidate.key);
                logger.warning(`no sender registered for kind "${candidate.kind}", record ${candidate.key} left pending`);
            }
            continue;
        }

        const record = await claimForSending(db, candidate.key);
        if (!record) {
            logger.info(`record ${candidate.key} was discarded or changed since the drain read it, skipped`);
            continue;
        }
        // The kind of the fresh copy: a replacement may have changed it.
        const sender = state.senders.get(record.kind);
        if (!sender) {
            logger.warning(`no sender registered for kind "${record.kind}", record ${record.key} left pending`);
            await db.records.put({ ...record, updatedAt: now() });
            skipped.add(record.key);
            continue;
        }
        changed();

        try {
            const result = await sender(record, { api: state.api });
            if (generation !== state.generation) {
                logger.info(`record ${record.key} settled after the outbox was purged, dropped`);
                return false;
            }
            await markSynced(db, record, result);
            summary.sent += 1;
            changed();
        } catch (err) {
            if (generation !== state.generation) {
                logger.info(`record ${record.key} failed after the outbox was purged, dropped`);
                return false;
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
                logger.error(`record ${record.key} (${record.kind}) cannot be sent, set to error: ${lastError}`, err);
                summary.failed += 1;
                continue;
            }
            logger.warning(`record ${record.key} (${record.kind}) not sent (${errorClass}), drain stopped: ${lastError}`);
            summary.stopped = errorClass;
            return true;
        }
    }
    return true;
};

/**
 * Sends every pending record, oldest first (see the rules at the top).
 * Concurrent calls share the same run, and make it go through the list once
 * more before it resolves: a record enqueued during a drain is sent by it.
 *
 * @returns {Promise<{ sent: number, failed: number, skipped: number, stopped: ?string }>}
 *   `stopped` is the OUTBOX_STOP_REASON that ended the run early, or null
 */
export const drainOutbox = () => {
    if (state.draining) {
        state.rerun = true;
        return state.draining;
    }
    const generation = state.generation;
    state.rerun = false;
    const run = (async () => {
        const summary = { sent: 0, failed: 0, skipped: 0, stopped: null };
        const skipped = new Set();
        const db = await ensureDb();
        const held = await withDrainLock(async (lockHeld) => {
            if (!lockHeld) {
                return false;
            }
            // Under the lock nothing else sends: a syncing record was left by
            // a tab or a process that died mid-send.
            await resetStuckSyncing(db);
            let goOn = true;
            do {
                state.rerun = false;
                goOn = await drainPass(db, generation, summary, skipped);
            } while (goOn && state.rerun && summary.stopped === null && generation === state.generation);
            return true;
        });
        if (!held) {
            logger.info("another tab is draining the outbox, this run skipped");
            summary.stopped = OUTBOX_STOP_REASON.BUSY;
        }
        summary.skipped = skipped.size;
        return summary;
    })();
    state.draining = run;

    changed();
    run.then(
        (summary) => {
            if (generation !== state.generation) {
                logger.info("a drain of the previous session settled, its summary dropped");
                return;
            }
            state.lastDrain = { ...summary, at: now() };
        },
        (err) => {
            if (generation !== state.generation) {
                logger.info("a drain of the previous session failed after the purge, ignored", err);
                return;
            }
            logger.error("the outbox drain failed", err);
            state.lastDrain = { sent: 0, failed: 0, skipped: 0, stopped: OUTBOX_ERROR_CLASS.TRANSIENT, at: now() };
        },
    ).finally(() => {
        if (state.draining === run) {
            state.draining = null;
        }
        if (generation === state.generation) {
            changed();
        }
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
    const failedUploads = Object.keys(record.uploadErrors ?? {});
    if (failedUploads.length > 0) {
        // The file itself must go through: the record waits for it again
        // (retry the upload in useUploadQueue, or discard the record).
        await db.transaction("rw", db.records, db.uploads, async () => {
            await db.uploads.bulkDelete(failedUploads);
            await db.records.put({ ...record, uploadErrors: {}, status: OUTBOX_STATUS.BLOCKED, attempts: 0, lastError: null, lastStatus: null, updatedAt: now() });
        });
        logger.info(`retryOutbox: record ${key} waits again for its uploads ${failedUploads.join(", ")}`);
        changed();
        return;
    }
    const status = statusFromUploads(record.uploads ?? {}, {});
    await db.records.put({ ...record, uploadErrors: {}, status, attempts: 0, lastError: null, lastStatus: null, updatedAt: now() });
    changed({ newWork: status === OUTBOX_STATUS.PENDING });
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
// The promise is returned: the upload queue keeps its row (and replays it at
// the next start) when the upload_id could not be stored here.
onUploadResolved(({ pending_id: pendingId, upload_id: uploadId }) => resolveOutboxUpload(pendingId, uploadId));
onUploadFailed(({ pending_id: pendingId, reason, lastError }) =>
    failOutboxUpload(pendingId, lastError ? `${reason} (${lastError})` : reason));

// "Sync first" on logout: the files go first, so that the records waiting for
// them are unblocked before the drain (which also covers work that arrives
// while it runs).
const syncBeforeLogout = async () => {
    try {
        await flushUploadQueue();
    } catch (err) {
        logger.error("upload flush before the outbox drain failed", err);
    }
    return drainOutbox();
};

// Logout: lib/logout counts the unsent records and deletes the database by
// name. What lives only in memory goes here: the open connection (the
// database is about to be deleted) and the snapshot of the previous account.
const purgeMemory = () => {
    state.generation += 1;
    // A drain in flight belongs to the previous account: the next one must not
    // wait for it nor share it.
    state.draining = null;
    state.rerun = false;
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
    sync: syncBeforeLogout,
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
    state.rerun = false;
    const db = await ensureDb();
    await db.records.clear();
    await db.uploads.clear();
    state.snapshot = Object.freeze({ records: Object.freeze([]), isDraining: false, lastDrain: null });
};
