/**
 * The database: SQLite at data/wishlist.db.
 *
 * Every list belongs to a collection (`owners`): one person's, or a household's. `cards`, `pages`
 * and `nicknames` carry the collection's number in `owner`; `prices` is shared by all of them, one
 * history per card and printing. `users` are the people who sign in with GitHub, each in one
 * collection; `invites` says who may; `sessions` are the signed-in devices.
 *
 * The first version had one shared list and no `owner` anywhere. When that is found it is rebuilt
 * once (see `migrate`), with a copy of the whole file saved first.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PricePoint } from '../shared/types.ts';
import { variantKey } from './variant.ts';

export const DATA_DIR = process.env.DATA_DIR ?? join(import.meta.dirname, '..', 'data');
mkdirSync(join(DATA_DIR, 'archive'), { recursive: true });

// Settings that must not be in git (the GitHub sign-in's id and secret, who the admins are) live in
// data/site.env, one NAME=value a line, written by `npm run set-github`. Real environment variables win.
const SITE_ENV = join(DATA_DIR, 'site.env');
if (existsSync(SITE_ENV)) {
  for (const line of readFileSync(SITE_ENV, 'utf8').split('\n')) {
    const at = line.indexOf('=');
    const name = line.slice(0, at).trim();
    if (at > 0 && /^[A-Z_]+$/.test(name) && process.env[name] === undefined) process.env[name] = line.slice(at + 1).trim();
  }
}

export const db = new DatabaseSync(join(DATA_DIR, 'wishlist.db'));
db.exec('PRAGMA journal_mode = WAL');

/** The owners' own collection: everything from before there were accounts, and where the password signs in. */
export const HOME = 1;

const CARD_COLUMNS = `
    name TEXT NOT NULL,
    set_id TEXT NOT NULL,
    set_name TEXT NOT NULL,
    number TEXT NOT NULL,
    rarity TEXT NOT NULL,
    image TEXT NOT NULL,
    variant TEXT NOT NULL,
    variants TEXT NOT NULL,
    product_id INTEGER,
    note TEXT NOT NULL DEFAULT '',
    target REAL,
    want INTEGER NOT NULL DEFAULT 1,
    got INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    price_updated TEXT,
    list TEXT NOT NULL DEFAULT 'wish',
    qty INTEGER NOT NULL DEFAULT 1,
    got_by TEXT`;
const CARD_NAMES = 'name, set_id, set_name, number, rarity, image, variant, variants, product_id, note, target, want, got, added_at, price_updated, list, qty, got_by';

/** The tables as they are now. `suffix` builds them beside the old ones during the move. */
const tables = (suffix = '') => `
  CREATE TABLE IF NOT EXISTS owners (id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, shared INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, profile INTEGER NOT NULL DEFAULT 0, binder_for TEXT NOT NULL DEFAULT 'nobody', show_value INTEGER NOT NULL DEFAULT 0, favourite TEXT);
  CREATE TABLE IF NOT EXISTS friends (a INTEGER NOT NULL, b INTEGER NOT NULL, accepted INTEGER NOT NULL DEFAULT 0, asked_at TEXT NOT NULL, PRIMARY KEY (a, b));
  CREATE TABLE IF NOT EXISTS join_links (id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL, expires INTEGER NOT NULL, made_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, github_id INTEGER NOT NULL UNIQUE, login TEXT NOT NULL, avatar TEXT, owner_id INTEGER NOT NULL, admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_seen TEXT);
  CREATE TABLE IF NOT EXISTS invites (login TEXT PRIMARY KEY, owner_id INTEGER, added_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (provider, subject));
  CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY, provider TEXT NOT NULL, subject TEXT NOT NULL, login TEXT NOT NULL, avatar TEXT, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', asked_at TEXT NOT NULL, decided_at TEXT, UNIQUE (provider, subject));
  CREATE TABLE IF NOT EXISTS cards${suffix} (owner INTEGER NOT NULL, id TEXT NOT NULL, ${CARD_COLUMNS}, PRIMARY KEY (owner, id));
  CREATE TABLE IF NOT EXISTS prices${suffix} (card_id TEXT NOT NULL, variant TEXT NOT NULL, d TEXT NOT NULL, p REAL NOT NULL, low REAL, PRIMARY KEY (card_id, variant, d));
  CREATE TABLE IF NOT EXISTS pages${suffix} (owner INTEGER NOT NULL, pos INTEGER NOT NULL, title TEXT NOT NULL, size INTEGER NOT NULL, slots TEXT NOT NULL, shown INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (owner, pos));
  CREATE TABLE IF NOT EXISTS tours (user_id INTEGER PRIMARY KEY, seen_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS piles (id INTEGER PRIMARY KEY AUTOINCREMENT, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL, cards TEXT NOT NULL, sent_at TEXT NOT NULL, UNIQUE (from_user, to_user));
  CREATE TABLE IF NOT EXISTS artists (card_id TEXT PRIMARY KEY, artist TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS nicknames${suffix} (owner INTEGER NOT NULL, nick TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (owner, nick));
  CREATE TABLE IF NOT EXISTS sessions${suffix} (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, owner INTEGER NOT NULL, user_id INTEGER);
`;

