import ky from "ky";
import { floor, isEmpty, isUndefined } from "lodash";
import { v4 } from "uuid";
import { useMemo, useRef, useEffect, useLayoutEffect } from "react";

import { log, navigatorInfo, throwTypeError, recordNetworkError } from "lib/utils";
import { useGlobalStates, useLibConfig } from "lib/hooks";
import { loginMap } from "lib/hooks/useApiTest2/useLogin";
import { refreshAccessTokenMap } from "lib/hooks/useApiTest2/useRefreshAccessToken";
import { createLogger } from "lib/utils";
import { canSyncPendingWork, getPendingWork, hasPendingWork, syncPendingWork } from "lib/logout/pendingWork";
import { purgeLocalData } from "lib/logout/purge";
import { notifyWorkKept, requestLogoutConfirmation } from "lib/logout/confirm";
import { getSessionOwner, setSessionOwner } from "lib/logout/owner";
import { getPushSubscription } from "lib/logout/push";

const logger = createLogger("useApi");

// Server logout request once the user confirmed: the caller's own abort timer
// may have run out while the confirmation was open.
const LOGOUT_REQUEST_TIMEOUT_MS = 15000;

/**
 * Circuit breaker helpers, kept at module scope: they read the clock, which is
 * not something a component body may do. They operate on the mutable record
 * held in circuitRef and are only ever called from request-time code.
 *
 * @param {{ openUntil: number, offline: boolean }} circuit
 */
const isCircuitOpen = (circuit) => {
    if (Date.now() >= circuit.openUntil) {
        return false;
    }
    // A breaker that was tripped only because we were offline must not keep
    // blocking once connectivity is back: the queued drains that fire on
    // 'online' would otherwise all reject with "Circuit breaker open" and
    // strand the offline work. Server/auth-driven trips (offline=false)
    // still block for their full cooldown.
    if (circuit.offline && navigatorInfo.isOnLine === true) {
        return false;
    }
    return true;
};

/**
 * `offline` tags a breaker opened only because connectivity was lost. Such a
 * breaker MUST stop blocking the moment we are back online (see isCircuitOpen),
 * otherwise queued work (offline submit queue, inventory cascade) never flushes
 * on reconnect -- the breaker keeps re-opening on every drain attempt because
 * navigatorInfo lags. Server/auth-driven openings (5xx, dead session) leave
 * `offline` false so their throttle is honoured even while online.
 *
 * `cause` keeps the server answer that tripped the breaker ({ status, url }):
 * the requests it then blocks, ky's own automatic retry of the failed GET
 * first, reject with it attached instead of losing the 5xx behind a bare
 * "Circuit breaker open".
 *
 * @param {{ openUntil: number, offline: boolean, cause: ?{status: number, url: string} }} circuit
 */
const openCircuit = (circuit, ms = 10000, offline = false, cause = null) => {
    circuit.openUntil = Date.now() + ms;
    circuit.offline = !!offline;
    circuit.cause = cause;
};

/**
 * Error of a request blocked by the open breaker: circuitOpen, plus the
 * status and url of the answer that opened it when it was a server error.
 *
 * @param {{ cause: ?{status: number, url: string} }} circuit
 * @returns {Error}
 */
const circuitBlockedError = (circuit) => {
    const error = new Error("Circuit breaker open - requests blocked");
    error.circuitOpen = true;
    if (circuit.cause) {
        error.circuitStatus = circuit.cause.status;
        error.circuitUrl = circuit.cause.url;
    }
    return error;
};

/**
 * Shape accepted by smartAuth for X-DEVICEID (InputSanitizer::sanitizeUUID):
 * an RFC 4122 UUID, or a 32-64 char hex string (sha256 included). Anything
 * else - most importantly an empty string - is refused by the backend ON
 * /login, i.e. before the user can do anything about it, so the value must be
 * validated here rather than shipped and rejected.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isValidDeviceId = (value) => typeof value === "string"
    && /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32,64})$/i.test(value.trim());

/**
 * Run the optional consumer-provided enrichment hook (api.onLoginPersist) on
 * a freshly logged-in user, BEFORE it is committed to gst. Every way of
 * logging in goes through it (password, QR pairing): it lets the app merge
 * settings/config (from IndexedDB or any async source) into the user, so
 * RouteGuard cannot redirect to a protected route that destructures
 * `user.settings.X` before the consumer has had the chance to populate it.
 *
 * @param {Object}   baseUser       User built from the login response
 * @param {Function} onLoginPersist api.onLoginPersist of the lib config
 * @param {string}   caller         Name of the caller, for the log
 * @returns {Promise<Object>} The user to commit to gst
 */
const enrichLoggedInUser = async (baseUser, onLoginPersist, caller) => {
    if (typeof onLoginPersist !== "function") {
        return baseUser;
    }
    try {
        const result = await onLoginPersist(baseUser);
        // Spread result over baseUser so the consumer can override fields,
        // but auth fields (tokenExpiry, rememberMe) are preserved if the
        // callback returns a partial object.
        return (result && typeof result === "object") ? { ...baseUser, ...result } : baseUser;
    } catch (err) {
        log.error(
            `[${caller}] onLoginPersist threw, falling back to the minimal user`,
            err
        );
        return baseUser;
    }
};

