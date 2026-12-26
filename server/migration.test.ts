import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/** The database as the first version made it: one shared list, no collections. */
function oldDatabase(dir: string) {
  const old = new DatabaseSync(join(dir, 'wishlist.db'));
  old.exec(`
    CREATE TABLE cards (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, set_id TEXT NOT NULL, set_name TEXT NOT NULL, number TEXT NOT NULL, rarity TEXT NOT NULL,
      image TEXT NOT NULL, variant TEXT NOT NULL, variants TEXT NOT NULL, product_id INTEGER, note TEXT NOT NULL DEFAULT '', target REAL,
      want INTEGER NOT NULL DEFAULT 1, got INTEGER NOT NULL DEFAULT 0, added_at TEXT NOT NULL, price_updated TEXT,
      list TEXT NOT NULL DEFAULT 'wish', qty INTEGER NOT NULL DEFAULT 1, got_by TEXT);
    CREATE TABLE prices (card_id TEXT NOT NULL, d TEXT NOT NULL, p REAL NOT NULL, low REAL, PRIMARY KEY (card_id, d));
    CREATE TABLE sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE nicknames (nick TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE pages (pos INTEGER PRIMARY KEY, title TEXT NOT NULL, size INTEGER NOT NULL, slots TEXT NOT NULL);
  `);
  const card = old.prepare('INSERT INTO cards (id, name, set_id, set_name, number, rarity, image, variant, variants, product_id, note, target, want, added_at, list, qty, got_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  card.run('sv03.5-199', 'Charizard ex', 'sv03.5', '151', '199', 'Special illustration rare', 'https://img/199', 'Holofoil', '["Holofoil"]', 517045, 'the big one', 150, 3, '2026-12-01T10:00:00.000Z', 'wish', 1, null);
  card.run('sv08.5-161', 'Umbreon ex', 'sv08.5', 'Prismatic Evolutions', '161', 'Special illustration rare', 'https://img/161', 'Reverse Holofoil', '["Holofoil","Reverse Holofoil"]', 610516, '', null, 1, '2026-12-02T10:00:00.000Z', 'binder', 2, 'pulled');
  card.run('swsh7-215', 'Umbreon VMAX', 'swsh7', 'Evolving Skies', '215', 'Secret Rare', '', 'Normal', '[]', null, 'moonbreon', null, 2, '2026-12-03T10:00:00.000Z', 'binder', 1, null);
  const price = old.prepare('INSERT INTO prices (card_id, d, p, low) VALUES (?, ?, ?, ?)');
  price.run('sv03.5-199', '2026-12-20', 201.5, 180);
  price.run('sv03.5-199', '2026-12-21', 203.25, null);
  price.run('sv08.5-161', '2026-12-21', 1250, 1100);
  // A price left behind by a card since taken off the list: it must survive too.
  price.run('gone-1', '2026-11-01', 3.5, null);
  old.prepare('INSERT INTO sessions (id, expires) VALUES (?, ?)').run('abc123', 4102444800000);
  old.prepare('INSERT INTO sessions (id, expires) VALUES (?, ?)').run('def456', 1);
  old.prepare('INSERT INTO nicknames (nick, name) VALUES (?, ?)').run('月精灵', 'Umbreon');
  old.prepare('INSERT INTO pages (pos, title, size, slots) VALUES (?, ?, ?, ?)').run(0, 'Eevees', 9, JSON.stringify(['sv08.5-161', null, 'swsh7-215', null, null, null, null, null, null]));
  old.prepare('INSERT INTO pages (pos, title, size, slots) VALUES (?, ?, ?, ?)').run(1, '', 4, JSON.stringify([null, null, null, null]));
  old.close();
}

describe('moving the first shared list into collection 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wishlist-migrate-'));
  let db: DatabaseSync;
  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  const counts = () => Object.fromEntries(['cards', 'prices', 'pages', 'nicknames', 'sessions'].map((t) => [t, count(t)]));

  beforeAll(async () => {
    oldDatabase(dir);
    process.env.DATA_DIR = dir;
    db = (await import('./db.ts')).db;
  });
  afterAll(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('keeps every row', () => {
    expect(counts()).toEqual({ cards: 3, prices: 4, pages: 2, nicknames: 1, sessions: 2 });
  });

  it('gives everything to collection 1, "Our binder"', () => {
    expect(db.prepare('SELECT id, name, slug, shared FROM owners').all()).toEqual([{ id: 1, name: 'Our binder', slug: 'ours', shared: 0 }]);
    for (const t of ['cards', 'pages', 'nicknames', 'sessions']) expect(db.prepare(`SELECT DISTINCT owner FROM ${t}`).all()).toEqual([{ owner: 1 }]);
    expect(count('users')).toBe(0);
    expect(count('invites')).toBe(0);
  });

  it('keeps the cards as they were', () => {
    expect(db.prepare('SELECT * FROM cards WHERE id = ?').get('sv03.5-199')).toMatchObject({ owner: 1, name: 'Charizard ex', note: 'the big one', target: 150, want: 3, list: 'wish', qty: 1, got_by: null, product_id: 517045, variant: 'Holofoil', added_at: '2026-12-01T10:00:00.000Z' });
    expect(db.prepare('SELECT * FROM cards WHERE id = ?').get('sv08.5-161')).toMatchObject({ owner: 1, list: 'binder', qty: 2, got_by: 'pulled', variant: 'Reverse Holofoil', variants: '["Holofoil","Reverse Holofoil"]' });
    expect(db.prepare('SELECT note, product_id FROM cards WHERE id = ?').get('swsh7-215')).toEqual({ note: 'moonbreon', product_id: null });
  });

  it("files each price under its card's printing", () => {
    expect(db.prepare('SELECT variant, d, p, low FROM prices WHERE card_id = ? ORDER BY d').all('sv03.5-199')).toEqual([
      { variant: 'holofoil', d: '2026-12-20', p: 201.5, low: 180 },
      { variant: 'holofoil', d: '2026-12-21', p: 203.25, low: null },
    ]);
    expect(db.prepare('SELECT variant, p, low FROM prices WHERE card_id = ?').get('sv08.5-161')).toEqual({ variant: 'reverseholofoil', p: 1250, low: 1100 });
    expect(db.prepare('SELECT variant, d, p FROM prices WHERE card_id = ?').get('gone-1')).toEqual({ variant: '', d: '2026-11-01', p: 3.5 });
  });

  it('keeps pages, nicknames and signed-in devices', () => {
    expect(db.prepare('SELECT pos, title, size, slots FROM pages ORDER BY pos').all()).toEqual([
      { pos: 0, title: 'Eevees', size: 9, slots: JSON.stringify(['sv08.5-161', null, 'swsh7-215', null, null, null, null, null, null]) },
      { pos: 1, title: '', size: 4, slots: '[null,null,null,null]' },
    ]);
    expect(db.prepare('SELECT owner, nick, name FROM nicknames').all()).toEqual([{ owner: 1, nick: '月精灵', name: 'Umbreon' }]);
    expect(db.prepare('SELECT id, expires, owner, user_id FROM sessions ORDER BY id').all()).toEqual([
      { id: 'abc123', expires: 4102444800000, owner: 1, user_id: null },
      { id: 'def456', expires: 1, owner: 1, user_id: null },
    ]);
  });

  it('saves a copy of the old database first', () => {
    const copies = readdirSync(join(dir, 'backups')).filter((f) => f.startsWith('before-accounts-'));
    expect(copies).toHaveLength(1);
    const copy = new DatabaseSync(join(dir, 'backups', copies[0]!), { readOnly: true });
    // The copy is the old shape: no owner column, and all four prices.
    expect((copy.prepare('PRAGMA table_info(cards)').all() as unknown as { name: string }[]).some((c) => c.name === 'owner')).toBe(false);
    expect((copy.prepare('SELECT COUNT(*) AS n FROM prices').get() as { n: number }).n).toBe(4);
    copy.close();
  });

  it('does nothing the second time', async () => {
    const before = counts();
    db.close();
    vi.resetModules();
    db = (await import('./db.ts')).db;
    expect(counts()).toEqual(before);
    expect(count('owners')).toBe(1);
    expect(readdirSync(join(dir, 'backups')).filter((f) => f.startsWith('before-accounts-'))).toHaveLength(1);
    expect(db.prepare('SELECT note FROM cards WHERE owner = 1 AND id = ?').get('sv03.5-199')).toEqual({ note: 'the big one' });
  });
});

