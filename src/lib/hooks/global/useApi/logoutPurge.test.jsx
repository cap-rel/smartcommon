/**
 * Logout purge (PWA-01 / PWA-02): what api.logout(), a dead session and a
 * login of another account leave on the device.
 *
 * Real lib/logout, real IndexedDB (fake-indexeddb), real Web Storage; ky is
 * the faithful mock of circuitBreaker.test.jsx so the offline / circuit
 * paths really run.
 */

import "fake-indexeddb/auto";

import Dexie from "dexie";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const { kyCtrl, gstState, libConfigState, calls } = vi.hoisted(() => ({
    kyCtrl: {
        responder: () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
    },
    gstState: {},
    libConfigState: { api: { prefixUrl: "https://example.com/", timeout: 5000 } },
    calls: [],
}));

vi.mock("ky", () => {
    const buildInstance = (beforeHooks, afterHooks = []) => {
        const run = (method, url, options = {}) => {
            const responsePromise = (async () => {
                const request = {
                    method: method.toUpperCase(),
                    url: (libConfigState.api.prefixUrl ?? "") + url,
                    headers: { set: () => {} },
                };
                for (const hook of beforeHooks) {
                    await hook(request, { ...options }, {});
                }
                calls.push(`${method} ${url}`);
                const response = await kyCtrl.responder(method, url, options);
                for (const hook of afterHooks) {
                    await hook(request, { ...options }, response);
                }
                if (response && response.ok === false) {
                    throw Object.assign(new Error(`Request failed with status code ${response.status}`), {
                        name: "HTTPError",
                        response,
                    });
                }
                return response;
            })();
            responsePromise.json = async () => {
                const response = await responsePromise;
                return response.json();
            };
            return responsePromise;
        };
        const inst = (url, options) => run("get", url, options);
        for (const m of ["get", "post", "put", "patch", "delete"]) {
            inst[m] = (url, options) => run(m, url, options);
        }
        inst.extend = (config) =>
            buildInstance(
                [...beforeHooks, ...(config?.hooks?.beforeRequest ?? [])],
                [...afterHooks, ...(config?.hooks?.afterResponse ?? [])],
            );
        return inst;
    };
    return {
        default: {
            create: (config) => buildInstance(
                [...(config?.hooks?.beforeRequest ?? [])],
                [...(config?.hooks?.afterResponse ?? [])],
            ),
        },
    };
});

vi.mock("lib/hooks", () => ({
    useGlobalStates: () => gstState,
    useLibConfig: () => libConfigState,
}));

vi.mock("lib/hooks/useApiTest2/useLogin", () => ({ loginMap: (data) => data }));
vi.mock("lib/hooks/useApiTest2/useRefreshAccessToken", () => ({
    refreshAccessTokenMap: (data) => data,
}));

import { navigatorInfo } from "lib/utils";
import { __resetLogoutRegistryForTests, registerLogoutPurge } from "lib/logout/registry";
import { setLogoutConfirmHandler } from "lib/logout/confirm";
import { getSessionOwner, setSessionOwner } from "lib/logout/owner";
import { useApiContext } from "./context";

const DEVICE_ID = "11111111-2222-4333-8444-555555555555";

// Web-Storage-backed stand-in for useGlobalStates: same "global" blob layout
// as the real one, so what the purge reads and writes is the real thing.
const blob = (storage) => JSON.parse(storage.getItem("global") ?? "{}");
const writeBlob = (storage, value) => storage.setItem("global", JSON.stringify(value));
const resetGst = (user) => {
    Object.assign(gstState, {
        values: { user, deviceId: DEVICE_ID },
        local: { set: vi.fn((path, value) => writeBlob(localStorage, { ...blob(localStorage), [path]: value })) },
        session: { set: vi.fn((path, value) => writeBlob(sessionStorage, { ...blob(sessionStorage), [path]: value })) },
        unset: vi.fn((path) => {
            for (const storage of [localStorage, sessionStorage]) {
                const current = blob(storage);
                if (path in current) {
                    delete current[path];
                    writeBlob(storage, current);
                }
            }
        }),
    });
};

const USER_A = { id: 7, username: "alice", accessToken: "access-A", refreshToken: "refresh-A", tokenExpiry: 9999999999, rememberMe: true };

const success = () => ({ ok: true, status: 200, json: async () => ({ ok: true }) });
const unauthorized = () => {
    throw Object.assign(new Error("Unauthorized"), { response: { status: 401 } });
};

let appDb;
let pendingCount;

