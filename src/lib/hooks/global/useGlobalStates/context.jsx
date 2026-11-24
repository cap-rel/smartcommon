import { flatMap, forEach, has, includes, isEmpty, isEqual, isNil, isUndefined, keys, last, merge, reduce, isArray, unset as lUnset, get as lGet } from "lodash";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

import { useLibConfig, useStates } from "lib/hooks";
import { session, local, log, throwTypeError } from "lib/utils";

// Debug instrumentation, silent unless window.SMARTCOMMON_SYNC_DEBUG is truthy.
// Counts storage writes done by setByStorage so we can quantify the
// sessionStorage churn (every session write fires a MozSessionStorageChanged
// broadcast). Logs a running total every 100 writes.
const _storageWriteStats = { local: 0, session: 0 };
function _ggsDebugEnabled() {
  if (typeof window === "undefined") return false;
  if (window.SMARTCOMMON_SYNC_DEBUG) return true;
  try {
    return (
      window.localStorage &&
      window.localStorage.getItem("SMARTCOMMON_SYNC_DEBUG") === "1"
    );
  } catch (e) {
    return false;
  }
}
function _countStorageWrite(kind) {
  _storageWriteStats[kind] += 1;
  if (
    _ggsDebugEnabled() &&
    (_storageWriteStats.local + _storageWriteStats.session) % 100 === 0
  ) {
    // eslint-disable-next-line no-console
    console.log("[globalStates] storage writes so far:", { ..._storageWriteStats });
  }
}

// True for the stored key of `path` itself or of one of its children
// ("user.name", "items[0]"), not for a sibling sharing its prefix
// ("first" must not match "firstname").
const isSameOrChildPath = (key, path) => key === path || key.startsWith(`${path}.`) || key.startsWith(`${path}[`);

