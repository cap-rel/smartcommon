import { useMemo, useState } from "react";

import { log } from "lib/utils";

import {
    VIEWPORT_PREFERENCE_KEY,
    ViewportContext,
} from "./context";
import { detectAutoViewport } from "./detectAutoViewport";
import { DEFAULT_LABELS, propTypes } from "./props";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";

const VALID_PREFERENCES = ["auto", "mobile", "tablet", "desktop"];

const readStoredPreference = () => {
    if (typeof window === "undefined") return "auto";
    try {
        const raw = window.localStorage?.getItem(VIEWPORT_PREFERENCE_KEY);
        if (raw && VALID_PREFERENCES.includes(raw)) return raw;
    } catch (e) {
        // Storage access can throw in private mode / sandboxed iframes.
        // Fall back to 'auto' silently, this is non-critical.
    }
    return "auto";
};

const resolveViewport = (preference) => {
    if (preference === "desktop") return "desktop";
    if (preference === "tablet") return "tablet";
    if (preference === "mobile") return "mobile";
    return detectAutoViewport();
};

export const ViewportProvider = ({ children, labels, onPreferenceChange }) => {
    // Both values are computed ONCE at provider mount. No effect, no
    // listener: the viewport is intentionally frozen for the session.
    const [{ preference, viewport }] = useState(() => {
        const pref = readStoredPreference();
        return { preference: pref, viewport: resolveViewport(pref) };
    });

    const confirmReloadMessage =
        useComponentLabels("ViewportProvider", labels).confirmReloadMessage ?? DEFAULT_LABELS.confirmReloadMessage;

    // setPreference(next, { silent }):
    //   silent=false (default) -> ask the user to confirm before reload
    //   silent=true            -> skip the confirm (used right after
    //                             DeviceIdentificationComponent where
    //                             the user has just made the choice
    //                             via the device picker)
    const setPreference = async (next, options = {}) => {
        if (!VALID_PREFERENCES.includes(next)) {
            throw new Error(`Invalid viewport preference: ${next}`);
        }
        if (next === preference) return;

        const { silent = false } = options;
        if (!silent) {
            const ok = typeof window !== "undefined"
                && typeof window.confirm === "function"
                && window.confirm(confirmReloadMessage);
            if (!ok) return;
        }

        try {
            window.localStorage?.setItem(VIEWPORT_PREFERENCE_KEY, next);
        } catch (e) {
            // If storage is unavailable we still reload, but the choice
            // won't survive a future session.
        }

        if (typeof onPreferenceChange === "function") {
            try {
                await onPreferenceChange(next);
            } catch (err) {
                // Never block the reload on a consumer-side failure.
                log.error("ViewportProvider.onPreferenceChange threw", err);
            }
        }

        window.location.reload();
    };

    const value = useMemo(
        () => ({
            viewport,
            isMobile: viewport === "mobile",
            isTablet: viewport === "tablet",
            isDesktop: viewport === "desktop",
            preference,
            setPreference,
        }),
        // setPreference closes over `preference` which never changes during
        // the session; keeping it out of the deps avoids rebuilding the
        // value object on every render.
        [viewport, preference],
    );

    return (
        <ViewportContext.Provider value={value}>
            {children}
        </ViewportContext.Provider>
    );
};

ViewportProvider.propTypes = propTypes;
