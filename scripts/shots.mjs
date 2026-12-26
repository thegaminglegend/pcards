// Screenshots of every screen, for design reviews.
//
//   node scripts/shots.mjs <site address> <folder for the pictures>
//
// Point it at a review copy of the site (CLAUDE.md says how to run one): it has no password and
// its lists are a copy, so the cards this script adds to the packs tally and the like touch nothing
// real. It drives the Chrome already on this Mac through puppeteer-core.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const [site = 'http://localhost:15291', out = './shots'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });

for (const [size, width, height, scale] of [
  ['desktop', 1440, 900, 1],
  ['phone', 390, 844, 2],
]) {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: scale, isMobile: size === 'phone', hasTouch: size === 'phone' });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
    const shot = async (name) => {
      await wait(500);
      await page.screenshot({ path: join(out, `${size}-${theme}-${name}.png`) });
    };
    /** Clicks the first button whose text starts with one of these. */
    const press = (...texts) =>
      page.evaluate((texts) => {
        const b = [...document.querySelectorAll('button, a.btn, summary')].find((b) => texts.some((t) => b.textContent.trim().startsWith(t)));
        b?.click();
        return !!b;
      }, texts);
    const click = (selector, index = 0) => page.evaluate((s, i) => document.querySelectorAll(s)[i]?.click(), selector, index);
    const back = async () => {
      await page.goBack();
      await wait(500);
    };
    const top = () => page.evaluate(() => (scrollTo(0, 0), document.querySelectorAll('.sheet-body, .detail').forEach((e) => (e.scrollTop = 0))));

    await page.goto(site, { waitUntil: 'networkidle2' });
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('theme', 'system');
    });
    await page.reload({ waitUntil: 'networkidle2' });
    await wait(800);

    // The wish list, as cards and as a list.
    await press('Wish list');
    await press('Cards');
    await wait(1500);
    await shot('01-wish-cards');
    await press('List');
    await shot('02-wish-list');
    if (size === 'desktop') {
      await page.click('.pick');
      await shot('03-sort-dropdown');
      await page.keyboard.press('Escape');
    }

    // A card's page.
    await click('button.row');
    await wait(2500);
    await shot('04-card-top');
    await page.evaluate(() => document.querySelector('.detail .form')?.scrollIntoView({ block: 'center' }));
    await shot('05-card-form');
    await back();

    // The binder: summary shut and open, list, pages, arranging.
    await press('Binder');
    await press('List');
    await wait(800);
    await shot('06-binder-list');
    await click('.overview-more');
    await shot('07-binder-summary-open');
    await click('button.row');
    await wait(2500);
    await page.evaluate(() => document.querySelector('.detail .form')?.scrollIntoView({ block: 'center' }));
    await shot('08-binder-card-form');
    await back();
    await press('Cards');
    await wait(1200);
    await shot('09-binder-cards');
    await press('Pages');
    await wait(1500);
    await shot('10-binder-pages');
    await press('Arrange');
    await wait(400);
    await page.evaluate(() => document.querySelector('.dbinder-tools')?.scrollIntoView({ block: 'center' }));
    await shot('11-binder-arrange');
    await press('Done arranging');
    await top();

    // Adding cards: the expansions, a set, a search.
    await press('Search cards', 'Add cards', '+ Add cards');
    await wait(2500);
    await shot('12-add-expansions');
    await click('button.set', 3);
    await wait(3000);
    await shot('13-add-set');
    await back();
    await page.type('.sheet-bar input[type="search"]', 'umbreon');
    await wait(3500);
    await shot('14-add-search');
    await back();

    // Packs: the sets, a sealed pack, ten at once, the bill.
    await press('Packs');
    await wait(2000);
    await shot('15-packs-sets');
    await click('button.set', 1);
    await wait(3500);
    await shot('16-pack-sealed');
    await press('Open 10');
    await wait(5000);
    await top();
    await shot('17-pack-ten');
    await page.evaluate(() => document.querySelector('.pack-tally')?.scrollIntoView({ block: 'center' }));
    await shot('18-pack-bill');
    await back();

    // Settings.
    await top();
    await click('.top .btn--icon');
    await shot('19-settings');
    await page.close();
    console.log(size, theme, 'done');
  }
}
await browser.close();
