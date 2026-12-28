// The site as six journeys, a picture at every step, for reviewing how it flows rather than how
// one screen looks: first visit, moving around, adding cards, the camera, accounts and sharing,
// settings.
//
//   node scripts/journeys.mjs <site address> <folder for the pictures> [phone-light|phone-dark|desktop-light] [j1,j2,…]
//
// Needs a review copy seeded with scripts/social-seed.mjs and running with sign-in switched on
// (CLAUDE.md, "To look at it"), with a copy of data/card-index beside the database for the camera.
// It adds and removes cards, so never point it at real lists. The camera is a canvas handed to
// Chrome as the video stream; "Take a picture" is answered through the file chooser. Each folder
// also gets timings.json (how long the waits took) and one sheet-<journey>.png with every step
// side by side.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const [site, outRoot, variant = 'phone-light', onlyArg = ''] = process.argv.slice(2);
const only = onlyArg ? onlyArg.split(',') : null;
const [size, theme] = variant.split('-');
// UI_LANG=zh walks the same journeys in Chinese: the language is set on the device before the page
// loads, and the words this script presses are looked up here (they must match src/i18n/zh).
const zh = process.env.UI_LANG === 'zh';
const WORDS = zh
  ? { 'Ask to join': '申请加入', 'Not now': '暂不', Binder: '卡册', List: '列表', Cards: '大图', Pages: '卡页', Packs: '开包', People: '卡友', 'Wish list': '心愿单', Back: '返回', 'Search cards': '搜索卡牌', 'All cards': '全部卡牌', Illustration: '插画', Scan: '扫描', Condition: '品相', 'Take a picture': '拍照', 'Check another live': '用相机再测一张', Cancel: '取消', Change: '更换', 'Choose pages': '选择卡页', 'See the whole binder': '查看整本卡册', Settings: '设置', Light: '浅色', Dark: '深色', System: '跟随系统', 'Who sees what': '谁能看到什么', 'Sharing these lists': '共用清单', 'Who can sign in': '谁能登录', 'Back side': '背面' }
  : { 'Back side': 'Back' };
