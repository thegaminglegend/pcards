/**
 * "Show me everything this artist drew", asked from a card's page wherever that page was opened
 * (a list, a found card, someone's binder, a pack). The find screen answers if it is open; otherwise
 * the app opens it. One small event, so a card's page needs to know nothing about what is around it.
 */
const EVENT = 'find-artist';

export const findArtist = (name: string) => void window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: name }));

export function onFindArtist(heard: (name: string) => void): () => void {
  const listen = (e: Event) => heard((e as CustomEvent<string>).detail);
  window.addEventListener(EVENT, listen);
  return () => window.removeEventListener(EVENT, listen);
}