const seedDevice = async () => {
    writeBlob(localStorage, { deviceId: DEVICE_ID, user: USER_A, publicSettings: { lang: "fr" } });
    localStorage.setItem("smartcommon.viewport.preference", "mobile");
    sessionStorage.setItem("global", JSON.stringify({ pendingSyncIds: [42] }));
    setSessionOwner({ userId: 7, username: "alice" });
    await appDb.interventions.put({ id: 1, client: "Client of alice" });
};

beforeEach(async () => {
    calls.length = 0;
    kyCtrl.responder = success;
    navigatorInfo.isOnLine = true;
    libConfigState.api = { prefixUrl: "https://example.com/", timeout: 5000 };
    localStorage.clear();
    sessionStorage.clear();
    for (const name of await Dexie.getDatabaseNames()) {
        await Dexie.delete(name);
    }
    __resetLogoutRegistryForTests();
    setLogoutConfirmHandler(null);
    appDb = new Dexie("logout-api-test");
    appDb.version(1).stores({ interventions: "id" });
    pendingCount = 0;
    registerLogoutPurge({ id: "app", databases: [appDb], countPending: async () => pendingCount });
    resetGst(USER_A);
    await seedDevice();
});

afterEach(() => {
    appDb.close();
    delete window.confirm;
    delete navigator.serviceWorker;
});

// A device subscribed to Web Push: navigator.serviceWorker as the browser
// exposes it, reduced to what the logout reads.
const subscribeDeviceToPush = (endpoint = "https://push.example/device-1") => {
    const subscription = {
        endpoint,
        unsubscribe: vi.fn(async () => {
            calls.push("browser unsubscribe");
            return true;
        }),
    };
    Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) },
    });
    return subscription;
};

describe("api.logout()", () => {
    it("drops the tokens and the account data, keeps device id and preferences", async () => {
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.logout()).resolves.toEqual({ ok: true });

        expect(calls).toContain("post logout");
        expect(blob(localStorage)).toEqual({ deviceId: DEVICE_ID, publicSettings: { lang: "fr" } });
        expect(localStorage.getItem("smartcommon.viewport.preference")).toBe("mobile");
        expect(sessionStorage.length).toBe(0);
        expect(await appDb.interventions.count()).toBe(0);
        expect(getSessionOwner()).toBeNull();
    });

    it("drops the push subscription on the server while the session is valid, then in the browser", async () => {
        const subscription = subscribeDeviceToPush();
        const seen = [];
        kyCtrl.responder = (method, url, options) => {
            seen.push({ method, url, json: options?.json });
            return success();
        };
        const { result } = renderHook(() => useApiContext());

        await result.current.logout();

        expect(calls).toEqual(["delete push/unsubscribe", "post logout", "browser unsubscribe"]);
        expect(seen[0]).toEqual({ method: "delete", url: "push/unsubscribe", json: { endpoint: subscription.endpoint } });
        expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
    });

    it("cancels the push subscription in the browser even when the server cannot be reached", async () => {
        const subscription = subscribeDeviceToPush();
        kyCtrl.responder = () => {
            throw new Error("network down");
        };
        const { result } = renderHook(() => useApiContext());

        await result.current.logout();

        expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
        expect(blob(localStorage).user).toBeUndefined();
    });

    it("still logs out when the server does not know the push subscription", async () => {
        const subscription = subscribeDeviceToPush();
        kyCtrl.responder = (method, url) => (url === "push/unsubscribe"
            ? { ok: false, status: 404, json: async () => ({ error: "Subscription not found" }) }
            : success());
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.logout()).resolves.toEqual({ ok: true });

        expect(calls).toContain("post logout");
        expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
        expect(await appDb.interventions.count()).toBe(0);
    });

    it("still purges when the server cannot be reached", async () => {
        kyCtrl.responder = () => {
            throw new Error("network down");
        };
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.logout()).resolves.toBeUndefined();

        expect(blob(localStorage).user).toBeUndefined();
        expect(await appDb.interventions.count()).toBe(0);
    });

    it("asks before erasing unsent work, and erases nothing when the user keeps it", async () => {
        pendingCount = 2;
        const handler = vi.fn(async () => "cancel");
        setLogoutConfirmHandler(handler);
        const { result } = renderHook(() => useApiContext());

        const outcome = await result.current.logout();

        expect(handler).toHaveBeenCalledTimes(1);
        expect(handler.mock.calls[0][0]).toMatchObject({ kind: "logout", pending: { total: 2 } });
        expect(outcome).toMatchObject({ cancelled: true });
        expect(calls).not.toContain("post logout");
        expect(gstState.unset).not.toHaveBeenCalled();
        expect(blob(localStorage).user).toEqual(USER_A);
        expect(await appDb.interventions.count()).toBe(1);
    });

    it("erases unsent work once the user confirmed", async () => {
        pendingCount = 2;
        setLogoutConfirmHandler(async () => "discard");
        const { result } = renderHook(() => useApiContext());

        await result.current.logout();

        expect(calls).toContain("post logout");
        expect(blob(localStorage).user).toBeUndefined();
        expect(await appDb.interventions.count()).toBe(0);
    });

    it("does not ask twice when the caller already confirmed (discardPending)", async () => {
        pendingCount = 2;
        const handler = vi.fn(async () => "cancel");
        setLogoutConfirmHandler(handler);
        const { result } = renderHook(() => useApiContext());

        await result.current.logout({ discardPending: true });

        expect(handler).not.toHaveBeenCalled();
        expect(await appDb.interventions.count()).toBe(0);
    });

    it("offers to send the work first when the app can", async () => {
        pendingCount = 1;
        registerLogoutPurge({ id: "app.sync", sync: async () => { pendingCount = 0; } });
        setLogoutConfirmHandler(async (request) => {
            expect(request.canSync).toBe(true);
            const after = await request.sync();
            expect(after.total).toBe(0);
            return "discard";
        });
        const { result } = renderHook(() => useApiContext());

        await result.current.logout();

        expect(await appDb.interventions.count()).toBe(0);
    });
});

