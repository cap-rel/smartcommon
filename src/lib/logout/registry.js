// Registry of what an app keeps on the device for the signed-in account.
//
// smartcommon cannot know the IndexedDB databases, offline queues or storage
// keys an app creates on its own. The app declares them here, once (module
// scope is fine), so that logging out can count the work that was not sent
// yet and erase the account data. Leaf module: no import from lib/hooks or
// lib/components, so every layer can register without an import cycle.

import { createLogger } from "lib/utils/functions/consoleLogs";

const logger = createLogger("logout");

/** Default database of the sync engine (SyncStorage). */
export const DEFAULT_SYNC_DATABASE = "smartauth_sync";

const entries = new Map();
const syncDatabaseNames = new Set([DEFAULT_SYNC_DATABASE]);

const toList = (value) => {
    if (value === undefined || value === null) {
        return [];
    }
    return Array.isArray(value) ? value.filter((item) => item !== undefined && item !== null) : [value];
};

/**
 * Declares the local data an app keeps for the signed-in account.
 *
 * Every option is optional except `id`. Registering again with the same id
 * replaces the previous declaration (hot reload, remount).
 *
 * @param {Object} entry
 * @param {string} entry.id Unique name of the declaration ("myapp", "myapp.sync")
 * @param {string} [entry.label] Name shown next to the count when the app
 *   returns a single number from countPending
 * @param {Array<Object|string>} [entry.databases] Dexie instances (their
 *   tables are cleared), smartcommon Db instances, or database names (the
 *   database is deleted)
 * @param {Array<string|RegExp>} [entry.localStorageKeys] localStorage keys
 *   holding account data, removed on logout
 * @param {Array<string>} [entry.globalStatePaths] global state paths
 *   (useGlobalStates) holding account data, removed on logout
 * @param {Array<string|RegExp>} [entry.keepSessionStorageKeys] sessionStorage
 *   keys to keep (sessionStorage is otherwise emptied)
 * @param {Array<string|RegExp>} [entry.keepCaches] CacheStorage names to keep
 *   besides the workbox precache
 * @param {Function} [entry.countPending] async () => number |
 *   Array<{ key, label, count }>: work not sent to the server yet
 * @param {Function} [entry.sync] async () => void: tries to send that work
 *   (offered as "sync first" on logout)
 * @param {Function} [entry.purge] async () => void: extra cleanup (in-memory
 *   caches, timers), run before the databases are erased
 * @returns {Function} unregister
 */
export const registerLogoutPurge = (entry) => {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || entry.id === "") {
        logger.error("registerLogoutPurge: an entry needs a non-empty string id, ignored", entry);
        return () => {};
    }

    const normalized = {
        id: entry.id,
        label: typeof entry.label === "string" ? entry.label : undefined,
        databases: toList(entry.databases),
        localStorageKeys: toList(entry.localStorageKeys),
        globalStatePaths: toList(entry.globalStatePaths).filter((path) => typeof path === "string" && path !== ""),
        keepSessionStorageKeys: toList(entry.keepSessionStorageKeys),
        keepCaches: toList(entry.keepCaches),
        countPending: typeof entry.countPending === "function" ? entry.countPending : null,
        sync: typeof entry.sync === "function" ? entry.sync : null,
        purge: typeof entry.purge === "function" ? entry.purge : null,
    };

    entries.set(normalized.id, normalized);

    return () => {
        if (entries.get(normalized.id) === normalized) {
            entries.delete(normalized.id);
        }
    };
};

/** @returns {Array<Object>} the current declarations */
export const getLogoutEntries = () => [...entries.values()];

/**
 * Records a sync engine database name (useSyncClient `dbName`), so its
 * pending changes are counted and the database erased on logout.
 *
 * @param {string} name
 */
export const registerSyncDatabaseName = (name) => {
    if (typeof name === "string" && name !== "") {
        syncDatabaseNames.add(name);
    }
};

/** @returns {Array<string>} */
export const getSyncDatabaseNames = () => [...syncDatabaseNames];

/** Test helper: forgets every declaration. */
export const __resetLogoutRegistryForTests = () => {
    entries.clear();
    syncDatabaseNames.clear();
    syncDatabaseNames.add(DEFAULT_SYNC_DATABASE);
};
