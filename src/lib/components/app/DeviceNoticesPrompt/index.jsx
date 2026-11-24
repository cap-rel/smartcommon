import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button, Modal } from "lib/components";
import { useApi, useGlobalStates } from "lib/hooks";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";
import { createLogger } from "lib/utils/functions/consoleLogs";

import { DEFAULT_CHECK_INTERVAL, DEFAULT_ENDPOINT, DEFAULT_LABELS, propTypes } from "./props";

const logger = createLogger("DeviceNoticesPrompt");

// paired_at comes in unix seconds; shown in the user's locale.
const formatDate = (seconds) => {
    if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
        return "";
    }
    try {
        return new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(seconds * 1000));
    } catch {
        return new Date(seconds * 1000).toLocaleString();
    }
};

/**
 * Tells the user that a device was added to his account by someone else.
 *
 * SmartAuth lets a user with the "pairforothers" permission pair a device
 * for another user (QR code of his user card), e.g. an admin equipping
 * technicians who have neither password nor e-mail. A password change is
 * noticed (the old one stops working), a device silently added is not: every
 * other device of the user lists these pairings (GET account/device-notices)
 * until he acknowledges them (POST account/device-notices/{id}/ack).
 *
 * Checked at start-up once logged in, when the app comes back to the
 * foreground, and every `checkInterval` ms. One notice at a time, in a
 * dialog the user must acknowledge (no close button, no Escape). A backend
 * without these routes (older SmartAuth) answers 403 or 404: logged, nothing
 * shown, and the session goes on (useApi only ends it on a 401).
 *
 * Mount it through `<Provider deviceNotices>` rather than by hand.
 */
export const DeviceNoticesPrompt = (props) => {
    const {
        checkInterval = DEFAULT_CHECK_INTERVAL,
        endpoint = DEFAULT_ENDPOINT,
        labels = {},
        onNotice,
    } = props;

    const mergedLabels = { ...DEFAULT_LABELS, ...useComponentLabels("DeviceNoticesPrompt", labels) };

    const api = useApi();
    const gst = useGlobalStates();
    const user = gst?.values?.user;
    // Logged in AND done with the device identification, judged like
    // RouteGuard: while a device is to be picked, the stored user carries the
    // devices to choose from (deviceOptions, removed once one is picked) or,
    // with a recent SmartAuth, needsDevicePick. A device SmartAuth already
    // knows logs in with deviceOptions null: identified.
    const isLoggedIn = !!user?.accessToken && !user?.deviceOptions && user?.needsDevicePick !== true;
    // The notices are those of one user: they are shown only while that user
    // is logged in, never to the next one before his own are read.
    const owner = isLoggedIn ? `${user?.id ?? ""}@${user?.entity ?? ""}` : null;

    const [loaded, setLoaded] = useState({ owner: null, notices: [] });
    const [isAcknowledging, setIsAcknowledging] = useState(false);

    // The api object and the callback change identity across renders: read
    // them from refs so the checks below are not re-armed on every render.
    const apiRef = useRef(api);
    const onNoticeRef = useRef(onNotice);
    useLayoutEffect(() => {
        apiRef.current = api;
        onNoticeRef.current = onNotice;
    });

    const fetchNotices = useCallback(async () => {
        if (typeof apiRef.current?.get !== "function") {
            return;
        }
        const fetchedFor = owner;
        try {
            const data = await apiRef.current.get(endpoint, { silent: true });
            const notices = Array.isArray(data?.notices) ? data.notices.filter((notice) => notice && notice.id) : [];
            setLoaded({ owner: fetchedFor, notices });
        } catch (error) {
            logger.warn("cannot read the device notices", error?.message ?? error);
        }
    }, [endpoint, owner]);

    useEffect(() => {
        if (!isLoggedIn) {
            return undefined;
        }
        fetchNotices();
        const intervalId = checkInterval > 0 ? setInterval(fetchNotices, checkInterval) : null;
        const onVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                fetchNotices();
            }
        };
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => {
            if (intervalId !== null) {
                clearInterval(intervalId);
            }
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }, [isLoggedIn, checkInterval, fetchNotices]);

    const current = (isLoggedIn && loaded.owner === owner) ? (loaded.notices[0] ?? null) : null;

    useEffect(() => {
        if (current) {
            onNoticeRef.current?.(current);
        }
    }, [current?.id]);

    // Acknowledged or not on the server, the notice leaves the screen: a
    // failure is logged and the notice comes back at the next check.
    const acknowledge = async () => {
        if (!current || isAcknowledging) {
            return;
        }
        setIsAcknowledging(true);
        try {
            await apiRef.current.post(`${endpoint}/${current.id}/ack`, { silent: true });
        } catch (error) {
            logger.warn("cannot acknowledge the device notice", current.id, error?.message ?? error);
        } finally {
            setLoaded((previous) => ({ ...previous, notices: previous.notices.filter((notice) => notice.id !== current.id) }));
            setIsAcknowledging(false);
        }
    };

    if (!current) {
        return null;
    }

    const message = typeof mergedLabels.message === "function"
        ? mergedLabels.message(current.device_label ?? "", current.paired_by ?? "", formatDate(current.paired_at))
        : mergedLabels.message;

    return (
        <Modal
            isOpen
            title={mergedLabels.title}
            showCloseButton={false}
            closeOnOverlayClick={false}
            closeOnEscape={false}
            size="sm"
            contentProps={{ "data-testid": "device-notice" }}
        >
            <div className="flex flex-col gap-app-base">
                <p data-testid="device-notice-message">{message}</p>
                <p className="text-app-sm text-medium-text">{mergedLabels.hint}</p>
                <Button
                    label={mergedLabels.acknowledgeButton}
                    loading={isAcknowledging}
                    onClick={acknowledge}
                    buttonProps={{ "data-testid": "device-notice-acknowledge" }}
                />
            </div>
        </Modal>
    );
};

DeviceNoticesPrompt.propTypes = propTypes;
