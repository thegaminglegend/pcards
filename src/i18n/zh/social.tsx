import type { Words } from '../types.ts';

export const people: Words['people'] = {
  nCards: (_n, shown) => `${shown} 张卡`,
  about: (_cards, cardsShown, _sets, setsShown) => `${cardsShown} 张卡 · ${setsShown} 个系列`,
  rowLabel: (name, about, value) => `${name}，${about}${value != null ? `，${value}` : ''}`,

  wholeBinderOf: (name) => `${name} 的整本卡册`,
  aBinder: '卡册',
  wholeBinder: '整本卡册',
  binderEmpty: '这本卡册里还没有卡。',
  searchThisBinder: '搜索这本卡册',

  addFriend: '加好友',
  profileOffToAsk: (name) => (
    <>
      <b>你的主页未公开。</b>好友之间能看到彼此的主页，所以 {name} 需要知道是谁发来的申请。公开后，成员能看到你的名字、头像、最爱的卡和你选的卡页。
    </>
  ),
  switchOnAnd: (accepting) => (accepting ? '公开并接受' : '公开并申请'),
  takeBackRequest: (name) => `撤回发给 ${name} 的好友申请`,
  requestedCancel: '已申请 · 撤回',
  acceptFriend: '接受申请',
  removeFriend: '删除好友',
  keep: '保留',
  friendsWith: (name) => `你和 ${name} 已是好友。要删除吗？`,

  nameLabel: '别人看到的名字',
  changeName: '修改名字',
  figCards: '卡牌',
  figSets: '系列',
  figValue: '总值',
  favourite: '最爱的卡',
  change: '更换',
  chooseFavourite: '选一张最爱的卡',
  chooseFavouriteHint: '从卡册里选一张，大图展示。',
  emptyBinder: '卡册还是空的',
  emptyBinderHint: '最爱的卡和展示的卡页都来自卡册，先把你已有的卡加进来吧。',
  addToBinder: '去添加卡牌',
  pagesYouShow: '你展示的卡页',
  pagesTheyShow: '对方展示的卡页',
  fromBinder: '卡册展示',
  choosePages: '选择卡页',
  choosePagesToShow: '选择要展示的卡页',
  choosePagesHint: '最多三页，按你整理好的样子展示。',
  nothingShown: (name, hasFavourite) => `${name} 还没有选择要展示的${hasFavourite ? '' : '卡牌或'}卡页。`,
  profileOf: (name) => `${name} 的主页`,
  aProfile: '主页',
  profile: '主页',
  openingProfile: '正在打开主页',
  seeWholeBinder: '查看整本卡册',

  yourProfileShown: '我的主页 · 已公开',
  yourProfileNotShown: '我的主页 · 尚未公开',
  view: '查看',
  setUp: '去完善',
  adminRow: '管理员 · 谁能登录',
  waitingApproval: (n) => `${n} 人等待你通过`,
  nobodyWaiting: '没有人在等待加入',
  open: '打开',
  sharingYourLists: '与你共用清单',
  sameLists: '和你共用同一份心愿单和卡册',
  findByName: '按名字找人',
  wantsFriends: '想加你为好友',
  accept: '接受',
  everyoneElse: '其他人',
  everyoneHere: '所有人',
  nobodyByName: '没找到叫这个名字且已公开主页的人。',
  nobodyYet: '还没有其他人公开主页',
  nobodyYetHint: '有人公开后，这里会显示对方最爱的卡和选出的卡页，你也可以加对方为好友。',

  pickPagesLabel: '选择主页上展示的卡页',
  chosen: (n, most) => `已选 ${n}/${most}`,
  saving: '保存中…',
  pagesOnProfile: '主页上的卡页',
  pagesOnProfileHint: '最多选三页，成员会按这个顺序看到。每张卡的数量不会显示，除非对方能查看你的整本卡册。',
  noPages: '你的卡册还没有卡页。先到卡册的“卡页”视图里整理几页。',
  pageN: (n) => `第 ${n} 页`,
  pageLabel: (title, filled, place) => `${title}，${filled} 张卡${place != null ? `，主页上第 ${place} 页` : ''}`,

  pickFavouriteLabel: '选择你最爱的卡',
  searchYourBinder: '搜索你的卡册',
  pickFavouriteHint: '从卡册里选一张，在主页顶部大图展示。点一下想要的那张。',
  readingBinder: '正在读取卡册',
  emptyAddFirst: '卡册还是空的，先添加一张卡吧。',
  noFavourite: '不展示最爱的卡',
};

