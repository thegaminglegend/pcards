// The price check's "Add to binder", the wanted stars and the pulled mark, against a seeded review copy
// (scripts/social-seed.mjs). It really moves cards: use a scratch copy.
//   node scripts/pile-walk.mjs <site address> <folder for the pictures>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (path, method = 'GET', body) => (await fetch(site + '/api' + path, { method, headers: { cookie: 'wl_session=tok-moses', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) })).json();
let bad = 0;
const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`));
const mine = await api('/cards');
const wish = mine.filter((c) => c.list === 'wish');
const owned = mine.filter((c) => c.list === 'binder');
await api(`/cards/${wish[0].id}`, 'PATCH', { want: 3 });
await api(`/cards/${wish[1].id}`, 'PATCH', { want: 2, gotBy: 'pulled' });
await api(`/cards/${wish[2].id}`, 'PATCH', { want: 1 });
await api(`/cards/${owned[0].id}`, 'PATCH', { gotBy: 'pulled', qty: 2 });
const fresh = (await api('/search?q=snorlax&fancy=1')).filter((h) => !h.list).slice(0, 2);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => check('page error: ' + e.message, false));
await page.setCookie({ name: 'wl_session', value: 'tok-moses', url: site });
const go = async (pile = []) => {
  await page.goto(site, { waitUntil: 'networkidle2' });
  await page.evaluate((pile) => (localStorage.setItem('tourSeen', '1'), localStorage.setItem('pinchSeen', '1'), localStorage.setItem('tab', 'wish'), localStorage.setItem('tally', JSON.stringify(pile))), pile);
  await page.reload({ waitUntil: 'networkidle2' });
  await wait(700);
};
const press = async (text) => (await page.evaluate((text) => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length && b.textContent.trim().startsWith(text)).at(-1)?.click(), text), await wait(900));
const shot = (name) => page.screenshot({ path: join(out, name + '.png') });
const text = (css) => page.evaluate((css) => document.querySelector(css)?.textContent ?? '', css);

await go();
const tiles = await page.evaluate(() => [...document.querySelectorAll('main .tile')].map((t) => ({ name: t.getAttribute('aria-label'), star: t.querySelector('.star')?.className ?? '' })));
const starOf = (c) => tiles.find((x) => x.name.startsWith(`${c.name}, ${c.setName}`))?.star.trim();
check('wish list: three hearts gold, two silver, one none', starOf(wish[0]) === 'star' && starOf(wish[1]) === 'star star--silver' && starOf(wish[2]) === '');
await shot('1-wish');
await press('Binder');
check('binder: no stars on the cards', (await page.evaluate(() => document.querySelectorAll('main .star').length)) === 0);
await shot('2-binder');
await press('Pages');
check('binder pages: no stars', (await page.evaluate(() => document.querySelectorAll('main .pocket-star, main .star').length)) === 0);
await press('Cards');
await page.evaluate((c) => [...document.querySelectorAll('main .tile')].find((t) => t.getAttribute('aria-label').startsWith(`${c.name}, ${c.setName}`)).click(), owned[0]);
await wait(1500);
check('a pulled card says so in sight as it opens', await page.evaluate(() => { const r = document.querySelector('.stage-pulled')?.getBoundingClientRect(); return !!r && r.top > 0 && r.bottom < 200; }));
await shot('3-pulled');

// Three from the wish list, two on no list, one owned already.
const pile = [...wish.slice(0, 3), ...fresh, owned[0]].map(({ id, name, number, setName, image }) => ({ id, name, number, setName, image }));
await go(pile);
await page.click('.tally-bar');
await wait(1500);
check(`the button counts only what it will add: "${(await text('.tally-add .btn')).trim()}"`, (await text('.tally-add .btn')).includes(`${pile.length - 1} cards`));
await shot('4-pile');
// One is refused the first time: it stays to be tried again.
await page.setRequestInterception(true);
let refuse = true;
page.on('request', (r) => (refuse && r.method() === 'PATCH' && r.url().includes(wish[2].id) ? r.respond({ status: 502, contentType: 'application/json', body: '{"error":"Try later"}' }) : r.continue()));
const began = new Date().toISOString();
await press('Add 5');
await page.waitForFunction(() => !!document.querySelector('.tally-add .note--bad'), { timeout: 15000 });
check('one refused: it alone stays, beside the reason', (await page.evaluate(() => JSON.parse(localStorage.tally).length)) === 2 && (await text('.tally-add .note--bad')).includes('1 card'));
await shot('5-one-refused');
refuse = false;
await press('Add 1');
await page.waitForFunction(() => !!document.querySelector('.tally-done'), { timeout: 15000 });
check(`done: "${(await text('.tally-done')).trim()}", and the pile is empty`, (await page.evaluate(() => localStorage.tally)) === '[]');
await shot('6-done');
const now = new Map((await api('/cards')).map((c) => [c.id, c]));
check('all are in the binder, newly added, as bought', [...wish.slice(0, 3), ...fresh].every((c) => { const n = now.get(c.id); return n?.list === 'binder' && n.gotBy !== 'pulled' && n.addedAt >= began; }));
const o = now.get(owned[0].id);
check('the one already owned is untouched', o.qty === 2 && o.gotBy === 'pulled' && o.addedAt === owned[0].addedAt);
await page.goBack();
await wait(900);
check('the list behind has let them go', (await page.evaluate(() => [...document.querySelectorAll('.top .tabs button')][0].textContent)).includes(String(wish.length - 3)));
for (const c of fresh) await api(`/cards/${c.id}`, 'DELETE');
await browser.close();
process.exit(bad ? 1 : 0);
