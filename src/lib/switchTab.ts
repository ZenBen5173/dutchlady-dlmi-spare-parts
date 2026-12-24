/**
 * Change the ?tab= in the address without asking the server for the page again. useSearchParams still updates, so the
 * tab switches at once. router.replace would wait for a full server round trip first, with nothing changing on screen.
 */
export const switchTab = (url: string) => window.history.replaceState(null, "", url);
