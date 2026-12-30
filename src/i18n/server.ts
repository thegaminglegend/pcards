import { currentLang } from './index.ts';

/**
 * What the server says when it refuses something, in Chinese. The server writes its messages in
 * English only; the page looks each one up here by its exact words and shows the English when it
 * finds nothing, so a new server message is never lost, only untranslated. `server.test.ts` reads
 * the server's code and fails when a message there has no Chinese here.
 */
const said: Record<string, string> = {
  'Not found': '没有找到。',
  'Something went wrong on the server.': '服务器出了点问题。',
  'Sign in first.': '请先登录。',
  'Sign in first, then ask.': '请先登录，再申请加入。',
  'Not from here.': '这个请求不是从本站发出的。',
  'Not on the list': '你还不在名单上。',
  'Only an admin can do that.': '只有管理员可以这样做。',
  // Sign-in and limits
  "That isn't the password.": '密码不对。',
  'There is no password here. Sign in with GitHub.': '这里没有设置密码，请用 GitHub 登录。',
  'Too many sign-in tries. Wait ten minutes.': '登录次数太多了，请十分钟后再试。',
  'Too many wrong tries. Wait fifteen minutes.': '输错次数太多了，请十五分钟后再试。',
  'Too many tries. Wait ten minutes.': '尝试次数太多了，请十分钟后再试。',
  'Too many requests. Wait a minute.': '操作太频繁了，请稍等一分钟。',
  'Too many requests from here. Try again in an hour.': '这里发出的请求太多了，请一小时后再试。',
  'That is a lot at once. Wait a minute and try again.': '一下子操作太多了，请稍等一分钟再试。',
  'That is a lot of requests. Try again in an hour.': '请求太多了，请一小时后再试。',
  'That is a lot of links. Try again in an hour.': '生成的链接太多了，请一小时后再试。',
  'A lot of people are waiting already. Try again another day.': '等候的人已经很多了，改天再来试试吧。',
  'You have a lot of requests waiting already.': '你已经有不少申请还在等待回复。',
  // Cards, sets and lists
  'Which card?': '没有指明是哪张卡。',
  'Which cards?': '没有指明是哪些卡。',
  'Sign in as yourself to share a price check.': '请用自己的账号登录后再分享算价。',
  'You can share with friends and the people on your lists.': '只能分享给好友和共用清单的人。',
  'That is a lot of sharing. Try again in an hour.': '分享太多次了，请一小时后再试。',
  "That isn't a card.": '没有这张卡。',
  "That isn't a set.": '没有这个系列。',
  'No such set.': '没有这个系列。',
  'No picture': '没有图片。',
  'That is as many cards as a collection holds.': '清单里的卡已经到上限了。',
  'Busy reading other price histories. Try again in a moment.': '正在读取其他卡的价格走势，请稍后再试。',
  'Too many pages.': '卡页太多了。',
  "Those aren't binder pages.": '这些不是卡册的卡页。',
  'Pick a card from your binder.': '请从你的卡册里选一张卡。',
  'No pull rates are known for that set.': '这个系列还没有出货率数据。',
  // The photo scanner
  'Send a photo.': '请发送一张照片。',
  "Couldn't read that photo.": '这张照片识别不了。',
  "The slower reader didn't answer. Try again, or search by name.": '仔细识别没有回应。请再试一次，或按名称搜索。',
  'The careful reader has read a lot of photos lately. Try again in a while, or search by name.': '仔细识别最近用得太多了。请过一会儿再试，或按名称搜索。',
  "The careful reader isn't part of your account. Try the photo again closer, or search by name.": '你的账号不能使用仔细识别。请靠近些重拍，或按名称搜索。',
  "The scanner isn't set up on the server yet (npm run build:ocr).": '服务器上还没有装好扫描功能（npm run build:ocr）。',
  // Nicknames
  'Type the nickname.': '请输入别名。',
  "That isn't a Pokémon's English or official Chinese name.": '这不是宝可梦的英文名或官方中文名。',
  'That is a lot of nicknames. Remove one first.': '别名太多了，请先删掉一个。',
  'Only the site owners add nicknames. Suggest one on GitHub.': '只有站长可以添加别名。可以在 GitHub 上提建议。',
  'Only the site owners remove nicknames.': '只有站长可以删除别名。',
  // Profiles, people and friends
  'Give it a name of 2 to 40 characters.': '名称需要 2 到 40 个字符。',
  'On or off.': '只能是开或关。',
  'Nobody, friends or everyone.': '只能选不开放、好友或所有成员。',
  "There's no profile there.": '没有这个主页。',
  'No such person.': '没有这个人。',
  'Switch your own profile on first, so they can see who is asking.': '请先公开你的主页，对方才知道是谁在加好友。',
  // Sharing lists
  'This link has been used or has run out. Ask for a new one.': '这个链接已被使用或已过期，请对方重新发一个。',
  "This link can't be used with that account. Sign in again.": '这个账号不能使用这个链接，请重新登录。',
  'Sign in as yourself first (GitHub or Google), then open the link again.': '请先用你自己的账号（GitHub 或 Google）登录，再打开这个链接。',
  'You already share these lists.': '你已经在共用这份清单了。',
  'You have cards in your own lists. Say whether they come with you.': '你自己的清单里有卡，请选择是否一起带过去。',
  'These lists are yours alone.': '这份清单只有你一个人在用。',
  'This is the shared sign-in. There is nobody to leave as.': '这是共用密码登录，没有个人账号，无法退出共用。',
  'People sign in with GitHub or Google to join, and neither is set up here.': '加入需要用 GitHub 或 Google 登录，而本站两种都还没有设置。',
  'Say that you mean it.': '需要先确认。',
  // Your account
  'This is the shared sign-in. There is no account of your own to delete.': '这是共用密码登录，没有可以删除的个人账号。',
  'Type your GitHub username to confirm.': '请输入你的 GitHub 用户名来确认。',
  // The admin's screen
  "That doesn't look like a GitHub username.": '这看起来不像 GitHub 用户名。',
  "You can't remove yourself.": '不能移除你自己。',
  'That request is no longer waiting.': '这个申请已经处理过了。',
  'Approve, decline or block.': '只能选通过、拒绝或屏蔽。',
  'The site is at its limit of accounts, so new people need approval.': '本站账号数已到上限，新成员需要先通过审核。',
};

