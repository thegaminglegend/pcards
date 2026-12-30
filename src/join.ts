/**
 * An invite link to share someone's lists looks like `/#join=<token>`. The token is after the #, so
 * it is never sent to the server in an address or a referrer.
 *
 * It has to outlast signing in (29 Dec 2026: someone had to open the link a second time), so
 * it is kept on the device for an hour, not in one tab: the way back from GitHub or Google can end in
 * another tab. It also stays in the address until the person has signed in, so "Open in Safari" from
 * a chat app's own browser takes the invite along. It is gone once answered.
 */
const KEY = 'join';
const KEEP = 60 * 60_000;

const inAddress = () => /^#join=([\w-]{40,64})$/.exec(location.hash)?.[1];
const keep = (token: string) => localStorage.setItem(KEY, JSON.stringify({ token, until: Date.now() + KEEP }));

const found = inAddress();
if (found) keep(found);
// Opening a link in a tab that already has the site only changes the part after the #: start again with it.
addEventListener('hashchange', () => inAddress() && location.reload());

export function pendingJoin(): string | null {
  try {
    const { token, until } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { token?: string; until?: number };
    if (token && until && until > Date.now()) return token;
  } catch {
    // Not ours or cut short: nothing to keep.
  }
  localStorage.removeItem(KEY);
  return null;
}
/** Takes the token out of the address, once the person has signed in and is being asked. */
export function tidyAddress() {
  if (inAddress()) history.replaceState(history.state, '', location.pathname + location.search);
}
export function clearJoin() {
  tidyAddress();
  localStorage.removeItem(KEY);
}
export const joinLink = (token: string) => `${location.origin}/#join=${token}`;
