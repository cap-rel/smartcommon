import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { kyState, gstState, libConfigState } = vi.hoisted(() => ({
    kyState: {
        post: vi.fn(),
        get: vi.fn(),
        extend: null,
        create: null,
    },
    gstState: {
        local: { set: vi.fn() },
        session: { set: vi.fn() },
        unset: vi.fn(),
        values: { user: undefined, deviceId: "11111111-2222-4333-8444-555555555555" },
    },
    libConfigState: {
        api: { prefixUrl: "https://example.com/", timeout: 5000 },
    },
}));

vi.mock("ky", () => {
    const fakeInstance = {
        post: kyState.post,
        get: kyState.get,
        extend: () => fakeInstance,
    };
    fakeInstance.extend = vi.fn(() => fakeInstance);
    return {
        default: {
            create: vi.fn(() => fakeInstance),
        },
    };
});

vi.mock("lib/hooks", () => ({
    useGlobalStates: () => gstState,
    useLibConfig: () => libConfigState,
}));

vi.mock("lib/hooks/useApiTest2/useLogin", () => ({
    loginMap: (data) => data,
}));

vi.mock("lib/hooks/useApiTest2/useRefreshAccessToken", () => ({
    refreshAccessTokenMap: (data) => data,
}));

import { useApiContext } from "./context";

