import type { Words } from '../types.ts';

export const door: Words['door'] = {
  opening: '正在打开',
  tagline: '免费管理你的宝可梦卡牌心愿单和卡册，还能看今日价格。',
  signIn: '登录',
  almostThere: '就快好了',
  invited: (b) => <>{b('有人邀请你共用卡牌清单。')}登录后就能看到是谁，并选择是否加入。不用再次打开链接。</>,
  notOnList: (b) => <>{b('你还不在名单上。')}本站为邀请制。再登录一次，就可以申请加入。</>,
  notOnListYet: (b, name) => <>{b(`${name}，你还不在名单上。`)}本站为邀请制。你可以申请加入，通过后就能进来。</>,
  noteLabel: '留言（选填）',
  notePlaceholder: '你是谁，或者是谁介绍你来的',
  sending: '发送中…',
  askToJoin: '申请加入',
  onWaitingList: (name) => `${name}，你已在等候名单上`,
  waitText: '你已经登录成功。新成员由站长手动通过，一般在一两天内。不用再做什么，过些时候回来就能进了。',
  checking: '检查中…',
  checkAgain: '再查一次',
  hurry: (link) => <>着急的话，可以{link('在 GitHub 上问一下')}，并说明你用的是哪个账号。</>,
  otherAccount: '换个账号',
  approved: (b) => <>{b('申请已通过。')}再登录一次，就能打开你的清单。</>,
  declined: (b) => <>{b('很遗憾。')}你的加入申请没有通过。</>,
  failed: '登录没有完成，再试一次。',
  githubAgain: '重新用 GitHub 登录',
  github: '用 GitHub 登录',
  google: '用 Google 登录',
  orPassword: '或输入密码',
  password: '密码',
  open: '进入',
  aboutLink: '关于与隐私',
  whatItDoes: 'P Cards 能做什么',
  demoHint: '拿起来转一转，每张卡都能这样看。',
  pointFind: (b) => <>{b('找到任何一张卡')}，按名称、别名或系列搜索，中英文都行。</>,
  pointPrices: (b) => <>{b('价格和价格走势')}来自 TCGplayer，当面议价时还能快速算价。</>,
  pointScan: (b) => <>{b('用相机扫描')}：直接在手机上认出是哪张卡，还能检查居中度。</>,
  pointPages: (b) => <>{b('按卡页排好的卡册')}，和摆在架子上的一样，方便给朋友看。</>,
  by: (link) => <>免费的爱好者作品，由 {link('Moses')} 和他的妻子制作，他们也收藏卡牌。</>,
};

const UNOFFICIAL = '本站是非官方的爱好者项目，与 Nintendo、The Pokémon Company、Creatures、Game Freak 和 TCGplayer 均无关联，也未获其认可。';

export const about: Words['about'] = {
  unofficial: UNOFFICIAL,
  title: '关于',
  dialogLabel: '关于本站',
  intro: `一个免费的爱好者网站，用来记录宝可梦卡牌的心愿单和卡册。${UNOFFICIAL}`,
  introDoor: `一个免费的爱好者网站，用来记录宝可梦卡牌的心愿单和卡册。本站为邀请制：用 GitHub 登录即可；如果还没有人邀请你，登录就等于申请加入。${UNOFFICIAL}`,
  smallPrint: '价格、隐私和细则',
  pricesTitle: '价格与卡牌资料',
  prices: '卡牌资料和图片来自 TCGdex 和 Pokémon TCG API。价格来自 TCGplayer，经由 TCGdex 和 tcgcsv 获取。价格只是估算，往往是一天前的数据，不构成买卖要约。',
  packsTitle: '开包',
  packs: '纯属娱乐。不涉及任何真实金钱的投入或回报，开出的卡不能出售，也不能兑现；出货率来自收藏者的统计，并非官方数据。这不是赌博。',
  keptTitle: '保存哪些信息',
  kept: '你的 GitHub 或 Google 账号 ID、名字和头像（绝不保存邮箱）；你的清单、备注、卡页、主页设置和好友；你是否看过新手引导；你分享的算价（对方收下前，最多 30 天）；以及一个登录 cookie。没有邀请就登录，等于申请加入：你的名字、头像和留言会保留到有答复为止；如果被拒绝，之后再保留 30 天。没有广告，没有跟踪，任何信息都不会出售或分享给他人。卡牌图片直接从 TCGdex 和 TCGplayer 加载，你的头像从 GitHub 或 Google 加载。',
  othersTitle: '别人能看到什么',
  others: '除非你在“我”里公开个人主页，否则其他成员什么也看不到。公开后，在这里登录的人能看到你的名字、头像、最爱的卡、你选择展示的卡页，以及你有多少张卡、多少个系列；总值只有在你同意时才会显示。整本卡册可以不对任何人开放，也可以只对好友或对所有成员开放，由你选择。心愿单、备注和目标价永远不会出现在你的主页上。与你共用清单的人能看到清单里的全部内容，也可以修改。',
  leavingTitle: '备份与删除账号',
  leaving: (onGithub) =>
    `想留一份清单副本，可在“设置”里点“下载备份”。要删除账号和清单，打开“我”（点你的头像），在最下方的“危险操作”里点“删除我的账号”${onGithub ? '，也可以在 GitHub 上提交 issue 申请删除' : ''}。你与别人共用的清单不会被删除，会留给对方。`,
  ageTitle: '年龄',
  age: (min) => `不面向 ${min} 岁以下的儿童。`,
  namesTitle: '名称与图片',
  names: '宝可梦和卡牌的名称、图片及标志归各自的所有者所有。本站免费，不出售任何东西。',
  alive: 'P Cards 完全免费，没有广告，也没有任何付费功能。如果你愿意帮忙让网站继续运行、持续更新，可以请我喝杯咖啡，完全自愿。',
  support: '请我喝杯咖啡',
  supportTitle: '支持 P Cards',
  viewOnGithub: '在 GitHub 上查看',
};

export const tour: Words['tour'] = {
  label: (n, total) => `新手引导，第 ${n} 步，共 ${total} 步`,
  steps: {
    welcome: { title: '欢迎来到 P Cards', says: '带你快速看看各项功能在哪。只要几秒钟，也可以跳过。' },
    lists: { title: '你的清单', says: '“心愿单”放你想要的卡；“卡册”放你已有的卡，还能看到它们的价值。“开包”可以模拟开卡包，纯属娱乐；“卡友”里能看到其他收藏者。' },
    search: { title: '搜索卡牌', says: '按名称查找任何卡牌，或者按系列浏览，点一下就能加入心愿单或卡册。' },
    scan: { title: '扫描', says: '把相机对准卡牌，手机上就能认出是哪张卡。在同一个界面还能检查卡牌的居中度。' },
    you: { title: '我', says: '点你的头像会打开一个小菜单：主页（管理别人能看到什么、与人共用清单）、设置和退出登录。' },
    install: { title: '装到手机上', says: 'P Cards 可以像应用一样安装：从主屏幕全屏打开。' },
  },
  installApp: '安装应用',
  apple: (b) => (
    <>
      在 Safari 中点{b('分享')}，再点{b('添加到主屏幕')}。
    </>
  ),
  menu: (b) => (
    <>
      在浏览器菜单中选择{b('安装应用')}或{b('添加到主屏幕')}。
    </>
  ),
  findAgain: '以后想再看，从这里进入“设置”就能找到。',
  skip: '跳过',
  showMe: '开始',
  next: '下一步',
};
