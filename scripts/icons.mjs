// Makes every icon file from the two drawings in public/icons: icon.svg (the app icon) and
// favicon.svg (the same mark simplified for browser tabs). Run: node scripts/icons.mjs public/icons
import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const p = await b.newPage();
const shot = async (from, name, size) => {
  const svg = readFileSync(`${dir}/${from}`, 'utf8');
  await p.setViewport({ width: size, height: size });
  await p.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return p.screenshot({ path: `${dir}/${name}`, omitBackground: from === 'favicon.svg' }); // the tab icon has no square behind it
};
await shot('icon.svg', 'icon-192.png', 192);
await shot('icon.svg', 'icon-512.png', 512);
await shot('icon.svg', 'apple-touch-icon.png', 180);
await shot('favicon.svg', 'favicon-48.png', 48);
const png = Buffer.from(await shot('favicon.svg', 'favicon-32.png', 32));
await b.close();
// favicon.ico for browsers that ask for it by name: one 32 px PNG inside an ICO wrapper.
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head[6] = 32; head[7] = 32; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(`${dir}/../favicon.ico`, Buffer.concat([head, png]));