export const useGlobalStatesContext = (props = {}) => {
  throwTypeError({ value: props, name: "useGlobalStates props", type: ["plain object"] })

  const { initialStates = {} } = props;

  const libConfig = useLibConfig();

  const { debug: libDebug, globalStates } = libConfig;

  const { debug: globalStatesDebug } = globalStates ?? {};

  const debug = isUndefined(globalStatesDebug) ? libDebug : globalStatesDebug;

  throwTypeError({ value: initialStates, name: "initialStates", type: ["plain object"] });

  // ---------------------- parsePath (Parser) ----------------------
  const parsePath = (path) => {
    const parts = [];
    path.split(".").forEach(segment => {
      const regex = /([\w-]+)|\[(\d*)\]/g;
      let match;
      while ((match = regex.exec(segment)) !== null) {
        if (match[1]) parts.push(match[1]);
        else if (match[2] === "") parts.push("__PUSH__");
        else parts.push(match[2]);
      }
    });
    return parts;
  };

  // ---------------------- set ----------------------
  const setInit = (acc, value, path) => {
    const newState = { ...acc };
    const parts = parsePath(path);

    let level = newState;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i];
      const nextKey = parts[i + 1];
      const isNextPush = nextKey === "__PUSH__";

      if (level[key] !== Object(level[key])) {
        level[key] = /^\d+$/.test(nextKey) || isNextPush ? [] : {};
      }

      if (!(key in level)) {
        level[key] = /^\d+$/.test(nextKey) || isNextPush ? [] : {};
      }

      level = level[key];
    }

    const lastKey = parts[parts.length - 1];

    const applyValue = (target, keyOrIndex) => {
      const newValue = typeof value === "function"
        ? value(keyOrIndex === "__PUSH__" ? target[target.length - 1] : target[keyOrIndex])
        : value;

      if (keyOrIndex === "__PUSH__") {
        target.push(newValue);
      } else {
        target[keyOrIndex] = newValue;
      }
    };

    if (lastKey === "__PUSH__") {
      if (isArray(level)) {
        level = level instanceof Object ? level : [];
      }
      applyValue(level, "__PUSH__");
    } else {
      applyValue(level, lastKey);
    }

    return newState;
  };

  const storages = { ...local.get("global"), ...session.get("global") };

  // initialStates are defaults: values restored from storage win.
  const st = useStates({ initialStates: merge({}, initialStates, reduce(storages, setInit, {})), debug: false });

  // Stable references to st methods (memoized inside useStates)
  const { set: stSet, get: stGet, unset: stUnset, values: stValues } = st;

  // Keep latest debug value accessible from memoized callbacks without bloating
  // deps. Written at commit time so a discarded render cannot leak into it.
  const debugRef = useRef(debug);
  useLayoutEffect(() => {
    debugRef.current = debug;
  });

  // ---------------------- get ----------------------

  const get = useCallback((path) => {
    return stGet(path);
  }, [stGet]);

  // ---------------------- getStorage ----------------------

  const getStorage = useCallback((path) => {
    if (isUndefined(stGet(path))) {
      return undefined;
    }

    if (includes(keys(local.get("global")), path)) {
      return "local";
    }

    if (includes(keys(session.get("global")), path)) {
      return "session";
    }

    return "memory";
  }, [stGet]);

  // ---------------------- set ----------------------

  // TODO faire le cas où on veut set tout le globalState => path = "" ou value = undefined ?
  const setByStorage = useCallback((storage, path, rawValue) => {
    // An updater function receives the current value (the last item for a
    // "path[]" push) and its RESULT is what gets stored: a function cannot
    // be written to local or session storage.
    const isPush = path.endsWith("[]");
    const value = typeof rawValue === "function"
      ? rawValue(isPush ? last(stGet(path.slice(0, -2)) ?? []) : stGet(path))
      : rawValue;

    const localStorage = local.get("global") ?? {};
    const sessionStorage = session.get("global") ?? {};

    // Same value kept in the same storage: nothing to write. Skipping it
    // spares the storage churn (each session write is broadcast to the
    // other tabs) and a re-render of every global state subscriber.
    if (!isPush && isEqual(stGet(path), value)) {
      const target = storage === "local" || storage === "session" ? storage : "memory";
      const inLocal = has(localStorage, [path]);
      const inSession = has(sessionStorage, [path]);
      const unchanged = target === "local"
        ? inLocal && !inSession && isEqual(localStorage[path], value)
        : target === "session"
          ? inSession && !inLocal && isEqual(sessionStorage[path], value)
          : !inLocal && !inSession;

      if (unchanged) {
        if (debugRef.current) {
          log.globalState(`SET ${path} unchanged, skipped`);
        }
        return;
      }
    }

    stSet(path, value);

    const newLocalStorage = { ...localStorage };
    const newSessionStorage = { ...sessionStorage };

    delete newLocalStorage[path];
    delete newSessionStorage[path];

    local.set("global", newLocalStorage);
    _countStorageWrite("local");
    session.set("global", newSessionStorage);
    _countStorageWrite("session");

    if (storage === "local") {
      if (debugRef.current) {
        log.globalState(`SET LOCAL ${path} =>`, value);
      }

      _countStorageWrite("local");
      return local.set("global", { ...localStorage, [path]: value });
    }

    if (storage === "session") {
      if (debugRef.current) {
        log.globalState(`SET SESSION ${path} =>`, value);
      }

      _countStorageWrite("session");
      return session.set("global", { ...sessionStorage, [path]: value });
    }

    if (debugRef.current) {
      log.globalState(`SET ${path} =>`, value);
    }
  }, [stSet, stGet]);

  // ---------------------- unset ----------------------

  const unset = useCallback((path) => {
    stUnset(path);

    if (isNil(path)) {
      if (debugRef.current) {
        log.globalState("UNSET");
      }

      local.unset("global");
      return session.unset("global");
    }

    const localStorage = local.get("global") ?? {};

    const localPathsToUnset = flatMap(localStorage, (_, key) => (isSameOrChildPath(key, path) ? [key] : []));

    if (!isEmpty(localPathsToUnset) || !isUndefined(lGet(localStorage, path))) {
      forEach(localPathsToUnset, (key) => delete localStorage[key]);

      lUnset(localStorage, path);

      if (debugRef.current) {
        log.globalState(`UNSET LOCAL ${path}`);
      }

      return local.set("global", localStorage);
    }

    const sessionStorage = session.get("global") ?? {};

    const sessionPathsToUnset = flatMap(sessionStorage, (_, key) => (isSameOrChildPath(key, path) ? [key] : []));

    if (!isEmpty(sessionPathsToUnset) || !isUndefined(lGet(sessionStorage, path))) {
      forEach(sessionPathsToUnset, (key) => delete sessionStorage[key]);

      lUnset(sessionStorage, path);

      if (debugRef.current) {
        log.globalState(`UNSET SESSION ${path}`,);
      }

      return session.set("global", sessionStorage);
    }

    if (debugRef.current) {
      log.globalState(`UNSET ${path}`,);
    }
  }, [stUnset]);

  // ---------------------- scoped setters (stable) ----------------------

  const set = useCallback((path, value) => setByStorage(null, path, value), [setByStorage]);

  const localScope = useMemo(() => ({
    set: (path, value) => setByStorage("local", path, value),
  }), [setByStorage]);

  const sessionScope = useMemo(() => ({
    set: (path, value) => setByStorage("session", path, value),
  }), [setByStorage]);

  // ---------------------- return (stable object) ----------------------

  return useMemo(() => ({
    values: stValues,
    get,
    getStorage,
    set,
    unset,
    local: localScope,
    session: sessionScope,
  }), [stValues, get, getStorage, set, unset, localScope, sessionScope]);
};
