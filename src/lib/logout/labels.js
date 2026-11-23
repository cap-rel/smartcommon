// Texts of the logout confirmation (LogoutConfirmDialog and the
// window.confirm fallback). English is the source of truth; the other
// languages live in lib/locales under the `LogoutConfirm` key.

import { fr } from "lib/locales/fr";
import { de } from "lib/locales/de";
import { es } from "lib/locales/es";
import { it } from "lib/locales/it";
import { nl } from "lib/locales/nl";
import { pl } from "lib/locales/pl";
import { pt } from "lib/locales/pt";

export const DEFAULT_LABELS = {
    title: "Changes not sent",
    pendingMessage: (count) => (count === 1
        ? "1 change has not been sent yet. It will be lost if you log out now."
        : `${count} changes have not been sent yet. They will be lost if you log out now.`),
    unknownMessage: "The app could not check whether all your changes were sent. Unsent changes will be lost if you log out now.",
    offlineHint: "You are offline: connect to the network to send them first.",
    syncFirst: "Send them first",
    syncing: "Sending...",
    syncIncomplete: "Some changes could not be sent.",
    logoutAnyway: "Log out anyway",
    cancel: "Cancel",
    otherAccountTitle: "Data from another account",
    otherAccountMessage: (count, username) => {
        const owner = username ? `the account ${username}` : "another account";
        return count === 1
            ? `This device holds 1 unsent change from ${owner}. It will be erased if you continue.`
            : `This device holds ${count} unsent changes from ${owner}. They will be erased if you continue.`;
    },
    otherAccountUnknownMessage: (username) => `This device may hold unsent changes from ${username ? `the account ${username}` : "another account"}. They will be erased if you continue.`,
    eraseAndContinue: "Erase and continue",
    keptTitle: "Session ended",
    keptMessage: (count) => (count === 1
        ? "1 unsent change is kept on this device. Log in again with the same account to send it."
        : `${count} unsent changes are kept on this device. Log in again with the same account to send them.`),
    keptUnknownMessage: "Changes that may not have been sent are kept on this device. Log in again with the same account to send them.",
    ok: "OK",
    categories: {
        uploads: "Files waiting to be uploaded",
        sync: "Changes waiting to be synchronised",
        feedback: "Reports waiting to be sent",
    },
};

const BUNDLES = { fr, de, es, it, nl, pl, pt };

/**
 * Language used when the app does not say: the document language, then the
 * browser one.
 *
 * @returns {string}
 */
export const detectLanguage = () => {
    const fromDocument = globalThis.document?.documentElement?.lang;
    if (fromDocument) {
        return fromDocument;
    }
    return globalThis.navigator?.language ?? "en";
};

/**
 * @param {string} [language] "fr", "fr-FR", "de"...
 * @param {Object} [overrides] labels laid over the bundle, key by key
 * @returns {Object} complete labels
 */
export const resolveLogoutLabels = (language, overrides = {}) => {
    const code = String(language || detectLanguage()).slice(0, 2).toLowerCase();
    const bundle = BUNDLES[code]?.LogoutConfirm ?? {};
    return {
        ...DEFAULT_LABELS,
        ...bundle,
        ...overrides,
        categories: {
            ...DEFAULT_LABELS.categories,
            ...(bundle.categories ?? {}),
            ...(overrides?.categories ?? {}),
        },
    };
};

/**
 * Plain-text message of a confirmation request (used by the window.confirm
 * fallback and as the dialog body).
 *
 * @param {Object} request { kind, pending, owner }
 * @param {Object} labels resolved labels
 * @returns {string}
 */
export const describeRequest = (request, labels) => {
    const { kind, pending, owner } = request;
    const unknown = pending?.unknown === true && !(pending?.total > 0);
    if (kind === "otherAccount") {
        return unknown
            ? labels.otherAccountUnknownMessage(owner?.username ?? null)
            : labels.otherAccountMessage(pending?.total ?? 0, owner?.username ?? null);
    }
    if (kind === "kept") {
        return unknown ? labels.keptUnknownMessage : labels.keptMessage(pending?.total ?? 0);
    }
    return unknown ? labels.unknownMessage : labels.pendingMessage(pending?.total ?? 0);
};
