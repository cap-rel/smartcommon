import { DESKTOP_MEDIA_QUERY, MOBILE_MAX_SHORT_SIDE_PX } from "./context";

// Public helper, exported so callers (DeviceIdentificationComponent,
// settings panels...) can preselect a UI control without recomputing
// the heuristic. Keep in sync with `resolveViewport` in index.jsx.
export const detectAutoViewport = () => {
    if (typeof window === "undefined") return "mobile";
    if (typeof window.matchMedia !== "function") return "mobile";

    // Primary discriminator: pointer type. Fine pointer (mouse / trackpad)
    // means desktop UI semantics no matter the screen size. We
    // intentionally rely on `(pointer: fine)` (the PRIMARY pointer) and
    // NOT `(any-pointer: fine)`: an iPad with Magic Keyboard reports
    // `(pointer: fine) = false` because touch remains primary, so it
    // correctly stays in tablet mode. If Apple ever inverts this
    // contract, iPad+keyboard would slide to desktop -- we accept that
    // risk over the larger risk of misclassifying every iPad+keyboard
    // user today.
    if (window.matchMedia(DESKTOP_MEDIA_QUERY).matches) return "desktop";

    // Coarse pointer path: split mobile vs tablet by physical screen
    // short side (CSS px). `screen.width/height` is the device size, more
    // stable than `window.innerWidth` which depends on the viewport.
    const w = window.screen?.width ?? window.innerWidth ?? 0;
    const h = window.screen?.height ?? window.innerHeight ?? 0;
    const shortSide = Math.min(w, h);

    return shortSide >= MOBILE_MAX_SHORT_SIDE_PX ? "tablet" : "mobile";
};
