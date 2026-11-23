import PropTypes from "prop-types";

export { DEFAULT_LABELS } from "lib/logout/labels";

export const propTypes = {
    /** Labels laid over the bundle of the language, key by key. */
    labels: PropTypes.object,
    /** "fr", "de"... Default: config.logout.language, then the document and browser language. */
    language: PropTypes.string,
};
