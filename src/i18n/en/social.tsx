import type { ReactNode } from 'react';

type BinderFor = 'nobody' | 'friends' | 'everyone';

/** The People tab, a profile, someone's whole binder (People.tsx) and the pickers for a profile (Showcase.tsx). */
export const people = {
  /** "1,204 cards": `shown` is the number as written. */
  nCards: (n: number, shown: string) => `${shown} ${n === 1 ? 'card' : 'cards'}`,
  /** "12 cards · 3 sets" under a name. */
  about: (cards: number, cardsShown: string, sets: number, setsShown: string) => `${cardsShown} ${cards === 1 ? 'card' : 'cards'} · ${setsShown} ${sets === 1 ? 'set' : 'sets'}`,
  /** What a screen reader says for a row: the name, the line above, and the value when it is shown. */
  rowLabel: (name: string, about: string, value: string | null) => `${name}, ${about}${value != null ? `, ${value}` : ''}`,

  // Somebody's whole binder
  wholeBinderOf: (name: string) => `${name}, the whole binder`,
  aBinder: 'A binder',
  wholeBinder: 'Whole binder',
  binderEmpty: 'Nothing in this binder yet.',
  searchThisBinder: 'Search this binder',

  // The friend button
  addFriend: 'Add friend',
  profileOffToAsk: (name: string) => (
    <>
      <b>Your profile is off.</b> Friends see each other’s profiles, so {name} needs to see who is asking. Switching it on shows members your name, picture, favourite card and chosen pages.
    </>
  ),
  switchOnAnd: (accepting: boolean) => `Switch it on and ${accepting ? 'accept' : 'ask'}`,
  takeBackRequest: (name: string) => `Take back the request to ${name}`,
  requestedCancel: 'Requested · Cancel',
  acceptFriend: 'Accept friend',
  removeFriend: 'Remove friend',
  keep: 'Keep',
  friendsWith: (name: string) => `Friends with ${name}. Remove?`,

  // A profile
  nameLabel: 'The name you are shown under',
  changeName: 'Change the name',
  figCards: 'Cards',
  figSets: 'Sets',
  figValue: 'Value',
  favourite: 'Favourite card',
  change: 'Change',
  chooseFavourite: 'Choose a favourite card',
  chooseFavouriteHint: 'One card from your binder, shown large.',
  emptyBinder: 'Your binder is empty',
  emptyBinderHint: 'Your favourite card and the pages you show come from your binder. Add the cards you own first.',
  addToBinder: 'Add cards to your binder',
  pagesYouShow: 'Pages you show',
  pagesTheyShow: 'Pages they show',
  fromBinder: 'From the binder',
  choosePages: 'Choose pages',
  choosePagesToShow: 'Choose binder pages to show',
  choosePagesHint: 'Up to three pages of your binder, as you laid them out.',
  nothingShown: (name: string, hasFavourite: boolean) => `${name} hasn’t chosen any ${hasFavourite ? '' : 'cards or '}pages to show yet.`,
  profileOf: (name: string) => `${name}, a profile`,
  aProfile: 'A profile',
  profile: 'Profile',
  openingProfile: 'Opening the profile',
  seeWholeBinder: 'See the whole binder',

  // The People tab
  yourProfileShown: 'Your profile · shown',
  yourProfileNotShown: 'Your profile · not shown yet',
  view: 'View',
  setUp: 'Set up',
  adminRow: 'Admin · who can sign in',
  waitingApproval: (n: number) => `${n} ${n === 1 ? 'person is' : 'people are'} waiting for your approval`,
  nobodyWaiting: 'Nobody is waiting to join',
  open: 'Open',
  sharingYourLists: 'Sharing your lists',
  sameLists: 'Same wish list and binder as you',
  findByName: 'Find someone by name',
  wantsFriends: 'Wants to be friends',
  accept: 'Accept',
  everyoneElse: 'Everyone else',
  everyoneHere: 'Everyone here',
  nobodyByName: 'Nobody by that name is showing a profile.',
  nobodyYet: 'Nobody else is showing a profile yet',
  nobodyYetHint: 'When someone does, their favourite card and the binder pages they chose appear here, and you can add them as a friend.',

  // Choosing the pages a profile shows
  pickPagesLabel: 'Choose the binder pages your profile shows',
  chosen: (n: number, most: number) => `${n} of ${most} chosen`,
  saving: 'Saving…',
  pagesOnProfile: 'Pages on your profile',
  pagesOnProfileHint: 'Choose up to three pages. Members see them in this order. How many of each card you have stays hidden, unless they can open your whole binder.',
  noPages: 'Your binder has no pages yet. In your binder, open Pages and lay some out first.',
  pageN: (n: number) => `Page ${n}`,
  /** A page to tick: its title, how many cards, and its place on the profile once ticked. */
  pageLabel: (title: string, filled: number, place: number | null) => `${title}, ${filled} ${filled === 1 ? 'card' : 'cards'}${place != null ? `, number ${place} on your profile` : ''}`,

  // Choosing the favourite card
  pickFavouriteLabel: 'Choose your favourite card',
  searchYourBinder: 'Search your binder',
  pickFavouriteHint: 'One card from your binder, shown large at the top of your profile. Tap the one you want.',
  readingBinder: 'Reading your binder',
  emptyAddFirst: 'Your binder is empty. Add a card to it first.',
  noFavourite: 'Show no favourite card',
};

