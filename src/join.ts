/**
 * An invite link to share someone's lists looks like `/#join=<token>`. The token is after the #, so
 * it is never sent to the server in an address or a referrer; it is taken out of the address bar at
 * once and kept for this tab only, across the trip to GitHub or Google and back.
 */
const KEY = 'join';

const found = /^#join=([\w-]{40,64})$/.exec(location.hash)?.[1];
if (found) {
  sessionStorage.setItem(KEY, found);
  history.replaceState(history.state, '', location.pathname + location.search);
}

export const pendingJoin = () => sessionStorage.getItem(KEY);
export const clearJoin = () => sessionStorage.removeItem(KEY);
export const joinLink = (token: string) => `${location.origin}/#join=${token}`;