const w = (word) => WORDS[word] ?? word;
const phone = size === 'phone';
const out = join(outRoot, variant);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const api = async (cookie, method, path, body) => (await fetch(site + '/api' + path, { method, headers: { cookie: `wl_session=${cookie}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();
const timings = {};
const steps = {};

// A card to hold up to the camera, and the same card as a photograph on a table.
const cardUrl = 'https://assets.tcgdex.net/en/sv/sv08.5/161/high.webp';
const cardData = 'data:image/webp;base64,' + Buffer.from(await (await fetch(cardUrl)).arrayBuffer()).toString('base64');
const backData = 'data:image/jpeg;base64,' + readFileSync(resolve(import.meta.dirname, '../public/card-back.jpg')).toString('base64');
const photo = async (data, file) => {
  const p = await browser.newPage();
  await p.setViewport({ width: 1500, height: 2000 });
  await p.setContent(`<body style="margin:0;background:#3d5a4a;display:grid;place-items:center;height:100vh"><img src="${data}" style="height:1500px;border-radius:52px;box-shadow:0 8px 30px #0006">`);
  await wait(400);
  await p.screenshot({ path: file, type: 'jpeg', quality: 92 });
  await p.close();
};
const frontPhoto = join(out, '_front-photo.jpg');
const backPhoto = join(out, '_back-photo.jpg');
await photo(cardData, frontPhoto);
await photo(backData, backPhoto);

const fakeCamera = (card, back) => {
  if (!navigator.mediaDevices) return;
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.src = card;
  const other = new Image();
  other.src = back;
  let n = 0;
  setInterval(() => {
    ctx.fillStyle = '#3d5a4a';
    ctx.fillRect(0, 0, 720, 960);
    // window.__card: 'none' hides it, 'back' could be set by the script; the card sits a little off-centre like a hand would hold it.
    if (window.__card !== 'none' && img.complete) {
      const h = 700, w = h * (63 / 88);
      ctx.drawImage(window.__card === 'back' ? other : img, (720 - w) / 2 + Math.sin(n / 9) * 1.5, (960 - h) / 2, w, h);
    }
    n++;
  }, 66);
  // A new stream each time: the page stops the tracks when it lets the camera go.
  navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(15);
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'fake', label: 'Back camera', groupId: 'g' }];
};

const open = async (cookie, { hash = '', mock = null, camera = false } = {}) => {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  if (phone) await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  else await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
  if (cookie) await page.setCookie({ name: 'wl_session', value: cookie, url: site });
  if (zh) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('lang', 'zh'); } catch {} });
  if (camera) await page.evaluateOnNewDocument(fakeCamera, cardData, backData);
  if (mock) {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const hit = Object.keys(mock).find((k) => req.url().endsWith(k));
      if (hit) return void req.respond({ contentType: 'application/json', body: JSON.stringify(mock[hit]) });
      void req.continue();
    });
  }
  page.on('pageerror', (e) => console.log('  PAGE ERROR', e.message));
  await page.goto(site + '/' + hash, { waitUntil: 'networkidle2' });
  /** Clicks the last visible button whose text starts with one of these. */
  const press = (...texts) =>
    page.evaluate((texts) => {
      const all = [...document.querySelectorAll('button, a.btn, summary')].filter((b) => b.getClientRects().length && texts.some((t) => b.textContent.trim().startsWith(t)));
      const b = all[all.length - 1];
      b?.click();
      return !!b;
    }, texts.map(w));
  const click = (selector, index = 0) => page.evaluate((s, i) => { const all = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length); const e = all[i < 0 ? all.length + i : i]; e?.click(); return !!e; }, selector, index);
  return { page, press, click, back: async () => { await page.goBack(); await wait(600); }, close: () => ctx.close() };
};

/** One journey: `shot(name)` takes the next picture, `timed(label, act, until)` notes how long a wait took. */
const journey = async (key, title, run) => {
  if (only && !only.includes(key)) return;
  console.log(variant, key, title);
  steps[key] = [];
  let n = 0;
  const tools = {
    shot: async (s, name, settle = 700) => {
      await wait(settle);
      const file = `${key}-${String(++n).padStart(2, '0')}-${name}.png`;
      await s.page.screenshot({ path: join(out, file) });
      steps[key].push({ file, name });
    },
    timed: async (s, label, act, until) => {
      const t = Date.now();
      await act();
      try {
        await s.page.waitForFunction(until, { timeout: 15000, polling: 50 });
        timings[`${key}: ${label}`] = Date.now() - t;
      } catch {
        timings[`${key}: ${label}`] = 'never (15 s)';
      }
    },
  };
  try {
    await run(tools);
  } catch (e) {
    console.log('  STOPPED', key, e.message);
  }
};

// 1. First visit.
await journey('j1', 'First visit', async ({ shot }) => {
  let s = await open('');
  await shot(s, 'door');
  await s.click('.door-about');
  await shot(s, 'door-about');
  await s.back();
  await s.close();
  const asking = { locked: true, hasPassword: false, github: true, google: false, me: null, careful: false, asking: { name: 'tomo', avatar: null, provider: 'github', status: 'new' } };
  s = await open('', { hash: '?denied=1', mock: { '/api/session': asking, '/api/join': { status: 'pending' } } });
  await shot(s, 'not-invited-ask');
  await s.page.type('.door-ask textarea', 'Kai told me about this. I collect Eeveelutions.');
  await shot(s, 'ask-note-typed');
  await s.press('Ask to join');
  await shot(s, 'ask-sent');
  await s.close();
  s = await open('', { mock: { '/api/session': { ...asking, asking: { ...asking.asking, status: 'approved' } } } });
  await shot(s, 'approved-come-back');
  await s.close();
  s = await open('', { hash: '#family', mock: { '/api/session': { ...asking, asking: null, hasPassword: true } } });
  await shot(s, 'family-password');
  await s.close();
  const { token } = await api('tok-kai', 'POST', '/household/link');
  s = await open('', { hash: `#join=${token}` });
  await shot(s, 'invite-signed-out');
  await s.close();
  s = await open('tok-rin', { hash: `#join=${token}` });
  await shot(s, 'invite-signed-in', 1200);
  await s.press('Not now');
  await shot(s, 'invite-not-now');
  await s.close();
  await api('tok-kai', 'DELETE', '/household/link');
  s = await open('tok-newcomer');
  await shot(s, 'new-member-empty-wish-list', 1200);
  await s.press('Binder');
  await shot(s, 'new-member-empty-binder');
  await s.close();
});

// 2. Moving around.
await journey('j2', 'Moving around', async ({ shot, timed }) => {
  const s = await open('tok-moses');
  await shot(s, 'wish-list', 1500);
  await s.page.evaluate(() => scrollTo(0, 900));
  await shot(s, 'wish-list-scrolled');
  await s.page.evaluate(() => scrollTo(0, 500));
  await shot(s, 'scrolled-back-up-dock-returns');
  await s.page.evaluate(() => scrollTo(0, 0));
  await s.press('List');
  await shot(s, 'wish-list-as-list');
  await s.press('Cards');
  await timed(s, 'Binder tab', () => s.press('Binder'), () => document.querySelectorAll('.tabs button')[1]?.classList.contains('on') && document.querySelectorAll('main img').length > 3);
  await shot(s, 'binder');
  await timed(s, 'Binder pages', () => s.press('Pages'), () => !!document.querySelector('.dbinder'));
  await shot(s, 'binder-pages', 1200);
  await s.page.evaluate(() => scrollTo(0, 700));
  await shot(s, 'binder-pages-scrolled');
  await s.page.evaluate(() => scrollTo(0, 0));
  await timed(s, 'Packs tab', () => s.press('Packs'), () => document.querySelectorAll('button.set').length > 2);
  await shot(s, 'packs');
  await timed(s, 'People tab', () => s.press('People'), () => !!document.querySelector('.person'));
  await shot(s, 'people');
  await s.press('Wish list');
  await wait(800);
  await s.page.evaluate(() => scrollTo(0, 600));
  await wait(400);
  await timed(s, 'Open a card', () => s.click('main .card, main button.tile, main li button', 4), () => !!document.querySelector('.detail h1'));
  await shot(s, 'card-page', 1800);
  await timed(s, 'Next card by the pager', async () => (await s.click('.stage-pager .btn', -1)) || (await s.click('.step--next')), () => true);
  await shot(s, 'card-next-by-pager', 1500);
  if (phone) {
    // A sideways swipe under the card.
    await s.page.touchscreen.touchStart(320, 640);
    for (const x of [280, 220, 160, 100]) await s.page.touchscreen.touchMove(x, 642);
    await s.page.touchscreen.touchEnd();
    await shot(s, 'card-next-by-swipe', 1500);
  }
  await s.page.evaluate(() => document.querySelector('.detail .form')?.scrollIntoView({ block: 'center' }));
  await shot(s, 'card-notes');
  await s.page.evaluate(() => (document.querySelector('.detail').scrollTop = 0, document.querySelector('.sheet:last-of-type .detail')?.scrollTo?.(0, 0)));
  await s.click('.stage-full');
  await shot(s, 'card-full-view', 1200);
  await s.back();
  await shot(s, 'browser-back-closes-full-view');
  await s.press('Back');
  await shot(s, 'on-screen-back-to-the-list', 900);
  await s.press('Binder');
  await wait(900);
  await s.click('.dbinder .pocket img, .dbinder button img', 2);
  await shot(s, 'card-from-a-binder-page', 1800);
  await s.back();
  await shot(s, 'browser-back-to-the-pages');
  await s.press('Cards');
  await s.close();
});

// 3. Adding cards.
await journey('j3', 'Adding cards', async ({ shot, timed }) => {
  const s = await open('tok-moses');
  await s.page.evaluate(() => localStorage.removeItem('tally'));
  await wait(800);
  await timed(s, 'Search cards opens with the expansions', () => s.press('Search cards'), () => document.querySelectorAll('button.set').length > 4);
  await shot(s, 'search-cards-expansions', 900);
  await timed(s, 'Results for "umbreon"', () => s.page.type('.sheet-bar input[type="search"]', 'umbreon'), () => document.querySelectorAll('.hit').length > 2);
  await shot(s, 'search-umbreon', 1200);
  const free = (i) => s.page.evaluate((i) => [...document.querySelectorAll('.hit:not(.hit--on)')][i]?.querySelector('.hit-name')?.textContent, i);
  const chip = (name, which) => s.page.evaluate((name, which) => { const li = [...document.querySelectorAll('.hit')].find((h) => h.querySelector('.hit-name')?.textContent === name); li?.querySelectorAll('.hit-buttons .chip')[which]?.click(); li?.scrollIntoView({ block: 'center' }); }, name, which);
  const a = await free(0);
  await chip(a, 0);
  await shot(s, 'added-to-wish-list', 300);
  await chip(a, 0);
  await shot(s, 'tap-again-asks-remove', 300);
  await chip(a, 0);
  await shot(s, 'removed', 500);
  await chip(a, 1);
  await shot(s, 'added-to-binder', 500);
  await s.page.evaluate(() => [...document.querySelectorAll('.hit-tag')].slice(0, 3).forEach((b) => b.click()));
  await shot(s, 'three-on-the-price-check');
  await s.click('.tally-bar');
  await shot(s, 'price-check-sheet');
  await s.click('.tally-rows .btn');
  await shot(s, 'price-check-one-taken-off', 400);
  await s.back();
  await shot(s, 'back-to-results');
  await s.click('.sheet-bar .searchbox button, .sheet-bar input[type="search"] ~ button');
  await s.page.evaluate(() => { const i = document.querySelector('.sheet-bar input[type="search"]'); if (i.value) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); } });
  await wait(600);
  await s.page.evaluate(() => document.querySelector('.sheet-body').scrollTo(0, 500));
  await shot(s, 'expansions-scrolled');
  await timed(s, 'A set opens', () => s.click('.sheet-body button.set', 6), () => document.querySelectorAll('.hit').length > 1 || !!document.querySelector('.sheet-body .note'));
  await shot(s, 'a-set', 1200);
  await s.press('All cards');
  await shot(s, 'a-set-all-cards', 1800);
  await timed(s, 'A closer look at a found card', () => s.click('.hit-pic', 1), () => !!document.querySelector('.detail h1'));
  await shot(s, 'closer-look-not-on-a-list', 1800);
  await s.back();
  await s.press('Illustration');
  await wait(500);
  await s.back();
  await shot(s, 'back-to-expansions-same-place');
  await s.back();
  await shot(s, 'back-to-the-list', 1500);
  await s.press('Binder');
  await shot(s, 'the-added-card-in-the-binder', 1200);
  // Leave things as they were.
  await s.page.evaluate(() => localStorage.removeItem('tally'));
  await s.close();
});

