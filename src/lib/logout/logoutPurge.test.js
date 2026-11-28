import "fake-indexeddb/auto";

import Dexie from "dexie";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import { __resetLogoutRegistryForTests, registerLogoutPurge, registerSyncDatabaseName } from "./registry";
import { getPendingWork, BUILTIN_DATABASES } from "./pendingWork";
import { purgeLocalData } from "./purge";
import { getSessionOwner, setSessionOwner, SESSION_OWNER_KEY } from "./owner";
import { requestLogoutConfirmation, setLogoutConfirmHandler } from "./confirm";
import { resolveLogoutLabels, describeRequest } from "./labels";

const APP_DB = "logout-test-app";

const makeAppDb = () => {
    const db = new Dexie(APP_DB);
    db.version(1).stores({ interventions: "id", queue: "id, status" });
    return db;
};

const makeUploadQueueDb = async (rows) => {
    const db = new Dexie(BUILTIN_DATABASES.uploads);
    db.version(1).stores({ uploads_pending: "pending_id, status, lastErrorType, createdAt" });
    await db.uploads_pending.bulkPut(rows);
    db.close();
};

const makeSyncDb = async (name, pendingChanges) => {
    const db = new Dexie(name);
    db.version(1).stores({
        entities: "[table+id], table, server_tms, local_updated_at",
        pending_changes: "++queue_id, table, created_at",
        pending_conflicts: "conflict_id, table, created_at",
        sync_meta: "key",
        local_tombstones: "[table+id]",
    });
    for (let i = 0; i < pendingChanges; i += 1) {
        await db.pending_changes.add({ table: "thirdparty", id: i, created_at: `2026-11-2${i}` });
    }
    await db.entities.put({ table: "thirdparty", id: 99, data: { name: "Client of A" } });
    db.close();
};

const deleteAll = async () => {
    for (const name of await Dexie.getDatabaseNames()) {
        await Dexie.delete(name);
    }
};

const cachesStub = (names) => {
    const store = new Set(names);
    return {
        store,
        keys: vi.fn(async () => [...store]),
        delete: vi.fn(async (name) => store.delete(name)),
    };
};

let appDb;

beforeEach(async () => {
    __resetLogoutRegistryForTests();
    setLogoutConfirmHandler(null);
    await deleteAll();
    localStorage.clear();
    sessionStorage.clear();
    appDb = makeAppDb();
    await appDb.interventions.put({ id: 1, client: "Client of A" });
});

afterEach(() => {
    appDb.close();
    vi.unstubAllGlobals();
});

describe("getPendingWork", () => {
    it("is empty when nothing is queued anywhere", async () => {
        const pending = await getPendingWork();
        expect(pending).toEqual({ total: 0, unknown: false, items: [] });
    });

    it("counts the smartcommon upload queue, sync engine and the app counters", async () => {
        await makeUploadQueueDb([
            { pending_id: "a", status: "idle" },
            { pending_id: "b", status: "failed" },
            { pending_id: "c", status: "resolved" },
        ]);
        await makeSyncDb("app_sync", 3);
        registerSyncDatabaseName("app_sync");
        registerLogoutPurge({ id: "app", label: "Reports", countPending: async () => 4 });

        const pending = await getPendingWork();

        expect(pending.total).toBe(2 + 3 + 4);
        expect(pending.unknown).toBe(false);
        expect(pending.items.map((item) => [item.id, item.count])).toEqual([
            ["smartcommon.uploads", 2],
            ["smartcommon.sync", 3],
            ["app", 4],
        ]);
    });

    it("accepts a list of counts and keeps their labels", async () => {
        registerLogoutPurge({
            id: "app",
            countPending: () => [
                { key: "drafts", label: "Drafts", count: 1 },
                { key: "queue", label: "Queue", count: 0 },
            ],
        });
        const pending = await getPendingWork();
        expect(pending.items).toEqual([{ id: "app.drafts", label: "Drafts", count: 1 }]);
    });

    it("reports unknown rather than zero when a counter fails", async () => {
        registerLogoutPurge({ id: "broken", countPending: async () => { throw new Error("db closed"); } });
        registerLogoutPurge({ id: "odd", countPending: async () => "three" });
        const pending = await getPendingWork();
        expect(pending.unknown).toBe(true);
        expect(pending.total).toBe(0);
        expect(pending.items.map((item) => item.count)).toEqual([null, null]);
    });
});

