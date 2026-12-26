/**
 * Everything the app says, in English. This is the source: `zh.ts` must have the same words
 * (a missing one is a type error). Each screen's words are a file in `en/`, gathered here.
 * Card names, set names, rarities and prices are data and never pass through here.
 */
import { app, charts, common, format, gallery, settings } from './en/shell.tsx';
import { detail, find, tally } from './en/find.tsx';
import { packs, pages, scan } from './en/camera.tsx';
import { join, people, you } from './en/social.tsx';
import { about, door, tour } from './en/welcome.tsx';

export const en = { common, app, gallery, settings, format, charts, find, tally, detail, scan, packs, pages, people, you, join, door, about, tour };
