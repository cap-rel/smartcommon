// Erases what the signed-in account left on the device.
//
// Kept on purpose: the device id (`global.deviceId`, the technical device the
// server links to a logical user device at login), the non-personal
// preferences stored outside the account (language, viewport, theme, sidebar
// state, install prompt, log level) and the workbox precache, without which
// the app no longer starts offline.

import Dexie from "dexie";

import { createLogger } from "lib/utils/functions/consoleLogs";

import { clearSessionOwner } from "./owner";
import { BUILTIN_DATABASES } from "./pendingWork";
import { cancelBrowserPushSubscription } from "./push";
import { getLogoutEntries, getSyncDatabaseNames } from "./registry";

const logger = createLogger("logout");

/** Global state paths that never leave on logout. */
export const KEPT_GLOBAL_STATE_PATHS = Object.freeze(["deviceId"]);

const GLOBAL_STATE_KEY = "global";
const PRECACHE_PREFIX = "workbox-precache";
const DELETE_TIMEOUT_MS = 5000;

const matches = (patterns, value) => patterns.some((pattern) => (
    pattern instanceof RegExp ? pattern.test(value) : pattern === value
));

// Same rule as useGlobalStates: the stored key of `path` or of one of its
// children ("user.settings", "items[0]"), not a sibling sharing its prefix.
const isSameOrChildPath = (key, path) => key === path || key.startsWith(`${path}.`) || key.startsWith(`${path}[`);

const storageOf = (kind) => (kind === "local" ? globalThis.localStorage : globalThis.sessionStorage);