describe("purgeLocalData", () => {
    const seedStorage = () => {
        localStorage.setItem("global", JSON.stringify({
            deviceId: "11111111-2222-4333-8444-555555555555",
            user: { id: 7, accessToken: "access-A", refreshToken: "refresh-A" },
            publicSettings: { lang: "fr" },
            filters: { status: "open" },
        }));
        localStorage.setItem("smartcommon.viewport.preference", "mobile");
        localStorage.setItem("app.createDraftId", "draft-1");
        localStorage.setItem("LOG_LEVEL", "warn");
        sessionStorage.setItem("global", JSON.stringify({ mustSync: true, pendingSyncIds: [42] }));
        sessionStorage.setItem("app.scroll", "120");
        setSessionOwner({ userId: 7, username: "alice" });
    };

    it("erases tokens, declared data, smartcommon queues and runtime caches, and keeps preferences", async () => {
        seedStorage();
        await makeUploadQueueDb([{ pending_id: "a", status: "idle" }]);
        await makeSyncDb("smartauth_sync", 1);
        const caches = cachesStub(["workbox-precache-v2-https://host/app/", "api-cache", "images"]);
        vi.stubGlobal("caches", caches);
        const extra = vi.fn();
        registerLogoutPurge({
            id: "app",
            databases: [appDb],
            localStorageKeys: ["app.createDraftId"],
            globalStatePaths: ["filters"],
            purge: extra,
        });

        const result = await purgeLocalData({ reason: "test" });

        expect(result).toEqual({ ok: true, keptPending: false, errors: [] });
        expect(await appDb.interventions.count()).toBe(0);
        expect(await Dexie.exists(BUILTIN_DATABASES.uploads)).toBe(false);
        expect(await Dexie.exists("smartauth_sync")).toBe(false);
        expect(extra).toHaveBeenCalledTimes(1);

        expect(JSON.parse(localStorage.getItem("global"))).toEqual({
            deviceId: "11111111-2222-4333-8444-555555555555",
            publicSettings: { lang: "fr" },
        });
        expect(localStorage.getItem("smartcommon.viewport.preference")).toBe("mobile");
        expect(localStorage.getItem("LOG_LEVEL")).toBe("warn");
        expect(localStorage.getItem("app.createDraftId")).toBeNull();
        expect(sessionStorage.length).toBe(0);
        expect(getSessionOwner()).toBeNull();
        expect([...caches.store]).toEqual(["workbox-precache-v2-https://host/app/"]);
    });

    it("keepPending only drops the tokens, sessionStorage and caches", async () => {
        seedStorage();
        await makeUploadQueueDb([{ pending_id: "a", status: "idle" }]);
        registerLogoutPurge({ id: "app", databases: [appDb], localStorageKeys: ["app.createDraftId"] });

        const result = await purgeLocalData({ keepPending: true, reason: "test" });

        expect(result.keptPending).toBe(true);
        expect(JSON.parse(localStorage.getItem("global")).user).toBeUndefined();
        expect(sessionStorage.length).toBe(0);
        expect(await appDb.interventions.count()).toBe(1);
        expect(await Dexie.exists(BUILTIN_DATABASES.uploads)).toBe(true);
        expect(localStorage.getItem("app.createDraftId")).toBe("draft-1");
        expect(getSessionOwner()).toEqual({ userId: "7", username: "alice" });
    });

    it("goes through useGlobalStates so the in-memory state follows", async () => {
        seedStorage();
        const gst = { values: { user: { id: 7 } }, unset: vi.fn() };
        registerLogoutPurge({ id: "app", globalStatePaths: ["filters"] });

        await purgeLocalData({ gst });

        expect(gst.unset).toHaveBeenCalledWith("user");
        expect(gst.unset).toHaveBeenCalledWith("filters");
        expect(gst.unset).toHaveBeenCalledWith("mustSync");
        expect(gst.unset).not.toHaveBeenCalledWith("deviceId");
        expect(gst.unset).not.toHaveBeenCalledWith("publicSettings");
    });

    it("cancels the push subscription of the device, unsent work kept or not", async () => {
        for (const keepPending of [false, true]) {
            seedStorage();
            const subscription = { endpoint: "https://push.example/device-1", unsubscribe: vi.fn(async () => true) };
            vi.stubGlobal("navigator", {
                serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) },
            });

            const result = await purgeLocalData({ keepPending, reason: "test" });

            expect(result.ok).toBe(true);
            expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
        }
    });

    it("reports a push subscription the browser refuses to cancel, and purges the rest", async () => {
        seedStorage();
        vi.stubGlobal("navigator", {
            serviceWorker: {
                getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ unsubscribe: async () => false }) } }),
            },
        });

        const result = await purgeLocalData({ reason: "test" });

        expect(result.errors.map((e) => e.step)).toEqual(["push"]);
        expect(JSON.parse(localStorage.getItem("global")).user).toBeUndefined();
        expect(getSessionOwner()).toBeNull();
    });

    it("never throws: a failing step is logged and reported, the others still run", async () => {
        seedStorage();
        registerLogoutPurge({ id: "app", databases: [{ not: "a database" }], localStorageKeys: [/^app\./] });

        const result = await purgeLocalData();

        expect(result.ok).toBe(false);
        expect(result.errors.map((e) => e.step)).toEqual(["app.database(0)"]);
        expect(localStorage.getItem("app.createDraftId")).toBeNull();
    });
});

