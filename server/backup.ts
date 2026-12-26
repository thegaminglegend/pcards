/**
 * Backups of the lists. Once a day (and again every few hours, replacing that day's) the whole
 * database is copied to data/backups/wishlist-YYYY-MM-DD.db, beside a plain lists-YYYY-MM-DD.json
 * that a person can read: every collection (under its address, such as "ours") with every card on
 * its wish list and in its binder and their notes. Thirty days
 * are kept. The copies sit on the same disk as the original, so they guard against a bad change or
 * a slip of the finger, not against losing the Mac; Settings has a download button for a copy to
 * keep elsewhere. To restore: stop the site, copy a backup over data/wishlist.db, start it again.
 */
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { allCards, allOwners, DATA_DIR, db } from './db.ts';

const DIR = join(DATA_DIR, 'backups');
const KEEP = 30;

/** One collection's two lists, its nicknames and its binder pages, as plain data. */
export function exportLists(owner: number) {
  return {
    saved: new Date().toISOString(),
    cards: allCards(owner).map((c) => ({ id: c.id, name: c.name, set: c.set_name, number: c.number, rarity: c.rarity, list: c.list, qty: c.qty, gotBy: c.got_by ?? null, variant: c.variant, want: c.want, target: c.target, note: c.note, added: c.added_at })),
    nicknames: db.prepare('SELECT nick, name FROM nicknames WHERE owner = ? ORDER BY nick').all(owner),
    pages: db.prepare('SELECT pos, title, size, slots, shown FROM pages WHERE owner = ? ORDER BY pos').all(owner),
  };
}

export function backUp(log: (msg: string) => void) {
  try {
    mkdirSync(DIR, { recursive: true });
    const day = new Date().toISOString().slice(0, 10);
    // An empty list is never worth replacing a backup with.
    const collections = Object.fromEntries(allOwners().map((o) => [o.slug, { name: o.name, ...exportLists(o.id) }]));
    if (Object.values(collections).every((c) => c.cards.length === 0)) return;
    const lists = { saved: new Date().toISOString(), collections };
    const tmp = join(DIR, `.writing-${process.pid}.db`);
    rmSync(tmp, { force: true });
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    renameSync(tmp, join(DIR, `wishlist-${day}.db`));
    writeFileSync(join(DIR, `lists-${day}.json`), JSON.stringify(lists, null, 1));
    for (const kind of ['wishlist-', 'lists-']) {
      const old = readdirSync(DIR)
        .filter((f) => f.startsWith(kind))
        .sort()
        .slice(0, -KEEP);
      for (const f of old) rmSync(join(DIR, f), { force: true });
    }
  } catch (err) {
    log(`backup: ${(err as Error).message}`);
  }
}
