// The screens scripts/journeys.mjs does not reach, in Chinese: the binder's summary and Arrange, a pack opened,
// the admin screen, You scrolled, the welcome tour, the waiting page, and switching language in Settings
// without a reload. Same seeded review copy as journeys.mjs.
//
//   node scripts/zh-shots.mjs <site address> <folder> [phone|desktop]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, outRoot, size = 'phone'] = process.argv.slice(2);
const out = join(outRoot, `extra-${size}`);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = size === 'phone';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
let n = 0;
const open = async (cookie, { hash = '', mock = null, lang = 'zh', before = null } = {}) => {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  if (phone) await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  else await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  if (cookie) await page.setCookie({ name: 'wl_session', value: cookie, url: site });
  await page.evaluateOnNewDocument((lang) => { try { localStorage.setItem('lang', lang); } catch {} }, lang);
  if (before) await page.evaluateOnNewDocument(before);
  if (mock) {
    await page.setRequestInterception(true);
    page.on('request', (req) => { const hit = Object.keys(mock).find((k) => req.url().endsWith(k)); if (hit) return void req.respond({ contentType: 'application/json', body: JSON.stringify(mock[hit]) }); void req.continue(); });
  }
  page.on('pageerror', (e) => console.log('  PAGE ERROR', e.message));
  await page.goto(site + '/' + hash, { waitUntil: 'networkidle2' });
  const press = async (...texts) => { const ok = await page.evaluate((texts) => { const all = [...document.querySelectorAll('button, a.btn, summary')].filter((b) => b.getClientRects().length && texts.some((t) => b.textContent.trim().includes(t))); const b = all[all.length - 1]; b?.click(); return !!b; }, texts); if (!ok) console.log('  no button', texts); return ok; };
  const click = (sel, i = 0) => page.evaluate((s, i) => { const all = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length); const e = all[i < 0 ? all.length + i : i]; e?.click(); return !!e; }, sel, i);
  const shot = async (name, settle = 800) => { await wait(settle); await page.screenshot({ path: join(out, `x${String(++n).padStart(2, '0')}-${name}.png`) }); };
  return { page, press, click, shot, close: () => ctx.close() };
};
const step = async (name, run) => { try { await run(); } catch (e) { console.log('STOPPED', name, e.message); } };