// 4. The camera.
await journey('j4', 'The camera', async ({ shot, timed }) => {
  const s = await open('tok-moses', { camera: true });
  await s.page.evaluate(() => localStorage.removeItem('tally'));
  await s.page.evaluate(() => (window.__card = 'none'));
  await wait(600);
  const t0 = Date.now();
  await s.press('Scan');
  await shot(s, 'scan-opening', 250);
  try {
    await s.page.waitForFunction(() => !!document.querySelector('.live-mode'), { timeout: 30000, polling: 50 });
    timings['j4: Scanner ready'] = Date.now() - t0;
  } catch {
    timings['j4: Scanner ready'] = 'never (30 s)';
  }
  await shot(s, 'scan-waiting-for-a-card', 900);
  await timed(s, 'A held card is named', () => s.page.evaluate(() => (window.__card = 'front')), () => document.querySelectorAll('.live .hit').length > 0);
  await shot(s, 'scan-card-named', 300);
  await s.page.evaluate(() => (window.__card = 'none'));
  await s.page.evaluate(() => document.querySelector('.live .hit-buttons .chip:not(.chip--on)')?.click());
  await shot(s, 'scan-added-to-a-list', 500);
  await s.click('.live .hit-tag');
  await shot(s, 'scan-on-the-price-check', 500);
  await s.press('Condition');
  await shot(s, 'condition-before-a-picture', 600);
  const measured = async (what, button, photo) => {
    const [chooser] = await Promise.all([s.page.waitForFileChooser({ timeout: 5000 }), s.page.evaluate((k) => document.querySelectorAll('.cond-take .btn')[k].click(), button)]);
    const t1 = Date.now();
    await chooser.accept([photo]);
    try {
      await wait(60);
      await s.page.waitForFunction(() => !!document.querySelector('.cond-result, .cond .note--bad'), { timeout: 20000, polling: 50 });
      timings[`j4: ${what}`] = Date.now() - t1;
    } catch {
      timings[`j4: ${what}`] = 'never (20 s)';
    }
  };
  await s.page.evaluate((side) => [...document.querySelectorAll('.cond .seg button')].find((b) => b.textContent.trim() === side)?.click(), w('Back side'));
  await measured('A taken picture is measured', 0, process.env.BACK_PHOTO ?? backPhoto);
  await shot(s, 'back-measured', 500);
  if (!(await s.page.$('.cond-result'))) throw new Error('the back was not measured: ' + (await s.page.$eval('.cond .note', (el) => el.textContent)));
  await s.page.evaluate(() => document.querySelectorAll('.cond-row summary').forEach((el) => el.click()));
  await s.page.evaluate(() => document.querySelector('.live-body').scrollTo(0, 99999));
  await shot(s, 'back-more-open', 500);
  // The close look: whole, then zoomed in with a double tap.
  await s.click('.cond-open');
  await shot(s, 'close-look', 500);
  const box = await s.page.$eval('.closelook-frame', (el) => el.getBoundingClientRect().toJSON());
  await s.page.mouse.click(box.x + 60, box.y + 60, { count: 1 });
  await s.page.mouse.click(box.x + 60, box.y + 60, { count: 1 });
  await shot(s, 'close-look-zoomed', 500);
  await s.back();
  if (process.env.FRONT_PHOTO) {
    await s.page.evaluate(() => document.querySelectorAll('.cond .seg button')[0].click());
    await measured('A chosen picture is measured', 1, process.env.FRONT_PHOTO);
    await shot(s, 'front-measured', 500);
  }
  await s.page.evaluate(() => [...document.querySelectorAll('.live-mode button')][0].click());
  await shot(s, 'back-to-scan-list-kept', 900);
  await s.back();
  await shot(s, 'back-out-of-the-camera', 1200);
  // Leave things as they were.
  await s.page.evaluate(() => localStorage.removeItem('tally'));
  await s.close();
});