/** You: your profile, who sees what, sharing these lists, the danger zone, and the admin's screen (You.tsx). */
export const you = {
  label: 'You: your profile, people and account',
  signOut: 'Sign out',
  signOutAsk: 'Sign out of P Cards?',
  signOutSays: 'Your lists stay as they are. You can sign in again any time.',
  staySignedIn: 'Stay',
  openingProfile: 'Opening your profile',
  visible: 'Your profile is visible to members.',
  off: () => (
    <>
      <b>Your profile is off.</b> Nobody sees this yet. This is how it would look.
    </>
  ),
  /** What is already chosen for when the profile is switched on. */
  whenOn: (binderFor: BinderFor, worthShown: boolean) => `Switched on: whole binder for ${{ nobody: 'nobody', friends: 'friends', everyone: 'all members' }[binderFor]}, worth ${worthShown ? 'shown' : 'hidden'}.`,
  showProfile: 'Show my profile',

  // The way in to the admin's screen
  adminTitle: 'Who can sign in to this site',
  adminWhat: 'Invite, approve and remove people',
  nobodyWaiting: 'Nobody is waiting to join',
  waitingToJoin: (n: number) => `${n} ${n === 1 ? 'person is' : 'people are'} waiting to join`,

  // Who sees what
  whoSeesWhat: 'Who sees what',
  profileOn: 'Signed-in members see your name, picture, favourite card and chosen pages.',
  profileOff: 'Off: nobody else sees anything of your lists.',
  wholeBinder: 'Whole binder',
  whoWholeBinder: 'Who can look through the whole binder',
  binderFor: { nobody: 'Nobody', friends: 'Friends', everyone: 'All members' },
  binderForSays: {
    nobody: 'Nobody can look through it. Members see only the pages you chose.',
    friends: 'Friends see every card and how many. Other members see only the pages you chose.',
    everyone: 'Every signed-in member sees every card and how many.',
  },
  showWorth: 'Show what the binder is worth',
  worthOn: 'Members see the total on your profile.',
  worthOff: 'No total is shown. Whoever sees the whole binder could still add it up.',
  never: (profileOff: boolean) => `Never on your profile: your wish list, notes and target prices. People who share these lists with you see all of it.${profileOff ? ' With your profile off, friends can’t open your binder either.' : ''}`,

  // Sharing these lists
  sharing: 'Sharing these lists',
  sharingMany: 'Everyone here can add, change and remove cards in the same wish list and binder.',
  sharingAlone: 'Invite someone to build these lists with you. They can add, change and remove cards in the same wish list and binder.',
  members: 'Members',
  sharers: 'People who share these lists',
  inviteLink: 'The invite link',
  copy: 'Copy',
  copied: 'Copied',
  copyFromBox: 'Copy it from the box.',
  linkOnce: 'Send it to one person. It works once, for a week, and it is shown only now. Whoever opens it and signs in can join these lists.',
  activeLink: 'Active invite link',
  /** `date` is the day the link stops working, already written out. */
  activeLinkSays: (date: string) => `Unused · Expires ${date}. Whoever opens it can join these lists and change them. It was shown once: to send it again, replace it.`,
  replaceLink: 'Replace link',
  cancelLink: 'Cancel link',
  makeLink: 'Make a single-use invite link',
  leaveConfirm: 'Leave, and start with empty lists',
  stayInLists: 'Stay',
  leaveLists: 'Leave these lists',
  leaveSays: 'The cards stay with the others. You start again with empty lists.',
  leave: 'Leave',

  // Danger zone
  danger: 'Danger zone',
  deleteAccount: 'Delete my account',
  signedInAs: (login: string) => `Signed in as ${login}.`,
  delete: 'Delete',
  deleteAlone: 'This deletes your account and your lists: every card, note and binder page. It can’t be undone.',
  deleteShared: 'This deletes your account. The lists stay with the people you share them with.',
  typeUsername: 'Type your username to confirm',
  /** `keep` makes the link that backs out. */
  typeToConfirm: (login: string, keep: (text: string) => ReactNode) => (
    <>
      Type your username, {login}, to confirm. {keep('Keep my account')}
    </>
  ),

  // The admin's screen
  whoCanSignIn: 'Who can sign in',
  newPeople: 'New people',
  capHit: (cap: number) => `The site reached ${cap} accounts, so approval switched itself back on. New people now wait for you below.`,
  approveFirst: 'Approve new people first',
  approvalSays: (on: boolean, people: number, cap: number) =>
    on
      ? people >= cap
        ? `On, and it stays on: the site has ${people} accounts, its limit.`
        : 'On: someone who signs in waits here until you approve them.'
      : `Off: anyone who signs in with GitHub or Google gets their own lists straight away. ${people} of ${cap} accounts so far; at ${cap} this switches itself back on.`,
  inviteSomeone: 'Invite someone',
  inviteOnly: 'Only people you invite by GitHub username, or approve when they ask, can sign in.',
  whatTheyGet: 'What they get',
  ownLists: 'Their own lists',
  shareMine: 'Share my lists',
  shareMineSays: 'They will see and change your wish list and binder, notes included.',
  githubUsername: 'GitHub username',
  githubToInvite: 'GitHub username to invite',
  invite: 'Invite',
  inviteToMine: 'Invite to my lists',
  askedToJoin: 'Asked to join',
  approvingGives: 'Approving gives them lists of their own.',
  /** `via` is Google or GitHub. */
  asked: (date: string, via: string) => `Asked ${date} · ${via}`,
  approve: 'Approve',
  block: 'Block',
  blockedList: 'Blocked from asking',
  blocked: (via: string) => `Blocked · ${via}`,
  unblock: 'Unblock',
  invitedList: 'Invited, not signed in yet',
  /** `whose` is the name of the lists they were invited to share. */
  invitedToShare: (whose: string) => `Invited to share ${whose}`,
  invitedOwn: 'Invited · lists of their own',
  takeBackInvite: (login: string) => `Take back the invite for ${login}`,
  cancelInvite: 'Cancel invite',
  usersList: 'People who can sign in',
  /** Under a username: their lists' name, how many cards, and the day they were last here. */
  userLine: (collection: string, cards: number, seen: string | null) => `${collection} · ${cards} ${cards === 1 ? 'card' : 'cards'}${seen ? ` · seen ${seen}` : ''}`,
  removeWithLists: 'Remove with their lists',
  removeKeepLists: 'Remove, keep lists',
  keep: 'Keep',
  removeWho: (login: string) => `Remove ${login}`,
  remove: 'Remove',
};

/** An invitation to share lists (Join.tsx). */
export const join = {
  joinWhose: (name: string) => `Join ${name}’s lists?`,
  /** `yours` is how many cards the person already has of their own. */
  says: (yours: number) =>
    `You were invited to share these card lists. You will see and change the same wish list and binder, notes included. There is one set of lists between you.${
      yours > 0 ? ` Your own ${yours} ${yours === 1 ? 'card comes' : 'cards come'} with you; a card they already have stays as it is there, and your binder pages are not carried over.` : ''
    }`,
  leaving: 'You’ll lose access to the lists you share now. The others there keep them.',
  full: 'These lists already have as many people as they hold.',
  joining: 'Joining…',
  leaveAndJoin: 'Leave and join',
  join: 'Join',
  label: 'An invitation to share card lists',
};
