import type { ReactNode } from 'react';
/** Which of the two lists a sentence is about. */
type List = 'wish' | 'binder';

/** Finding cards to add, by name, by expansion or by a photo, and the found cards (AddCard.tsx, Hits.tsx). */
export const find = {
  cantPrepare: "Couldn't prepare that photo.",
  scan: 'Scan',
  /** The screen's own name, for a screen reader. */
  addTo: { wish: 'Add to the wish list', binder: 'Add to the binder' },
  searchPlaceholder: 'Name, number or artist',
  /** The search box while the search is kept inside an expansion or an artist's cards. */
  searchInside: 'Search these cards',
  /** Before the chips that say what the search is kept inside; each chip's cross takes its filter off. */
  onlyIn: 'Only in',
  artistChip: (name: string) => `Art by ${name}`,
  dropFilter: (what: string) => `Stop showing only ${what}`,
  /** Before the artists whose name matches what was typed. */
  artists: 'Artists',
  artistCards: (name: string) => `Show every card drawn by ${name}`,
  /** Under a very long answer that was cut short. */
  capped: (n: number) => `Showing the newest ${n}. Type a name to narrow it down.`,
  noneInside: 'Nothing matches inside this filter. Take the filter off to search every card.',
  searchLabel: 'Search cards',
  live: 'Live',
  card: 'Card',
  binderPage: 'Binder page',
  whichCards: 'Which cards to show',
  fancy: 'Illustration & rares',
  allCards: 'All cards',
  readingDeep: 'Reading it carefully. This takes ten to thirty seconds',
  readingPhoto: 'Reading the photo',
  found: (n: number) => `Found ${n} ${n === 1 ? 'card' : 'cards'}`,
  addAll: (n: number, list: List) => `Add all ${n} to ${list === 'binder' ? 'the binder' : 'the wish list'}`,
  notSure: 'Not sure about these',
  couldBe: 'It could be one of these',
  /** `careful`: the slower reader was tried too. */
  cantTell: (careful: boolean) => `Couldn't tell which card that is${careful ? ', even reading it carefully' : ''}. Try again closer, with the name and the number in the bottom corner sharp and free of glare.`,
  readBy: { deep: 'Read with the careful reader (ChatGPT).', mac: 'Read on the Mac by the quick reader.', quick: 'Read by the quick reader. One card at a time works best.' },
  scanCard: 'Scan a card',
  scanPage: 'Scan a binder page',
  readAgain: 'Missing some? Read it again carefully',
  clear: 'Clear',
  noFancy: 'No illustration or high-rarity cards here. Try "All cards".',
  noCards: 'No cards found.',
  /** An expansion's button, for a screen reader. */
  setLabel: (name: string, total: number) => `${name}, ${total} cards`,

  // A found card. `where` is its set and number as printed: "Surging Sparks 238/191".
  lookCloser: (name: string, where: string) => `Look closer: ${name}, ${where}`,
  /** A card's expansion, as a link to that expansion's cards. */
  setMore: (set: string) => `See the cards from ${set}`,
  /** The Pokémon in a card's name, as a link to its cards. */
  nameMore: (pokemon: string) => `Search for ${pokemon}`,
  noPicture: 'No picture',
  /** The tag on a card; `on` when the card is on the price check already. */
  tallyTag: (on: boolean, name: string, where: string) => `${on ? 'Take off' : 'Add to'} the price check: ${name}, ${where}`,
  noPriceToday: 'No price today',
  listButton: (does: 'remove' | 'move' | 'add', list: List, name: string, where: string) => `${does === 'remove' ? 'Remove from' : does === 'move' ? 'Move to' : 'Add to'} the ${list === 'wish' ? 'wish list' : 'binder'}: ${name}, ${where}`,
  moveTo: (list: List) => `Move to the ${list === 'wish' ? 'wish list' : 'binder'}`,
  removeAsk: 'Remove?',
};