describe("no purge on a mere network loss", () => {
    it("keeps the session and the data when a request fails offline or hits the open circuit", async () => {
        const { result } = renderHook(() => useApiContext());

        navigatorInfo.isOnLine = false;
        await expect(result.current.get("interventions")).rejects.toThrow(/No internet connection/);
        await expect(result.current.get("interventions")).rejects.toThrow(/Circuit breaker open/);
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(gstState.unset).not.toHaveBeenCalled();
        expect(blob(localStorage).user).toEqual(USER_A);
        expect(await appDb.interventions.count()).toBe(1);
        expect(getSessionOwner()).toEqual({ userId: "7", username: "alice" });
    });

    it("keeps the data when the session dies on a page it cannot parse (captive portal)", async () => {
        kyCtrl.responder = () => ({
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => {
                throw new SyntaxError("Unexpected token < in JSON");
            },
        });
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.get("interventions")).rejects.toThrow();
        await vi.waitFor(() => expect(sessionStorage.length).toBe(0));

        expect(blob(localStorage).user).toBeUndefined();
        expect(await appDb.interventions.count()).toBe(1);
    });
});

describe("session ended by the server", () => {
    it("purges the account data on a 401 when nothing is unsent", async () => {
        kyCtrl.responder = unauthorized;
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.get("interventions")).rejects.toThrow();

        await vi.waitFor(async () => expect(await appDb.interventions.count()).toBe(0));
        expect(blob(localStorage).user).toBeUndefined();
        expect(getSessionOwner()).toBeNull();
    });

    it("keeps unsent work for the same account and says so", async () => {
        pendingCount = 3;
        const handler = vi.fn(async () => "ok");
        setLogoutConfirmHandler(handler);
        kyCtrl.responder = unauthorized;
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.get("interventions")).rejects.toThrow();

        await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(expect.objectContaining({ kind: "kept" })));
        expect(blob(localStorage).user).toBeUndefined();
        expect(await appDb.interventions.count()).toBe(1);
        expect(getSessionOwner()).toEqual({ userId: "7", username: "alice" });
    });
});

