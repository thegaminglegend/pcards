// An invite link to share lists, opened every way people open one. Signing in is played by handing the
// browser a seeded session, since GitHub and Google can't be reached from a test.
//
//   node scripts/invite-walk.mjs <site address> <folder for the pictures>
//
// Needs a review copy seeded with scripts/social-seed.mjs. It really joins at the end: use a scratch copy.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (method, path) => (await fetch(site + '/api' + path, { method, headers: { cookie: 'wl_session=tok-kai' } })).json();
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const { token } = await api('POST', '/household/link');
const link = `${site}/#join=${token}`;
const visitor = async () => {
  const ctx = await browser.createBrowserContext();
  return {
    tab: async (url) => {
      const page = await ctx.newPage();
      await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      page.on('pageerror', (e) => check('page error: ' + e.message, false));
      await page.goto(url, { waitUntil: 'networkidle2' });
      await wait(900);
      return page;
    },
    signIn: (page) => page.setCookie({ name: 'wl_session', value: 'tok-newcomer', url: site }),
    close: () => ctx.close(),
  };
};
// The invite is on screen, on top, and can be pressed.
const offered = (page) => page.evaluate(() => {
  const b = document.querySelector('.join .btn--primary');
  if (!b) return false;
  const r = b.getBoundingClientRect();
  return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
});
const has = (page, css) => page.evaluate((css) => !!document.querySelector(css), css);
const press = async (page, text) => {
  await page.evaluate((text) => [...document.querySelectorAll('.join button')].find((b) => b.textContent.trim() === text)?.click(), text);
  await wait(1800);
};

let v = await visitor();
let p = await v.tab(link);
check('signed out: the page says you were invited', (await p.evaluate(() => document.querySelector('.door-said')?.textContent ?? '')).includes('invited'));
check('signed out: the address still carries the link ("Open in Safari")', p.url() === link);
await p.screenshot({ path: join(out, '1-signed-out.png') });
await v.signIn(p);
const other = await v.tab(site + '/');
await wait(1000);
check('signing in ended in another tab: the invite is there, nothing on top', await offered(other));
check('the welcome tour waits', !(await has(other, '.tour')));
await other.screenshot({ path: join(out, '2-asked.png') });
await p.goto(site + '/', { waitUntil: 'networkidle2' });
await wait(1500);
check('signing in ended in the same tab: the invite is there', await offered(p));
await press(p, 'Not now');
check('Not now: the invite goes and the tour starts', !(await has(p, '.join')) && (await has(p, '.tour')));
await p.reload({ waitUntil: 'networkidle2' });
await wait(900);
check('Not now: it does not come back', !(await has(p, '.join')));
await v.close();

v = await visitor();
p = await v.tab(site + '/');
await v.signIn(p);
await p.goto(site + '/', { waitUntil: 'networkidle2' });
await p.evaluate((h) => { location.hash = h; }, `join=${token}`);
await wait(2500);
check('link pasted into a tab that already has the site: the invite is there', await offered(p));
check('signed in: the link is out of the address', !p.url().includes(token));
await press(p, 'Join');
const people = (await api('GET', '/household')).members.map((m) => m.name);
check(`Join: they are in (${people.join(', ')})`, people.includes('newcomer'));
check('Join: no invite or tour left over', !(await has(p, '.join')) && !(await has(p, '.tour')));
await p.screenshot({ path: join(out, '3-joined.png') });
await p.evaluate((h) => { location.hash = h; }, `join=${token}`);
await wait(2500);
check('the used link again: says so', (await p.evaluate(() => document.querySelector('.join')?.textContent ?? '')).includes('has been used'));
await v.close();
await browser.close();
process.exit(bad ? 1 : 0);