/** The database as it is on the Pi today: collections and GitHub users, no `identities` or `requests`. */
function accountsDatabase(dir: string) {
  const old = new DatabaseSync(join(dir, 'wishlist.db'));
  old.exec(`
    CREATE TABLE owners (id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, shared INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
    CREATE TABLE users (id INTEGER PRIMARY KEY, github_id INTEGER NOT NULL UNIQUE, login TEXT NOT NULL, avatar TEXT, owner_id INTEGER NOT NULL, admin INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_seen TEXT);
    CREATE TABLE invites (login TEXT PRIMARY KEY, owner_id INTEGER, added_at TEXT NOT NULL);
    CREATE TABLE cards (owner INTEGER NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, set_id TEXT NOT NULL, set_name TEXT NOT NULL, number TEXT NOT NULL, rarity TEXT NOT NULL,
      image TEXT NOT NULL, variant TEXT NOT NULL, variants TEXT NOT NULL, product_id INTEGER, note TEXT NOT NULL DEFAULT '', target REAL, want INTEGER NOT NULL DEFAULT 1,
      got INTEGER NOT NULL DEFAULT 0, added_at TEXT NOT NULL, price_updated TEXT, list TEXT NOT NULL DEFAULT 'wish', qty INTEGER NOT NULL DEFAULT 1, got_by TEXT, PRIMARY KEY (owner, id));
    CREATE TABLE prices (card_id TEXT NOT NULL, variant TEXT NOT NULL, d TEXT NOT NULL, p REAL NOT NULL, low REAL, PRIMARY KEY (card_id, variant, d));
    CREATE TABLE pages (owner INTEGER NOT NULL, pos INTEGER NOT NULL, title TEXT NOT NULL, size INTEGER NOT NULL, slots TEXT NOT NULL, PRIMARY KEY (owner, pos));
    CREATE TABLE nicknames (owner INTEGER NOT NULL, nick TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (owner, nick));
    CREATE TABLE sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, owner INTEGER NOT NULL, user_id INTEGER);
    INSERT INTO owners VALUES (1, 'Our binder', 'ours', 1, '2026-12-01T00:00:00.000Z'), (2, 'ann', 'ann', 0, '2026-12-22T00:00:00.000Z');
    INSERT INTO users VALUES (1, 4242, 'Boss', 'https://avatars.githubusercontent.com/u/4242?v=4', 1, 1, '2026-12-22T00:00:00.000Z', '2026-12-23T00:00:00.000Z'),
      (2, 777, 'ann', NULL, 2, 0, '2026-12-22T01:00:00.000Z', NULL);
    INSERT INTO invites VALUES ('ben', NULL, '2026-12-22T02:00:00.000Z');
    INSERT INTO cards (owner, id, name, set_id, set_name, number, rarity, image, variant, variants, note, added_at, list) VALUES
      (1, 'sv03.5-199', 'Charizard ex', 'sv03.5', '151', '199', 'Special illustration rare', 'https://img/199', 'Holofoil', '["Holofoil"]', 'the big one', '2026-12-01T10:00:00.000Z', 'binder'),
      (2, 'sv03.5-199', 'Charizard ex', 'sv03.5', '151', '199', 'Special illustration rare', 'https://img/199', 'Holofoil', '["Holofoil"]', 'mine too', '2026-12-22T10:00:00.000Z', 'wish');
    INSERT INTO prices VALUES ('sv03.5-199', 'holofoil', '2026-12-21', 203.25, NULL);
    INSERT INTO pages VALUES (1, 0, 'Eevees', 9, '[null,null,null,null,null,null,null,null,null]');
    INSERT INTO nicknames VALUES (1, '月精灵', 'Umbreon');
    INSERT INTO sessions VALUES ('household-device', 4102444800000, 1, NULL), ('boss-device', 4102444800000, 1, 1), ('ann-device', 4102444800000, 2, 2);
  `);
  old.close();
}