// 5. Accounts and sharing.
await journey('j5', 'Accounts and sharing', async ({ shot, timed }) => {
  let s = await open('tok-moses');
  await wait(600);
  await timed(s, 'You opens', () => s.click('.you-btn'), () => !!document.querySelector('.you-profile .profile-who'));
  await shot(s, 'you-own-profile', 1200);
  await s.click('.profile-edit');
  await shot(s, 'name-edited-in-place', 400);
  await s.press('Cancel');
  await s.press('Change');
  await shot(s, 'favourite-picker', 1200);
  await s.back();
  const down = (to) => s.page.evaluate((to) => document.querySelector('.sheet-body.you-profile').scrollTo(0, to), to);
  await down(phone ? 620 : 520);
  await shot(s, 'you-shown-pages');
  await s.press('Choose pages');
  await shot(s, 'page-picker', 1200);
  await s.back();
  await down(99999);
  await shot(s, 'you-rows');
  await api('tok-moses', 'POST', '/household/link');
  for (const [row, file] of [['Who sees what', 'who-sees-what'], ['Sharing these lists', 'sharing-these-lists'], ['Account', 'account'], ['Who can sign in', 'admin-who-can-sign-in']]) {
    await s.page.evaluate((row) => [...document.querySelectorAll('.you-menu .you-who')].find((b) => b.textContent.includes(row))?.click(), w(row));
    await shot(s, file, 900);
    if (file === 'admin-who-can-sign-in') {
      await s.page.evaluate(() => document.querySelectorAll('.sheet-body.you')[0]?.scrollTo(0, 99999));
      await shot(s, 'admin-scrolled');
    }
    await s.back();
  }
  await api('tok-moses', 'DELETE', '/household/link');
  await s.back();
  await shot(s, 'back-out-of-you');
  await timed(s, 'People tab', () => s.press('People'), () => !!document.querySelector('.person'));
  await shot(s, 'people', 900);
  await timed(s, "A friend's profile", () => s.page.evaluate(() => [...document.querySelectorAll('.person')].find((b) => b.textContent.includes('Kai'))?.click()), () => !!document.querySelector('.sheet .profile-who'));
  await shot(s, 'friend-profile', 1500);
  await s.page.evaluate(() => document.querySelector('.sheet-body.profile').scrollTo(0, 99999));
  await shot(s, 'friend-profile-pages');
  await timed(s, 'Their whole binder', () => s.press('See the whole binder', 'View binder'), () => document.querySelectorAll('.sheet .sheet img').length > 3 || document.querySelectorAll('.sheet img').length > 12);
  await shot(s, 'friend-whole-binder', 1200);
  await s.click('.sheet .pocket img', -2);
  await shot(s, 'friend-card-opened', 1800);
  await s.press('Back');
  await shot(s, 'back-to-their-whole-binder', 600);
  await s.press('Back');
  await shot(s, 'back-again-to-their-profile', 600);
  await s.press('People');
  await wait(500);
  await shot(s, 'back-to-people');
  await s.page.evaluate(() => [...document.querySelectorAll('.person, .people-ask-who')].find((b) => b.textContent.includes('Rin'))?.click());
  await shot(s, 'stranger-profile', 1500);
  await s.close();
  s = await open('tok-hidden');
  await s.click('.you-btn');
  await shot(s, 'you-with-profile-off', 1800);
  await s.close();
});

