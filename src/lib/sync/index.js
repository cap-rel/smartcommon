/**
 * SmartCommon Sync Client
 *
 * Offline-first synchronization for Dolibarr PWA applications.
 *
 * Usage:
 *
 * import { useSyncClient, ConflictResolver } from '@cap-rel/smartcommon';
 *
 * const MyComponent = () => {
 *     const {
 *         isOnline,
 *         isSyncing,
 *         pendingCount,
 *         sync,
 *         create,
 *         update,
 *         remove,
 *         getConflicts,
 *         resolveConflict
 *     } = useSyncClient({
 *         // Requests go through useApi (token, device id): mount under <Provider>
 *         scope: ['thirdparty', 'contact', 'product'],
 *         appVersion: '1.0.0'
 *     });
 *
 *     // Create offline
 *     const handleCreate = async () => {
 *         const tempId = await create('thirdparty', { name: 'New Company' });
 *         console.log('Created with temp ID:', tempId);
 *     };
 *
 *     // Sync when online
 *     const handleSync = async () => {
 *         const result = await sync();
 *         console.log('Synced:', result);
 *     };
 *
 *     return (
 *         <div>
 *             <p>Status: {isOnline ? 'Online' : 'Offline'}</p>
 *             <p>Pending changes: {pendingCount}</p>
 *             <button onClick={handleSync} disabled={isSyncing}>
 *                 Sync
 *             </button>
 *         </div>
 *     );
 * };
 */

// Core classes
export { SyncStorage } from './SyncStorage';
export { SyncApi } from './SyncApi';
export { SyncEngine } from './SyncEngine';

// React hooks
export { useSyncClient } from './useSyncClient';
export { useReferenceSync } from './useReferenceSync';
export { ForbiddenSyncError } from './errors';

// Offline outbox: business writes replayed to the app's own routes
export {
    OUTBOX_DB_NAME,
    OUTBOX_STATUS,
    OUTBOX_ERROR_CLASS,
    OUTBOX_STOP_REASON,
    OUTBOX_DRAIN_LOCK,
    OUTBOX_RETENTION_MS,
    classifyOutboxError,
    registerOutboxSender,
    setOutboxApi,
    enqueueOutbox,
    resolveOutboxUpload,
    failOutboxUpload,
    drainOutbox,
    retryOutbox,
    discardOutbox,
    pruneOutbox,
    getOutboxRecords,
    countOutbox,
    subscribeOutbox,
    subscribeOutboxWork,
    getOutboxSnapshot,
} from './outbox';
export { useOutbox, OUTBOX_DEFAULT_POLL_MS, OUTBOX_DEFAULT_JITTER_MS } from './useOutbox';

// UI components
export { ConflictResolver } from './ConflictResolver';

// Default export
export { useSyncClient as default } from './useSyncClient';
