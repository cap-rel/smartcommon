import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { useApi } from "lib/hooks";
import { hydrateUploadQueue } from "lib/hooks/global/useUploadQueue";
import { createLogger } from "lib/utils/functions/consoleLogs";

import {
    OUTBOX_STATUS,
    OUTBOX_STOP_REASON,
    countOutbox,
    discardOutbox,
    drainOutbox,
    enqueueOutbox,
    getOutboxSnapshot,
    loadOutbox,
    pruneOutbox,
    retryOutbox,
    setOutboxApi,
    subscribeOutbox,
    subscribeOutboxWork,
} from "./outbox";

const logger = createLogger("useOutbox");

export const OUTBOX_DEFAULT_POLL_MS = 15000;
export const OUTBOX_DEFAULT_JITTER_MS = 5000;

const isOnlineNow = () => typeof navigator === "undefined" || navigator.onLine !== false;

/**
 * useOutbox
 *
 * React binding of the offline outbox (lib/sync/outbox.js). Mount it once,
 * app-wide (a layout under the Provider): with `autoDrain` it sends the
 * pending records at mount, when the network comes back, as soon as a record
 * becomes sendable, and on a jittered poll that retries transient failures.
 * Other components may mount it with `autoDrain: false` just to read the
 * records or enqueue: the queue is a module-level singleton.
 *
 * Senders are registered beforehand, at module scope, with
 * registerOutboxSender(kind, fn).
 *
 * Options:
 *   autoDrain  send automatically (default true)
 *   pollMs     retry period while records are pending (default 15000)
 *   jitterMs   random extra delay added to each period (default 5000), so
 *              devices reconnecting together do not hit the server at once
 *
 * Return:
 *   records                          every record, oldest first
 *   counts                           { blocked, pending, syncing, synced, error }
 *   pendingCount, blockedCount, errorCount   shortcuts (pending includes syncing)
 *   isDraining, lastDrain            { sent, failed, skipped, stopped, at } | null,
 *                                    stopped one of OUTBOX_STOP_REASON or null
 *   enqueue(entry)                   see enqueueOutbox
 *   drainNow()                       sends now, resolves with the drain summary
 *                                    (stopped: OUTBOX_STOP_REASON.OFFLINE when
 *                                    offline, nothing tried)
 *   retry(key), discard(key)
 */
export const useOutbox = ({
    autoDrain = true,
    pollMs = OUTBOX_DEFAULT_POLL_MS,
    jitterMs = OUTBOX_DEFAULT_JITTER_MS,
} = {}) => {
    const api = useApi();

    // The senders get the api of the last mounted hook. Set in an effect, not
    // during render (module state must not change while rendering).
    useEffect(() => {
        setOutboxApi(api);
    }, [api]);

    useEffect(() => {
        loadOutbox().catch((err) => logger.error("cannot load the outbox", err));
        // Replays the uploads acknowledged while the app was closed, which
        // unblocks the records that were waiting for them.
        hydrateUploadQueue().catch((err) => logger.error("cannot hydrate the upload queue", err));
        pruneOutbox().catch((err) => logger.error("cannot prune the outbox", err));
    }, []);

    const snapshot = useSyncExternalStore(subscribeOutbox, getOutboxSnapshot, getOutboxSnapshot);

    const drainNow = useCallback(() => {
        if (!isOnlineNow()) {
            logger.info("offline, drain postponed");
            return Promise.resolve({ sent: 0, failed: 0, skipped: 0, stopped: OUTBOX_STOP_REASON.OFFLINE });
        }
        return drainOutbox();
    }, []);

    useEffect(() => {
        if (!autoDrain) {
            return undefined;
        }
        const drain = () => {
            drainNow().catch((err) => logger.error("drain failed", err));
        };

        drain();
        const unsubscribe = subscribeOutboxWork(drain);
        window.addEventListener("online", drain);

        let timer = null;
        const schedule = () => {
            const delay = pollMs + Math.floor(Math.random() * Math.max(0, jitterMs));
            timer = setTimeout(() => {
                const { records } = getOutboxSnapshot();
                if (records.some((record) => record.status === OUTBOX_STATUS.PENDING)) {
                    drain();
                }
                schedule();
            }, delay);
        };
        if (pollMs > 0) {
            schedule();
        }

        return () => {
            unsubscribe();
            window.removeEventListener("online", drain);
            if (timer) {
                clearTimeout(timer);
            }
        };
    }, [autoDrain, pollMs, jitterMs, drainNow]);

    return useMemo(() => {
        const counts = countOutbox(snapshot.records);
        return {
            records: snapshot.records,
            counts,
            pendingCount: counts[OUTBOX_STATUS.PENDING] + counts[OUTBOX_STATUS.SYNCING],
            blockedCount: counts[OUTBOX_STATUS.BLOCKED],
            errorCount: counts[OUTBOX_STATUS.ERROR],
            isDraining: snapshot.isDraining,
            lastDrain: snapshot.lastDrain,
            enqueue: enqueueOutbox,
            drainNow,
            retry: retryOutbox,
            discard: discardOutbox,
        };
    }, [snapshot, drainNow]);
};
