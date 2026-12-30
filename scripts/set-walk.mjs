// The links to a card's expansion, artist and Pokémon, and that Back always returns to what was showing before.
//   node scripts/set-walk.mjs <site address> <folder for the pictures>
// Needs a review copy seeded with scripts/social-seed.mjs. It changes no list.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });

const stuck = [];
async function walk(kind, view, part) {
  const check = (what, ok) => (ok || bad++, console.log(`${ok ? 'ok  ' : 'BAD '} ${kind}: ${what}`));
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport(view);
  page.on('pageerror', (e) => check('page error: ' + e.message, false));
  page.on('response', (r) => r.status() >= 400 && r.url().includes('/api/') && !r.url().includes('/api/picture/') && console.log(`     ${kind}: ${r.status()} ${r.url().slice(site.length)}`));
  stuck.push(() => page.screenshot({ path: join(out, `${kind}${part ? '-' + part : ''}-stopped.png`) }));
  await page.setCookie({ name: 'wl_session', value: 'tok-moses', url: site });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('tourSeen', '1');
    localStorage.setItem('pinchSeen', '1');
  });
  await page.goto(site, { waitUntil: 'networkidle2' });
  const shot = (name) => page.screenshot({ path: join(out, `${kind}-${name}.png`) });
  const now = () =>
    page.evaluate(() => {
      const find = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('.sheet-bar--search'));
      return {
        sheets: document.querySelectorAll('.sheet').length,
        chips: [...(find?.querySelectorAll('.within-chip b') ?? [])].map((b) => b.textContent),
        logo: !!find?.querySelector('.within-chip img'),
        names: [...(find?.querySelectorAll('.hits--plain .hit-name') ?? [])].map((n) => n.textContent),
        q: find?.querySelector('input[type=search]')?.value ?? null,
        top: Math.round(find?.querySelector('.sheet-body').scrollTop ?? -1),
        cards: find?.querySelectorAll('.hits--plain .hit').length ?? 0,
        sets: [...new Set([...(find?.querySelectorAll('.hits--plain .hit-set') ?? [])].map((s) => s.textContent.split(' · ')[0]))],
        links: find?.querySelectorAll('.hit-set--link').length ?? 0,
        layer: history.state?.layer ?? 0,
      };
    });
  const settle = async () => {
    await page.waitForSelector('.hits--plain .hit', { timeout: 20000 });
    await wait(1800);
  };
  const back = async () => {
    await page.evaluate(() => history.back());
    await wait(1500);
  };
  /** A real tap or click in the middle of an element, with what was showing just before it. */
  const tap = async (css, n = 0) => {
    const at = await page.evaluate(
      (css, n) => {
        const e = [...document.querySelectorAll(css)][n];
        e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        return { x, y, h: Math.round(r.height), hit: e.contains(document.elementFromPoint(x, y)), text: e.textContent };
      },
      css,
      n,
    );
    if (!at.hit) check(`${css} is covered`, false);
    await wait(150);
    const before = await now();
    await (view.hasTouch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
    return { ...at, before };
  };
  const openFind = () => page.evaluate(() => [...document.querySelectorAll('.dock .btn--primary, .top-actions .btn--primary')].find((b) => b.getClientRects().length).click());

  if (part === 'names') {
    // A Pokémon's name among an artist's cards, on a card's page, on a tag team, and one that sits inside a longer name.
    const search = async (words) => {
      await page.evaluate(() => (document.querySelector('.sheet input[type="search"]').value = ''));
      await page.click('.sheet input[type="search"]', { clickCount: 3 });
      await page.type('.sheet input[type="search"]', words);
      await settle();
    };
    const holds = (names, one) => names.length > 0 && names.every((n) => n.toLowerCase().includes(one.toLowerCase()));
    await tap('main .tile');
    await page.waitForSelector('.detail-artist .artist-link');
    await wait(1200);
    await tap('.detail-artist .artist-link');
    await settle();
    const artist = (await now()).chips.join();
    let t = await tap('.hit-name .name-link', Math.min(9, (await page.$$('.hit-name .name-link')).length - 1));
    await settle();
    let s = await now();
    check(`"${t.text}" (${t.h} px high) among ${artist}: every card is one, from the top`, s.q === t.text && s.chips.length === 0 && holds(s.names, t.text) && s.top === 0);
    await shot('4-name');
    await back();
    s = await now();
    check(`  Back: the artist's cards, where they were (${t.before.top}, now ${s.top})`, s.chips.join() === artist && s.q === '' && Math.abs(s.top - t.before.top) < 3);
    await back();
    await back();
    check('  Back twice: your list', (await now()).layer === 0);

    await openFind();
    await wait(600);
    await search('mewtwo & mew');
    check('a tag team has a link for each', (await page.$$eval('.hits--plain .hit:first-child .name-link', (all) => all.map((b) => b.textContent).join())) === 'Mewtwo,Mew');
    await shot('5-tag-team');
    await tap('.hits--plain .hit:first-child .name-link', 1);
    await settle();
    s = await now();
    const first = s.names.findIndex((n) => !/(^|[^a-z])mew([^a-z]|$)/i.test(n));
    check(`  Mew: ${first < 0 ? s.names.length : first} cards of Mew itself first, then ${first < 0 ? 0 : s.names.length - first} that only hold the letters`, s.q === 'Mew' && (first < 0 || (first > 5 && s.names.slice(first).every((n) => !/(^|[^a-z])mew([^a-z]|$)/i.test(n)))));
    check('  the name searched for is plain now', (await page.$$eval('.hits--plain .name-link', (all) => all.filter((b) => b.textContent === 'Mew').length)) === 0);
    await tap('.hits--plain .hit-pic');
    await page.waitForSelector('.detail h1 .name-link');
    await wait(1500);
    await shot('6-card');
    await tap('.detail h1 .name-link');
    await wait(1500);
    s = await now();
    check("  its card's page: the name closes the page, back to the same search", s.sheets === 1 && s.q === 'Mew' && s.cards > 0);
    await back();
    s = await now();
    check('  Back: the words typed', s.q === 'mewtwo & mew');
    await back();
    check('  Back: your list', (await now()).layer === 0);
    // From a card on your own list (the first one must be a Pokémon: trainers have no such link).
    await tap('main .tile');
    await page.waitForSelector('.detail h1 .name-link');
    await wait(1200);
    t = await tap('.detail h1 .name-link');
    await settle();
    s = await now();
    check(`a card on your list: "${t.text}" opens its cards`, s.q === t.text && holds(s.names, t.text));
    await back();
    s = await now();
    check('  Back: the card', s.sheets === 1 && s.layer === 1);
    return;
  }

  // A card's page from the list: its expansion, then back to the card.
  await tap('main .tile');
  await page.waitForSelector('.detail-set .artist-link');
  await wait(1500);
  const name = await page.$eval('.detail-set .artist-link', (b) => b.textContent);
  await shot('1-card');
  await tap('.detail-set .artist-link');
  await settle();
  let s = await now();
  check(`a card's page: "${name}" shows only that expansion (${s.cards} cards)`, s.chips.join() === name && s.sets.join() === name && s.cards > 0);
  check('  its names lead nowhere new there, so they are plain', s.links === 0);
  await back();
  s = await now();
  check('  Back returns to the card', s.sheets === 1 && s.q === null && s.layer === 1);

  // The same card's artist, then an expansion from their cards, some way down.
  await tap('.detail-artist .artist-link');
  await settle();
  s = await now();
  const artist = s.chips.join();
  check(`its artist: ${artist}, ${s.cards} cards from ${s.sets.length} expansions, every one a link`, s.links === s.cards && s.sets.length > 1);
  await shot('2-artist');
  let t = await tap('.hit-set--link', Math.min(s.cards - 1, 14));
  await settle();
  s = await now();
  const picked = t.text.split(' · ')[0];
  check(`  "${picked}" (${t.h} px high) shows only that expansion, from the top, with its logo`, s.chips.join() === picked && s.sets.join() === picked && s.top === 0 && s.logo);
  await shot('3-expansion');

  // A card in it, another from the row on that card's page, then that one's artist: both pages close at once.
  await tap('.hits--plain .hit-pic');
  await page.waitForFunction(() => document.querySelectorAll('.detail').length === 2 && document.querySelector('.sheet--over .detail .hits--row .hit-pic'), { timeout: 20000 });
  await wait(800);
  await tap('.sheet--over .detail .hits--row .hit-pic');
  await page.waitForFunction(() => document.querySelectorAll('.detail').length === 3 && [...document.querySelectorAll('.detail')].at(-1).querySelector('.detail-artist .artist-link'), { timeout: 20000 });
  await wait(800);
  const last = (await page.$$('.detail-artist .artist-link')).length - 1;
  await tap('.detail-artist .artist-link', last);
  await settle();
  s = await now();
  check(`  an artist from the second card's page closes both: ${s.chips.join()}`, s.sheets === 2 && s.chips.length === 1 && s.chips[0] !== picked);
  await back();
  s = await now();
  check(`  Back: ${picked} again`, s.chips.join() === picked && s.sets.join() === picked);
  await back();
  s = await now();
  check(`  Back: the artist's cards, where they were (${t.before.top}, now ${s.top})`, s.chips.join() === artist && Math.abs(s.top - t.before.top) < 3 && s.cards > 0);
  await back();
  s = await now();
  check('  Back: the card', s.sheets === 1 && s.layer === 1);
  await back();
  s = await now();
  check('  Back: your list', s.sheets === 0 && s.layer === 0);

  // From a search by name.
  await openFind();
  await wait(800);
  await page.type('.sheet input[type="search"]', 'eevee');
  await settle();
  t = await tap('.hit-set--link', 8);
  await settle();
  s = await now();
  check(`a search: "${t.text}" shows its expansion and clears the words`, s.chips.join() === t.text.split(' · ')[0] && s.q === '' && s.sets.length === 1);
  await back();
  s = await now();
  check(`  Back: the search, where it was (${t.before.top}, now ${s.top})`, s.q === 'eevee' && s.chips.length === 0 && Math.abs(s.top - t.before.top) < 3);
  await back();
  s = await now();
  check('  Back: your list', s.sheets === 0 && s.layer === 0);

  // An expansion picked by its logo, and its chip taken off.
  await openFind();
  await page.waitForSelector('.sets .set', { timeout: 15000 });
  await wait(500);
  await tap('.sets .set', 3);
  await settle();
  await page.click('.within-chip button');
  await wait(1200);
  check('a chip taken off brings back the expansions', (await page.$$('.sets .set')).length > 20 && (await now()).layer === 1);
  await back();
  check('  Back: your list', (await now()).sheets === 0);
}

const phone = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const computer = { width: 1280, height: 850 };
await Promise.all([
  walk('phone', phone),
  walk('computer', computer),
  walk('phone', phone, 'names'),
  walk('computer', computer, 'names'),
]).catch(async (e) => {
  // Pictures of where each walk stood say more than the error.
  bad++;
  console.log('BAD  stopped: ' + (e.stack ?? e));
  await Promise.all(stuck.map((s) => s().catch(() => {})));
});
await browser.close();
process.exit(bad ? 1 : 0);
