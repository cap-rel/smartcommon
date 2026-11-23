// Logout purge: what the signed-in account leaves on the device, how much of
// it was not sent yet, and how it is erased. Doc: docs/logout.md.

export { registerLogoutPurge, registerSyncDatabaseName, DEFAULT_SYNC_DATABASE } from "./registry";
export { getPendingWork, hasPendingWork, BUILTIN_DATABASES } from "./pendingWork";
export { purgeLocalData, KEPT_GLOBAL_STATE_PATHS } from "./purge";
export { setLogoutConfirmHandler } from "./confirm";
export { getSessionOwner, SESSION_OWNER_KEY } from "./owner";
