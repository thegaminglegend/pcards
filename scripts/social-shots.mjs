// Screenshots of People, profiles, the profile settings and the invite link, at desktop and phone
// size in light and dark, for design reviews.
//
//   node scripts/social-shots.mjs <site address> <folder for the pictures> [desktop-light|phone-dark|…]
//
// Needs a review copy seeded with scripts/social-seed.mjs and running with sign-in switched on.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const api = async (cookie, method, path, body) => (await fetch(site + '/api' + path, { method, headers: { cookie: `wl_session=${cookie}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();
for (const [size, width, height, scale] of [['desktop', 1440, 900, 1], ['phone', 390, 844, 2]]) {
  for (const theme of ['light', 'dark']) {
    if (only && only !== `${size}-${theme}`) continue;
    const open = async (cookie, hash = '') => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: scale, isMobile: size === 'phone', hasTouch: size === 'phone' });
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
      if (cookie) await page.setCookie({ name: 'wl_session', value: cookie, url: site });
      page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
      await page.goto(site + '/' + hash, { waitUntil: 'networkidle2' });
      const press = (...texts) => page.evaluate((texts) => { const all = [...document.querySelectorAll('button, a.btn')].filter((b) => b.getClientRects().length && texts.some((t) => b.textContent.trim().startsWith(t))); const b = all[all.length - 1]; b?.click(); return !!b; }, texts);
      const shot = async (name) => { await wait(900); await page.screenshot({ path: join(out, `${size}-${theme}-${name}.png`) }); };
      return { page, press, shot, back: async () => { await page.goBack(); await wait(500); }, close: () => ctx.close() };
    };
    // The household.
    let s = await open('tok-moses');
    await s.shot('00-main-top-bar');
    await s.press('Binder'); await wait(600);
    await s.press('Pages'); await wait(1200);
    await s.shot('01-pages-on-profile-mark');
    await s.press('Choose pages'); await wait(900);
    await s.shot('01b-page-picker');
    await s.back();
    await s.press('People'); await wait(1200);
    await s.shot('02-people');
    const person = async (name, file, more) => {
      await s.page.evaluate((name) => [...document.querySelectorAll('.person, .people-ask-who')].find((b) => b.textContent.includes(name))?.click(), name);
      await wait(1800);
      await s.shot(file);
      if (more) await more();
      await s.back();
    };
    await person('Kai', '03-profile-friend', async () => {
      await s.page.evaluate(() => document.querySelector('.sheet-body.profile').scrollTo(0, 99999));
      await s.shot('04-profile-friend-pages');
      await s.press('See the whole binder'); await wait(1500);
      await s.shot('05-whole-binder');
      await s.back();
    });
    await person('Rin', '06-profile-stranger');
    await person('Newcomer', '09-profile-empty');
    // You: your own profile as others see it, the rows under it, and each row's screen.
    await s.page.evaluate(() => document.querySelector('.you-btn')?.click()); await wait(1800);
    await s.shot('10-you-profile');
    const down = (to) => s.page.evaluate((to) => document.querySelector('.sheet-body.you-profile').scrollTo(0, to), to);
    await down(size === 'phone' ? 620 : 520);
    await s.shot('11-you-pages');
    await down(99999);
    await s.shot('11b-you-rows');
    // A link waiting to be used, so the sharing screen shows that state.
    await api('tok-moses', 'POST', '/household/link');
    for (const [row, file] of [['Who sees what', '12-who-sees-what'], ['Sharing these lists', '12a-sharing'], ['Account', '12b-account'], ['Who can sign in', '12d-admin']]) {
      await s.page.evaluate((row) => [...document.querySelectorAll('.you-menu .you-who')].find((b) => b.textContent.includes(row))?.click(), row);
      await wait(900);
      await s.shot(file);
      await s.back();
    }
    await api('tok-moses', 'DELETE', '/household/link');
    await s.press('Settings'); await wait(700);
    await s.shot('12c-settings');
    await s.back();
    await down(0);
    await s.press('Change'); await wait(1200);
    await s.shot('13-favourite-picker');
    await s.back();
    await s.press('Choose pages'); await wait(1200);
    await s.shot('13b-page-picker-from-you');
    await s.back();
    await s.close();
    // Your own profile with nothing in it yet, and with the profile switched off.
    for (const [who, file] of [['tok-newcomer', '14-you-empty'], ['tok-hidden', '14b-you-off']]) {
      s = await open(who);
      await s.page.evaluate(() => document.querySelector('.you-btn')?.click()); await wait(1800);
      await s.shot(file);
      await s.close();
    }
    // An invite link, opened by someone already here with cards of their own, and by someone signed out.
    const { token } = await api('tok-kai', 'POST', '/household/link');
    s = await open('tok-rin', `#join=${token}`);
    await s.shot('15-invite-signed-in');
    await s.close();
    s = await open('', `#join=${token}`);
    await s.shot('16-invite-at-the-door');
    await s.close();
    await api('tok-kai', 'DELETE', '/household/link');
  }
}
await browser.close();
