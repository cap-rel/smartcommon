// Web Push subscription of the device, as seen at logout.
//
// The browser keeps a push subscription until someone cancels it: without
// this, the next account signed in on a shared device would still receive
// the notifications of the previous one.

/**
 * The push subscription of the current page's service worker, or null.
 *
 * Reads the registration with getRegistration() rather than
 * `serviceWorker.ready`, which never settles when no worker is registered.
 *
 * @returns {Promise<PushSubscription|null>}
 */
export const getPushSubscription = async () => {
    const serviceWorker = globalThis.navigator?.serviceWorker;
    if (!serviceWorker || typeof serviceWorker.getRegistration !== "function") {
        return null;
    }
    const registration = await serviceWorker.getRegistration();
    if (!registration?.pushManager || typeof registration.pushManager.getSubscription !== "function") {
        return null;
    }
    return (await registration.pushManager.getSubscription()) ?? null;
};

/**
 * Cancels the push subscription of the device in the browser. Needs no
 * network: the push service then answers 404/410 to the server, which drops
 * the subscription on its next send.
 *
 * @returns {Promise<boolean>} true when a subscription was cancelled, false
 *   when there was none
 * @throws {Error} when the browser refuses to cancel it
 */
export const cancelBrowserPushSubscription = async () => {
    const subscription = await getPushSubscription();
    if (!subscription) {
        return false;
    }
    const cancelled = await subscription.unsubscribe();
    if (!cancelled) {
        throw new Error("the browser did not cancel the push subscription");
    }
    return true;
};