/** A reason the card database gave: "503 from api.tcgdex.net", or "no answer". */
const reason = (why: string) => (why === 'no answer' ? '没有回应' : why.replace(/^(\d{3}) from (.+)$/, '$2 返回 $1'));

/** Messages with a name or a number inside. */
const shaped: [RegExp, (...found: string[]) => string][] = [
  [/^Couldn't read that card \((.+)\)\.$/, (why) => `没能读取这张卡（${reason(why)}）。`],
  [/^Couldn't read that set \((.+)\)\.$/, (why) => `没能读取这个系列（${reason(why)}）。`],
  [/^Couldn't open that pack \((.+)\)\.$/, (why) => `没能打开这包卡（${reason(why)}）。`],
  [/^Card search isn't answering \((.+)\)\.$/, (why) => `卡牌搜索没有回应（${reason(why)}）。`],
  [/^The card database isn't answering \((.+)\)\.$/, (why) => `卡牌数据库没有回应（${reason(why)}）。`],
  [/^(?:These|Those) lists already have (\d+) people\.$/, (n) => `这份清单已经有 ${n} 个人了。`],
  [/^(.+) can already sign in\.$/, (login) => `${login} 已经可以登录了。`],
  [/^Something went wrong \((\d+)\)\.$/, (status) => `出了点问题（${status}）。`],
];

/** A server message in Chinese, or as it came when there is no Chinese for it. */
export function inChinese(text: string): string {
  const known = said[text];
  if (known) return known;
  for (const [shape, say] of shaped) {
    const found = shape.exec(text);
    if (found) return say(...found.slice(1));
  }
  return text;
}

/** A server message in the chosen language. */
export const fromServer = (text: string) => (currentLang() === 'zh' ? inChinese(text) : text);