export const you: Words['you'] = {
  label: '我：主页、卡友和账号',
  signOut: '退出登录',
  signOutAsk: '要退出 P Cards 吗？',
  signOutSays: '你的清单不会变，随时可以再登录。',
  staySignedIn: '不退出',
  openingProfile: '正在打开你的主页',
  visible: '成员可以看到你的主页。',
  off: () => (
    <>
      <b>你的主页未公开。</b>现在还没有人能看到，公开后会是这个样子。
    </>
  ),
  whenOn: (binderFor, worthShown) => `公开后：整本卡册${{ nobody: '不对任何人开放', friends: '对好友开放', everyone: '对所有成员开放' }[binderFor]}，总值${worthShown ? '显示' : '隐藏'}。`,
  showProfile: '公开我的主页',

  adminTitle: '谁能登录本站',
  adminWhat: '邀请、通过和移除成员',
  nobodyWaiting: '没有人在等待加入',
  waitingToJoin: (n) => `${n} 人等待你通过`,

  whoSeesWhat: '谁能看到什么',
  profileOn: '已登录的成员能看到你的名字、头像、最爱的卡和你选的卡页。',
  profileOff: '未公开：其他人看不到你清单里的任何内容。',
  wholeBinder: '整本卡册',
  whoWholeBinder: '谁能翻看整本卡册',
  binderFor: { nobody: '不开放', friends: '好友', everyone: '所有成员' },
  binderForSays: {
    nobody: '没有人能翻看整本卡册。成员只能看到你选的卡页。',
    friends: '好友能看到每一张卡和数量。其他成员只能看到你选的卡页。',
    everyone: '每位已登录的成员都能看到每一张卡和数量。',
  },
  showWorth: '显示卡册总值',
  worthOn: '成员能在你的主页上看到总值。',
  worthOff: '不显示总值。不过能看到整本卡册的人仍可以自己加出来。',
  never: (profileOff) => `永远不会出现在主页上：你的心愿单、备注和目标价。与你共用清单的人能看到全部内容。${profileOff ? '主页未公开时，好友也打不开你的卡册。' : ''}`,

  sharing: '共用清单',
  sharingMany: '这里的每个人都可以在同一份心愿单和卡册里添加、修改和移除卡牌。',
  sharingAlone: '邀请一个人和你一起建这份清单。对方可以在同一份心愿单和卡册里添加、修改和移除卡牌。',
  members: '共用的人',
  sharers: '共用这份清单的人',
  inviteLink: '邀请链接',
  copy: '复制',
  copied: '已复制',
  copyFromBox: '请直接从框里复制。',
  linkOnce: '发给一个人。链接只能用一次，一周内有效，并且只显示这一次。打开链接并登录的人就能加入这份清单。',
  activeLink: '生效中的邀请链接',
  activeLinkSays: (date) => `未使用 · ${date} 到期。打开链接的人可以加入并修改这份清单。链接只显示过一次：想再发一次，就换一个新的。`,
  replaceLink: '更换链接',
  cancelLink: '停用链接',
  makeLink: '生成一次性邀请链接',
  leaveConfirm: '退出共用，从空清单开始',
  stayInLists: '暂不退出',
  leaveLists: '退出共用',
  leaveSays: '卡牌会留给其他人，你将从空清单重新开始。',
  leave: '退出',

  danger: '危险操作',
  deleteAccount: '删除我的账号',
  signedInAs: (login) => `当前登录账号：${login}。`,
  delete: '删除',
  deleteAlone: '这会删除你的账号和清单：所有卡牌、备注和卡页。此操作无法撤销。',
  deleteShared: '这会删除你的账号。清单会留给与你共用的人。',
  typeUsername: '输入用户名以确认',
  typeToConfirm: (login, keep) => (
    <>
      输入你的用户名 {login} 以确认。{keep('保留账号')}
    </>
  ),

  whoCanSignIn: '谁能登录',
  newPeople: '新成员',
  capHit: (cap) => `本站账号已达 ${cap} 个，审核已自动重新开启。新来的人现在会在下方等你通过。`,
  approveFirst: '新成员需先通过审核',
  approvalSays: (on, people, cap) =>
    on
      ? people >= cap
        ? `已开启，且会保持开启：本站已有 ${people} 个账号，达到上限。`
        : '已开启：登录的人要在这里等你通过。'
      : `已关闭：任何用 GitHub 或 Google 登录的人都会立刻得到自己的清单。目前 ${people}/${cap} 个账号；达到 ${cap} 个时会自动重新开启。`,
  inviteSomeone: '邀请他人',
  inviteOnly: '只有你用 GitHub 用户名邀请的人，或申请后经你通过的人，才能登录。',
  whatTheyGet: '对方得到',
  ownLists: '自己的清单',
  shareMine: '共用我的清单',
  shareMineSays: '对方能看到并修改你的心愿单和卡册，包括备注。',
  githubUsername: 'GitHub 用户名',
  githubToInvite: '要邀请的 GitHub 用户名',
  invite: '邀请',
  inviteToMine: '邀请共用',
  askedToJoin: '申请加入',
  approvingGives: '通过后，对方会得到自己的清单。',
  asked: (date, via) => `${date} 申请 · ${via}`,
  approve: '通过',
  block: '屏蔽',
  blockedList: '已屏蔽，不能再申请',
  blocked: (via) => `已屏蔽 · ${via}`,
  unblock: '解除屏蔽',
  invitedList: '已邀请，尚未登录',
  invitedToShare: (whose) => `受邀共用清单“${whose}”`,
  invitedOwn: '已邀请 · 自己的清单',
  takeBackInvite: (login) => `撤回对 ${login} 的邀请`,
  cancelInvite: '撤回邀请',
  usersList: '可以登录的人',
  userLine: (collection, cards, seen) => `${collection} · ${cards} 张卡${seen ? ` · 最近来访 ${seen}` : ''}`,
  removeWithLists: '移除并删除清单',
  removeKeepLists: '仅移除，保留清单',
  keep: '保留',
  removeWho: (login) => `移除 ${login}`,
  remove: '移除',
};

export const join: Words['join'] = {
  joinWhose: (name) => `加入 ${name} 的清单？`,
  says: (yours) =>
    `你受邀共用这份卡牌清单。你们会看到并修改同一份心愿单和卡册，包括备注。加入后你们共用同一份，不再各用各的。${
      yours > 0 ? `你自己的 ${yours} 张卡会一起带过去；对方已有的卡在那边保持原样，你的卡页不会带过去。` : ''
    }`,
  leaving: '你将无法再访问现在共用的清单，其他人仍可继续使用。',
  full: '这份清单的人数已满。',
  joining: '加入中…',
  leaveAndJoin: '退出并加入',
  join: '加入',
  label: '共用卡牌清单的邀请',
};