describe("confirmation channel", () => {
    const request = { kind: "logout", pending: { total: 3, unknown: false, items: [] } };

    it("asks the installed handler and only erases on an explicit discard", async () => {
        const handler = vi.fn().mockResolvedValueOnce("discard").mockResolvedValueOnce("whatever");
        setLogoutConfirmHandler(handler);
        expect(await requestLogoutConfirmation(request)).toBe("discard");
        expect(await requestLogoutConfirmation(request)).toBe("cancel");
        expect(handler).toHaveBeenCalledWith(request);
    });

    it("falls back to window.confirm with the translated count", async () => {
        const confirm = vi.fn(() => false);
        window.confirm = confirm;
        document.documentElement.lang = "fr";
        expect(await requestLogoutConfirmation(request)).toBe("cancel");
        expect(confirm).toHaveBeenCalledWith(
            "3 modifications pas encore envoyées seront perdues si vous vous déconnectez maintenant."
        );
        document.documentElement.lang = "";
        delete window.confirm;
    });

    it("keeps the data when nobody can be asked", async () => {
        expect(typeof window.confirm).toBe("undefined");
        expect(await requestLogoutConfirmation(request)).toBe("keep");
    });

    it("words the other-account and kept cases", () => {
        const fr = resolveLogoutLabels("fr-FR");
        expect(describeRequest({ kind: "otherAccount", pending: { total: 1 }, owner: { username: "alice" } }, fr))
            .toBe("Cet appareil contient 1 modification non envoyée du compte alice. Elle sera effacée si vous continuez.");
        expect(describeRequest({ kind: "kept", pending: { total: 0, unknown: true } }, resolveLogoutLabels("de")))
            .toMatch(/^Möglicherweise nicht gesendete Änderungen/);
    });
});

describe("session owner", () => {
    it("stores an id and a login, never anything else", () => {
        setSessionOwner({ userId: 12, username: "bob", accessToken: "x" });
        expect(JSON.parse(localStorage.getItem(SESSION_OWNER_KEY))).toEqual({ userId: "12", username: "bob" });
    });
});
