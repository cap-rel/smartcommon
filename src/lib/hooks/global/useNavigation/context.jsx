import { createSearchParams, parsePath, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { isFunction, isNil, isPlainObject, isString, isUndefined, last, omitBy } from "lodash";
import { useEffect, useState } from "react";

import { log } from "lib/utils";
import { useLibConfig } from "lib/hooks";

// Query string ("?a=1&b=2", or "" to clear it) built from a plain object
// (nil values dropped, arrays repeated), a URLSearchParams or a "a=1" string.
const toSearch = (params) => {
    const query = createSearchParams(isPlainObject(params) ? omitBy(params, isNil) : params ?? "").toString();
    return query ? `?${query}` : "";
};

// Chainable navigation builder. Each step returns a NEW builder instead of
// mutating a shared `options` object: the previous version created one builder
// per render, so a `nav.replace()` left `replace: true` set for every later
// `nav.to()` of that same render. `search` is kept apart from the react-router
// options: it belongs to the target location.
const createNavBuilder = (navigate, pathname, options, search) => ({
    replace: () => createNavBuilder(navigate, pathname, { ...options, replace: true }, search),
    state: (state) => createNavBuilder(navigate, pathname, {
        ...options,
        state: isUndefined(state)
            ? options.state
            : isFunction(state) ? state(options.state) : state,
    }, search),
    query: (params) => createNavBuilder(navigate, pathname, options, toSearch(params)),
    to: (to) => {
        const target = isUndefined(to) ? pathname : to;

        if (isUndefined(search)) {
            navigate(target, options);
            return;
        }

        if (isString(target)) {
            navigate({ ...parsePath(target), search }, options);
            return;
        }

        if (isPlainObject(target)) {
            navigate({ ...target, search }, options);
            return;
        }

        log.warning(`useNavigation: query() ignored, ${typeof target} target`);
        navigate(target, options);
    },
});

const HISTORY_MAX_ENTRIES = 50;

export const useNavigationContext = () => {    
    const libConfig = useLibConfig();

    const { debug: libDebug, navigation } = libConfig;
    
    const { debug: navigationDebug } = navigation ?? {};

    const debug = isUndefined(navigationDebug) ? libDebug : navigationDebug;

    const location = useLocation();

    const { key, pathname, state } = location;

    const filteredLocation = { ...location, state: !isPlainObject(state) ? {} : state };

    // Locations visited in this tab, oldest first. Local state of the
    // provider rather than global state, whose every write re-renders all its
    // subscribers. Updated during render when the location key changes (the
    // React pattern for state derived from a changing input): React renders
    // again at once, before committing, with the new entry.
    const [history, setHistory] = useState(() => [filteredLocation]);
    if (last(history)?.key !== key) {
        setHistory((prev) => (last(prev)?.key === key
            ? prev
            : [...prev, filteredLocation].slice(-HISTORY_MAX_ENTRIES)));
    }

    useEffect(() => {
        if (debug) {
            log.location(`pathname = ${pathname}, state =`, state);
        }
    }, [location]);

    const navigate = useNavigate();

    // Route params are NOT resolved here on purpose: NavigationProvider sits
    // ABOVE <Routes>, so useParams() at this level returns {}. The active
    // route match is only available in the leaf component, so params are
    // read in useNavigation() (./index.jsx). useSearchParams() is fine
    // here because it reads the URL query string, not the route match.
    const searchParams = useSearchParams();

    const nav = createNavBuilder(navigate, pathname, {
        replace: false,
        state: filteredLocation.state,
    });

    // ---------------------- return ----------------------

    return  {
        searchParams,
        location: filteredLocation,
        // prevLocation: history.length > 2 ? history[history.length - 2] : undefined,
        history,
        navigate,
        ...nav
    };
};