/** The price check: a few cards added up (Tally.tsx). */
export const tally = {
  /** What is left after a cut, over its amount: "90%". */
  cut: (percent: number) => `${percent}%`,
  /** The floating pill, for a screen reader. */
  barLabel: (n: number, total: string) => `Price check: ${n} ${n === 1 ? 'card' : 'cards'}, ${total}. Open`,
  title: 'Price check',
  empty: 'Nothing here now. Tap the tag on any card you find to add it up with others.',
  together: (n: number) => `${n} ${n === 1 ? 'card' : 'cards'} together`,
  unpriced: (n: number) => `${n === 1 ? 'One card has' : `${n} cards have`} no price today and ${n === 1 ? 'is' : 'are'} left out of the total.`,
  takeOff: (name: string) => `Take ${name} off the price check`,
  foot: "TCGplayer market prices, today or a day old. The pile is kept on this device only, unless you share it.",
  addAll: (n: number) => `Add ${n === 1 ? '1 card' : `${n} cards`} to binder`,
  adding: 'Adding…',
  added: (n: number) => `${n === 1 ? '1 card is' : `${n} cards are`} in your binder now`,
  someThere: (n: number) => `${n === 1 ? '1 is' : `${n} are`} already in your binder and ${n === 1 ? 'stays as it is' : 'stay as they are'}.`,
  allThere: 'All of these are already in your binder.',
  /** `why` is the reason the last one gave. */
  notAll: (n: number, why: string) => `${n === 1 ? '1 card wasn’t' : `${n} cards weren’t`} added and ${n === 1 ? 'is' : 'are'} still here to try again. ${why}`,
  clearAll: 'Clear all',
  // Buying the lot, and sharing it
  buy: 'Buy on TCGplayer',
  buyHint: 'Opens TCGplayer with these exact cards filled in. For Near Mint only, untick Lightly Played and Moderately Played there before Add to Cart.',
  notListed: (n: number) => `${n === 1 ? '1 card isn’t' : `${n} cards aren’t`} listed on TCGplayer and ${n === 1 ? 'is' : 'are'} left out of the cart.`,
  share: 'Share',
  shareWith: 'Share with',
  sameLists: 'On your lists',
  friend: 'Friend',
  shared: 'Shared',
  sharing: 'Sharing…',
  nobody: 'You can share with your friends and the people on your lists. Add a friend in People.',
  /** Above the lists, when somebody shared one with you. */
  from: (name: string) => `${name} shared a price check`,
  take: 'Add to my price check',
  dismiss: 'Dismiss',
  tooMany: (most: number) => `A price check holds ${most} cards. Take some off yours first.`,
};

/** One card's page (Detail.tsx, HoloCard.tsx). */
export const detail = {
  loadingCard: 'Loading the card',
  /** Where the card is on your own lists. */
  status: { none: 'Not on a list', binder: 'In the binder', wish: 'On the wish list' },
  /** The same, when the card was opened from someone else's binder. */
  statusFrom: (who: string, mine: 'none' | 'binder' | 'wish') => `${who}’s card · ${mine === 'none' ? 'not on your lists' : mine === 'binder' ? 'also in your binder' : 'on your wish list'}`,
  before: 'The card before',
  next: 'The next card',
  count: (at: number, total: number) => `${at} of ${total}`,
  openTcg: 'Open on TCGplayer',
  fullView: 'See the card in full view',
  turnHint: 'Drag to turn · tap to flip',
  pager: (at: number, total: number) => `${at} of ${total} · swipe here for the next`,
  printing: 'Printing',
  artBy: (who: ReactNode) => <>Illustrated by {who}</>,
  artByMore: (name: string) => `See every card drawn by ${name}`,
  marketPrice: 'Market price',
  atTarget: (price: string) => `At or under your target price of ${price}.`,
  ranges: { d7: '7D', d30: '30D', d90: '90D' },
  noListing: 'No TCGplayer listing is known for this card yet, so there are no prices. The TCGplayer link searches for it.',
  ownEntry: (owned: boolean) => `Your own ${owned ? 'binder' : 'wish list'} entry`,
  howGot: 'How we got it',
  bought: 'Bought',
  quantity: 'Quantity',
  targetPrice: 'Target price',
  priority: 'Priority',
  /** One, two and three hearts. */
  wants: ['Want', 'Want a lot', 'Dream card'],
  note: 'Note',
  notePlaceholder: 'Condition, who wants it, where we saw it…',
  moveToWish: 'Move to wish list',
  moveToBinder: 'Move to binder',
  yesRemove: 'Yes, remove it',
  keep: 'Keep',
  remove: 'Remove',
  saved: 'Saved',
  more: (setName: string) => `More illustration & rares from ${setName}`,
  fullLabel: (name: string) => `${name}, full view`,
  closeFull: 'Close the full view',
  holoLabel: (name: string) => `${name}. Drag to turn, tap to flip.`,
};
