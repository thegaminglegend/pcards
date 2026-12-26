import { useSyncExternalStore } from 'react';
import { en } from './en.ts';
import type { Lang, Words } from './types.ts';
import { zh } from './zh.ts';

/**
 * The app's own words in English or Chinese. Card names, set names, rarities, prices and the
 * names of other companies are never translated: only what the app itself says.
 *
 * `t` is the chosen language's words: `t.common.back`, `t.app.cards(3)`. Read it while drawing
 * or inside a function, never at the top of a file, so a change of language shows at once.
 * The choice is kept on this device, like the theme, and English is what everyone starts with.
 */
export type { Lang, Words } from './types.ts';

const all: Record<Lang, Words> = { en, zh };
/** How each language names itself, for the switch. */
export const LANGS: Record<Lang, string> = { en: 'English', zh: '中文' };

export const savedLang = (): Lang => {
  try {
    return localStorage.getItem('lang') === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
};

let lang: Lang = savedLang();
export let t: Words = all[lang];
const mark = () => document.documentElement.setAttribute('lang', lang === 'zh' ? 'zh-Hans' : 'en');
// Set as the script loads, before anything is drawn.
if (typeof document !== 'undefined') mark();

const watchers = new Set<() => void>();
export const currentLang = () => lang;

export function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  t = all[next];
  try {
    localStorage.setItem('lang', next);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
  mark();
  watchers.forEach((w) => w());
}

/** Draws again when the language changes. The door calls it once, and everything inside follows. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (w) => (watchers.add(w), () => watchers.delete(w)),
    () => lang,
  );
}