describe("login over data left by an account", () => {
    const loginAs = (id, username) => {
        kyCtrl.responder = () => ({
            ok: true,
            status: 200,
            json: async () => ({ id, username, accessToken: `access-${username}`, refreshToken: `refresh-${username}`, expiresIn: 3600 }),
        });
    };

    beforeEach(() => {
        // The previous session ended without a purge (tab closed, expiry with
        // unsent work): its data and owner marker are still there.
        writeBlob(localStorage, { deviceId: DEVICE_ID });
        resetGst(undefined);
    });

    it("keeps the data of the same account", async () => {
        loginAs(7, "alice");
        const { result } = renderHook(() => useApiContext());

        await result.current.login({ login: "alice", password: "x", rememberMe: true });

        expect(await appDb.interventions.count()).toBe(1);
        expect(blob(localStorage).user).toMatchObject({ accessToken: "access-alice" });
    });

    it("erases another account's data at once when nothing is unsent", async () => {
        const handler = vi.fn();
        setLogoutConfirmHandler(handler);
        loginAs(8, "bob");
        const { result } = renderHook(() => useApiContext());

        await result.current.login({ login: "bob", password: "x", rememberMe: true });

        expect(handler).not.toHaveBeenCalled();
        expect(calls).not.toContain("post logout");
        expect(await appDb.interventions.count()).toBe(0);
        expect(blob(localStorage).user).toMatchObject({ accessToken: "access-bob" });
        expect(getSessionOwner()).toEqual({ userId: "8", username: "bob" });
    });

    it("asks before erasing another account's unsent work, and logs nobody in when refused", async () => {
        pendingCount = 2;
        const handler = vi.fn(async () => "cancel");
        setLogoutConfirmHandler(handler);
        loginAs(8, "bob");
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.login({ login: "bob", password: "x", rememberMe: true }))
            .rejects.toMatchObject({ loginCancelled: true });

        expect(handler.mock.calls[0][0]).toMatchObject({ kind: "otherAccount", owner: { username: "alice" }, pending: { total: 2 } });
        expect(blob(localStorage).user).toBeUndefined();
        expect(await appDb.interventions.count()).toBe(1);
        expect(getSessionOwner()).toEqual({ userId: "7", username: "alice" });
    });

    it("revokes the tokens issued for a login the user cancelled", async () => {
        pendingCount = 2;
        setLogoutConfirmHandler(async () => "cancel");
        const seen = [];
        kyCtrl.responder = (method, url, options) => {
            seen.push({ method, url, authorization: options?.headers?.Authorization });
            return {
                ok: true,
                status: 200,
                json: async () => ({ id: 8, username: "bob", accessToken: "access-bob", refreshToken: "refresh-bob", expiresIn: 3600 }),
            };
        };
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.login({ login: "bob", password: "x", rememberMe: true }))
            .rejects.toMatchObject({ loginCancelled: true });

        expect(seen.map(({ method, url }) => `${method} ${url}`)).toEqual(["post login", "post logout"]);
        expect(seen[1].authorization).toBe("Bearer access-bob");
        expect(blob(localStorage).user).toBeUndefined();
    });

    it("keeps the login cancelled when the issued tokens cannot be revoked", async () => {
        pendingCount = 2;
        setLogoutConfirmHandler(async () => "cancel");
        kyCtrl.responder = (method, url) => {
            if (url === "logout") {
                throw new Error("network down");
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ id: 8, username: "bob", accessToken: "access-bob", refreshToken: "refresh-bob", expiresIn: 3600 }),
            };
        };
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.login({ login: "bob", password: "x", rememberMe: true }))
            .rejects.toMatchObject({ loginCancelled: true });

        expect(calls).toContain("post logout");
        expect(blob(localStorage).user).toBeUndefined();
        expect(await appDb.interventions.count()).toBe(1);
    });

    it("revokes the tokens of a cancelled QR code login too", async () => {
        pendingCount = 2;
        setLogoutConfirmHandler(async () => "cancel");
        const seen = [];
        kyCtrl.responder = (method, url, options) => {
            seen.push({ url, authorization: options?.headers?.Authorization });
            return {
                ok: true,
                status: 200,
                json: async () => ({ status: "consumed", access_token: "access-bob", refresh_token: "refresh-bob", expires_in: 3600, userid: 8, user: "bob", entity: 1 }),
            };
        };
        const { result } = renderHook(() => useApiContext());

        await expect(result.current.pollQrPair("pairing-1", "claim-1")).rejects.toMatchObject({ loginCancelled: true });

        expect(seen.map(({ url }) => url)).toEqual(["qr-pair/pairing-1/poll", "logout"]);
        expect(seen[1].authorization).toBe("Bearer access-bob");
    });

    it("erases another account's data before onLoginPersist reads it, on a QR code login too", async () => {
        const seenByApp = [];
        libConfigState.api.onLoginPersist = vi.fn(async (baseUser) => {
            seenByApp.push(await appDb.interventions.count());
            return { ...baseUser, settings: { lang: "fr" } };
        });
        kyCtrl.responder = () => ({
            ok: true,
            status: 200,
            json: async () => ({ status: "consumed", access_token: "access-bob", refresh_token: "refresh-bob", expires_in: 3600, userid: 8, user: "bob", entity: 1 }),
        });
        const { result } = renderHook(() => useApiContext());

        await result.current.pollQrPair("pairing-1", "claim-1");

        expect(libConfigState.api.onLoginPersist).toHaveBeenCalledTimes(1);
        expect(seenByApp).toEqual([0]);
        expect(blob(localStorage).user).toMatchObject({ id: 8, username: "bob", accessToken: "access-bob", settings: { lang: "fr" } });
        expect(getSessionOwner()).toEqual({ userId: "8", username: "bob" });
    });
});
