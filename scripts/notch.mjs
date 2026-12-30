// The installed app on an iPhone draws behind the clock and the camera cut-out. This gives headless Chrome
// those margins (62 px above, 34 below), walks the main screens and lists every control whose middle is
// under the clock or covered by something else while its screen is at the top.
//
//   node scripts/notch.mjs <site address> <folder for the pictures>
//
// Needs a review copy seeded with scripts/social-seed.mjs and running with sign-in switched on.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
const [site, out] = process.argv.slice(2);
const TOP = 62;
mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
let bad = 0;
const open = async (cookie) => {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: TOP, bottom: 34, left: 0, right: 0 } });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.evaluateOnNewDocument(() => (localStorage.setItem('tourSeen', '1'), localStorage.setItem('pinchSeen', '1')));
  if (cookie) await page.setCookie({ name: 'wl_session', value: cookie, url: site });
  await page.goto(site, { waitUntil: 'networkidle2' });
  const look = async (name) => {
    await wait(1200);
    const found = await page.evaluate((TOP) => {
      const layers = [...document.querySelectorAll('.sheet, .fullcard, .veil, .you-pop')].filter((e) => e.getClientRects().length);
      const within = layers.at(-1) ?? document.body;
      const says = [];
      for (const b of within.querySelectorAll('button, a[href], input, select')) {
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        const style = getComputedStyle(b);
        // Only the upper part of the screen: what floats at the bottom covers cards on purpose.
        if (!r.width || x < 0 || x > innerWidth || y < 0 || y > 420 || style.visibility === 'hidden' || style.pointerEvents === 'none') continue;
        const at = document.elementFromPoint(x, y);
        const word = (b.getAttribute('aria-label') || b.textContent || b.placeholder || b.className).trim().slice(0, 30);
        if (y < TOP) says.push(`"${word}" is under the clock (${Math.round(y)})`);
        else if (at && !b.contains(at) && !at.contains(b)) says.push(`"${word}" is covered by .${at.closest('[class]')?.className}`);
      }
      return says;
    }, TOP);
    bad += found.length;
    console.log(`${found.length ? 'BAD ' : 'ok  '} ${name}${found.map((f) => '\n       ' + f).join('')}`);
    await page.screenshot({ path: join(out, name + '.png') });
  };
  const press = async (pick) => {
    const did = await page.evaluate((pick) => {
      const all = [...document.querySelectorAll('button, a')].filter((b) => b.getClientRects().length);
      const b = document.querySelector(pick.css ?? 'none') ?? all.filter((b) => b.textContent.trim().startsWith(pick.text)).at(-1);
      b?.click();
      return !!b;
    }, pick);
    if (!did) (bad++, console.log('BAD  nothing to press:', JSON.stringify(pick)));
    await wait(700);
  };
  const back = async () => (await page.goBack(), await wait(600));
  return { page, look, press, back };
};
const door = await open();
await door.look('00-door');
const s = await open('tok-moses');
await s.press({ text: 'Wish list' });
await s.look('01-wish');
await s.press({ text: 'Binder' });
await s.look('02-binder');
await s.press({ text: 'List' });
await s.look('03-binder-list');
await s.press({ text: 'Pages' });
await s.look('04-binder-pages');
await s.press({ text: 'Cards' });
await s.press({ css: 'main .tile' });
await s.look('05-card');
await s.press({ css: '.stage-full' });
await s.look('06-card-full');
await s.back();
await s.back();
await s.press({ css: '.dock .btn--primary' });
await s.look('07-find');
await s.back();
await s.press({ css: '.dock .scan-btn, .dock .btn:not(.btn--primary)' });
await s.look('08-scan');
await s.press({ text: 'Condition' });
await s.look('09-condition');
await s.back();
await s.press({ css: '.top .tabs button:nth-child(3)' });
await s.look('10-packs');
await s.press({ css: '.top .tabs button:nth-child(4)' });
await s.look('11-people');
await s.press({ css: '.person' });
await s.look('12-profile');
await s.back();
await s.press({ css: '.you-btn' });
await s.look('13-menu');
await s.press({ text: 'Settings' });
await s.look('14-settings');
await s.back();
await s.press({ css: '.you-btn' });
await s.press({ text: 'Profile' });
await s.look('15-you');
await browser.close();
console.log(bad ? `${bad} to look at` : 'Nothing hidden.');
process.exit(bad ? 1 : 0);
