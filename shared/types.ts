/** One price reading for a day (TCGplayer, US dollars). */
export interface PricePoint {
  /** YYYY-MM-DD */
  d: string;
  /** Market price: what it has actually been selling for. */
  p: number;
  /** Lowest listing that day, when known. */
  low?: number;
}

export type ListName = 'wish' | 'binder';

export type Verdict = 'dropping' | 'rising' | 'stable' | 'new';

export interface Trend {
  now: number | null;
  /** Change against the price 7, 30 and 90 days ago, as a fraction (-0.12 is 12% down). */
  d7: number | null;
  d30: number | null;
  d90: number | null;
  /** Lowest and highest market price in the history we hold. */
  low: number | null;
  high: number | null;
  lowDate: string | null;
  highDate: string | null;
  /** How many days the price has stayed within 5% of today's. */
  stableDays: number;
  /** Within 5% of the lowest price in the history. */
  nearLow: boolean;
  verdict: Verdict;
}

export interface WishCard {
  id: string;
  name: string;
  setId: string;
  setName: string;
  number: string;
  rarity: string;
  /** Who drew it, as printed on the card; empty until the card database has said. */
  artist: string;
  /** A TCGdex image address without size or type, or a whole TCGplayer picture address. Use `pic()` to show it. */
  image: string;
  /** TCGplayer's printing name: "Holofoil", "Normal", "Reverse Holofoil"… */
  variant: string;
  variants: string[];
  productId: number | null;
  tcgplayerUrl: string;
  note: string;
  /** A price the owner would buy at, or null. */
  target: number | null;
  /** 1 want, 2 want a lot, 3 dream card. */
  want: number;
  /** Which list it's on: wanted, or owned and in the binder. */
  list: ListName;
  /** How many copies are in the binder. */
  qty: number;
  /** How a binder card was come by: pulled from a pack or bought as a single. Null until someone says. */
  gotBy: 'pulled' | 'bought' | null;
  addedAt: string;
  priceUpdated: string | null;
  trend: Trend;
  /** Market price for about the last 90 days, for the small chart. */
  spark: PricePoint[];
}

export interface CardDetail extends WishCard {
  history: PricePoint[];
  /** False for a card that's only being looked at and isn't on either list. */
  saved: boolean;
}

export interface SearchHit {
  id: string;
  name: string;
  number: string;
  setName: string;
  image: string | null;
  /** The list it's already on, if any. */
  list: ListName | null;
}

/** A card on the price check, and all that is sent of it when one is shared. */
export type TallyCard = Pick<SearchHit, 'id' | 'name' | 'number' | 'setName' | 'image'>;

/** Price checks shared with you, and who yours can go to. */
export interface SharedPiles {
  received: { id: number; from: string; avatars: string[]; cards: TallyCard[]; sentAt: string }[];
  /** Someone on the same lists (`member`) or a friend's lists (`friend`, their address). */
  to: { member?: number; friend?: string; name: string; avatars: string[] }[];
}

export interface CardSet {
  id: string;
  name: string;
  logo: string | null;
  symbol: string | null;
  total: number;
  /** The count printed on the cards (the 165 in 199/165); secret cards go past it. */
  official: number;
}

/** What a photo turned up: cards read for certain, and cards that might be it. */
export interface ScanResult {
  found: SearchHit[];
  maybe: SearchHit[];
  /** What was read off the picture, to show when nothing matched. */
  read: string[];
}

export interface Series {
  id: string;
  name: string;
  sets: CardSet[];
}

/** One page of the display binder: a title, how many pockets, and which binder card sits in each (null for an empty pocket). */
export interface BinderPage {
  title: string;
  size: 4 | 9 | 12;
  slots: (string | null)[];
  /** Whether this page is one of the (up to three) shown on the collection's profile. */
  shown?: boolean;
}

/** A card that came out of a simulated pack. */
export interface PulledCard extends SearchHit {
  kind: import('./pulls.ts').Kind;
  reverse: boolean;
  /** Today's TCGplayer market price, looked up for hits only. */
  price: number | null;
}

export interface PackSet extends CardSet {
  odds: import('./pulls.ts').Odds;
}

/**
 * For an <img>'s onError: the card database sometimes lists a scan that isn't there (the 30th's RGB
 * Mew), so a picture that fails to load is asked for once more from the server, which sends
 * TCGplayer's photo of the card instead.
 */
export function otherPicture(id: string) {
  return (e: { currentTarget: HTMLImageElement }) => {
    const el = e.currentTarget;
    if (el.dataset.second) return;
    el.dataset.second = '1';
    el.src = '/api/picture/' + encodeURIComponent(id);
  };
}

/** Shows a card picture at a size: TCGdex pictures come in sizes, TCGplayer's is one file. */
export function pic(image: string, size: 'high' | 'low') {
  return /\.(jpg|png|webp)$/.test(image) ? image : `${image}/${size}.webp`;
}

