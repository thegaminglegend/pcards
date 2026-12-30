import type { ReactNode } from 'react';

type Bold = (text: string) => ReactNode;
type Link = (text: string) => ReactNode;

/** The sign-in page and everything it can say before the lists open (Door.tsx). */
export const door = {
  opening: 'Opening',
  tagline: 'A free place to keep your Pokémon card wish list and binder, with today’s prices.',
  signIn: 'Sign in',
  almostThere: 'Almost there',
  invited: (b: Bold) => <>{b("You've been invited to share someone's card lists.")} Sign in, and you'll see whose they are and can join. No need to open the link again.</>,
  notOnList: (b: Bold) => <>{b("You're not on the list yet.")} This site is by invitation. Sign in again to ask to join.</>,
  notOnListYet: (b: Bold, name: string) => <>{b(`You're not on the list yet, ${name}.`)} This site is by invitation. You can ask to join, and you'll get in once it's approved.</>,
  noteLabel: 'A note, if you like',
  notePlaceholder: 'Who you are, or who told you about it',
  sending: 'Sending…',
  askToJoin: 'Ask to join',
  onWaitingList: (name: string) => `You’re on the waiting list, ${name}`,
  waitText: 'You signed in fine. New people are let in by hand by the person who runs this site, usually within a day or two. There is nothing more to do: come back later and you’ll be in.',
  checking: 'Checking…',
  checkAgain: 'Check again',
  hurry: (link: Link) => <>In a hurry? {link('Ask on GitHub')} and say which account you used.</>,
  otherAccount: 'Use a different account',
  approved: (b: Bold) => <>{b("You're approved.")} Sign in again to open your lists.</>,
  declined: (b: Bold) => <>{b('Not this time.')} Your request to join wasn't approved.</>,
  failed: "Signing in didn't finish. Try again.",
  githubAgain: 'Sign in again with GitHub',
  github: 'Sign in with GitHub',
  google: 'Sign in with Google',
  orPassword: 'or with the password',
  password: 'Password',
  open: 'Open',
  aboutLink: 'About and privacy',
  whatItDoes: 'What P Cards does',
  demoHint: 'Pick it up and turn it. Every card works like this.',
  pointFind: (b: Bold) => <>{b('Find any card')} by name, nickname or set, in English or Chinese.</>,
  pointPrices: (b: Bold) => <>{b('Prices and their history')} from TCGplayer, and a quick total for bargaining at a table.</>,
  pointScan: (b: Bold) => <>{b('Scan with your camera')}: the card is named on your phone, and its centring can be checked.</>,
  pointPages: (b: Bold) => <>{b('A binder laid out in pages')}, the way it sits on your shelf, to show friends.</>,
  by: (link: Link) => <>Free and fan-made, by {link('Moses')} and his wife, who collect too.</>,
};

/** The one sentence that must always be in sight: whose site this is not. */
const UNOFFICIAL = 'An unofficial fan project, not affiliated with or endorsed by Nintendo, The Pokémon Company, Creatures, Game Freak or TCGplayer.';

/** About and the small print (About.tsx). PRIVACY.md and TERMS.md say the same at more length: change them together. */
export const about = {
  unofficial: UNOFFICIAL,
  title: 'About',
  dialogLabel: 'About this site',
  /** In Settings. */
  intro: `A free hobby site for keeping a Pokémon card wish list and a binder. ${UNOFFICIAL}`,
  /** For someone who hasn't signed in yet. */
  introDoor: `A free hobby site for keeping a Pokémon card wish list and a binder. It is by invitation: sign in with GitHub, and if nobody has invited you yet, signing in asks to join. ${UNOFFICIAL}`,
  smallPrint: 'Prices, privacy and the small print',
  pricesTitle: 'Prices and card details',
  prices: "Card details and pictures come from TCGdex and the Pokémon TCG API. Prices are TCGplayer's, by way of TCGdex and tcgcsv. They are estimates, often a day old, and not an offer to buy or sell.",
  packsTitle: 'Opening packs',
  packs: "For fun only. No real money goes in or comes out, nothing you pull can be sold or cashed in, and the odds are collectors' counts, not official figures. It is not gambling.",
  keptTitle: 'What is kept',
  kept: 'Your GitHub or Google account number, name and picture (never your email); your lists, notes, binder pages, profile choices and friends; that you have seen the welcome tour; a price check you share, until it is taken or for 30 days; and one sign-in cookie. Signing in without an invitation asks to join: your name, picture and any note are kept until you are answered, and for 30 days after a no. No ads, no tracking, and nothing is sold or shared. Card pictures load straight from TCGdex and TCGplayer, and your picture from GitHub or Google.',
  othersTitle: 'What others see',
  others: 'Other members see nothing unless you switch on your profile under You. Then people signed in here see your name, picture, favourite card, the binder pages you chose to show, and how many cards and sets you have; what it is worth only if you say so. Your whole binder is open to nobody, friends or everyone, as you choose. Your wish list, notes and target prices are never on your profile. People you share your lists with see everything in them, and can change it.',
  leavingTitle: 'Leaving',
  /** `onGithub`: the repository can be seen, so an issue there is another way. */
  leaving: (onGithub: boolean) =>
    `Download backup in Settings gives you a copy of your lists. To delete your account and lists, open your profile (your picture), and under Danger zone choose Delete my account. Lists you share stay with the people you share them with${onGithub ? ', or open an issue on GitHub' : ''}.`,
  ageTitle: 'Age',
  age: (min: number) => `Not for children under ${min}.`,
  namesTitle: 'Names and pictures',
  names: 'Pokémon and card names, pictures and logos belong to their owners. This site is free and sells nothing.',
  alive: "P Cards is free, with no ads and nothing to unlock. If you'd like to help keep the site live and keep it updated, you can buy me a coffee. It's entirely optional.",
  support: 'Buy me a coffee',
  supportTitle: 'Support P Cards',
  viewOnGithub: 'View on GitHub',
};

/** The welcome tour (Tour.tsx). */
export const tour = {
  label: (n: number, total: number) => `Welcome tour, step ${n} of ${total}`,
  steps: {
    welcome: { title: 'Welcome to P Cards', says: 'A quick look at where things are. It takes a few seconds, and you can skip it.' },
    lists: { title: 'Your lists', says: 'Wish list is the cards you want. Binder is the cards you own, with what they are worth. Packs opens pretend packs for fun, and People shows other collectors.' },
    search: { title: 'Search cards', says: 'Find any card by name, or walk through the sets, and add it to your wish list or binder with one tap.' },
    scan: { title: 'Scan', says: 'Point the camera at a card and it is named on your phone. The same screen can check how well a card is centred.' },
    you: { title: 'You', says: 'Your picture opens a short menu: your profile (what others can see, sharing your lists with someone), settings and sign out.' },
    install: { title: 'Keep it on your phone', says: 'P Cards installs like an app: full screen, from your home screen.' },
  },
  installApp: 'Install app',
  apple: (b: Bold) => (
    <>
      In Safari, tap {b('Share')}, then {b('Add to Home Screen')}.
    </>
  ),
  menu: (b: Bold) => (
    <>
      In your browser’s menu, choose {b('Install app')} or {b('Add to Home screen')}.
    </>
  ),
  findAgain: 'You can always find this again in Settings, here.',
  skip: 'Skip',
  showMe: 'Show me',
  next: 'Next',
};