describe('giving the GitHub users of today an identity each', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wishlist-identities-'));
  const TABLES = ['owners', 'users', 'invites', 'cards', 'prices', 'pages', 'nicknames', 'sessions'];
  let db: DatabaseSync;
  let before: Record<string, unknown[]>;
  // The columns of the day; profiles came later (see the last test in this file) and are left out of the comparison.
  const LATER = new Set(['profile', 'binder_for', 'show_value', 'favourite', 'shown']);
  const all = (d: DatabaseSync) => Object.fromEntries(TABLES.map((t) => [t, (d.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all() as Record<string, unknown>[]).map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !LATER.has(k))))]));
  const backups = () => (readdirSync(join(dir, 'backups'), { withFileTypes: true }).map((f) => f.name).filter((f) => f.startsWith('before-identities-')));

  beforeAll(async () => {
    accountsDatabase(dir);
    const old = new DatabaseSync(join(dir, 'wishlist.db'));
    before = all(old);
    old.close();
    vi.resetModules();
    process.env.DATA_DIR = dir;
    db = (await import('./db.ts')).db;
  });
  afterAll(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('changes no row in any table there was', () => {
    expect(all(db)).toEqual(before);
  });

  it('gives each GitHub user one identity: GitHub, and GitHub\'s number for them', () => {
    expect(db.prepare('SELECT provider, subject, user_id FROM identities ORDER BY user_id').all()).toEqual([
      { provider: 'github', subject: '4242', user_id: 1 },
      { provider: 'github', subject: '777', user_id: 2 },
    ]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM requests').get()).toEqual({ n: 0 });
  });

  it('saves a copy of the database as it was first', () => {
    expect(backups()).toHaveLength(1);
    const copy = new DatabaseSync(join(dir, 'backups', backups()[0]!), { readOnly: true });
    expect(all(copy)).toEqual(before);
    expect(copy.prepare("SELECT name FROM sqlite_master WHERE name = 'identities'").get()).toEqual({ name: 'identities' });
    expect(copy.prepare('SELECT COUNT(*) AS n FROM identities').get()).toEqual({ n: 0 });
    copy.close();
  });

  it('does nothing the second time', async () => {
    db.close();
    vi.resetModules();
    db = (await import('./db.ts')).db;
    expect(backups()).toHaveLength(1);
    expect(db.prepare('SELECT COUNT(*) AS n FROM identities').get()).toEqual({ n: 2 });
    expect(all(db)).toEqual(before);
  });

  it('keeps everyone signed in, each to their own lists, and the admin an admin', async () => {
    db.close();
    vi.resetModules();
    process.env.GITHUB_CLIENT_ID = 'test-id';
    process.env.GITHUB_CLIENT_SECRET = 'test-secret';
    process.env.ADMIN_GITHUB = 'boss';
    const { createHash } = await import('node:crypto');
    const raw = new DatabaseSync(join(dir, 'wishlist.db'));
    // Sessions are kept by the hash of the cookie: give each device a cookie whose hash is on file.
    for (const device of ['household-device', 'boss-device', 'ann-device']) raw.prepare('UPDATE sessions SET id = ? WHERE id = ?').run(createHash('sha256').update(device).digest('hex'), device);
    raw.close();
    const { app } = await import('./index.ts');
    db = (await import('./db.ts')).db;
    await app.ready();
    const get = (device: string, url: string) => app.inject({ method: 'GET', url, headers: { cookie: `wl_session=${device}` } });
    expect((await get('household-device', '/api/cards')).json().map((c: { note: string }) => c.note)).toEqual(['the big one']);
    expect((await get('ann-device', '/api/cards')).json().map((c: { note: string }) => c.note)).toEqual(['mine too']);
    expect((await get('boss-device', '/api/session')).json().me).toMatchObject({ login: 'Boss', admin: true });
    expect((await get('ann-device', '/api/session')).json().me).toMatchObject({ login: 'ann', admin: false });
    expect((await get('boss-device', '/api/admin/people')).statusCode).toBe(200);
    expect((await get('ann-device', '/api/admin/people')).statusCode).toBe(403);
    await app.close();
  });
});