export interface Status {
  /** Days of price history fetched so far, and how many are wanted. */
  historyDone: number;
  historyWanted: number;
  working: boolean;
  lastRefresh: string | null;
}

/** Who may open a collection's whole binder, once its profile is on. */
export type BinderFor = 'nobody' | 'friends' | 'everyone';

/** A collection: one person's lists, or a household's. What it shows other members is chosen here. */
export interface Collection {
  name: string;
  /** Its address among the profiles. */
  slug: string;
  /** Whether other signed-in members see it at all: its name, pictures, favourite card and shown pages. */
  profile: boolean;
  binderFor: BinderFor;
  /** Whether the binder's worth is part of the profile. */
  showValue: boolean;
  /** The id of the binder card shown as the favourite. */
  favourite: string | null;
}

/** What the server says about this device: whether it must sign in, how it may, and who it is. */
export interface Session {
  locked: boolean;
  hasPassword: boolean;
  /** Whether "Sign in with GitHub" is offered. */
  github: boolean;
  /** Whether "Sign in with Google" is offered. */
  google?: boolean;
  /** Someone who signed in but isn't let in yet: who they are and where their asking to join stands. */
  asking?: { name: string; avatar: string | null; provider: 'github' | 'google'; status: 'new' | 'pending' | 'approved' | 'declined' } | null;
  me: { name: string; login: string | null; avatar: string | null; admin: boolean; /** Has seen the welcome tour, on any device. */ toured: boolean; collection: Collection } | null;
  /** Whether this collection may use the careful photo reader (the site owner's own ChatGPT plan). */
  careful: boolean;
  /** The photo scanner works on this server (it needs the Mac's text reader). */
  photoScan?: boolean;
  /** The live, on-device scanner has its card index here. */
  liveScan?: boolean;
}

/** How two collections stand: nothing, I asked them, they are asking me, or friends. */
export type FriendState = 'none' | 'asked' | 'asking' | 'friends';

/** Another collection's profile, in brief, for the list of people. */
export interface Person {
  name: string;
  slug: string;
  /** The pictures of the people whose collection it is. */
  avatars: string[];
  /** How many cards are in the binder, and from how many sets. */
  cards: number;
  sets: number;
  /** What the binder sells for today, when they chose to show it. */
  value: number | null;
  favourite: { id: string; image: string; name: string } | null;
  /** Up to four cards from the pages they show. */
  preview: { id: string; image: string }[];
  friend: FriendState;
  /** Whether you may open their whole binder. */
  binder: boolean;
}

/** One collection's profile as other members see it: the favourite card and the pages chosen to show. */
export interface Profile extends Omit<Person, 'favourite' | 'preview'> {
  /** This is your own profile, shown as others get it. */
  you: boolean;
  favourite: WishCard | null;
  pages: BinderPage[];
  /** The cards on those pages. No notes, targets or quantities. */
  shown: WishCard[];
}

/** Somebody else's whole binder to look through: its cards without their notes, and its pages. */
export interface PersonBinder {
  name: string;
  slug: string;
  avatars: string[];
  cards: WishCard[];
  pages: BinderPage[];
  /** Whether they show what it is worth. */
  showValue: boolean;
}

/** Who shares this collection's lists, and the link that lets one more person in. */
export interface Household {
  members: { id: number; name: string; avatar: string | null; you: boolean }[];
  /** A link is waiting to be used; it can't be read again, only replaced. */
  link: { expires: string } | null;
  /** How many people one collection holds. */
  max: number;
  /** Whether links can be made here (people sign in as themselves) and whether you could leave. */
  canInvite: boolean;
  canLeave: boolean;
}

/** What an invite link leads to, told to the person holding it before they say yes. */
export interface JoinOffer {
  name: string;
  avatars: string[];
  /** Already in that collection. */
  already: boolean;
  full: boolean;
  /** You share your present lists with someone else, and would leave them. */
  leaving: boolean;
  /** Cards in your own lists that would come with you. */
  yours: number;
}

/** For admins: who can sign in, and who has been invited but hasn't yet. */
export interface AdminPeople {
  users: { id: number; login: string; avatar: string | null; collection: string; cards: number; lastSeen: string | null; you: boolean; via?: string }[];
  /** People who signed in without an invitation and asked to join. `note` is their own words. */
  requests?: { id: number; name: string; avatar: string | null; via: string; note: string; askedAt: string }[];
  blocked?: { id: number; name: string; via: string }[];
  invites: { login: string; joins: string | null; addedAt: string }[];
  /** Whether new people wait for approval; with it off they come straight in until `people` reaches `cap`, when it switches itself back on (`capHit`). */
  signup?: { approval: boolean; capHit: boolean; cap: number; people: number };
}