await step('binder', async () => {
  const s = await open('tok-moses');
  await wait(800);
  await s.press('卡册'); await wait(900);
  await s.shot('binder-top');
  await s.press('收藏详情'); await s.shot('binder-details-open');
  await s.press('列表'); await s.shot('binder-list');
  await s.press('卡页'); await wait(1000);
  await s.press('整理'); await s.shot('arrange', 1200);
  await s.page.evaluate(() => scrollTo(0, 99999)); await s.shot('arrange-tray');
  await s.close();
});
await step('wish', async () => {
  const s = await open('tok-moses');
  await wait(800);
  await s.press('心愿单'); await wait(600);
  await s.press('列表'); await s.shot('wish-list-rows');
  await s.click('.pick'); await s.shot('sort-menu', 500);
  await s.close();
});
await step('packs', async () => {
  const s = await open('tok-moses');
  await wait(600);
  await s.press('开包'); await wait(1500);
  await s.click('button.set', 1); await s.shot('pack-ready', 2500);
  if (!(await s.press('直接开包'))) { await s.page.focus('.lp, .sheet [role="button"][tabindex]'); await s.page.keyboard.press('Enter'); }
  await s.shot('pack-opened', 3000);
  await s.press('轻点全部翻开'); await s.shot('pack-turned', 2500);
  await s.page.evaluate(() => (document.scrollingElement.scrollTop = 99999, document.querySelectorAll('.sheet-body').forEach((b) => b.scrollTo(0, 99999)))); await s.shot('pack-bottom');
  await s.press('出货率'); await s.shot('pull-rates', 800);
  await s.page.evaluate(() => (document.scrollingElement.scrollTop = 99999, document.querySelectorAll('.sheet-body').forEach((b) => b.scrollTo(0, 99999)))); await s.shot('pull-rates-bottom');
  await s.close();
});
await step('admin', async () => {
  const s = await open('tok-moses');
  await wait(600);
  await s.press('卡友'); await wait(1200);
  await s.press('管理员'); await s.shot('admin', 1200);
  await s.page.evaluate(() => document.querySelectorAll('.sheet-body').forEach((b) => b.scrollTo(0, 99999))); await s.shot('admin-bottom');
  await s.close();
});
await step('you', async () => {
  const s = await open('tok-moses');
  await wait(600);
  await s.click('.you-btn'); await wait(1500);
  for (const y of [700, 1300, 99999]) { await s.page.evaluate((y) => document.querySelectorAll('.sheet-body').forEach((b) => b.scrollTo(0, y)), y); await s.shot(`you-${y}`); }
  await s.press('退出登录'); await s.shot('sign-out-asks', 400);
  await s.close();
});
await step('pickers', async () => {
  const s = await open('tok-moses');
  await wait(600);
  await s.click('.you-btn'); await wait(1500);
  const exact = (text) => s.page.evaluate((text) => { const b = [...document.querySelectorAll('button')].find((b) => b.getClientRects().length && b.textContent.trim() === text); b?.click(); return !!b; }, text);
  await exact('更换'); await s.shot('favourite-picker', 1200);
  await s.page.goBack(); await wait(600);
  await exact('选择卡页'); await s.shot('page-picker', 1200);
  await s.page.goBack(); await wait(600);
  await s.click('.you-settings'); await s.shot('settings', 600);
  await s.page.evaluate(() => document.querySelector('.dialog').scrollTo(0, 99999)); await s.shot('settings-bottom');
  await s.click('.dialog summary', -1);
  await s.page.evaluate(() => document.querySelector('.dialog').scrollTo(0, 99999)); await s.shot('settings-about-open');
  await s.close();
});
await step('tour', async () => {
  const s = await open('tok-newcomer', { before: () => { try { localStorage.removeItem('tourSeen'); } catch {} } });
  await wait(1800);
  for (let i = 0; i < 6; i++) { await s.shot(`tour-${i}`, 700); if (!(await s.press('开始', '下一步', '完成'))) break; }
  await s.close();
});
await step('waiting', async () => {
  const asking = { locked: true, hasPassword: false, github: true, google: true, me: null, careful: false, asking: { name: 'tomo', avatar: null, provider: 'github', status: 'pending' } };
  let s = await open('', { mock: { '/api/session': asking } });
  await s.shot('waiting-page');
  await s.close();
  s = await open('', { mock: { '/api/session': { ...asking, asking: { ...asking.asking, status: 'declined' } } } });
  await s.shot('declined');
  await s.close();
  s = await open('', { hash: '?signin=failed' });
  await s.shot('signin-failed');
  await s.page.evaluate(() => scrollTo(0, 99999)); await s.shot('landing-bottom');
  await s.close();
});
await step('switch', async () => {
  const s = await open('tok-moses', { lang: 'en' });
  await wait(800);
  if (phone) { await s.click('.you-btn'); await wait(1200); await s.click('.you-settings'); } else await s.click('.top-actions .btn--icon', -1);
  await s.shot('settings-english', 600);
  const t0 = Date.now();
  await s.press('中文');
  const after = await s.page.evaluate(() => ({ lang: document.documentElement.lang, title: document.querySelector('.dialog h2')?.textContent, tabs: [...document.querySelectorAll('.tabs button')].map((b) => b.textContent.trim()), reloaded: performance.navigation.type }));
  console.log('switch', JSON.stringify(after), Date.now() - t0, 'ms');
  await s.shot('settings-switched-to-chinese', 300);
  await s.press('English');
  console.log('back', await s.page.evaluate(() => document.documentElement.lang + ' ' + document.querySelector('.dialog h2')?.textContent));
  await s.close();
});
// A server message in Chinese: the wrong household password.
await step('server-message', async () => {
  const s = await open('', { hash: '#family', mock: { '/api/session': { locked: true, hasPassword: true, github: true, google: false, me: null, careful: false, asking: null } } });
  await s.page.type('input[type="password"]', 'not-the-password');
  await s.press('进入'); await s.shot('wrong-password', 900);
  await s.close();
});
await browser.close();
