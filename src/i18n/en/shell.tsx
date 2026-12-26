import type { ReactNode } from 'react';

/** Words used on more than one screen. */
export const common = {
  back: 'Back',
  done: 'Done',
  cancel: 'Cancel',
  save: 'Save',
  close: 'Close',
  loading: 'Loading',
  wishList: 'Wish list',
  binder: 'Binder',
  settings: 'Settings',
  you: 'You',
  friends: 'Friends',
  notNow: 'Not now',
  decline: 'Decline',
  /** "1 card", "12 cards" */
  cards: (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`,
  /** A set's size: always "cards". */
  setCards: (n: number) => `${n} cards`,
  noMatch: 'No cards match.',
  pulledFromPack: 'Pulled from a pack',
  wentWrong: (status: number) => `Something went wrong (${status}).`,
};

/** The top bar, the two lists and their controls (App.tsx). */
export const app = {
  sorts: { added: 'Recently added', want: 'Most wanted', drop: 'Biggest drop', rise: 'Biggest rise', high: 'Price, high to low', low: 'Price, low to high', name: 'Name' },
  filters: { all: 'All', dropping: 'Dropping', rising: 'Rising', low: 'Near low', target: 'At target', pulled: 'Pulled', bought: 'Bought' },
  whichList: 'Which list',
  packs: 'Packs',
  people: 'People',
  peopleWaiting: (n: number) => `People, ${n} ${n === 1 ? 'request' : 'requests'} waiting`,
  scan: 'Scan',
  searchCards: 'Search cards',
  youLabel: 'You: profile, people and account',
  loading: 'Loading…',
  wishSum: (n: number, total: string) => `${n} ${n === 1 ? 'card' : 'cards'} · ${total}`,
  binderSum: (n: number) => `${n} cards`,
  covers: ' · lines and changes cover the last 30 days',
  updating: ' · updating prices…',
  layout: 'Layout',
  viewCards: 'Cards',
  viewList: 'List',
  viewPages: 'Pages',
  searchBinder: 'Search binder',
  searchWish: 'Search wish list',
  searchThis: 'Search this list',
  sortBy: 'Sort by',
  show: 'Show',
  cantReach: (why: string) => `Couldn't reach the server: ${why}`,
  emptyWish: 'Your wish list is empty',
  emptyBinder: 'Your binder is empty',
  emptyWishHint: 'Find the cards you want and keep an eye on their prices.',
  emptyBinderHint: 'Add the cards you own, or move one over from the wish list when you get it.',
  foot: 'Prices are TCGplayer market prices in US dollars, checked every few hours.',
  toTop: 'Back to the top',
};

/** The card grid, the quick list and the binder's summary (Gallery.tsx). */
export const gallery = {
  pinchHint: 'Pinch to see more cards at once',
  isNew: 'new',
  noChange: 'no change',
  flat: 'flat',
  atYourPrice: 'At your price',
  nearLow: 'Near low',
  wanted: (n: number) => `Wanted ${n} of 3`,
  colCard: 'Card',
  colRange: 'Range, past year',
  col30: '30 days',
  colPrice: 'Price',
  colChange: 'Change',
  target: (price: string) => `Target ${price}`,
  binderValue: 'Binder value',
  /** The day's change, then the word: "▲ $1.20 · 0.4% today". */
  today: (change: ReactNode) => <>{change} today</>,
  thisMonth: (change: ReactNode) => <>{change} this month</>,
  atAGlance: 'The binder at a glance',
  threeMonths: '3 months',
  bySource: 'Value by source',
  pulled: 'Pulled',
  bought: 'Bought',
  details: 'Collection details',
};

/** Settings.tsx: the device and the app. */
export const settings = {
  title: 'Settings',
  close: 'Close settings',
  appearance: 'Appearance',
  themes: { system: 'System', light: 'Light', dark: 'Dark' },
  language: 'Language',
  install: 'Install as an app',
  installed: 'Installed on this device. It updates by itself.',
  installWhy: 'Opens full screen from your home screen, with no address bar. It updates by itself.',
  installButton: 'Install app',
  appleStep1: 'Open this page in Safari.',
  appleStep2: (b: (text: string) => ReactNode) => (
    <>
      Tap {b('Share')}, then {b('Add to Home Screen')}.
    </>
  ),
  menuStep1: "Open your browser's menu.",
  menuStep2: (b: (text: string) => ReactNode) => (
    <>
      Choose {b('Install app')} or {b('Add to Home screen')}.
    </>
  ),
  nicknames: 'Nicknames',
  /** `link` is there once the list can be seen on GitHub: it makes the two links. */
  nicknamesText: (link: null | ((to: 'list' | 'suggest', text: string) => ReactNode)) => (
    <>
      Search understands nicknames and Chinese names for a Pokémon. The site keeps one list for everyone
      {link ? (
        <>
          : {link('list', 'see it on GitHub')}, or {link('suggest', 'suggest another')}.
        </>
      ) : (
        '. To suggest another, ask the site owner.'
      )}
    </>
  ),
  tour: 'Welcome tour',
  tourWhat: 'A few steps showing where things are.',
  tourAgain: 'Show the tour again',
  backup: 'Backup',
  backupWhat: 'Backed up every day and kept for 30 days.',
  backupGet: 'Download backup',
};

/** Dates, lengths of time and the one-sentence price story (format.ts). */
export const format = {
  /** 21 Dec, or 21 Dec 2025 when the year is given. `month` is 1 to 12. */
  date: (day: number, month: number, year?: number) => `${day} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month - 1]}${year ? ` ${year}` : ''}`,
  months: (n: number) => `${n} months`,
  weeks: (n: number) => `${n} weeks`,
  days: (n: number) => `${n} days`,
  noPrice: 'No price found for this card yet.',
  atLowest: 'At its lowest in the last year.',
  held: (price: string, howLong: string) => `Has held around ${price} for ${howLong}.`,
};

/** The price chart (charts.tsx). */
export const charts = {
  howFar: 'How far back',
  ranges: { '1M': '1M', '3M': '3M', '6M': '6M', '1Y': '1Y' },
  stillLoading: 'Price history is still loading for this card.',
  priceHistory: 'Price history',
  label: (from: string, to: string, first: string, last: string) => `Price from ${from} to ${to}: ${first} to ${last}`,
  buyAt: (price: string) => `Buy at ${price}`,
  lowIn: 'Low in this period',
  highIn: 'High in this period',
};