export const useApiContext = () => {
    const libConfig = useLibConfig();

    const { debug: libDebug, api } = libConfig;

    const { prefixUrl, timeout, debug: apiDebug, onApiError, onLoginPersist, onSessionExpired } = api ?? {};

    const debug = isUndefined(apiDebug) ? libDebug : apiDebug;

    // SECURITY -- token storage posture (accepted risk).
    // The authenticated user (incl. access + refresh JWT) is persisted via gst
    // into localStorage (rememberMe) or sessionStorage. Both are readable by any
    // JS on the origin, so a future XSS could exfiltrate the tokens. This is a
    // deliberate, accepted trade-off for an offline-first PWA that authenticates
    // a REST API with a Bearer header (immune to CSRF, survives reload/offline).
    // The real hardening is NOT a sessionStorage swap (that breaks rememberMe
    // and offline for no gain against an active XSS): it is (1) moving the
    // refresh token to an httpOnly;Secure;SameSite cookie on the smartAuth
    // backend, (2) a short access-token TTL, and (3) a strict CSP in the
    // consumer apps. Tracked as a separate cross-repo hardening task.

    // ---------------------- globalStates ----------------------

    const gst = useGlobalStates();

    const { deviceId, user } = gst.values;

    // Use ref to track if deviceId was already set to avoid infinite loop
    const deviceIdSetRef = useRef(false);

    // Regenerate on ANY invalid value, not only on `undefined`. A stored ""
    // (what device() used to persist when the picker submitted an empty uuid)
    // passed the old isUndefined() check, so the browser kept sending an empty
    // X-DEVICEID forever and every /login answered 500 - with no way for the
    // user to recover short of clearing the storage by hand.
    useEffect(() => {
        if (!isValidDeviceId(deviceId) && !deviceIdSetRef.current) {
            deviceIdSetRef.current = true;
            if (!isUndefined(deviceId)) {
                log.warning("invalid stored deviceId, regenerating", deviceId);
            }
            gst.local.set("deviceId", v4());
        }
    }, [deviceId, gst]);

    const { accessToken, refreshToken, tokenExpiry, rememberMe, deviceOptions } = user ?? {};

    // ---------------------- circuit ----------------------

    const circuitRef = useRef({ openUntil: 0, offline: false, cause: null });

    // Stable (useMemo []) so it keeps the same identity across renders and can
    // be exposed on the api object without busting its memo. Immediately closes
    // the breaker: used on reconnection and as the consumer-facing escape hatch.
    const resetCircuit = useMemo(() => () => {
        circuitRef.current.openUntil = 0;
    }, []);

    // ---------------------- refs for current values ----------------------

    const valuesRef = useRef({
        user,
        accessToken,
        refreshToken,
        tokenExpiry,
        rememberMe,
        deviceOptions,
        deviceId,
        gst,
        debug,
        prefixUrl,
        timeout,
        onApiError,
        onLoginPersist,
        onSessionExpired
    });

    // Refreshed at COMMIT time, not during render: everything downstream (ky
    // hooks, login/refresh, the dead-session eject) reads this mirror from
    // network callbacks and user actions, so publishing values from a render
    // React may still throw away would let an abandoned tree drive real
    // requests. Layout timing keeps it ahead of every passive effect.
    useLayoutEffect(() => {
        valuesRef.current = {
            user,
            accessToken,
            refreshToken,
            tokenExpiry,
            rememberMe,
            deviceOptions,
            deviceId,
            gst,
            debug,
            prefixUrl,
            timeout,
            onApiError,
            onLoginPersist,
            onSessionExpired
        };
    });

    // ---------------------- refreshPromise ref ----------------------

    const refreshPromiseRef = useRef(null);

    // Synchronous mirror of the most recently issued refresh token. `valuesRef`
    // is only refreshed when the next render COMMITS, so it lags behind the
    // gst.set() that a refresh() / login() performs. Without this ref, a refresh triggered in that
    // gap (e.g. a second in-flight 401 after the first refresh already resolved and
    // cleared refreshPromiseRef) would read the STALE, already-consumed refresh
    // token from valuesRef and replay it -- which smartauth treats as an attack and
    // revokes the ENTIRE token family, killing the session. Kept in sync in
    // login()/refresh() success and cleared on logout/session death.
    const latestRefreshTokenRef = useRef(null);

    // ---------------------- dead-session latch ----------------------

    // Guards the eject-to-login so it fires exactly ONCE per dead session,
    // before the flood of parallel in-flight requests each surface their own
    // error toast. Reset on the next successful response and on a fresh login.
    const sessionDeadRef = useRef(false);

    // ---------------------- local data purge ----------------------

    // Purge in progress (logout, forced end, another account logging in). A
    // login waits for it so the new session never meets half-erased data.
    const purgePromiseRef = useRef(null);
    const forcedPurgeRunningRef = useRef(false);

    // A session the server ended (refused token, revoked account) cannot ask
    // the user anything. Tokens, sessionStorage and runtime caches always go.
    // The account data goes too only when nothing is unsent AND the end is
    // proven (a 401/403 answer, not a page we could not parse, which may be a
    // captive portal). Unsent work otherwise stays for the same account (its
    // owner marker stays with it) and the user is told so.
    const purgeAfterForcedEnd = (reason, proven) => {
        if (forcedPurgeRunningRef.current) {
            return purgePromiseRef.current;
        }
        forcedPurgeRunningRef.current = true;
        const { gst: currentGst } = valuesRef.current;
        const run = (async () => {
            const pending = await getPendingWork();
            const unsent = hasPendingWork(pending);
            await purgeLocalData({ gst: currentGst, keepPending: unsent || !proven, reason });
            if (unsent) {
                notifyWorkKept(pending);
            }
        })()
            .catch((err) => logger.error(`purge after ${reason} failed`, err))
            .finally(() => {
                forcedPurgeRunningRef.current = false;
            });
        purgePromiseRef.current = run;
        return run;
    };

    // Tokens the server issued for a login the user then cancelled: they are
    // never stored, so nothing else would ever revoke them. POST logout with
    // that access token revokes its whole family. A failure is logged and
    // does not change the outcome: the login stays cancelled.
    const revokeCancelledLogin = async (accessToken) => {
        if (!accessToken) {
            logger.warning("login cancelled: no access token in the answer, nothing to revoke");
            return;
        }
        try {
            await getBaseApi()
                .post("logout", {
                    headers: { Authorization: `Bearer ${accessToken}` },
                    timeout: LOGOUT_REQUEST_TIMEOUT_MS,
                })
                .json();
            logger.info("login cancelled: the tokens issued for it are revoked");
        } catch (error) {
            logger.error("login cancelled: the tokens issued for it could not be revoked", error?.message);
        }
    };

    // Before a new session is committed: when the data on the device belongs
    // to another account, it is erased, after asking when part of it was not
    // sent. Throws (loginCancelled) when the user keeps it, after revoking
    // the tokens issued for the cancelled login.
    const reconcileSessionOwner = async (userId, accessToken) => {
        if (purgePromiseRef.current) {
            await purgePromiseRef.current;
        }
        const owner = getSessionOwner();
        if (!owner || userId === undefined || userId === null || owner.userId === String(userId)) {
            return;
        }
        const pending = await getPendingWork();
        let keepPending = false;
        if (hasPendingWork(pending)) {
            const answer = await requestLogoutConfirmation({ kind: "otherAccount", pending, owner });
            if (answer === "cancel") {
                logger.info("login cancelled: the unsent work of another account stays on the device");
                await revokeCancelledLogin(accessToken);
                const error = new Error("Login cancelled: unsent work of another account is on this device");
                error.apiCode = "local_work_other_account";
                error.loginCancelled = true;
                throw error;
            }
            keepPending = answer === "keep";
        }
        const { gst: currentGst } = valuesRef.current;
        const run = purgeLocalData({ gst: currentGst, keepPending, reason: "another account logs in" });
        purgePromiseRef.current = run;
        await run;
    };

    // Single-shot eject to /login for a PROVEN-dead session. Latched by
    // sessionDeadRef so the flood of parallel in-flight 401s ejects exactly
    // once: one circuit open, one user unset, one onSessionExpired
    // notification. Both the afterResponse 401 path and createApiMethod's
    // catch funnel through here so the eject can never double-fire.
    // `proven` is false for the non-JSON page heuristic (see createApiMethod).
    const ejectDeadSession = (proven = true) => {
        if (sessionDeadRef.current) {
            return;
        }
        sessionDeadRef.current = true;
        latestRefreshTokenRef.current = null;
        const { gst: currentGst, onSessionExpired: sessionExpiredCallback } = valuesRef.current;
        openCircuit(circuitRef.current, 30000);
        currentGst.unset("user"); // RouteGuard redirects to /login
        purgeAfterForcedEnd("session expired", proven);
        if (sessionExpiredCallback) {
            sessionExpiredCallback();
        }
    };

    // ---------------------- reconnection: reset circuit ----------------------

    // When a request is fired offline, beforeRequest opens the breaker for 5s
    // and rejects. The breaker then stays open until that cooldown elapses -
    // including right after the browser comes back online. Any drain that the
    // consumer triggers on the 'online' event (or via mustSync) would hit
    // "Circuit breaker open - requests blocked", burn its attempts, and nothing
    // would relaunch the drain once the breaker finally closes -> the offline
    // submission queue never flushes on reconnection (verified by
    // smartInterventions E2E 84-offline-intervention-submit-queue).
    //
    // Fix: on 'online', immediately clear the breaker so queued requests fire at
    // once instead of waiting the cooldown. We do NOT clear it for a known-dead
    // session: that 30s circuit is intentional throttling and the session stays
    // invalid until re-login (see the dead-session handling in createApiMethod).
    useEffect(() => {
        if (typeof window === "undefined") {
            return undefined;
        }

        const handleOnline = () => {
            if (sessionDeadRef.current) {
                if (valuesRef.current.debug) {
                    log.apiError("ONLINE - circuit kept (dead session)", "");
                }
                return;
            }
            resetCircuit();
            if (valuesRef.current.debug) {
                log.apiSuccess("ONLINE - circuit reset", "");
            }
        };

        window.addEventListener("online", handleOnline);
        return () => window.removeEventListener("online", handleOnline);
    }, [resetCircuit]);

    // ---------------------- ky instances (lazily built) ----------------------

    // The three ky instances are created on FIRST USE, never during render.
    // Their hooks close over valuesRef / circuitRef and read them at request
    // time; building them inside a useMemo handed those refs to ky while React
    // was rendering, which is what made the whole hook unanalysable (and, in a
    // discarded render, would have wired an abandoned tree to the network).
    //
    // The cache is keyed on the config that actually shapes an instance
    // (prefixUrl, timeout, deviceId), so a change to any of them rebuilds all
    // three on the next call - same trigger as the previous useMemo deps.
    const instancesRef = useRef({ key: null, base: null, publicApi: null, privateApi: null });

    const buildBaseApi = (currentPrefixUrl, currentTimeout, currentDeviceId) => ky.create({
        prefixUrl: currentPrefixUrl,
        timeout: currentTimeout,
        headers: {
            "X-DEVICEID": currentDeviceId,
        },
        hooks: {
            beforeRequest: [
                (request, options) => {
                    const { method, url } = request;
                    const { delay } = options;
                    const { debug: currentDebug } = valuesRef.current;

                    if (isCircuitOpen(circuitRef.current)) {
                        if (currentDebug) {
                            log.apiError(`${method} - BLOCKED`, url);
                        }

                        return Promise.reject(circuitBlockedError(circuitRef.current));
                    }

                    if (!navigatorInfo.isOnLine) {
                        if (currentDebug) {
                            log.apiError(`${method} - NO CONNECTION`, url);
                        }

                        openCircuit(circuitRef.current, 5000, true);

                        return Promise.reject(new Error("No internet connection"));
                    }

                    if (currentDebug) {
                        log.apiLoading(`${method} - LOADING`, url);
                    }

                    if (delay) {
                        return new Promise(response => setTimeout(response, delay));
                    }
                }
            ],
            afterResponse: [
                (request, options, response) => {
                    const { method, url } = request;
                    const { ok, status } = response;
                    const { debug: currentDebug } = valuesRef.current;

                    if (!ok) {
                        // Record HTTP errors for the feedback report (query
                        // string stripped inside recordNetworkError).
                        recordNetworkError(method, url, status);
                        if (currentDebug) {
                            log.apiError(`${method} - ${status}`, url);
                        }
                    } else {
                        if (currentDebug) {
                            log.apiSuccess(`${method} - ${status}`, url);
                        }
                    }
                }
            ],
            beforeError: [
                async (error) => {
                    // Extract API error message + code from response body before
                    // ky throws. Applies to ALL extended apis (public + private)
                    // so that consumers like the QR pair flow can read
                    // error.apiMessage and error.apiCode. ky only runs this
                    // hook for HTTPError, which always carries a response;
                    // network-level failures (no response) never pass through
                    // here, they are recorded in the createApiMethod catch.
                    if (error.response) {
                        try {
                            const body = await error.response.clone().json();
                            error.apiMessage = body?.error || body?.message;
                            // Prefer an explicit machine code field when the backend
                            // sends one; fall back to body.error (smartAuth sometimes
                            // puts a code string there, e.g. "pairing_not_claimable").
                            error.apiCode = body?.code ?? body?.error;
                            // The whole body too, for a consumer that needs more
                            // than the code: the QR pair flow reads the status
                            // of the pairing a 409 pairing_not_claimable reports.
                            error.apiBody = body;
                        } catch {
                            // Response may not be JSON, leave the fields undefined.
                        }
                    }
                    return error;
                }
            ]
        }
    });

    // Resolves the device id to send RIGHT NOW, repairing it if needed. The
    // mount effect above normally covers it, but two cases slip past: a request
    // fired before that effect commits (the header would be dropped by ky and
    // reach the backend as ''), and a value persisted invalid by an earlier
    // session. Both end in a 500 on /login, so the repair happens here too,
    // synchronously, and the fixed value is mirrored into valuesRef at once so
    // two calls in the same tick cannot mint two different ids.
    const ensureDeviceId = () => {
        const { deviceId: currentDeviceId, gst: currentGst } = valuesRef.current;

        if (isValidDeviceId(currentDeviceId)) {
            return currentDeviceId;
        }

        const newDeviceId = v4();

        log.warning("missing or invalid deviceId at request time, regenerating", currentDeviceId);

        deviceIdSetRef.current = true;
        valuesRef.current = { ...valuesRef.current, deviceId: newDeviceId };
        currentGst.local.set("deviceId", newDeviceId);

        return newDeviceId;
    };

    // Resolves the instances for the CURRENT config, rebuilding them only when
    // that config changed. Called from request time (event handlers, effects,
    // promise callbacks), never from render. The authenticated instance is
    // attached on demand by getPrivateApi(), declared next to its builder.
    const getInstances = () => {
        const currentDeviceId = ensureDeviceId();

        const {
            prefixUrl: currentPrefixUrl,
            timeout: currentTimeout,
        } = valuesRef.current;

        const key = `${currentPrefixUrl}|${currentTimeout}|${currentDeviceId}`;

        if (instancesRef.current.key !== key) {
            const base = buildBaseApi(currentPrefixUrl, currentTimeout, currentDeviceId);

            instancesRef.current = {
                key,
                base,
                publicApi: base.extend({}),
                privateApi: null,
            };
        }

        return instancesRef.current;
    };

    const getBaseApi = () => getInstances().base;
    const getPublicApi = () => getInstances().publicApi;

    // ---------------------- refresh ----------------------

    const refresh = useMemo(() => () => {
        if (!refreshPromiseRef.current) {
            const { rememberMe: currentRememberMe, user: currentUser, gst: currentGst } = valuesRef.current;
            // Prefer the synchronously-tracked latest refresh token over valuesRef
            // (which lags one render): using the stale one here replays an already
            // consumed token and gets the whole family revoked. See latestRefreshTokenRef.
            const currentRefreshToken = latestRefreshTokenRef.current ?? valuesRef.current.refreshToken;

            refreshPromiseRef.current = getBaseApi()
                .get("refresh", {
                    headers: {
                        Authorization: `Bearer ${currentRefreshToken}`
                    }
                })
                .json()
                .then((data) => {
                    const mappedData = refreshAccessTokenMap(data);
                    // Record the rotated refresh token synchronously so a follow-up
                    // refresh (before the gst.set below propagates to valuesRef) uses
                    // the new token, not the just-consumed one.
                    if (mappedData.refreshToken) {
                        latestRefreshTokenRef.current = mappedData.refreshToken;
                    }

                    currentGst[currentRememberMe ? "local" : "session"].set("user", {
                        ...currentUser,
                        ...mappedData,
                        tokenExpiry: floor(Date.now() / 1000) + mappedData.expiresIn
                    });

                    // valuesRef lags one render behind the set above: the
                    // request waiting on this refresh takes the new access
                    // token from here.
                    return mappedData.accessToken ?? null;
                })
                .catch((error) => {
                    // Only a definitive refusal ends the session. A 503 (the
                    // server could not check the token and kept its family), a
                    // 409 (concurrent refresh) or a network failure leave the
                    // refresh token valid: dropping the user there logged people
                    // out over a transient fault, and offline PWAs with it.
                    const status = error?.response?.status;
                    if (status === 401 || status === 403) {
                        latestRefreshTokenRef.current = null;
                        currentGst.unset("user");
                        purgeAfterForcedEnd("refresh refused", true);
                    } else {
                        logger.error("refresh failed without ending the session", status ?? error?.message);
                    }
                    throw error;
                })
                .finally(() => refreshPromiseRef.current = null);
        }

        return refreshPromiseRef.current;
    }, []);

    // ---------------------- publicApi ----------------------

    // Public counterpart of createApiMethod: wraps a public endpoint call in
    // the same try/catch + error enrichment so a non-JSON 2xx body (e.g. a
    // Dolibarr HTML access page) surfaces as a readable error instead of a raw
    // "Unexpected token < in JSON" SyntaxError. No dead-session eject: public
    // endpoints have no session to kill. Keeps the exact .METHOD(url).json()
    // chain so existing call sites and their mocks are unaffected.
    const callPublic = async (method, url, options = {}) => {
        const { debug: currentDebug } = valuesRef.current;
        try {
            return await getPublicApi()[method](url, options).json();
        } catch (error) {
            if (currentDebug) {
                log.apiError(`${method.toUpperCase()} (public) failed`, url, error.message);
            }
            error.url = url;
            error.method = method.toUpperCase();
            // A non-JSON body throws a SyntaxError with no error.response (so
            // the beforeError hook never set apiMessage). Give consumers a
            // readable message instead of the raw parser error.
            if (error instanceof SyntaxError && !error.apiMessage) {
                error.apiMessage = "Unexpected non-JSON response from server";
            }
            throw error;
        }
    };

    // ---------------------- entities ----------------------

    const entities = useMemo(() => (options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return callPublic("get", options.url ?? "login", options);
    }, []);

    // ---------------------- login ----------------------

    const login = useMemo(() => (body, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        // A fresh login attempt must never be blocked by a circuit opened
        // during the previous session's eject (the 30s circuit is otherwise
        // only released by time). Also clear the dead-session latch.
        circuitRef.current.openUntil = 0;
        sessionDeadRef.current = false;

        return callPublic("post", options.url ?? "login", {
                json: body,
                ...options
            })
            .then(async (data) => {
                const mappedData = loginMap(data);

                // Data left by another account goes before this one sees it
                // (onLoginPersist reads the app's local stores).
                await reconcileSessionOwner(mappedData.id, mappedData.accessToken);

                const {
                    gst: currentGst,
                    onLoginPersist: currentOnLoginPersist,
                } = valuesRef.current;

                // Source of truth for `rememberMe` is the request body we
                // just sent. The smartAuth backend does not echo it back in
                // the login response, so reading it from `mappedData` (which
                // comes from `loginMap(data)` = the response) would always
                // be undefined and silently demote the auth to sessionStorage
                // even when the user opted into persistence.
                const effectiveRememberMe = body?.rememberMe === true;
                const { expiresIn } = mappedData;

                if (!effectiveRememberMe) {
                    log.info(
                        `[useApi.login] persisting user in sessionStorage ` +
                        `(rememberMe=${body?.rememberMe ?? "undefined"})`
                    );
                }

                // smartAuth >=2.1 may send `needs_device_pick` + the
                // user's existing logical user-devices (the "mon iPhone"
                // logical entries). `loginMap` does not rename these keys
                // (passthrough), so we surface camelCase aliases here for
                // consumers (LoginComponent reads `needsDevicePick`).
                // The tokens are valid as-is: we persist them right away
                // so the post-login UX (the picker, hitting the JWT-
                // protected /account/user-devices endpoint) works.
                const needsDevicePick = data?.needs_device_pick === true;
                const existingUserDevices = Array.isArray(data?.existing_user_devices)
                    ? data.existing_user_devices
                    : [];

                const baseUser = {
                    ...mappedData,
                    rememberMe: effectiveRememberMe,
                    tokenExpiry: floor(Date.now() / 1000) + expiresIn,
                    needsDevicePick,
                    existingUserDevices,
                };

                const enrichedUser = await enrichLoggedInUser(baseUser, currentOnLoginPersist, "useApi.login");

                // Seed the synchronous refresh-token mirror with this fresh
                // session's token (and drop any leftover from a previous session)
                // so the first post-login refresh does not read a stale valuesRef.
                latestRefreshTokenRef.current = mappedData.refreshToken ?? null;

                currentGst[effectiveRememberMe ? "local" : "session"].set(
                    "user",
                    enrichedUser
                );
                setSessionOwner({ userId: mappedData.id, username: mappedData.username });

                return {
                    ...mappedData,
                    needsDevicePick,
                    existingUserDevices,
                };
            });
    }, []);

    // ---------------------- QR pairing (smartAuth) ----------------------
    //
    // claimQrPair: mobile claims a pairing_id displayed by the PC side.
    //   POST /qr-pair/{pairing_id}/claim  body: { device_label?, device_uuid? }
    //   200 -> { status: 'claimed', claim_token }
    //
    // pollQrPair: mobile polls until the PC user confirms in Dolibarr.
    //   POST /qr-pair/{pairing_id}/poll   body: { claim_token }
    //   200 -> one of:
    //     { status: 'pending'   }                 keep polling
    //     { status: 'cancelled' | 'expired' }     stop
    //     { status: 'consumed', access_token, refresh_token, expires_in,
    //       device_uuid }                         logged in
    // When status === 'consumed' we persist the user in local storage
    // (QR pairing is by design "this is a trusted device").

    const claimQrPair = useMemo(() => (pairingId, body = {}, options = {}) => {
        throwTypeError({ value: body, name: "body (param)", type: ["plain object"] });
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        // Scanning a QR code is a fresh login attempt too: same reset as
        // login(). The session revoked on the server (device revoked or
        // deleted, tokens disabled from the user card) ejects the app to
        // /login with the 30s circuit open, and the QR code scanned there was
        // blocked before reaching the server, shown as "failed to claim the
        // pairing" until the 30s had passed.
        circuitRef.current.openUntil = 0;
        sessionDeadRef.current = false;

        return callPublic("post", `qr-pair/${pairingId}/claim`, {
                json: body,
                ...options,
            });
    }, []);

    const pollQrPair = useMemo(() => (pairingId, claimToken, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return callPublic("post", `qr-pair/${pairingId}/poll`, {
                json: { claim_token: claimToken },
                ...options,
            })
            .then(async (data) => {
                if (data?.status === "consumed" && data?.access_token) {
                    // Data left by another account goes before this one sees it
                    // (onLoginPersist reads the app's local stores).
                    await reconcileSessionOwner(data.userid, data.access_token);

                    const {
                        gst: currentGst,
                        onLoginPersist: currentOnLoginPersist,
                    } = valuesRef.current;
                    const expiresIn = data.expires_in ?? 0;

                    // Mirror loginMap: surface devices_choice as deviceOptions
                    // so the consumer's RouteGuard routes the user through
                    // the same device-naming/selection page as /login does.
                    // rememberMe: true is required so the subsequent
                    // identifyDevice() call (which reads currentRememberMe
                    // from this user) keeps the persistence on local
                    // storage instead of silently demoting to session
                    // storage. QR pairing = trusted device by design
                    // (see comment block at the top of this section).

                    // Same user as /login: id, username and entity (the app
                    // keys its own data on them), then onLoginPersist, or the
                    // app gets a user without the settings it reads on every
                    // page. Same device pick as /login: RouteGuard keeps the
                    // guest route while needsDevicePick holds, so the picker
                    // of LoginComponent shows instead of being unmounted.
                    const baseUser = {
                        id: Number(data.userid),
                        username: data.user,
                        entity: data.entity,
                        accessToken: data.access_token,
                        refreshToken: data.refresh_token,
                        expiresIn,
                        deviceUuid: data.device_uuid,
                        deviceOptions: data.devices_choice,
                        needsDevicePick: data.needs_device_pick === true,
                        existingUserDevices: Array.isArray(data.existing_user_devices) ? data.existing_user_devices : [],
                        rememberMe: true,
                        tokenExpiry: floor(Date.now() / 1000) + expiresIn,
                    };
                    const enrichedUser = await enrichLoggedInUser(baseUser, currentOnLoginPersist, "useApi.pollQrPair");

                    // Seed the synchronous refresh-token mirror (same rationale
                    // as login/refresh/device): QR pairing issues a fresh token
                    // pair directly here, so a follow-up refresh in the render
                    // gap must present this token, not a stale valuesRef one.
                    latestRefreshTokenRef.current = data.refresh_token ?? null;

                    currentGst.local.set("user", enrichedUser);
                    setSessionOwner({ userId: data.userid, username: data.user });

                    // Echo the camelCase aliases on the resolved value too,
                    // so consumer onSuccess({ ...data }) handlers that
                    // hydrate a Redux store see id / username / deviceOptions
                    // exactly like loginMap returns for /login.
                    return {
                        ...data,
                        id: data.userid,
                        username: data.user,
                        deviceOptions: data.devices_choice,
                    };
                }

                return data;
            });
    }, []);

    // ---------------------- privateApi ----------------------

    // Built by getInstances() from the base instance it just created, so the
    // authenticated instance is always derived from the matching config.
    function buildPrivateApi(base) {
        const api = base.extend({
            hooks: {
                beforeRequest: [
                    async (request, options) => {
                        const { accessToken: currentAccessToken, tokenExpiry: currentTokenExpiry } = valuesRef.current;
                        const currentDeviceId = ensureDeviceId();

                        // Proactively refresh an expired access token before the
                        // request leaves. refresh() dedupes concurrent callers via
                        // refreshPromiseRef (N parallel requests share ONE /refresh),
                        // and options.context guards a ky retry from re-triggering it.
                        // ky 1.x passes no mutable per-request "state" 3rd arg to
                        // beforeRequest; options.context is the supported channel,
                        // same as the 401 path in afterResponse below.
                        //
                        // The token a refresh issued is carried in the context
                        // (ctx.freshAccessToken): valuesRef only sees it on the
                        // next render, and sending the expired one earned a 401,
                        // a second rotation, and an eject when the retry still
                        // read the stale value.
                        const ctx = options.context ?? {};
                        let accessToken = ctx.freshAccessToken ?? currentAccessToken;
                        if (!ctx.freshAccessToken && floor(Date.now() / 1000) > currentTokenExpiry && !ctx.refreshedOnExpiry) {
                            ctx.refreshedOnExpiry = true;
                            const fresh = await refresh();
                            if (fresh) {
                                ctx.freshAccessToken = fresh;
                                accessToken = fresh;
                            }
                        }

                        request.headers.set("Authorization", `Bearer ${accessToken}`);
                        request.headers.set("X-DEVICEID", currentDeviceId);
                    }
                ],
                afterResponse: [
                    async (request, options, response) => {
                        const { status } = response;
                        const { prefixUrl: currentPrefixUrl } = valuesRef.current;

                        if (status === 401) {
                            const state = options.context ?? {};
                            state.hasRetried = state.hasRetried ?? false;

                            if (state.hasRetried) {
                                ejectDeadSession();
                                throw new Error("Unauthorized after refresh");
                            }

                            state.hasRetried = true;
                            try {
                                const fresh = await refresh();
                                if (fresh) {
                                    state.freshAccessToken = fresh;
                                }

                                // Rebuild the relative route from the request
                                // PATH, not by string-replacing the prefix on the
                                // absolute request.url. request.url is absolute
                                // (origin + path); currentPrefixUrl may be relative
                                // ("/api.php/") or absolute. A naive replace() on a
                                // relative prefix strips the segment from the MIDDLE
                                // of the absolute URL, gluing the origin to the route
                                // (".../api.php/https:/host..route") -- which the
                                // backend then rejects as injection. Stripping the
                                // prefix off the pathname keeps it correct in both
                                // cases; ky re-adds prefixUrl on the retry.
                                const reqUrl = new URL(request.url);
                                const prefixPath = new URL(currentPrefixUrl, reqUrl.origin).pathname;
                                const relative = (reqUrl.pathname.startsWith(prefixPath)
                                    ? reqUrl.pathname.slice(prefixPath.length)
                                    : reqUrl.pathname.replace(/^\/+/, "")) + reqUrl.search;

                                return api(relative, {
                                    ...options,
                                    context: state
                                });
                            } catch (error) {
                                openCircuit(circuitRef.current, 30000);

                                throw error;
                            }
                        }

                        if (status >= 500) {
                            openCircuit(circuitRef.current, 5000, false, { status, url: request.url });
                        }

                    }
                ],
                // beforeError is now defined on baseApi above so it applies
                // to public + private alike (needed for QR pair flow).
            }
        });
        return api;
    }

    // Attaches the authenticated instance to the current instance record on
    // first use. Separate from getInstances() so the builder above is declared
    // before anything reaches for it.
    const getPrivateApi = () => {
        const instances = getInstances();

        if (!instances.privateApi) {
            instances.privateApi = buildPrivateApi(instances.base);
        }

        return instances.privateApi;
    };

    // ---------------------- logout ----------------------

    // Options: everything ky accepts (signal, url...) plus `discardPending`:
    // true when the caller already had the user confirm that unsent work may
    // be lost (no second question). Resolves to the server answer (undefined
    // when it could not be reached), or to { cancelled: true, pending } when
    // the user chose to keep their unsent work: nothing is erased then and
    // the session goes on.
    const logout = useMemo(() => async (options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        const { discardPending, ...requestOptions } = options;

        // Unsent work is never erased without the user saying so. With
        // nothing unsent (the case of every app that keeps no offline
        // queue), this resolves at once and nothing is asked.
        let keepPending = false;
        if (discardPending !== true) {
            const pending = await getPendingWork();
            if (hasPendingWork(pending)) {
                const answer = await requestLogoutConfirmation({
                    kind: "logout",
                    pending,
                    canSync: canSyncPendingWork(),
                    sync: syncPendingWork,
                });
                if (answer === "cancel") {
                    logger.info("logout cancelled by the user: unsent work kept, session goes on");
                    return { cancelled: true, pending };
                }
                keepPending = answer === "keep";
            }
        }

        if (requestOptions.signal?.aborted) {
            requestOptions.signal = AbortSignal.timeout(LOGOUT_REQUEST_TIMEOUT_MS);
        }

        // The server forgets the push subscription of this device while the
        // session can still prove whose it is; purgeLocalData then cancels
        // it in the browser. Neither may stop the logout.
        let pushSubscription = null;
        try {
            pushSubscription = await getPushSubscription();
        } catch (error) {
            logger.error("logout: the push subscription of the device could not be read", error);
        }
        if (pushSubscription?.endpoint) {
            try {
                await getPrivateApi().delete("push/unsubscribe", {
                    json: { endpoint: pushSubscription.endpoint },
                    signal: requestOptions.signal,
                });
            } catch (error) {
                // Offline or unknown to the server: once the browser cancels
                // the subscription, the push service answers 404/410 and the
                // server drops it on its next send.
                logger.warning("logout: the server did not drop the push subscription of the device", error?.message);
            }
        }

        // The client-side logout must ALWAYS succeed: clearing the local user
        // is what actually logs the user out of the PWA. A server that is
        // unreachable (offline) or that errors must not leave the user
        // authenticated locally. We therefore swallow the network/parse error
        // (logged) and sign out locally whatever happened, so the caller can
        // always navigate to /login.
        let result;
        try {
            result = await getPrivateApi()
                .post(requestOptions.url ?? "logout", requestOptions)
                .json();
        } catch (error) {
            log.apiError(
                "POST logout - network/parse error (logging out locally anyway)",
                requestOptions.url ?? "logout",
                error?.message
            );
        }

        const { gst: currentGst } = valuesRef.current;
        latestRefreshTokenRef.current = null;
        currentGst.unset("user");

        // Shared device: nothing of this account may stay behind.
        const run = purgeLocalData({ gst: currentGst, keepPending, reason: "logout" });
        purgePromiseRef.current = run;
        await run;

        return result;
    }, []);

    // ---------------------- device ----------------------

    const device = useMemo(() => (body, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        const { label, uuid, viewport_mode: viewportMode } = body;
        const { deviceOptions: currentDeviceOptions, rememberMe: currentRememberMe, user: currentUser, gst: currentGst } = valuesRef.current;

        const noUuid = (uuid === "noDevice" || isEmpty(currentDeviceOptions));
        const currentDeviceId = ensureDeviceId();

        // Refuse to adopt an id the backend would reject. This call used to
        // persist whatever the caller passed (an empty uuid when a device
        // picker submitted with no selection), which poisoned localStorage and
        // locked the browser out of /login for good.
        if (!noUuid && !isValidDeviceId(uuid)) {
            log.error("POST device - refused, invalid device uuid", uuid);

            const error = new Error("Invalid device uuid");
            error.apiCode = "invalid_device_uuid";

            return Promise.reject(error);
        }

        // viewport_mode is only sent when explicitly provided. Omitting
        // the field on the backend signals "do not touch the stored
        // viewport_mode" (preserves a previously-chosen value), while
        // sending an empty string would clear it. We forward an explicit
        // string (including "auto") and drop falsy/undefined values.
        const jsonBody = { label: label || undefined, uuid: noUuid ? currentDeviceId : uuid };
        if (typeof viewportMode === "string" && viewportMode !== "") {
            jsonBody.viewport_mode = viewportMode;
        }

        return getPrivateApi()
            .post(options.url ?? "device", {
                json: jsonBody,
            })
            .json()
            .then((data) => {
                const mappedData = refreshAccessTokenMap(data);

                // Device identification can rotate the token family (the
                // "picked another device" branch issues a fresh pair): keep the
                // synchronous refresh-token mirror in sync so a follow-up refresh
                // does not replay the old token.
                if (mappedData.refreshToken) {
                    latestRefreshTokenRef.current = mappedData.refreshToken;
                }

                // Remove deviceOptions after successful device identification
                const { deviceOptions: _, ...userWithoutDeviceOptions } = currentUser;

                currentGst[currentRememberMe ? "local" : "session"].set("user",  {
                        ...userWithoutDeviceOptions,
                        ...mappedData,
                        tokenExpiry: floor(Date.now() / 1000) + mappedData.expiresIn
                });

                // Safe: the guard above already rejected any uuid the backend
                // (and our own header) would not accept.
                if (!noUuid) {
                    currentGst.local.set("deviceId", uuid);
                }

                return mappedData;
            });
    }, []);

    // ---------------------- user devices (logical, smartAuth) ----------------------
    //
    // A "user-device" is the logical entity ("mon iPhone") shared by all
    // PWAs installed on the same physical device for the same user. The
    // smartAuth backend exposes 5 endpoints; we mirror them here.
    //
    // After a successful create/link, we clear the `needsDevicePick`
    // flag stashed by the login flow so subsequent reads of the user
    // state from RouteGuard / consumers see a fully-resolved auth. The
    // legacy `deviceOptions` go too: linking names the technical device
    // after its logical parent on the smartAuth side, so the legacy
    // device identification page (RouteGuard requireDeviceIdentification)
    // has nothing left to ask, and would be a second device screen.

    const clearNeedsDevicePick = () => {
        const { user: currentUser, rememberMe: currentRememberMe, gst: currentGst } = valuesRef.current;
        if (!currentUser) return;
        const updated = { ...currentUser, needsDevicePick: false, existingUserDevices: [], deviceOptions: undefined };
        currentGst[currentRememberMe ? "local" : "session"].set("user", updated);
    };

    const listUserDevices = useMemo(() => (options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .get(options.url ?? "account/user-devices", options)
            .json();
    }, []);

    const createUserDevice = useMemo(() => (body, options = {}) => {
        throwTypeError({ value: body, name: "body (param)", type: ["plain object"] });
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .post(options.url ?? "account/user-devices", {
                json: body,
                ...options,
            })
            .json()
            .then((data) => {
                clearNeedsDevicePick();
                return data;
            });
    }, []);

    const linkUserDevice = useMemo(() => (id, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .post(options.url ?? `account/user-devices/${id}/link`, options)
            .json()
            .then((data) => {
                clearNeedsDevicePick();
                return data;
            });
    }, []);

    const renameUserDevice = useMemo(() => (id, label, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .post(options.url ?? `account/user-devices/${id}/rename`, {
                json: { label },
                ...options,
            })
            .json();
    }, []);

    const deleteUserDevice = useMemo(() => (id, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .delete(options.url ?? `account/user-devices/${id}`, options)
            .json();
    }, []);

    // Persist a viewport_mode choice on a logical user_device. Lower-
    // level helper: the caller is responsible for knowing which
    // user_device id to target (typically by listing first, since the
    // login response does not surface a "current device id"). Sending
    // null clears the column back to NULL on the backend.
    const setDeviceViewportMode = useMemo(() => (id, viewportMode, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .post(options.url ?? `account/user-devices/${id}/viewport-mode`, {
                json: { viewport_mode: viewportMode ?? null },
                ...options,
            })
            .json();
    }, []);

    // Report how the PWA runs on this device: 'standalone' (launched
    // from the home screen) or 'browser' (a tab). No id is passed: the
    // backend resolves the logical user_device from the JWT, because the
    // login response never surfaces a "current device id".
    //
    // The backend keeps the value monotonic (standalone is never
    // downgraded back to browser), so a caller may report on every boot
    // without erasing what it learnt earlier.
    const setDeviceInstallState = useMemo(() => (installMode, options = {}) => {
        throwTypeError({ value: options, name: "options (param)", type: ["plain object"] });

        return getPrivateApi()
            .post(options.url ?? "account/device-install-state", {
                json: { install_mode: installMode },
                ...options,
            })
            .json();
    }, []);

    // ---------------------- stable API methods ----------------------

    // Helper to handle raw vs json response based on options
    // raw is for pictures for example or all binary data
    const handleResponse = (response, options) => {
        if (options?.raw) {
            return response;
        }
        // 204 No Content / 205 Reset Content carry no body: calling
        // response.json() on them throws "Unexpected end of JSON input".
        // Same for any 2xx the backend explicitly sends empty.
        if (response.status === 204 || response.status === 205) {
            return null;
        }
        if (response.headers?.get?.("content-length") === "0") {
            return null;
        }
        return response.json();
    };

    // Helper to create API method with error handling and global error callback
    // Pass { silent: true } in options to suppress the automatic error notification
    const createApiMethod = (method) => async (url, options) => {
        const { silent, ...kyOptions } = options ?? {};
        const { debug: currentDebug, onApiError: errorCallback } = valuesRef.current;
        try {
            const response = await getPrivateApi()[method](url, kyOptions);
            const data = await handleResponse(response, kyOptions);

            // A successful response means the session is alive again: release
            // the latch so a future expiry can re-trigger the single eject.
            sessionDeadRef.current = false;

            // Defensive: check for application-level errors in response body (HTTP 200 with error field)
            if (!silent && !kyOptions?.raw && data && typeof data === "object" && data.error && errorCallback) {
                errorCallback(data.error);
            }

            return data;
        } catch (error) {
            if (currentDebug) {
                log.apiError(`${method.toUpperCase()} failed`, url, error.message);
            }

            // Enrich error with context
            error.url = url;
            error.method = method.toUpperCase();

            // ky runs its beforeError hooks only for HTTPError, which always
            // carries a response: network-level failures (connection cut,
            // timeout, CORS, the offline/circuit rejections from
            // beforeRequest) reach this catch with no response at all.
            // Record them for the feedback report; HTTP errors are already
            // recorded by the afterResponse hook, hence the guard.
            // A SyntaxError is NOT a network failure: it means a 2xx answer
            // arrived with a non-JSON body (an HTML page on an expired
            // session) - recording it with status 0 would mislabel it as a
            // connection cut, and the eject logic below handles it.
            if (!error.response && !(error instanceof SyntaxError)) {
                recordNetworkError(method, url, 0);
            }

            // Detect a dead session and eject to login on the FIRST failure,
            // before the flood of parallel in-flight requests each surface
            // their own toast. A session is only PROVEN dead by a server that
            // actually answered with:
            //   - a 401 Unauthorized (no/expired/invalid token), or
            //   - a body that is not the JSON we expected: backends serve a
            //     plain-text/HTML access page on an expired session, so
            //     response.json() throws a SyntaxError ("... is not valid
            //     JSON") / "Unauthorized".
            //
            // A 403 Forbidden is NOT a dead session: the caller is correctly
            // authenticated but lacks the right on THIS resource. Ejecting on
            // 403 logged the whole app out on a single permission denial. We
            // let the 403 surface as a normal error so consumers can toast
            // "access denied" without losing the session.
            //
            // Crucially, a CONNECTIVITY failure must never be read as a dead
            // session: when offline, beforeRequest rejects with "No internet
            // connection" and opens the circuit, so follow-up requests reject
            // with "Circuit breaker open". Ejecting to /login on those would
            // defeat offline-capable PWAs that read their data from IndexedDB.
            // So we gate the positive signals on navigator.onLine, and we treat
            // "Circuit breaker open" only as downstream NOISE of an ALREADY
            // known-dead session (to keep its toast silent), never as a trigger.
            const status = error.response?.status;
            const message = error.message ?? "";
            const isOffline = navigatorInfo.isOnLine === false;
            const isConfirmedDeadSession =
                !isOffline && (
                    status === 401 ||
                    error instanceof SyntaxError ||
                    /is not valid JSON|Unexpected token|Unauthorized/i.test(message)
                );
            const isDeadSessionDownstream =
                sessionDeadRef.current && /Circuit breaker open/i.test(message);

            if (isConfirmedDeadSession || isDeadSessionDownstream) {
                // Tag EVERY dead-session error so consumers can skip their own
                // per-request toast (the flood) and let the single
                // onSessionExpired notification speak instead.
                error.sessionExpired = true;
            }

            if (isConfirmedDeadSession) {
                // latched: fires once for the whole 401 flood. Only a 401 is
                // a proven refusal for the purge; an unparsable page may come
                // from a captive portal rather than from our server.
                ejectDeadSession(status === 401);
            }

            // Call error callback for API errors unless silenced. A dead
            // session is reported once via onSessionExpired above, never via
            // per-request onApiError -- that is the toast flood we are killing.
            // apiMessage is set by the beforeError hook in privateApi.
            if (!silent && !error.sessionExpired && error.apiMessage && errorCallback) {
                errorCallback(error.apiMessage);
            }

            throw error;
        }
    };

    const get = useMemo(() => createApiMethod('get'), []);

    const post = useMemo(() => createApiMethod('post'), []);

    const put = useMemo(() => createApiMethod('put'), []);

    const patch = useMemo(() => createApiMethod('patch'), []);

    const del = useMemo(() => createApiMethod('delete'), []);

    // ---------------------- return ----------------------

    // `public` and `private` are getters: the instances they expose are built
    // on first access instead of during this render. Consumers keep reading
    // them as plain properties (api.private.get(...), const { private } =
    // useApi()), and the returned instance is the cached one, so its identity
    // is stable for as long as the config is.
    return useMemo(() => ({
        user,
        entities,
        getEntities: entities,
        login,
        logout,
        device,
        identifyDevice: device,
        claimQrPair,
        pollQrPair,
        listUserDevices,
        createUserDevice,
        linkUserDevice,
        renameUserDevice,
        deleteUserDevice,
        setDeviceViewportMode,
        setDeviceInstallState,
        get public() {
            return getPublicApi();
        },
        get private() {
            return getPrivateApi();
        },
        get,
        post,
        put,
        patch,
        del,
        resetCircuit,
    }), [
        user,
        entities,
        login,
        logout,
        device,
        claimQrPair,
        pollQrPair,
        listUserDevices,
        createUserDevice,
        linkUserDevice,
        renameUserDevice,
        deleteUserDevice,
        setDeviceViewportMode,
        setDeviceInstallState,
        // The instances are no longer render values, but the api object must
        // still get a new identity when the config that shapes them changes -
        // consumers re-run their effects on it.
        prefixUrl,
        timeout,
        deviceId,
        get,
        post,
        put,
        patch,
        del,
        resetCircuit,
    ]);
};
