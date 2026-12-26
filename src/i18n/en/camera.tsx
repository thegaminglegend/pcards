import type { ReactNode } from 'react';

/** The live scanner and the condition check (LiveScan.tsx). */
export const scan = {
  /** What the scanner says over the camera, by the library's hint code. */
  hints: {
    'show-card': 'Fit the card in the frame',
    'hold-still': 'Hold still',
    'too-blurry': 'Blurry: move back a little',
    checking: 'Checking',
    'reading-number': 'Reading the card number',
    'not-recognised': 'Not sure yet: try moving back',
    'point-at-code': 'Show the number at the bottom',
    done: 'Got it',
  },
  /** The same for the condition check. */
  conditionHints: {
    'show-card': 'Put the whole card in view',
    'move-closer': 'A little closer',
    'too-close': 'Too close: show all four corners',
    tilted: 'Hold the phone flat above it',
    'hold-still': 'Hold still',
    'too-blurry': 'Blurry: move back a little',
    'too-dark': 'More light',
    glare: 'Tilt it: light is reflecting',
    measuring: 'Measuring',
    done: 'Done',
  },
  title: 'Live scan',
  modeLabel: 'What the camera does',
  scanMode: 'Scan',
  conditionMode: 'Condition',
  gettingList: (percent: number) => `Getting the card list ready, ${percent}%`,
  openingCamera: 'Opening the camera',
  cantStart: (why: string) => `The camera or the scanner couldn't start (${why}). You can still scan from a photo.`,
  sideLabel: 'Which side of the card',
  sideFront: 'Front',
  sideBack: 'Back',
  takePicture: 'Take a picture',
  measuring: 'Measuring',
  restingHint: 'Take the picture from straight above. It is measured here when you come back.',
  missed: 'No card found in that picture. Lay it flat on a dark plain surface and take it from straight above, with the whole card in view.',
  advice: (side: 'front' | 'back', pictures: number) => `Lay the card on a table, out of its sleeve, on a dark plain surface. Hold the phone flat above it and keep still: it takes ${pictures} pictures by itself once all five above are ticked. ${side === 'back' ? 'The back shows centring and edge wear.' : 'The front shows centring only.'}`,
  /** What a picture needs, ticked off under the camera as each comes right. */
  checksLabel: 'What the picture needs',
  checks: { whole: 'Whole card', flat: 'Flat above', still: 'Still', sharp: 'Sharp', light: 'Good light' },
  /** Over the camera and beside the ticks while the pictures are being taken. */
  pictureOf: (n: number, of: number) => `Picture ${n} of ${of}`,
  checkAnother: 'Check another live',
  backToLive: 'Back to the live camera',
  isItThis: 'Is it this one?',
  whichPrinting: 'Which printing is it?',
  whichOne: 'Which one is it?',
  nextCard: 'Next card',
  noneOfThese: 'None of these',
  scanned: (n: number) => `Scanned ${n} ${n === 1 ? 'card' : 'cards'}`,
  privacy: 'Nothing is sent anywhere: the card is recognised on this device. New and experimental, so check what it finds.',
  /** The small line over a result: which side, and what it was measured from. */
  from: (side: 'front' | 'back', how: 'live' | 'still' | 'photo', pictures: number) =>
    `${side === 'back' ? 'Back' : 'Front'} · from ${how === 'photo' ? 'your picture' : how === 'still' ? 'a full-size photo it took' : pictures > 1 ? `${pictures} live pictures` : 'the live camera'}`,
  wellCentred: 'Well centred',
  edgesClean: 'Edges look clean',
  leftRight: 'Left / right',
  topBottom: 'Top / bottom',
  /** A direction the picture gave no figure for. */
  notRead: 'not read',
  /** Under the figures: how far to trust them ("Fair reading: soft picture") and by how much they may be out. */
  trust: (note: string, plusMinus: number) => `${note} · ±${plusMinus}`,
  refocus: 'Tap the picture to focus again',
  compared: 'Compared with the check before',
  /** The two checks' names, handed to the library for its comparison sentences. */
  theOneBefore: 'The one before',
  thisOne: 'This one',
  more: 'More',
  centringScore: (n: number) => `Centring ${n} of 5`,
  wearScore: (n: number) => `Edge and corner wear ${n} of 5`,
  ownScale: "Our own rough scale from one camera picture, not a grading company's grade.",
  /** A sentence the card-scanner library wrote (verdicts, reasons, notes). It writes English, so here it passes through. */
  said: (english: string) => english,
};