// 6. Settings.
await journey('j6', 'Settings', async ({ shot }) => {
  const s = await open('tok-moses');
  await wait(600);
  if (phone) {
    await s.click('.you-btn');
    await wait(1200);
    await s.click('.you-settings');
  } else await s.click('.top-actions .btn--icon', -1);
  await shot(s, 'settings');
  await s.page.evaluate((light, dark) => [...document.querySelectorAll('.dialog .seg button')].find((b) => b.textContent.trim() === (matchMedia('(prefers-color-scheme: dark)').matches ? light : dark))?.click(), w('Light'), w('Dark'));
  await shot(s, 'appearance-switched', 600);
  await s.page.evaluate((system) => [...document.querySelectorAll('.dialog .seg button')].find((b) => b.textContent.trim() === system)?.click(), w('System'));
  await s.click('.nick-all summary');
  await s.page.evaluate(() => document.querySelector('.nick-all')?.scrollIntoView({ block: 'start' }));
  await shot(s, 'nicknames-open');
  await s.click('.nick-all summary');
  await s.page.evaluate(() => document.querySelector('.dialog').scrollTo(0, 99999));
  await shot(s, 'backup-and-about');
  await s.click('.nick-all summary', -1);
  await s.page.evaluate(() => document.querySelector('.dialog').scrollTo(0, 99999));
  await shot(s, 'about-open');
  await s.back();
  await shot(s, 'settings-closed');
  await s.close();
});

