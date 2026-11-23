// Channel between the code that ends a session (useApi) and the UI that asks
// the user (LogoutConfirmDialog, mounted by <Provider>). The UI registers a
// handler; without one, window.confirm is used so that unsent work is never
// erased without the user having said so.

import { createLogger } from "lib/utils/functions/consoleLogs";

import { describeRequest, resolveLogoutLabels } from "./labels";

const logger = createLogger("logout");

let handler = null;

/**
 * Installs the function that asks the user. It receives a request
 * `{ kind: "logout" | "otherAccount" | "kept", pending, owner?, canSync?, sync? }`
 * and resolves to "discard" (erase and go on) or "cancel"; for "kept" (a
 * notice) the value is ignored.
 *
 * @param {Function} fn
 * @returns {Function} uninstall
 */
export const setLogoutConfirmHandler = (fn) => {
    handler = typeof fn === "function" ? fn : null;
    return () => {
        if (handler === fn) {
            handler = null;
        }
    };
};

/**
 * Asks whether unsent work may be erased.
 *
 * @param {Object} request
 * @returns {Promise<"discard"|"cancel"|"keep">} "keep" when nobody could be
 *   asked: the caller must then leave the data in place
 */
export const requestLogoutConfirmation = async (request) => {
    if (handler) {
        try {
            const answer = await handler(request);
            return answer === "discard" ? "discard" : "cancel";
        } catch (err) {
            logger.error("logout confirmation failed, nothing erased", err);
            return "cancel";
        }
    }

    if (typeof globalThis.window?.confirm === "function") {
        const labels = resolveLogoutLabels();
        return globalThis.window.confirm(describeRequest(request, labels)) ? "discard" : "cancel";
    }

    logger.error("no way to ask before erasing unsent work: the data is kept");
    return "keep";
};

/**
 * Tells the user that a session ended by itself and that unsent work was
 * kept. Does not wait for the answer.
 *
 * @param {Object} pending getPendingWork() result
 */
export const notifyWorkKept = (pending) => {
    if (!handler) {
        logger.warning("session ended with unsent work kept on the device, no dialog mounted to say so", pending);
        return;
    }
    Promise.resolve()
        .then(() => handler({ kind: "kept", pending }))
        .catch((err) => logger.error("cannot show the kept-work notice", err));
};