const readBlob = (storage) => {
    const raw = storage?.getItem(GLOBAL_STATE_KEY);
    if (!raw) {
        return {};
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
};

// Removes a global state path from the given storages, and from the
// in-memory state when the caller handed us its useGlobalStates() object.
// gst.unset() drops the localStorage copy first: it is skipped when only
// the session copy must go and a local one exists.
const removeGlobalStatePath = (path, gst, kinds = ["local", "session"]) => {
    const localHasIt = Object.keys(readBlob(globalThis.localStorage)).some((key) => isSameOrChildPath(key, path));
    if (gst && typeof gst.unset === "function" && (kinds.includes("local") || !localHasIt)) {
        gst.unset(path);
    }
    for (const kind of kinds) {
        const storage = storageOf(kind);
        const blob = readBlob(storage);
        const doomed = Object.keys(blob).filter((key) => isSameOrChildPath(key, path));
        if (doomed.length > 0) {
            doomed.forEach((key) => delete blob[key]);
            storage.setItem(GLOBAL_STATE_KEY, JSON.stringify(blob));
        }
    }
};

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

const deleteDatabaseByName = async (name) => {
    if (!(await Dexie.exists(name))) {
        return;
    }
    // Open Dexie connections close themselves on the versionchange this
    // fires, and reopen (recreating an empty schema) on their next query.
    await withTimeout(Dexie.delete(name), DELETE_TIMEOUT_MS, `deleting database ${name}`);
};

const clearDexie = async (dexie) => {
    const tables = dexie.tables;
    if (tables.length === 0) {
        return;
    }
    await dexie.transaction("rw", tables, async () => {
        await Promise.all(tables.map((table) => table.clear()));
    });
};

const purgeDatabase = async (target) => {
    if (typeof target === "string") {
        return deleteDatabaseByName(target);
    }
    // smartcommon Db wrapper: the Dexie instance is its `db` property.
    const dexie = Array.isArray(target?.tables) ? target : target?.db;
    if (dexie && Array.isArray(dexie.tables) && typeof dexie.transaction === "function") {
        return clearDexie(dexie);
    }
    throw new Error("unsupported database: expected a Dexie instance, a smartcommon Db or a database name");
};

const purgeRuntimeCaches = async (keepCaches) => {
    if (typeof globalThis.caches === "undefined" || typeof globalThis.caches.keys !== "function") {
        return;
    }
    const names = await globalThis.caches.keys();
    const doomed = names.filter((name) => !name.startsWith(PRECACHE_PREFIX) && !matches(keepCaches, name));
    await Promise.all(doomed.map((name) => globalThis.caches.delete(name)));
};

// sessionStorage lives as long as the tab and the session: it is emptied,
// global state paths included (through gst so the memory follows).
const purgeSessionStorage = (gst, keepKeys) => {
    const storage = globalThis.sessionStorage;
    if (!storage) {
        return;
    }
    const blob = readBlob(storage);
    for (const path of Object.keys(blob)) {
        if (!KEPT_GLOBAL_STATE_PATHS.includes(path)) {
            removeGlobalStatePath(path, gst, ["session"]);
        }
    }
    const keys = [];
    for (let i = 0; i < storage.length; i += 1) {
        keys.push(storage.key(i));
    }
    for (const key of keys) {
        if (key === GLOBAL_STATE_KEY || matches(keepKeys, key)) {
            continue;
        }
        storage.removeItem(key);
    }
    const rest = readBlob(storage);
    if (Object.keys(rest).length === 0) {
        storage.removeItem(GLOBAL_STATE_KEY);
    }
};

const purgeLocalStorageKeys = (patterns) => {
    const storage = globalThis.localStorage;
    if (!storage || patterns.length === 0) {
        return;
    }
    const keys = [];
    for (let i = 0; i < storage.length; i += 1) {
        keys.push(storage.key(i));
    }
    keys.filter((key) => key !== GLOBAL_STATE_KEY && matches(patterns, key)).forEach((key) => storage.removeItem(key));
};

/**
 * Erases the account data left on the device.
 *
 * Always: the signed-in user (tokens, profile), sessionStorage, the
 * runtime caches of CacheStorage and the Web Push subscription of the device
 * (the notifications of the account must not reach whoever uses the device
 * next). Unless `keepPending`: the smartcommon
 * queues (uploads, sync engine, feedback), the databases, storage keys and
 * global state paths declared with registerLogoutPurge, and the session owner
 * marker. `keepPending` is for a session that ended by itself while work was
 * unsent: nothing can be asked, so that work stays for the same account.
 *
 * Never throws: every failed step is logged and returned in `errors`.
 *
 * @param {Object} [options]
 * @param {Object} [options.gst] useGlobalStates() value, so the in-memory
 *   state follows the storage
 * @param {boolean} [options.keepPending=false]
 * @param {string} [options.reason="logout"] for the logs
 * @returns {Promise<{ ok: boolean, keptPending: boolean, errors: Array<{ step: string, error: Error }> }>}
 */
export const purgeLocalData = async ({ gst = null, keepPending = false, reason = "logout" } = {}) => {
    const errors = [];
    const entries = getLogoutEntries();

    const step = async (name, fn) => {
        try {
            await fn();
        } catch (error) {
            logger.error(`purge (${reason}): ${name} failed`, error);
            errors.push({ step: name, error });
        }
    };

    // useApi has already signed the user out of the in-memory state when it
    // calls this; a direct caller still holding a user gets it unset too.
    await step("user", () => removeGlobalStatePath("user", gst?.values?.user !== undefined ? gst : null));

    await step("sessionStorage", () => purgeSessionStorage(
        gst,
        entries.flatMap((entry) => entry.keepSessionStorageKeys),
    ));

    await step("caches", () => purgeRuntimeCaches(entries.flatMap((entry) => entry.keepCaches)));

    await step("push", cancelBrowserPushSubscription);

    if (!keepPending) {
        for (const entry of entries) {
            if (entry.purge) {
                await step(`${entry.id}.purge`, () => entry.purge());
            }
        }

        for (const entry of entries) {
            for (const [index, database] of entry.databases.entries()) {
                const name = typeof database === "string" ? database : database?.name ?? database?.db?.name ?? index;
                await step(`${entry.id}.database(${name})`, () => purgeDatabase(database));
            }
        }

        const builtins = [BUILTIN_DATABASES.uploads, BUILTIN_DATABASES.feedback, BUILTIN_DATABASES.outbox, ...getSyncDatabaseNames()];
        for (const name of builtins) {
            await step(`database(${name})`, () => deleteDatabaseByName(name));
        }

        await step("localStorage", () => purgeLocalStorageKeys(entries.flatMap((entry) => entry.localStorageKeys)));

        for (const entry of entries) {
            for (const path of entry.globalStatePaths) {
                if (!KEPT_GLOBAL_STATE_PATHS.includes(path)) {
                    await step(`${entry.id}.globalState(${path})`, () => removeGlobalStatePath(path, gst));
                }
            }
        }

        clearSessionOwner();
    }

    if (errors.length === 0) {
        logger.info(`local data purged (${reason}${keepPending ? ", unsent work kept" : ""})`);
    }

    return { ok: errors.length === 0, keptPending: keepPending, errors };
};