if (only?.[0] === 'sheets') Object.assign(steps, JSON.parse(readFileSync(join(out, 'steps.json'), 'utf8')));
else {
const merge = (f, now) => { try { return { ...JSON.parse(readFileSync(join(out, f), 'utf8')), ...now }; } catch { return now; } };
Object.assign(timings, merge('timings.json', timings));
Object.assign(steps, merge('steps.json', steps));
writeFileSync(join(out, 'timings.json'), JSON.stringify(timings, null, 2));
writeFileSync(join(out, 'steps.json'), JSON.stringify(steps, null, 2));
}

// Sheets per journey: the steps in order, numbered, side by side, a few to a sheet so each stays readable.
const [each, per, most] = variant === 'phone-light' ? [360, 4, 8] : phone ? [300, 6, 18] : [640, 3, 6];
for (const [key, list] of Object.entries(steps)) {
  for (let from = 0; from < list.length; from += most) {
    const part = list.slice(from, from + most);
    const name = `sheet-${key}-${String.fromCharCode(97 + from / most)}`;
    const p = await browser.newPage();
    await p.setViewport({ width: per * (each + 16) + 16, height: 800, deviceScaleFactor: 1 });
    writeFileSync(join(out, `${name}.html`), `<body style="margin:0;padding:16px 0 0 16px;background:#8a8f98;font:600 15px Helvetica;display:flex;flex-wrap:wrap">${part.map((x, i) => `<figure style="margin:0 16px 16px 0;width:${each}px"><figcaption style="color:#fff;padding:0 0 6px;height:20px;overflow:hidden;white-space:nowrap">${key.toUpperCase()} step ${from + i + 1}. ${x.name.replaceAll('-', ' ')}</figcaption><img src="${x.file}" style="width:${each}px;display:block"></figure>`).join('')}`);
    await p.goto('file://' + resolve(out, `${name}.html`), { waitUntil: 'load' });
    await wait(500);
    await p.screenshot({ path: join(out, `${name}.png`), fullPage: true });
    await p.close();
  }
}
await browser.close();
console.log(JSON.stringify(timings, null, 2));
