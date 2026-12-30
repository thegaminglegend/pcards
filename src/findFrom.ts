/**
 * "Show me everything this artist drew", "everything in this expansion" or "every card of this Pokémon", asked from a card
 * wherever it is shown (a list, a found card, someone's binder, a pack). The find screen answers if
 * it is open; otherwise the app opens it. One small event, so a card's page needs to know nothing
 * about what is around it.
 */
export interface FindFrom {
  /** A Pokémon's name, put in the search box. */
  name?: string;
  artist?: string;
  set?: { id: string; name: string };
}
const EVENT = 'find-from';

export const findFrom = (what: FindFrom) => void window.dispatchEvent(new CustomEvent<FindFrom>(EVENT, { detail: what }));

export function onFindFrom(heard: (what: FindFrom) => void): () => void {
  const listen = (e: Event) => heard((e as CustomEvent<FindFrom>).detail);
  window.addEventListener(EVENT, listen);
  return () => window.removeEventListener(EVENT, listen);
}

/** The expansion a card is from: its id starts with the expansion's ("sv03.5-199" is in "sv03.5"). True of every card in TCGdex, 29 Dec 2026. */
export const setOf = (cardId: string) => cardId.slice(0, cardId.lastIndexOf('-'));