describe("useApiContext - QR pair endpoints", () => {
    beforeEach(() => {
        kyState.post.mockReset();
        kyState.get.mockReset();
        gstState.local.set.mockReset();
        gstState.session.set.mockReset();
        gstState.values.user = undefined;
        // Reset libConfig.api between tests so onLoginPersist doesn't leak.
        libConfigState.api = { prefixUrl: "https://example.com/", timeout: 5000 };
    });

    const fakeJsonResponse = (data) => ({
        json: vi.fn().mockResolvedValue(data),
    });

    it("exposes claimQrPair and pollQrPair on the api object", () => {
        const { result } = renderHook(() => useApiContext());
        expect(typeof result.current.claimQrPair).toBe("function");
        expect(typeof result.current.pollQrPair).toBe("function");
    });

    it("claimQrPair posts to qr-pair/{id}/claim with the body", async () => {
        kyState.post.mockReturnValue(
            fakeJsonResponse({ status: "claimed", claim_token: "abc" })
        );

        const { result } = renderHook(() => useApiContext());

        let response;
        await act(async () => {
            response = await result.current.claimQrPair(
                "deadbeef".repeat(4),
                { device_label: "iPhone Eric", device_uuid: "u-1" }
            );
        });

        expect(response).toEqual({ status: "claimed", claim_token: "abc" });
        expect(kyState.post).toHaveBeenCalledWith(
            "qr-pair/deadbeefdeadbeefdeadbeefdeadbeef/claim",
            expect.objectContaining({
                json: { device_label: "iPhone Eric", device_uuid: "u-1" },
            })
        );
    });

    it("pollQrPair posts to qr-pair/{id}/poll with claim_token", async () => {
        kyState.post.mockReturnValue(
            fakeJsonResponse({ status: "pending" })
        );

        const { result } = renderHook(() => useApiContext());

        let response;
        await act(async () => {
            response = await result.current.pollQrPair("paircode", "tok-123");
        });

        expect(response).toEqual({ status: "pending" });
        expect(kyState.post).toHaveBeenCalledWith(
            "qr-pair/paircode/poll",
            expect.objectContaining({
                json: { claim_token: "tok-123" },
            })
        );
    });

    it("pollQrPair persists the user in local storage on status=consumed", async () => {
        kyState.post.mockReturnValue(
            fakeJsonResponse({
                status: "consumed",
                access_token: "AT",
                refresh_token: "RT",
                expires_in: 3600,
                device_uuid: "DUUID",
            })
        );

        const { result } = renderHook(() => useApiContext());

        await act(async () => {
            await result.current.pollQrPair("p1", "ct1");
        });

        expect(gstState.local.set).toHaveBeenCalledTimes(1);
        const [key, payload] = gstState.local.set.mock.calls[0];
        expect(key).toBe("user");
        expect(payload).toMatchObject({
            accessToken: "AT",
            refreshToken: "RT",
            expiresIn: 3600,
            deviceUuid: "DUUID",
        });
        expect(typeof payload.tokenExpiry).toBe("number");
        expect(payload.tokenExpiry).toBeGreaterThan(0);
    });

    // The QR pairing logs the user in like /login: the app (onLoginPersist)
    // reads its own data with the user id and adds the settings its pages
    // destructure. Without it, a page reading user.settings.lang crashed
    // right after a QR login.
    const consumedResponse = () => fakeJsonResponse({
        status: "consumed",
        access_token: "AT",
        refresh_token: "RT",
        expires_in: 3600,
        device_uuid: "DUUID",
        userid: 12,
        user: "jean@example.com",
        entity: 1,
    });

    it("pollQrPair stores the id, username and entity of the user, like /login", async () => {
        kyState.post.mockReturnValue(consumedResponse());

        const { result } = renderHook(() => useApiContext());

        await act(async () => {
            await result.current.pollQrPair("p1", "ct1");
        });

        const [, payload] = gstState.local.set.mock.calls[0];
        expect(payload).toMatchObject({ id: 12, username: "jean@example.com", entity: 1 });
    });

    it("pollQrPair runs onLoginPersist and stores the enriched user", async () => {
        kyState.post.mockReturnValue(consumedResponse());
        const onLoginPersist = vi.fn(async () => ({ settings: { lang: "fr" } }));
        libConfigState.api = { ...libConfigState.api, onLoginPersist };

        const { result } = renderHook(() => useApiContext());

        await act(async () => {
            await result.current.pollQrPair("p1", "ct1");
        });

        expect(onLoginPersist).toHaveBeenCalledTimes(1);
        expect(onLoginPersist).toHaveBeenCalledWith(expect.objectContaining({ id: 12, accessToken: "AT" }));
        expect(gstState.local.set).toHaveBeenCalledTimes(1);
        const [key, payload] = gstState.local.set.mock.calls[0];
        expect(key).toBe("user");
        expect(payload).toMatchObject({
            id: 12,
            accessToken: "AT",
            rememberMe: true,
            settings: { lang: "fr" },
        });
    });

    it("pollQrPair stores the minimal user if onLoginPersist throws", async () => {
        kyState.post.mockReturnValue(consumedResponse());
        const onLoginPersist = vi.fn(async () => {
            throw new Error("IndexedDB unavailable");
        });
        libConfigState.api = { ...libConfigState.api, onLoginPersist };

        const { result } = renderHook(() => useApiContext());

        await act(async () => {
            await result.current.pollQrPair("p1", "ct1");
        });

        expect(gstState.local.set).toHaveBeenCalledTimes(1);
        const [, payload] = gstState.local.set.mock.calls[0];
        expect(payload).toMatchObject({ id: 12, accessToken: "AT" });
        expect(payload.settings).toBeUndefined();
    });

    it("pollQrPair does NOT persist a user when status is not consumed", async () => {
        kyState.post.mockReturnValue(
            fakeJsonResponse({ status: "pending" })
        );

        const { result } = renderHook(() => useApiContext());

        await act(async () => {
            await result.current.pollQrPair("p1", "ct1");
        });

        expect(gstState.local.set).not.toHaveBeenCalled();
    });

    it("pollQrPair does NOT persist when status=consumed but access_token missing", async () => {
        kyState.post.mockReturnValue(
            fakeJsonResponse({ status: "consumed" })
        );

        const { result } = renderHook(() => useApiContext());

        await act(async () => {
            await result.current.pollQrPair("p1", "ct1");
        });

        expect(gstState.local.set).not.toHaveBeenCalled();
    });

    it("claimQrPair throws if body is not a plain object", () => {
        const { result } = renderHook(() => useApiContext());

        expect(() => result.current.claimQrPair("p1", "not-an-object")).toThrow();
    });

    it("pollQrPair throws if options is not a plain object", () => {
        const { result } = renderHook(() => useApiContext());

        expect(() => result.current.pollQrPair("p1", "tok", "bad")).toThrow();
    });
});