const BASIS = { measured: 'Counted for this set', matched: 'Counted, and found the same for this set', typical: 'Not counted for this set' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Pretend pack opening (Packs.tsx, pack/Pack.tsx, pack/LitePack.tsx). */
export const packs = {
  intro: 'Open simulated packs at real-world pull rates. No money is spent; the bill shows what it would have cost.',
  /** `perDollar` is "$1.20" or "27¢", or null when nothing was spent. */
  /** Under a dollar back for each dollar spent: "27¢". */
  cents: (n: number) => `${n}¢`,
  billLine: (back: string, spent: string, perDollar: string | null) => `${back} in cards from ${spent} spent${perDollar ? ` · ${perDollar} back per dollar` : ''}`,
  billBar: (percent: number) => `${percent}% of the money came back`,
  noHits: 'No hits.',
  /** "4 hits: 1 special illustration rare, 3 double rares." Each part is how many and the rarity's name. */
  hitsLine: (total: number, parts: [n: number, name: string][]) => {
    const plural = (name: string, n: number) => (n === 1 ? name : name.replace(/ \(.*\)$/, '') + 's');
    return `${total} ${total === 1 ? 'hit' : 'hits'}: ${parts.map(([n, name]) => `${n} ${plural(name.toLowerCase(), n)}`).join(', ')}.`;
  },
  /** Follows another sentence, so it starts with a space; nothing when every hit has a price. */
  unpriced: (n: number) => (n === 0 ? '' : ` ${n} ${n === 1 ? 'hit has' : 'hits have'} no price yet and ${n === 1 ? 'counts' : 'count'} as $0, so the real result is better than this.`),
  /** Under the bill for many packs: the hits line, the packs with nothing in them, and the unpriced note. */
  manyNote: (hits: string, dry: number, n: number, unpriced: string) => `${hits} ${dry} of the ${n} packs had nothing above a holo rare.${unpriced}`,
  faceUp: (name: string, rarity: string) => `${name}, ${rarity}`,
  faceDown: 'A card, face down',
  noHitsAbove: 'No hits: nothing above a holo rare.',
  noPrice: 'no price',
  /** Printed on the pack. */
  packCards: (n: number) => `${n} cards`,
  opening: 'Opening…',
  open10: (price: string | null) => `Open 10${price ? ` · ${price}` : ''}`,
  openBox: (price: string | null) => `Open a box of 36${price ? ` · ${price}` : ''}`,
  openLabel: (set: string) => `Open ${set} packs`,
  gettingReady: 'Getting a pack ready…',
  swipeOrTap: 'Swipe or tap to open',
  dragToTear: 'Drag across the top of the pack to tear it open',
  perPack: (price: string) => `${price} per pack · simulated`,
  justOpen: 'Just open it',
  turnAll: 'Tap to turn them all over',
  thisPackSimulated: 'This pack · simulated',
  hitsInPack: 'The hits in this pack',
  thisPack: 'This pack',
  manyOpened: (n: number) => `${n} packs opened · simulated`,
  everyHit: 'Every hit, best first',
  openAnother: (price: string | null) => `Open another pack${price ? ` · ${price}` : ''}`,
  /** On the Packs tab. */
  session: (n: number) => `This session · ${n} ${n === 1 ? 'pack' : 'packs'}`,
  /** Inside a set, under what was just opened. */
  sessionSoFar: (n: number) => `This session · ${n} packs`,
  pullRates: 'Pull rates and prices',
  /** How often a kind of card comes: "52% packs" when it is most packs, otherwise "1 in 87 packs". */
  oddsPercent: (percent: number) => `${percent}% packs`,
  oddsOneIn: (packs: string) => `1 in ${packs} packs`,
  /** Whose count the odds are. `packs` is the count already written out ("1,728"), `link` the source's name as a link. */
  oddsFrom: (basis: 'measured' | 'matched' | 'typical', packs: string | null, link: ReactNode, note: string | undefined) => (
    <>
      <b>{BASIS[basis]}.</b> {packs ? `From ${packs} real packs opened: ` : 'From: '}
      {link}. {note}
    </>
  ),
  /** A source's name and a note about a count, as shared/pulls.ts writes them. English is what the data holds. */
  source: (english: string) => english,
  note: (english: string) => english,
  notOfficial: (tenCards: boolean) => `Pokémon doesn't publish its English pull rates, so these are counts of real packs, not official figures. ${tenCards ? 'Each pack is four commons, three uncommons, two reverse-holo slots and a rare slot. ' : ''}`,
  money: (market: boolean, pack: string, box: string | null) => (
    <>
      <b>Money.</b> {market ? `A sealed pack of this set sells for ${pack} on TCGplayer today${box ? `, a booster box for ${box}` : ''}; that is what "spent" counts.` : `No sealed pack of this set is listed for sale, so "spent" uses the usual shop price of ${pack}.`} "Pulled" is what the hits sell for today as single cards; commons, uncommons and plain rares count as nothing, as they are worth cents.
    </>
  ),
  newSession: 'Start a new session',
  allSessions: (n: number, ahead: boolean, amount: string) => `Every session on this device: ${n} packs, ${ahead ? 'ahead by' : 'down'} ${amount}`,
  /** One earlier session: its day (`month` is 1 to 12) and how many packs. */
  sessionRow: (day: number, month: number, n: number) => `${MONTHS[month - 1]} ${day}, ${n} packs`,
  sessionMoney: (spent: string, back: string) => `spent ${spent}, pulled ${back}`,
  forget: 'Forget these sessions',
  estimated: 'Estimated odds',
  counted: (packs: string) => `${packs} packs counted`,
  packLabel: 'A booster pack. Drag across its top strip to tear it open, or press Enter.',
  litePackLabel: 'A booster pack. Swipe across it or tap to open.',
  tearHere: 'TEAR HERE ⟶',
};

/** The binder as pages of pockets, and Arrange (DisplayBinder.tsx). */
export const pages = {
  /** The name "Fill by set" gives a page of leftovers. */
  mixed: 'Mixed',
  notSaved: (why: string) => `Not saved: ${why}`,
  loading: 'Loading the pages',
  pageFull: 'This page is full. Add a page, or take a card out first.',
  emptyIntro: "Lay the binder out in pages of pockets, the way you'd show it. Start from the whole binder sorted by set, or build it a page at a time.",
  fillBySet: 'Fill pages by set',
  startEmpty: 'Start with an empty page',
  pageBefore: 'The page before',
  pageNext: 'The next page',
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  onThisPage: (worth: string) => `${worth} on this page`,
  doneArranging: 'Done arranging',
  arrange: 'Arrange',
  titlePlaceholder: 'Name this page (a set, a theme…)',
  titleLabel: "This page's name",
  onProfile: 'On your profile',
  notOnProfile: 'Not on your profile',
  choosePages: 'Choose pages',
  /** A pocket with a card in it. `state` is given while arranging. */
  pocketLabel: (name: string, set: string, state: 'held' | 'pick' | null) => `${name}, ${set}${state === 'held' ? ', picked up' : state === 'pick' ? ', tap to pick up' : ''}`,
  emptyPocket: 'An empty pocket',
  empty: 'Empty',
  moveHere: 'Move here',
  heldHint: 'Tap a pocket to move it there (or swap). You can also hold a card and drag it.',
  takeOut: 'Take it out of the page',
  putBack: 'Put it back',
  pocketsLabel: 'Pockets on this page',
  nPockets: (n: number) => `${n} pockets`,
  addPage: '+ Page',
  yesRemove: 'Yes, remove this page',
  keep: 'Keep',
  removePage: 'Remove page',
  yesReplace: 'Yes, replace every page',
  fillAll: 'Fill all pages by set',
  notPlaced: 'Not on a page yet',
  searchThese: 'Search these',
  searchTheseLabel: 'Search the cards not placed yet',
  noneMatch: 'None match.',
  allPlaced: 'Every card in the binder is on a page.',
  trayHint: 'Tap a card to drop it in the next empty pocket, or hold it and drag it to the pocket you want.',
  trayCard: (name: string, set: string) => `Put ${name}, ${set}, in the next empty pocket`,
};
