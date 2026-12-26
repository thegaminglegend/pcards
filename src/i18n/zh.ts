/**
 * 简体中文。Everything the app says, in Simplified Chinese, written the way a Chinese app would say
 * it (short and natural, not word for word). Each screen's words are a file in `zh/`, with the
 * same names as `en/`.
 *
 * GLOSSARY: one English term, one Chinese term, on every screen. Check here before translating,
 * and add a term here before using a new one.
 *
 *   wish list            心愿单
 *   artist (of a card)   画师
 *   binder               卡册
 *   lists (the two)      清单            "these lists" 这份清单
 *   card                 卡牌 in titles and buttons; 卡 in sentences and counts (3 张卡)
 *   set / expansion      系列
 *   rarity               稀有度          the rarity's own name stays English, as printed
 *   printing / variant   版本
 *   price                价格            market price 市场价; worth / value 总值 or 价值
 *   price history        价格走势
 *   target price         目标价
 *   near low             接近最低
 *   dropping / rising    下跌 / 上涨      flat 持平
 *   priority (want)      想要程度
 *   note                 备注
 *   quantity             数量
 *   Packs (the tab)      开包            a pack 卡包; a booster box 整盒; simulated 模拟
 *   pull rates / odds    出货率
 *   hit (a good pull)    好卡
 *   pulled (from a pack) 开出            in full: 开包获得
 *   bought               购入
 *   scan / live scan     扫描 / 实时扫描   take a picture 拍照
 *   condition (check)    品相（检查）
 *   centring             居中度
 *   edge / corner wear   边缘 / 卡角磨损   whitening 白边
 *   front / back         正面 / 背面
 *   price check          算价            (adding a few cards up to bargain)
 *   binder page          卡页            pocket 卡位; Arrange 整理
 *   People (the tab)     卡友
 *   member               成员            (anyone signed in here)
 *   friend               好友
 *   profile              主页            个人主页 where it is first met (tour, privacy text); on / off 公开 / 未公开
 *   show (cards, pages)  展示            show (the value) 显示
 *   You                  我
 *   favourite card       最爱的卡
 *   sharing these lists  共用清单        (building one set of lists together); leave them 退出共用; the people 共用的人
 *   friend request       好友申请        take back 撤回 (a request, an invite)
 *   add to (a list)      加入            take off a list 移出 + its name; remove 移除; delete (a page, a friend, the account) 删除
 *   tap                  轻点            in hints; plain 点 inside a sentence
 *   read a photo         识别            quick / careful reader 快速识别 / 仔细识别
 *   card number          编号
 *   sleeve / top-loader  卡套 / 卡夹
 *   invite / invite link 邀请 / 邀请链接
 *   sign in / sign out   登录 / 退出登录
 *   account              账号
 *   admin                管理员          approve 通过; decline 拒绝; block 屏蔽
 *   waiting list         等候名单
 *   nickname (Pokémon's) 别名
 *   Settings             设置            Appearance 外观; Language 语言
 *   welcome tour         新手引导
 *   backup               备份
 *   Danger zone          危险操作
 *
 * Kept in English on purpose: card, set and Pokémon names, rarities as printed, TCGplayer, GitHub,
 * Google, Safari, P Cards, and prices in US dollars ($).
 * Style: 你, never 您. Full-width punctuation（，。：？！）, a space between Chinese and Latin
 * letters or numbers (3 张卡, 在 GitHub 上), no space beside full-width punctuation. No 请 on
 * buttons. Buttons are two to four characters where they can be. Two exceptions to the spacing
 * rule, on purpose: dates (12月25日) and the narrow range chips (7天, 3个月).
 */
import type { Words } from './types.ts';
import { app, charts, common, format, gallery, settings } from './zh/shell.tsx';
import { detail, find, tally } from './zh/find.tsx';
import { packs, pages, scan } from './zh/camera.tsx';
import { join, people, you } from './zh/social.tsx';
import { about, door, tour } from './zh/welcome.tsx';

export const zh: Words = { common, app, gallery, settings, format, charts, find, tally, detail, scan, packs, pages, people, you, join, door, about, tour };
