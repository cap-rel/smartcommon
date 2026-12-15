/**
 * What the server says about a refused request, kept on the thrown error by
 * the beforeError hook: error.apiCode, error.apiMessage and the parsed body
 * (error.apiBody). The QR pair flow reads the body to tell a QR code
 * cancelled on the computer from one already used, both answered 409
 * pairing_not_claimable by smartAuth.
 *
 * Same faithful ky mock as networkErrors.test.jsx, with the beforeError
 * hooks run as ky runs them: on an HTTPError, before it is thrown.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

const { kyCtrl, gstState, libConfigState } = vi.hoisted(() => ({
    kyCtrl: {
        responder: () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }),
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
    const buildInstance = (hooks) => {
        const run = (method, url, options = {}) => {
            const responsePromise = (async () => {
                const request = {
                    method: method.toUpperCase(),
                    url: (libConfigState.api.prefixUrl ?? "") + url,
                    headers: { set: () => {} },
                };
                const state = {};
                for (const hook of hooks.beforeRequest) {
                    await hook(request, { ...options }, state);
                }
                const response = await kyCtrl.responder(method, url, options);
                for (const hook of hooks.afterResponse) {
                    await hook(request, { ...options }, response);
                }
                if (response && response.ok === false) {
                    let error = Object.assign(new Error(`Request failed with status code ${response.status}`), {
                        name: "HTTPError",
                        response,
                    });
                    for (const hook of hooks.beforeError) {
                        error = await hook(error);
                    }
                    throw error;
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
        inst.extend = (config) => buildInstance({
            beforeRequest: [...hooks.beforeRequest, ...(config?.hooks?.beforeRequest ?? [])],
            afterResponse: [...hooks.afterResponse, ...(config?.hooks?.afterResponse ?? [])],
            beforeError: [...hooks.beforeError, ...(config?.hooks?.beforeError ?? [])],
        });
        return inst;
    };
    return {
        default: {
            create: (config) => buildInstance({
                beforeRequest: [...(config?.hooks?.beforeRequest ?? [])],
                afterResponse: [...(config?.hooks?.afterResponse ?? [])],
                beforeError: [...(config?.hooks?.beforeError ?? [])],
            }),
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
import { useApiContext } from "./context";

// A refused request, its body read as ky reads it (through a clone)
const refused = (status, readBody) => () => {
    const response = { ok: false, status, json: readBody };
    response.clone = () => ({ json: readBody });
    return response;
};

const pairingId = "deadbeef".repeat(4);

beforeEach(() => {
    gstState.values.user = undefined;
    libConfigState.api = { prefixUrl: "https://example.com/", timeout: 5000 };
    navigatorInfo.isOnLine = true;
});

describe("body of a refused request kept on the error", () => {
    it("keeps the code, the message and the whole body", async () => {
        const body = { error: "pairing_not_claimable", status: "cancelled" };
        kyCtrl.responder = refused(409, async () => body);

        const { result } = renderHook(() => useApiContext());
        const error = await result.current.claimQrPair(pairingId, {}).catch((err) => err);

        expect(error.response.status).toBe(409);
        expect(error.apiCode).toBe("pairing_not_claimable");
        expect(error.apiMessage).toBe("pairing_not_claimable");
        expect(error.apiBody).toEqual(body);
    });

    it("leaves the body undefined when the response is not JSON", async () => {
        kyCtrl.responder = refused(502, async () => {
            throw new SyntaxError("Unexpected token < in JSON");
        });

        const { result } = renderHook(() => useApiContext());
        const error = await result.current.claimQrPair(pairingId, {}).catch((err) => err);

        expect(error.response.status).toBe(502);
        expect(error.apiCode).toBeUndefined();
        expect(error.apiBody).toBeUndefined();
    });
});
