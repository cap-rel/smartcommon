import { AnimatePresence } from "framer-motion";

import { ApiProvider, GlobalStatesProvider, LibConfigProvider, ReduxProvider, NavigationProvider, Router, Toaster, ErrorBoundary, UpdatePrompt, DeviceNoticesPrompt, DebugConsole, DebugWarnings, ThemeApplier, LogoutConfirmDialog } from "lib/components";

import { propTypes } from "./props";

export const Provider = (props) => {
  const { children, config, onError, errorFallback, ErrorFallbackComponent, errorLabels, pwaUpdate, deviceNotices, debug } = props;
  // theme: "light" (default) | "dark" | "auto" (follows the OS).
  const themeMode = config?.theme;
  // router: "browser" (default) | "hash". basename for the browser router.
  // Lets a PWA served under a subpath / using hash deep links keep the single
  // <Provider> instead of hand-rolling its own router stack.
  const routerType = config?.router ?? "browser";
  const routerBasename = config?.basename;
  // AnimatePresence only acts when the direct child changes key, e.g.
  // <Routes location={location} key={location.pathname}>: the leaving page
  // then plays its `exit` variant (Page defines them) before unmounting. With
  // a stable child (<App />) it does nothing, hence "it works without". It
  // stays for the apps mounted the keyed way; RoutingAnimationLayout carries
  // its own for nested routes.
  return (
  <ErrorBoundary onError={onError} fallback={errorFallback} FallbackComponent={ErrorFallbackComponent} labels={errorLabels}>
    <LibConfigProvider value={config}>
      <ThemeApplier mode={themeMode} />
      <ReduxProvider>
        <GlobalStatesProvider>
          <ApiProvider>
            <Router type={routerType} basename={routerBasename}>
              <NavigationProvider>
                <AnimatePresence mode="wait">
                  {children}
                </AnimatePresence>
              </NavigationProvider>
            </Router>
            <Toaster />
            {/* Asks before unsent work is erased on logout (lib/logout). */}
            <LogoutConfirmDialog />
            {pwaUpdate && <UpdatePrompt {...pwaUpdate} />}
            {deviceNotices && <DeviceNoticesPrompt {...(deviceNotices === true ? {} : deviceNotices)} />}
            {debug && <DebugConsole />}
            {debug && <DebugWarnings />}
          </ApiProvider>
        </GlobalStatesProvider>
      </ReduxProvider>
    </LibConfigProvider>
  </ErrorBoundary>
  );
};

Provider.propTypes = propTypes;