const columnsOf = (table: string) => new Set((db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[]).map((c) => c.name));
const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

/**
 * Moves the first version's single shared list into collection 1. Runs once: afterwards `cards` has
 * an `owner` column and this does nothing. A copy of the whole database is written first
 * (backups/before-accounts-<time>.db); the move itself is one transaction, so it either all
 * happens or none of it does, and it refuses to finish if any table would come out with a
 * different number of rows than it went in with.
 */
function migrate() {
  const old = columnsOf('cards');
  if (old.size === 0 || old.has('owner')) return;

  // Bring a very early file up to the last shape the first version had.
  if (!old.has('list')) db.exec(`ALTER TABLE cards ADD COLUMN list TEXT NOT NULL DEFAULT 'wish'; ALTER TABLE cards ADD COLUMN qty INTEGER NOT NULL DEFAULT 1; UPDATE cards SET list = 'binder' WHERE got = 1;`);
  if (!old.has('got_by')) db.exec('ALTER TABLE cards ADD COLUMN got_by TEXT');
  db.exec(`
    CREATE TABLE IF NOT EXISTS prices (card_id TEXT NOT NULL, d TEXT NOT NULL, p REAL NOT NULL, low REAL, PRIMARY KEY (card_id, d));
    CREATE TABLE IF NOT EXISTS nicknames (nick TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pages (pos INTEGER PRIMARY KEY, title TEXT NOT NULL, size INTEGER NOT NULL, slots TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
  `);

  const dir = join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const copy = join(dir, `before-accounts-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);

  const moved = ['cards', 'prices', 'pages', 'nicknames', 'sessions'];
  const before = moved.map(count);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(tables('_new'));
    db.prepare("INSERT OR IGNORE INTO owners (id, name, slug, shared, created_at) VALUES (?, 'Our binder', 'ours', 0, ?)").run(HOME, new Date().toISOString());
    db.exec(`
      INSERT INTO cards_new (owner, id, ${CARD_NAMES}) SELECT ${HOME}, id, ${CARD_NAMES} FROM cards;
      INSERT INTO prices_new (card_id, variant, d, p, low) SELECT card_id, '', d, p, low FROM prices;
      INSERT INTO pages_new (owner, pos, title, size, slots) SELECT ${HOME}, pos, title, size, slots FROM pages;
      INSERT INTO nicknames_new (owner, nick, name) SELECT ${HOME}, nick, name FROM nicknames;
      INSERT INTO sessions_new (id, expires, owner, user_id) SELECT id, expires, ${HOME}, NULL FROM sessions;
    `);
    // A card's prices were those of the printing it was set to. Prices of a card no longer on a list keep an empty printing.
    const setVariant = db.prepare('UPDATE prices_new SET variant = ? WHERE card_id = ?');
    for (const c of db.prepare('SELECT id, variant FROM cards').all() as unknown as { id: string; variant: string }[]) setVariant.run(variantKey(c.variant), c.id);
    const after = moved.map((t) => count(`${t}_new`));
    moved.forEach((t, i) => {
      if (before[i] !== after[i]) throw new Error(`moving to accounts: ${t} had ${before[i]} rows and would have ${after[i]}`);
    });
    for (const t of moved) db.exec(`DROP TABLE ${t}; ALTER TABLE ${t}_new RENAME TO ${t};`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  console.log(`The lists now belong to collection ${HOME} ("Our binder"). The database as it was is kept at ${copy}`);
}

/**
 * People used to be known by GitHub's number alone (`users.github_id`). Now a person is whoever a
 * sign-in provider says they are: `identities` holds (provider, the provider's own id for them) →
 * user. This gives every existing GitHub user their identity row, once. Nothing in `users` or any
 * other table is changed; a copy of the whole database is saved first all the same
 * (backups/before-identities-<time>.db), it is one transaction, and it refuses to finish unless
 * every GitHub user came out with exactly one identity. (Someone who signs in another way has no
 * GitHub number: their `github_id` is a negative placeholder, there only because the column must be filled.)
 */
function giveIdentities() {
  const missing = () => (db.prepare("SELECT COUNT(*) AS n FROM users u WHERE u.github_id > 0 AND NOT EXISTS (SELECT 1 FROM identities i WHERE i.provider = 'github' AND i.subject = CAST(u.github_id AS TEXT))").get() as { n: number }).n;
  if (missing() === 0) return;
  const dir = join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const copy = join(dir, `before-identities-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);
  const users = count('users');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec("INSERT OR IGNORE INTO identities (provider, subject, user_id) SELECT 'github', CAST(github_id AS TEXT), id FROM users WHERE github_id > 0");
    const linked = (db.prepare("SELECT COUNT(*) AS n FROM users u JOIN identities i ON i.user_id = u.id AND i.provider = 'github' AND i.subject = CAST(u.github_id AS TEXT)").get() as { n: number }).n;
    const github = (db.prepare('SELECT COUNT(*) AS n FROM users WHERE github_id > 0').get() as { n: number }).n;
    if (missing() !== 0 || linked !== github || count('users') !== users) throw new Error(`giving identities: ${github} GitHub users but ${linked} identities`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  console.log(`Every GitHub user now has an identity row. The database as it was is kept at ${copy}`);
}

/**
 * Profiles and shown pages (24 Dec 2026, docs/SOCIAL-DESIGN.md). A collection used to have one
 * switch, `shared`: on, every signed-in member saw its whole binder and its worth. Now it has a
 * profile (`profile`), a choice of who may open the whole binder (`binder_for`: nobody, friends or
 * everyone), whether its worth is shown (`show_value`) and a favourite card; and each binder page
 * says whether it is shown on the profile (`pages.shown`).
 *
 * This adds those columns once. A collection that was shared comes out showing exactly what it
 * showed before (profile on, whole binder to everyone, worth shown); one that wasn't shows nothing,
 * as before. No page is marked and no favourite is set, so nothing new appears by itself. `shared`
 * stays, and from now on means "profile on and binder open to everyone", which is what an older
 * build would read it as. A copy of the whole database is saved first
 * (backups/before-social-<time>.db); it is one transaction, and it refuses to finish if any row
 * went missing or any collection came out showing something other than it did.
 */
function social() {
  const owners = columnsOf('owners');
  const pages = columnsOf('pages');
  if (owners.has('profile') && owners.has('binder_for') && owners.has('show_value') && owners.has('favourite') && pages.has('shown')) return;
  const dir = join(DATA_DIR, 'backups');
  mkdirSync(dir, { recursive: true });
  const copy = join(dir, `before-social-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
  db.exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);
  const kept = ['owners', 'pages', 'cards', 'users'];
  const before = kept.map(count);
  const shared = (db.prepare('SELECT COUNT(*) AS n FROM owners WHERE shared = 1').get() as { n: number }).n;
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!owners.has('profile')) db.exec('ALTER TABLE owners ADD COLUMN profile INTEGER NOT NULL DEFAULT 0');
    if (!owners.has('binder_for')) db.exec("ALTER TABLE owners ADD COLUMN binder_for TEXT NOT NULL DEFAULT 'nobody'");
    if (!owners.has('show_value')) db.exec('ALTER TABLE owners ADD COLUMN show_value INTEGER NOT NULL DEFAULT 0');
    if (!owners.has('favourite')) db.exec('ALTER TABLE owners ADD COLUMN favourite TEXT');
    if (!pages.has('shown')) db.exec('ALTER TABLE pages ADD COLUMN shown INTEGER NOT NULL DEFAULT 0');
    db.exec("UPDATE owners SET profile = 1, binder_for = 'everyone', show_value = 1 WHERE shared = 1");
    db.exec("UPDATE owners SET profile = 0, binder_for = 'nobody', show_value = 0 WHERE shared <> 1");
    const after = kept.map(count);
    kept.forEach((t, i) => {
      if (before[i] !== after[i]) throw new Error(`adding profiles: ${t} had ${before[i]} rows and would have ${after[i]}`);
    });
    const open = (db.prepare("SELECT COUNT(*) AS n FROM owners WHERE profile = 1 AND binder_for = 'everyone' AND show_value = 1").get() as { n: number }).n;
    const showing = (db.prepare("SELECT COUNT(*) AS n FROM owners WHERE profile = 1 OR binder_for <> 'nobody' OR show_value = 1").get() as { n: number }).n;
    const marked = (db.prepare('SELECT COUNT(*) AS n FROM pages WHERE shown <> 0').get() as { n: number }).n + (db.prepare('SELECT COUNT(*) AS n FROM owners WHERE favourite IS NOT NULL').get() as { n: number }).n;
    if (open !== shared || showing !== shared || marked !== 0) throw new Error(`adding profiles: ${shared} collections were shared but ${showing} would show something`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  console.log(`Collections now have profiles; each shows what it showed before. The database as it was is kept at ${copy}`);
}

migrate();
db.exec(tables());
giveIdentities();
social();
db.prepare("INSERT OR IGNORE INTO owners (id, name, slug, shared, created_at) VALUES (?, 'Our binder', 'ours', 0, ?)").run(HOME, new Date().toISOString());

export interface CardRow {
  owner: number;
  id: string;
  name: string;
  set_id: string;
  set_name: string;
  number: string;
  rarity: string;
  image: string;
  variant: string;
  variants: string;
  product_id: number | null;
  note: string;
  target: number | null;
  want: number;
  got: number;
  list: 'wish' | 'binder';
  qty: number;
  got_by: 'pulled' | 'bought' | null;
  added_at: string;
  price_updated: string | null;
}

export interface OwnerRow {
  id: number;
  name: string;
  slug: string;
  /** Kept for an older build to read: 1 when the profile is on and the whole binder is open to everyone. */
  shared: number;
  created_at: string;
  /** Whether other signed-in members see this collection at all. */
  profile: number;
  /** Who may open the whole binder, once the profile is on. */
  binder_for: 'nobody' | 'friends' | 'everyone';
  show_value: number;
  /** The id of the binder card shown as the favourite, or null. */
  favourite: string | null;
}

export interface UserRow {
  id: number;
  github_id: number;
  login: string;
  avatar: string | null;
  owner_id: number;
  admin: number;
  created_at: string;
  last_seen: string | null;
}

/** One collection's cards, newest first. */
export const allCards = (owner: number) => db.prepare('SELECT * FROM cards WHERE owner = ? ORDER BY added_at DESC').all(owner) as unknown as CardRow[];
export const oneCard = (owner: number, id: string) => db.prepare('SELECT * FROM cards WHERE owner = ? AND id = ?').get(owner, id) as unknown as CardRow | undefined;
/** Every collection's cards, for the work that isn't anyone's in particular: prices and backups. */
export const everyCard = () => db.prepare('SELECT * FROM cards ORDER BY owner, added_at DESC').all() as unknown as CardRow[];

/** What a price history is kept under: the card and which printing of it. */
export type Priced = Pick<CardRow, 'id' | 'variant' | 'product_id'>;
export const priceKey = (c: { id: string; variant: string }) => `${c.id}\n${variantKey(c.variant)}`;

/** Each card and printing that is on anybody's list, once, with every collection's row of it. */
export function pricedGroups(): CardRow[][] {
  const groups = new Map<string, CardRow[]>();
  for (const c of everyCard()) groups.set(priceKey(c), [...(groups.get(priceKey(c)) ?? []), c]);
  return [...groups.values()];
}

export const ownerById = (id: number) => db.prepare('SELECT * FROM owners WHERE id = ?').get(id) as unknown as OwnerRow | undefined;
export const ownerBySlug = (slug: string) => db.prepare('SELECT * FROM owners WHERE slug = ?').get(slug) as unknown as OwnerRow | undefined;
export const allOwners = () => db.prepare('SELECT * FROM owners ORDER BY id').all() as unknown as OwnerRow[];

/** A collection's own nicknames for Pokémon (lower case → English name). */
export function nicknamesOf(owner: number): Map<string, string> {
  const rows = db.prepare('SELECT nick, name FROM nicknames WHERE owner = ? ORDER BY nick').all(owner) as unknown as { nick: string; name: string }[];
  return new Map(rows.map((r) => [r.nick, r.name]));
}

export function history(id: string, variant: string, since?: string): PricePoint[] {
  const rows = db.prepare('SELECT d, p, low FROM prices WHERE card_id = ? AND variant = ? AND d >= ? ORDER BY d').all(id, variantKey(variant), since ?? '') as unknown as { d: string; p: number; low: number | null }[];
  return rows.map((r) => (r.low == null ? { d: r.d, p: r.p } : { d: r.d, p: r.p, low: r.low }));
}

const putLive = db.prepare('INSERT INTO prices (card_id, variant, d, p, low) VALUES (?, ?, ?, ?, ?) ON CONFLICT (card_id, variant, d) DO UPDATE SET p = excluded.p, low = excluded.low');
const putOld = db.prepare('INSERT OR IGNORE INTO prices (card_id, variant, d, p, low) VALUES (?, ?, ?, ?, ?)');

/** Today's price from the live source wins over an archived one; archived days never overwrite. */
export function savePrice(cardId: string, variant: string, d: string, p: number, low: number | null, live: boolean) {
  (live ? putLive : putOld).run(cardId, variantKey(variant), d, p, low);
}

/** Takes a card off a collection's list. Its prices stay for as long as any collection still has that card in that printing. */
export function removeCard(owner: number, id: string) {
  const row = oneCard(owner, id);
  if (!row) return;
  db.prepare('DELETE FROM cards WHERE owner = ? AND id = ?').run(owner, id);
  const others = db.prepare('SELECT variant FROM cards WHERE id = ?').all(id) as unknown as { variant: string }[];
  if (!others.some((o) => variantKey(o.variant) === variantKey(row.variant))) db.prepare('DELETE FROM prices WHERE card_id = ? AND variant = ?').run(id, variantKey(row.variant));
}

/**
 * Deletes a collection and everything kept under it: cards (and the prices nobody else needs),
 * pages, nicknames, sign-ins, friendships, and invitations and links to join it. Never the household's. The caller holds
 * the transaction. Row numbers can be given out again by SQLite, so nothing may be left behind
 * for a later collection to inherit.
 */
export function deleteCollection(owner: number) {
  if (owner === HOME) throw new Error('the household collection is never deleted');
  for (const c of allCards(owner)) removeCard(owner, c.id);
  for (const table of ['pages', 'nicknames', 'sessions']) db.prepare(`DELETE FROM ${table} WHERE owner = ?`).run(owner);
  db.prepare('DELETE FROM invites WHERE owner_id = ?').run(owner);
  db.prepare('DELETE FROM join_links WHERE owner_id = ?').run(owner);
  db.prepare('DELETE FROM friends WHERE a = ? OR b = ?').run(owner, owner);
  db.prepare('DELETE FROM identities WHERE user_id IN (SELECT id FROM users WHERE owner_id = ?)').run(owner);
  db.prepare('DELETE FROM piles WHERE from_user IN (SELECT id FROM users WHERE owner_id = ?1) OR to_user IN (SELECT id FROM users WHERE owner_id = ?1)').run(owner);
  db.prepare('DELETE FROM users WHERE owner_id = ?').run(owner);
  db.prepare('DELETE FROM owners WHERE id = ?').run(owner);
}

/**
 * Who drew each card. A fact about the card, not about anyone's copy, so it is kept once for every
 * collection (as prices are) in a table of its own: nothing in the lists themselves changed to hold it.
 * Read into memory once; cards added before this existed are filled in by the next price refresh.
 */
const artists = new Map((db.prepare('SELECT card_id, artist FROM artists').all() as unknown as { card_id: string; artist: string }[]).map((r) => [r.card_id, r.artist]));
export const artistOf = (cardId: string) => artists.get(cardId) ?? '';
export function saveArtist(cardId: string, artist: string) {
  if (!artist || artists.get(cardId) === artist) return;
  db.prepare('INSERT INTO artists (card_id, artist) VALUES (?, ?) ON CONFLICT (card_id) DO UPDATE SET artist = excluded.artist').run(cardId, artist);
  artists.set(cardId, artist);
}