describe('giving collections a profile in place of the one "shared" switch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wishlist-social-move-'));
  const TABLES = ['owners', 'users', 'invites', 'cards', 'prices', 'pages', 'nicknames', 'sessions'];
  let db: DatabaseSync;
  let before: Record<string, unknown[]>;
  const all = (d: DatabaseSync) => Object.fromEntries(TABLES.map((t) => [t, d.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()]));
  const backups = () => readdirSync(join(dir, 'backups')).filter((f) => f.startsWith('before-social-'));

  beforeAll(async () => {
    // Collection 1 is shared, collection 2 is not; a third is shared and has pages.
    accountsDatabase(dir);
    const old = new DatabaseSync(join(dir, 'wishlist.db'));
    old.exec(`
      INSERT INTO owners VALUES (3, 'cat', 'cat', 1, '2026-12-23T00:00:00.000Z');
      INSERT INTO pages VALUES (3, 0, 'Cats', 4, '[null,null,null,null]'), (3, 1, 'More cats', 9, '[null,null,null,null,null,null,null,null,null]');
    `);
    before = all(old);
    old.close();
    vi.resetModules();
    process.env.DATA_DIR = dir;
    db = (await import('./db.ts')).db;
  });
  afterAll(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('a collection that was shared shows what it showed: its whole binder and its worth, to everyone', () => {
    expect(db.prepare('SELECT id, shared, profile, binder_for, show_value, favourite FROM owners ORDER BY id').all()).toEqual([
      { id: 1, shared: 1, profile: 1, binder_for: 'everyone', show_value: 1, favourite: null },
      { id: 2, shared: 0, profile: 0, binder_for: 'nobody', show_value: 0, favourite: null },
      { id: 3, shared: 1, profile: 1, binder_for: 'everyone', show_value: 1, favourite: null },
    ]);
  });

  it('marks no page as shown, so nothing new appears', () => {
    expect(db.prepare('SELECT COUNT(*) AS n FROM pages WHERE shown <> 0').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM pages').get()).toEqual({ n: 3 });
  });

  it('changes nothing else in any table', () => {
    const now = all(db) as Record<string, Record<string, unknown>[]>;
    for (const t of TABLES) {
      const was = before[t] as Record<string, unknown>[];
      expect(now[t]!.map((row) => Object.fromEntries(Object.keys(was[0] ?? row).map((k) => [k, row[k]])))).toEqual(was);
    }
    expect(db.prepare('SELECT COUNT(*) AS n FROM friends').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM join_links').get()).toEqual({ n: 0 });
  });

  it('saves a copy of the database as it was first', () => {
    expect(backups()).toHaveLength(1);
    const copy = new DatabaseSync(join(dir, 'backups', backups()[0]!), { readOnly: true });
    expect(copy.prepare('PRAGMA table_info(owners)').all().map((c) => (c as { name: string }).name)).toEqual(['id', 'name', 'slug', 'shared', 'created_at']);
    expect(copy.prepare('SELECT id, shared FROM owners ORDER BY id').all()).toEqual([{ id: 1, shared: 1 }, { id: 2, shared: 0 }, { id: 3, shared: 1 }]);
    copy.close();
  });

  it('does nothing the second time, and keeps a choice made since', async () => {
    db.prepare("UPDATE owners SET binder_for = 'friends', shared = 0 WHERE id = 1").run();
    db.prepare('UPDATE pages SET shown = 1 WHERE owner = 3 AND pos = 1').run();
    db.close();
    vi.resetModules();
    db = (await import('./db.ts')).db;
    expect(backups()).toHaveLength(1);
    expect(db.prepare('SELECT profile, binder_for, show_value FROM owners WHERE id = 1').get()).toEqual({ profile: 1, binder_for: 'friends', show_value: 1 });
    expect(db.prepare('SELECT shown FROM pages WHERE owner = 3 ORDER BY pos').all()).toEqual([{ shown: 0 }, { shown: 1 }]);
  });

  it('a database made new has the same columns', () => {
    const fresh = mkdtempSync(join(tmpdir(), 'wishlist-social-new-'));
    const columns = (d: DatabaseSync, t: string) => (d.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name).sort();
    const made = new DatabaseSync(join(fresh, 'x.db'));
    made.exec(db.prepare("SELECT group_concat(sql, ';') AS sql FROM sqlite_master WHERE name IN ('friends', 'join_links')").get()!.sql as string);
    expect(columns(db, 'owners')).toEqual(['binder_for', 'created_at', 'favourite', 'id', 'name', 'profile', 'shared', 'show_value', 'slug']);
    expect(columns(db, 'pages')).toEqual(['owner', 'pos', 'shown', 'size', 'slots', 'title']);
    made.close();
    rmSync(fresh, { recursive: true, force: true });
  });
});
