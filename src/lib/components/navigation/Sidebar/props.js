import PropTypes from "prop-types";

export const propTypes = {
    id: PropTypes.string,
    toggleButton: PropTypes.bool,
    /** Slide the toggle button away while the content scrolls down, bring it
     * back on scroll up. Off by default; ignored while the Sidebar is open. */
    hideButtonOnScroll: PropTypes.bool,
    open: PropTypes.func,
    /** Links: { label, icon, activeIcon, to, onClick, active, disabled,
     * badge }. With `to` a link navigates through the router, without it is
     * a button. `badge` is a counter: hidden for 0, "99+" above 99. */
    links: PropTypes.arrayOf(PropTypes.object),
    /** Slide duration in ms of the panel and the toggle button. Unset: the
     * Panel keeps its 0.18 s, the button its 300 ms. */
    duration: PropTypes.number,
    children: PropTypes.node,

    Panel: PropTypes.object,
    Button: PropTypes.object,
    linkProps: PropTypes.object,
    iconAndLabelContainerProps: PropTypes.object,
    iconProps: PropTypes.object,
    labelProps: PropTypes.object,
    badgeProps: PropTypes.object,
    /** i18n: merged shallowly over DEFAULT_LABELS (see the locale bundles). */
    labels: PropTypes.object,
};

export const DEFAULT_LABELS = {
    openMenu: "Open menu",
    closeMenu: "Close menu",
};