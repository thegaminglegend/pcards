// Walks the main screens at many screen sizes and reports anything wider than the screen,
// anything that hides the bottom button, and any error the page logs.
//
//   node scripts/sizes.mjs <site address> [session cookie]
//
// With a session cookie's value (a review copy that has sign-in switched on and made-up accounts)
// it signs in as that person, and also walks People, a profile and the whole binder.
//
// Point it at a review copy (CLAUDE.md says how to run one). It drives the Chrome on this Mac,
// so it says nothing about Safari or Firefox.
import puppeteer from 'puppeteer-core';

const [site = 'http://localhost:15291', cookie = ''] = process.argv.slice(2);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = [
  ['small phone', 320, 568, true],
  ['Android', 360, 740, true],
  ['iPhone', 390, 844, true],
  ['big phone', 430, 932, true],
  ['phone sideways', 844, 390, true],
  ['iPad', 768, 1024, true],
  ['iPad sideways', 1024, 768, true],
  ['laptop', 1280, 720, false],
  ['desktop', 1920, 1080, false],
];

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
let bad = 0;
for (const [name, width, height, touch] of SIZES) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: touch, hasTouch: touch });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const press = (...texts) =>
    page.evaluate((texts) => {
      const b = [...document.querySelectorAll('button, a.btn, summary')].find((b) => b.getClientRects().length && texts.some((t) => b.textContent.trim().startsWith(t)));
      b?.click();
      return !!b;
    }, texts);
  const check = async (screen) => {
    await wait(900);
    const found = await page.evaluate(() => {
      const out = [];
      const wide = document.documentElement.scrollWidth - innerWidth;
      if (wide > 1) out.push(`page is ${wide}px wider than the screen`);
      // Things that poke out sideways without being inside something meant to scroll sideways.
      const scrolls = (e) => {
        for (let p = e.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX;
          if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
        }
        return false;
      };
      const poke = [...document.querySelectorAll('body *')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.right > innerWidth + 1 || r.left < -1) && !scrolls(e);
      });
      if (poke.length) out.push(`sticks out: ${[...new Set(poke.map((e) => `.${String(e.className).split(' ')[0]}`))].slice(0, 5).join(' ')}`);
      // Buttons too small for a finger.
      if (matchMedia('(pointer: coarse)').matches) {
        const small = [...document.querySelectorAll('button, a.btn')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && (r.height < 30 || r.width < 30);
        });
        if (small.length) out.push(`small targets: ${[...new Set(small.map((e) => `.${String(e.className).split(' ')[0]}(${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)})`))].slice(0, 6).join(' ')}`);
      }
      const dock = document.querySelector('.dock-bar');
      if (dock?.getClientRects().length) {
        const r = dock.getBoundingClientRect();
        if (r.bottom > innerHeight - 20) out.push(`dock only ${Math.round(innerHeight - r.bottom)}px from the bottom`);
      }
      return out;
    });
    for (const f of found) (bad++, console.log(`${name} ${width}x${height} · ${screen}: ${f}`));
  };
  const back = async () => (await page.goBack(), await wait(500));

  if (cookie) await page.setCookie({ name: 'wl_session', value: cookie, url: site });
  await page.goto(site, { waitUntil: 'networkidle2' });
  await press('Wish list');
  await press('Cards');
  await check('wish list, cards');
  await press('List');
  await check('wish list, list');
  // An account with an empty wish list has no card to open (and going back would leave the site).
  if (await page.evaluate(() => (document.querySelector('button.row')?.click(), !!document.querySelector('button.row')))) {
    await wait(2000);
    await check('a card');
    await back();
  }
  await press('Binder');
  await press('Cards');
  await check('binder, cards');
  await page.evaluate(() => document.querySelector('.overview-more')?.click());
  await check('binder, summary open');
  await press('Pages');
  await wait(1000);
  await check('binder pages');
  await press('Arrange');
  await check('binder pages, arranging');
  await press('Done arranging');
  if (await press('Choose pages')) {
    await wait(800);
    await check('binder pages, choosing the profile\'s pages');
    await back();
  }
  // People: one of the main screens. Each kind of profile, and a whole binder where it is open to this person.
  if (await press('People')) {
    await wait(1000);
    await check('people');
    const rows = await page.evaluate(() => document.querySelectorAll('main.people .person').length);
    for (let i = 0; i < Math.min(rows, 4); i++) {
      await page.evaluate((i) => document.querySelectorAll('main.people .person')[i]?.click(), i);
      await wait(1200);
      await check(`profile ${i + 1}`);
      if (await press('See the whole binder')) {
        await wait(1200);
        await check(`profile ${i + 1}, whole binder`);
        await back();
      }
      await back();
    }
    await press('Binder');
  }
  // The bottom button steps aside on the Pages view, so go back to the cards for it.
  await press('Cards');
  await wait(400);
  await page.evaluate(() => scrollTo(0, 0));
  const opened = await press('Search cards');
  await wait(2000);
  if (!(await page.$('.sheet-bar input[type="search"]'))) {
    bad++;
    console.log(`${name} ${width}x${height} · the Search cards button ${opened ? 'opened nothing' : 'was not on screen'} `);
    await page.close();
    continue;
  }
  await check('search, expansions');
  await page.type('.sheet-bar input[type="search"]', 'umbreon');
  await wait(3000);
  await check('search, results');
  await page.evaluate(() => document.querySelector('.hit-pic')?.click());
  await wait(2000);
  await check('search, a card opened');
  await back();
  await back();
  await press('Packs');
  await wait(1500);
  await check('packs');
  // Settings: from the top bar, or on a phone with accounts from inside You (checked below).
  await page.evaluate(() => [...document.querySelectorAll('[aria-label="Settings"]')].find((b) => b.getClientRects().length)?.click());
  await wait(800);
  await check('settings');
  await back();
  // You: your own profile, edited in place, and the screens behind its rows (only where people sign in).
  if (await page.evaluate(() => (document.querySelector('.you-btn')?.click(), !!document.querySelector('.you-btn')))) {
    await wait(1500);
    await check('you');
    await page.evaluate(() => document.querySelector('.sheet-body.you-profile')?.scrollTo(0, 99999));
    await check('you, the rows');
    for (const row of ['Who sees what', 'Sharing these lists', 'Account', 'Who can sign in']) {
      if (await page.evaluate((row) => { const b = [...document.querySelectorAll('.you-menu .you-who')].find((b) => b.textContent.includes(row)); b?.click(); return !!b; }, row)) {
        await wait(800);
        await check(`you, ${row.toLowerCase()}`);
        if (row === 'Account' && (await press('Delete my account'))) await check('you, deleting the account');
        await back();
      }
    }
    if (await press('Change', 'Choose a favourite')) {
      await wait(900);
      await check('you, favourite card');
      await back();
    }
    if (await press('Choose pages', 'Choose binder pages')) {
      await wait(900);
      await check('you, choosing pages');
      await back();
    }
    await page.evaluate(() => document.querySelector('.profile-edit')?.click());
    await check('you, renaming');
    if (await press('Settings')) {
      await wait(800);
      await check('you, settings');
      await back();
    }
  }
  for (const e of [...new Set(errors)]) (bad++, console.log(`${name} ${width}x${height} · error: ${e.slice(0, 200)}`));
  await page.close();
}
await browser.close();
console.log(bad ? `\n${bad} things to look at` : '\nNothing found at any size');
