import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useDialog } from "lib/hooks/local/useDialog";
import { useLibConfig } from "lib/hooks/global/useLibConfig";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";
import { createLogger } from "lib/utils/functions/consoleLogs";
import { navigatorInfo } from "lib/utils/constants/navigator";
import { setLogoutConfirmHandler } from "lib/logout/confirm";
import { hasPendingWork } from "lib/logout/pendingWork";
import { describeRequest, resolveLogoutLabels } from "lib/logout/labels";

import { propTypes } from "./props";

const logger = createLogger("LogoutConfirmDialog");

// Above the app's own popups: the question may come while one is open (the
// app's logout popup that called api.logout()).
const OVERLAY_STYLE = { zIndex: 1000 };

const resolveLanguage = (language, config) => {
    if (language) {
        return language;
    }
    const configured = config?.logout?.language;
    if (typeof configured === "function") {
        try {
            return configured();
        } catch (err) {
            logger.error("config.logout.language threw, using the document language", err);
            return undefined;
        }
    }
    return configured;
};

/**
 * Asks the user before unsent work is erased (logout, another account
 * logging in) and tells them when a session that ended by itself kept it.
 * Mounted once by <Provider>; renders nothing until useApi asks.
 */
export const LogoutConfirmDialog = (props) => {
    const { labels, language } = props;

    const config = useLibConfig();
    const themed = useComponentLabels("LogoutConfirm", { ...(config?.logout?.labels ?? {}), ...(labels ?? {}) });
    const l = resolveLogoutLabels(resolveLanguage(language, config), themed);

    const [request, setRequest] = useState(null);
    const [isSyncing, setIsSyncing] = useState(false);
    const [syncIncomplete, setSyncIncomplete] = useState(false);

    const requestRef = useRef(null);
    useLayoutEffect(() => {
        requestRef.current = request;
    });

    useEffect(() => {
        const uninstall = setLogoutConfirmHandler((incoming) => new Promise((resolve) => {
            // A newer question replaces an unanswered one, which keeps its data.
            requestRef.current?.resolve("cancel");
            setSyncIncomplete(false);
            setIsSyncing(false);
            setRequest({ ...incoming, resolve });
        }));
        return () => {
            uninstall();
            requestRef.current?.resolve("cancel");
        };
    }, []);

    const answer = useCallback((choice) => {
        const current = requestRef.current;
        if (!current) {
            return;
        }
        current.resolve(choice);
        setRequest(null);
        setIsSyncing(false);
    }, []);

    const isOpen = request !== null;
    const isNotice = request?.kind === "kept";

    const { dialogRef, titleId, onKeyDown } = useDialog({
        isOpen,
        onClose: () => answer(isNotice ? "ok" : "cancel"),
        closeOnEscape: !isSyncing,
    });

    const onSyncFirst = async () => {
        const current = requestRef.current;
        if (!current?.sync) {
            return;
        }
        setIsSyncing(true);
        setSyncIncomplete(false);
        try {
            const pending = await current.sync();
            if (!hasPendingWork(pending)) {
                // Everything left: logging out erases nothing unsent.
                answer("discard");
                return;
            }
            setRequest((previous) => (previous ? { ...previous, pending } : previous));
            setSyncIncomplete(true);
        } catch (err) {
            logger.error("sending the pending work before logout failed", err);
            setSyncIncomplete(true);
        } finally {
            setIsSyncing(false);
        }
    };

    if (!isOpen) {
        return null;
    }

    const title = request.kind === "otherAccount"
        ? l.otherAccountTitle
        : isNotice ? l.keptTitle : l.title;
    const message = describeRequest(request, l);
    const items = (request.pending?.items ?? [])
        .map((item) => ({ ...item, text: item.category ? l.categories[item.category] : item.label }))
        .filter((item) => item.text && item.count !== null);
    const online = navigatorInfo.isOnLine !== false;
    const canSync = request.kind === "logout" && request.canSync === true && typeof request.sync === "function";

    const buttonBase = "px-4 py-2 text-sm font-medium rounded outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-soft-bg disabled:opacity-60";

    return (
        <div
            className="fixed inset-0 flex items-center justify-center bg-black/50"
            style={OVERLAY_STYLE}
            data-testid="logout-confirm-overlay"
        >
            <div
                ref={dialogRef}
                role={isNotice ? "dialog" : "alertdialog"}
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                data-testid="logout-confirm-dialog"
                data-kind={request.kind}
                className="bg-soft-bg text-strong-text rounded-lg shadow-xl p-6 m-4 max-w-sm w-full outline-none flex flex-col gap-3"
            >
                <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
                <p className="text-medium-text" data-testid="logout-confirm-message">{message}</p>
                {items.length > 0 && (
                    <ul className="text-sm text-medium-text flex flex-col gap-1" data-testid="logout-confirm-items">
                        {items.map((item) => (
                            <li key={item.id} className="flex justify-between gap-3">
                                <span>{item.text}</span>
                                <span className="font-semibold">{item.count}</span>
                            </li>
                        ))}
                    </ul>
                )}
                {canSync && !online && (
                    <p className="text-sm text-medium-text" data-testid="logout-confirm-offline">{l.offlineHint}</p>
                )}
                {syncIncomplete && (
                    <p className="text-sm text-error" role="status" data-testid="logout-confirm-sync-incomplete">{l.syncIncomplete}</p>
                )}
                <div className="flex flex-col gap-2 mt-2">
                    {isNotice ? (
                        <button
                            type="button"
                            onClick={() => answer("ok")}
                            data-testid="logout-confirm-ok"
                            className={`${buttonBase} text-white bg-primary hover:brightness-95`}
                        >
                            {l.ok}
                        </button>
                    ) : (
                        <>
                            {canSync && (
                                <button
                                    type="button"
                                    onClick={onSyncFirst}
                                    disabled={isSyncing || !online}
                                    data-testid="logout-confirm-sync"
                                    className={`${buttonBase} text-white bg-primary hover:brightness-95`}
                                >
                                    {isSyncing ? l.syncing : l.syncFirst}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => answer("discard")}
                                disabled={isSyncing}
                                data-testid="logout-confirm-discard"
                                className={`${buttonBase} text-white bg-error hover:brightness-95`}
                            >
                                {request.kind === "otherAccount" ? l.eraseAndContinue : l.logoutAnyway}
                            </button>
                            <button
                                type="button"
                                onClick={() => answer("cancel")}
                                disabled={isSyncing}
                                data-testid="logout-confirm-cancel"
                                className={`${buttonBase} text-strong-text border border-medium-border hover:bg-medium-bg`}
                            >
                                {l.cancel}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

LogoutConfirmDialog.propTypes = propTypes;

export default LogoutConfirmDialog;
