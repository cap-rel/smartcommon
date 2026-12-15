// Counts the work that exists only on this device: changes, files and
// reports that were not sent to the server yet. Logging out erases them, so
// the count is what the user is told before confirming.

import Dexie from "dexie";

import { createLogger } from "lib/utils/functions/consoleLogs";

import { getLogoutEntries, getSyncDatabaseNames } from "./registry";

const logger = createLogger("logout");

/** IndexedDB databases owned by smartcommon itself. */
export const BUILTIN_DATABASES = Object.freeze({
    uploads: "smartcommon-uploads-queue",
    feedback: "smartcommon-feedback-queue",
    outbox: "smartcommon-outbox",
});

// A database blocked by another tab must not freeze the logout: past this
// delay the count fails, which the caller reads as "maybe unsent".
const COUNT_TIMEOUT_MS = 5000;

const tableOf = (db, name) => db.tables.find((table) => table.name === name) ?? null;

const withTimeout = (promise, ms, what) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    promise.then(
        (value) => {
            clearTimeout(timer);
            resolve(value);
        },
        (err) => {
            clearTimeout(timer);
            reject(err);
        },
    );
});

// Opens an existing database WITHOUT declaring a schema (Dexie dynamic mode),
// so it can be read whatever version created it, and never creates it.
const countInDatabase = (name, counter) => withTimeout((async () => {
    if (!(await Dexie.exists(name))) {
        return 0;
    }
    const db = new Dexie(name);
    try {
        await db.open();
        return await counter(db);
    } finally {
        db.close();
    }
})(), COUNT_TIMEOUT_MS, `counting the pending work of ${name}`);

const countUploads = () => countInDatabase(BUILTIN_DATABASES.uploads, async (db) => {
    const table = tableOf(db, "uploads_pending");
    // A "resolved" row was acknowledged by the server and is only waiting for
    // its listeners: it is not lost work.
    return table ? table.filter((row) => row.status !== "resolved").count() : 0;
});

const countFeedback = () => countInDatabase(BUILTIN_DATABASES.feedback, async (db) => {
    const table = tableOf(db, "pending_reports");
    return table ? table.count() : 0;
});

const countOutboxRecords = () => countInDatabase(BUILTIN_DATABASES.outbox, async (db) => {
    const table = tableOf(db, "records");
    // A "synced" record is only kept for the history: not lost work. A record
    // in "error" was refused by the server but is still unsent, it counts.
    return table ? table.filter((row) => row.status !== "synced").count() : 0;
});

const countSync = async () => {
    let total = 0;
    for (const name of getSyncDatabaseNames()) {
        total += await countInDatabase(name, async (db) => {
            let count = 0;
            // Changes to push, conflicts the user did not settle, deletions
            // made offline: all three only exist here.
            for (const store of ["pending_changes", "pending_conflicts", "local_tombstones"]) {
                const table = tableOf(db, store);
                if (table) {
                    count += await table.count();
                }
            }
            return count;
        });
    }
    return total;
};

const BUILTIN_COUNTERS = [
    { id: "smartcommon.uploads", category: "uploads", count: countUploads },
    { id: "smartcommon.sync", category: "sync", count: countSync },
    { id: "smartcommon.outbox", category: "sync", count: countOutboxRecords },
    { id: "smartcommon.feedback", category: "feedback", count: countFeedback },
];

const isCount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

/**
 * Work not sent to the server yet, smartcommon queues and the queues the app
 * declared with registerLogoutPurge({ countPending }).
 *
 * A counter that fails or returns something else than a count makes the
 * result `unknown`: the caller must then treat the data as possibly unsent
 * rather than as empty.
 *
 * @returns {Promise<{ total: number, unknown: boolean, items: Array<{ id: string, category?: string, label?: string, count: ?number }> }>}
 */
export const getPendingWork = async () => {
    const items = [];
    let unknown = false;

    for (const counter of BUILTIN_COUNTERS) {
        try {
            const count = await counter.count();
            if (count > 0) {
                items.push({ id: counter.id, category: counter.category, count });
            }
        } catch (err) {
            logger.error(`cannot count the pending work of ${counter.id}`, err);
            unknown = true;
            items.push({ id: counter.id, category: counter.category, count: null });
        }
    }

    for (const entry of getLogoutEntries()) {
        if (!entry.countPending) {
            continue;
        }
        try {
            const result = await withTimeout(Promise.resolve().then(() => entry.countPending()), COUNT_TIMEOUT_MS, `countPending of ${entry.id}`);
            if (isCount(result)) {
                if (result > 0) {
                    items.push({ id: entry.id, label: entry.label, count: result });
                }
            } else if (Array.isArray(result) && result.every((row) => row && isCount(row.count))) {
                for (const row of result) {
                    if (row.count > 0) {
                        items.push({
                            id: `${entry.id}.${row.key ?? items.length}`,
                            label: typeof row.label === "string" ? row.label : entry.label,
                            count: row.count,
                        });
                    }
                }
            } else {
                logger.error(`countPending of ${entry.id} returned neither a count nor a list of counts`, result);
                unknown = true;
                items.push({ id: entry.id, label: entry.label, count: null });
            }
        } catch (err) {
            logger.error(`countPending of ${entry.id} failed`, err);
            unknown = true;
            items.push({ id: entry.id, label: entry.label, count: null });
        }
    }

    const total = items.reduce((sum, item) => sum + (item.count ?? 0), 0);

    return { total, unknown, items };
};

/** @returns {boolean} true when something is or may be unsent */
export const hasPendingWork = (pending) => !!pending && (pending.total > 0 || pending.unknown === true);

/** @returns {boolean} true when at least one declaration can send its work */
export const canSyncPendingWork = () => getLogoutEntries().some((entry) => entry.sync);

/**
 * Runs every declared `sync`, then counts again.
 *
 * @returns {Promise<Object>} the new getPendingWork() result
 */
export const syncPendingWork = async () => {
    for (const entry of getLogoutEntries()) {
        if (!entry.sync) {
            continue;
        }
        try {
            await entry.sync();
        } catch (err) {
            logger.error(`sync of ${entry.id} failed before logout`, err);
        }
    }
    return getPendingWork();
};
