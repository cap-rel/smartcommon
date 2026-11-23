// Account that owns the data left on the device.
//
// Written at login, erased with the account data. When a session ends while
// work is still unsent, the data is kept and so is this marker: the same
// account finds its work again on its next login, another account is asked
// before that data is erased. Holds an id and a login, never a token.

import { createLogger } from "lib/utils/functions/consoleLogs";

const logger = createLogger("logout");

export const SESSION_OWNER_KEY = "smartcommon.session.owner";

/** @returns {{ userId: string, username: ?string } | null} */
export const getSessionOwner = () => {
    try {
        const raw = globalThis.localStorage?.getItem(SESSION_OWNER_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.userId !== "string" || parsed.userId === "") {
            return null;
        }
        return { userId: parsed.userId, username: typeof parsed.username === "string" ? parsed.username : null };
    } catch (err) {
        logger.error("cannot read the session owner, treated as unknown", err);
        return null;
    }
};

/**
 * @param {{ userId: *, username: ?string }} owner
 */
export const setSessionOwner = ({ userId, username } = {}) => {
    if (userId === undefined || userId === null || userId === "") {
        logger.warning("session owner not recorded: the login answer carries no user id");
        return;
    }
    try {
        globalThis.localStorage?.setItem(SESSION_OWNER_KEY, JSON.stringify({
            userId: String(userId),
            username: typeof username === "string" ? username : null,
        }));
    } catch (err) {
        logger.error("cannot record the session owner", err);
    }
};

export const clearSessionOwner = () => {
    try {
        globalThis.localStorage?.removeItem(SESSION_OWNER_KEY);
    } catch (err) {
        logger.error("cannot clear the session owner", err);
    }
};
