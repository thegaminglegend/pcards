import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Accounts end to end, against a new database in a temporary folder and with the network replaced:
 * GitHub answers from `people` below, and the card database knows two cards. Nothing here reaches
 * GitHub, TCGdex or the real lists.
 */
const dir = mkdtempSync(join(tmpdir(), 'wishlist-accounts-'));

/** code → the GitHub account that code stands for. */
const people: Record<string, { id: number; login: string; avatar_url?: string }> = {
  boss: { id: 1, login: 'Boss', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
  ann: { id: 2, login: 'Ann-B', avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4' },
  'ann-renamed': { id: 2, login: 'annie', avatar_url: 'https://evil.example/a.png' },
  ben: { id: 3, login: 'ben' },
  partner: { id: 4, login: 'partner' },
  stranger: { id: 9, login: 'stranger' },
};
const cardNames: Record<string, string> = { 'sv1-1': 'Sprigatito', 'sv1-2': 'Floragato' };
const asked: string[] = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  asked.push(url);
  if (url === 'https://github.com/login/oauth/access_token') {
    const body = JSON.parse(String(init?.body)) as { code: string; client_id: string; client_secret: string; code_verifier: string };
    expect(body.client_id).toBe('test-id');
    expect(body.client_secret).toBe('test-secret');
    expect(body.code_verifier.length).toBeGreaterThan(40);
    return people[body.code] ? json({ access_token: `token-for-${body.code}` }) : json({ error: 'bad_verification_code' });
  }
  if (url === 'https://api.github.com/user') {
    const headers = new Headers(init?.headers);
    expect(headers.get('user-agent')).toBeTruthy();
    const code = (headers.get('authorization') ?? '').replace('Bearer token-for-', '');
    return people[code] ? json(people[code]) : json({}, 401);
  }
  const card = /api\.tcgdex\.net\/v2\/en\/cards\/([^/?]+)$/.exec(url)?.[1];
  if (card && cardNames[card]) {
    return json({
      id: card,
      name: cardNames[card],
      localId: card.split('-')[1],
      rarity: 'Common',
      image: `https://assets.tcgdex.net/en/sv/sv1/${card}`,
      set: { id: 'sv1', name: 'Scarlet & Violet' },
      pricing: { tcgplayer: { normal: { productId: 100, marketPrice: 1.5, lowPrice: 1 }, 'reverse-holofoil': { productId: 101, marketPrice: 0.75 } } },
    });
  }
  return json({ error: 'not in this test' }, 404);
});

type App = (typeof import('./index.ts'))['app'];
let app: App;
let db: (typeof import('./db.ts'))['db'];
let admit: (typeof import('./auth.ts'))['admit'];

const cookiesOf = (res: { headers: Record<string, unknown> }) => ([] as string[]).concat((res.headers['set-cookie'] as string | string[] | undefined) ?? []);
const valueOf = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`${name}=`))?.split(';')[0];

/** Walks the whole GitHub sign-in as a browser would, for the account `code` stands for. Returns where it ended and the session cookie, if any. */
async function signIn(code: string) {
  const start = await app.inject({ method: 'GET', url: '/api/auth/github' });
  expect(start.statusCode).toBe(302);
  const to = new URL(String(start.headers.location));
  const state = valueOf(cookiesOf(start), 'wl_oauth')!;
  const back = await app.inject({ method: 'GET', url: `/api/auth/github/callback?code=${code}&state=${to.searchParams.get('state')}`, headers: { cookie: state } });
  return { to, location: String(back.headers.location), cookie: valueOf(cookiesOf(back), 'wl_session') ?? null };
}
const as = (cookie: string) => ({
  get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
  send: (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: object) => app.inject({ method, url, headers: { cookie }, ...(body ? { payload: body } : {}) }),
});

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  process.env.GITHUB_CLIENT_ID = 'test-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  process.env.ADMIN_GITHUB = 'boss, Other-Admin';
  vi.stubGlobal('fetch', fakeFetch);
  ({ app } = await import('./index.ts'));
  ({ db } = await import('./db.ts'));
  ({ admit } = await import('./auth.ts'));
  await app.ready();
});
// These tests are many people signing in from one address; each starts with a fresh allowance (see limits.ts).
beforeEach(async () => (await import('./limits.ts')).forgetAll());
afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('who may sign in', () => {
  it('needs a session once GitHub is set up', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/cards' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/people' })).statusCode).toBe(401);
    // The same routes spelled with an escaped letter must not slip past the door.
    expect((await app.inject({ method: 'GET', url: '/%61pi/cards' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/%61pi/cards', payload: { id: 'sv09-185', list: 'wish' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/session' })).json()).toMatchObject({ locked: true, hasPassword: false, github: true, me: null, careful: false });
  });

  it('sends the browser to GitHub with a state, a PKCE challenge and no scope', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/github', headers: { host: 'cards.example.com' } });
    const to = new URL(String(start.headers.location));
    expect(to.origin + to.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(to.searchParams.get('client_id')).toBe('test-id');
    expect(to.searchParams.get('redirect_uri')).toBe('http://cards.example.com/api/auth/github/callback');
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    expect(to.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(to.searchParams.has('scope')).toBe(false);
    const cookie = cookiesOf(start).find((c) => c.startsWith('wl_oauth='))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Max-Age=600/);
    expect(cookie.split(';')[0]!.split('=')[1]!.split('.')[0]).toBe(to.searchParams.get('state'));
  });

  it('refuses an answer whose state is not this browser\'s', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/github' });
    const state = valueOf(cookiesOf(start), 'wl_oauth')!;
    const before = asked.length;
    const wrong = await app.inject({ method: 'GET', url: '/api/auth/github/callback?code=boss&state=made-up', headers: { cookie: state } });
    const none = await app.inject({ method: 'GET', url: `/api/auth/github/callback?code=boss&state=${new URL(String(start.headers.location)).searchParams.get('state')}` });
    for (const res of [wrong, none]) {
      expect(res.headers.location).toBe('/?signin=failed');
      expect(valueOf(cookiesOf(res), 'wl_session')).toBeUndefined();
    }
    // GitHub was never asked.
    expect(asked.length).toBe(before);
  });

  it('turns away someone who is not invited, and keeps nothing about them', async () => {
    const r = await signIn('stranger');
    expect(r.location).toBe('/?denied=1');
    expect(r.cookie).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM owners').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });

  it('lets in a login listed in ADMIN_GITHUB, whatever its capitals, into collection 1 as an admin', async () => {
    const r = await signIn('boss');
    expect(r.location).toBe('/');
    const me = (await as(r.cookie!).get('/api/session')).json();
    expect(me).toMatchObject({ locked: false, github: true, careful: false, photoScan: false, me: { name: 'Boss', login: 'Boss', avatar: 'https://avatars.githubusercontent.com/u/1?v=4', admin: true, collection: { name: 'Our binder', slug: 'ours', profile: false } } });
  });

  it('lets in an invited login, whatever its capitals, with a collection of their own', async () => {
    expect(admit({ id: 2, login: 'Ann-B', avatar: null })).toBeNull();
    const boss = as((await signIn('boss')).cookie!);
    const invited = await boss.send('POST', '/api/admin/invites', { login: 'ANN-b' });
    expect(invited.json().invites).toEqual([expect.objectContaining({ login: 'ann-b', joins: null })]);
    const r = await signIn('ann');
    expect(r.location).toBe('/');
    expect((await as(r.cookie!).get('/api/session')).json()).toMatchObject({ careful: false, me: { login: 'Ann-B', admin: false, collection: { name: 'Ann-B', slug: 'ann-b', profile: false } } });
    // The invite is spent.
    expect(db.prepare('SELECT COUNT(*) AS n FROM invites').get()).toEqual({ n: 0 });
  });

  it('remembers for the person, on every device, that the welcome tour has been seen', async () => {
    const phone = as((await signIn('ann')).cookie!);
    const boss = as((await signIn('boss')).cookie!);
    const toured = async (who: typeof phone) => (await who.get('/api/session')).json().me.toured;
    expect(await toured(phone)).toBe(false);
    expect((await app.inject({ method: 'POST', url: '/api/tour' })).statusCode).toBe(401);
    for (let i = 0; i < 2; i++) expect((await phone.send('POST', '/api/tour')).statusCode).toBe(200);
    expect(await toured(as((await signIn('ann')).cookie!))).toBe(true);
    expect(await toured(boss)).toBe(false);
  });

  it('knows a person by GitHub\'s number when their login changes, and only shows GitHub\'s own pictures', async () => {
    const r = await signIn('ann-renamed');
    expect(r.location).toBe('/');
    expect((await as(r.cookie!).get('/api/session')).json()).toMatchObject({ me: { login: 'annie', avatar: null, collection: { slug: 'ann-b' } } });
    expect(db.prepare('SELECT COUNT(*) AS n FROM users WHERE github_id = 2').get()).toEqual({ n: 1 });
  });

  it('puts someone invited to join a collection into that collection', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/admin/invites', { login: 'partner', join: true });
    const r = await signIn('partner');
    expect((await as(r.cookie!).get('/api/session')).json()).toMatchObject({ careful: false, me: { login: 'partner', admin: false, collection: { slug: 'ours' } } });
  });

  it('keeps the invitations to admins', async () => {
    const ann = as((await signIn('ann')).cookie!);
    expect((await ann.get('/api/admin/people')).statusCode).toBe(403);
    expect((await ann.send('POST', '/api/admin/invites', { login: 'friend' })).statusCode).toBe(403);
    expect((await ann.send('DELETE', '/api/admin/users/1')).statusCode).toBe(403);
    const boss = as((await signIn('boss')).cookie!);
    expect((await boss.send('POST', '/api/admin/invites', { login: 'not a login!' })).statusCode).toBe(400);
    const list = (await boss.get('/api/admin/people')).json();
    expect(list.users.map((u: { login: string }) => u.login)).toEqual(['Boss', 'Ann-B', 'partner']);
    expect(list.users[0]).toMatchObject({ you: true, collection: 'Our binder' });
  });

  it('never sends the GitHub token anywhere but GitHub, and keeps none of it', async () => {
    expect(JSON.stringify(db.prepare('SELECT * FROM users').all()) + JSON.stringify(db.prepare('SELECT * FROM sessions').all())).not.toContain('token-for');
    expect(asked.filter((u) => u.includes('github')).every((u) => u === 'https://github.com/login/oauth/access_token' || u === 'https://api.github.com/user')).toBe(true);
  });
});

describe('each collection has its own cards', () => {
  let boss: ReturnType<typeof as>;
  let ann: ReturnType<typeof as>;
  beforeAll(async () => {
    boss = as((await signIn('boss')).cookie!);
    ann = as((await signIn('ann')).cookie!);
  });
  const prices = () => db.prepare('SELECT card_id, variant, p FROM prices ORDER BY card_id, variant').all();

  it('lets two collections hold the same card with their own notes', async () => {
    expect((await boss.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' })).statusCode).toBe(200);
    expect((await ann.send('POST', '/api/cards', { id: 'sv1-1', list: 'wish' })).statusCode).toBe(200);
    await boss.send('PATCH', '/api/cards/sv1-1', { note: "boss's note", target: 5 });
    await ann.send('PATCH', '/api/cards/sv1-1', { note: "ann's note" });
    const [b, a] = [(await boss.get('/api/cards')).json(), (await ann.get('/api/cards')).json()];
    expect(b).toHaveLength(1);
    expect(a).toHaveLength(1);
    expect(b[0]).toMatchObject({ id: 'sv1-1', list: 'binder', note: "boss's note", target: 5 });
    expect(a[0]).toMatchObject({ id: 'sv1-1', list: 'wish', note: "ann's note", target: null });
    expect((await ann.get('/api/cards/sv1-1')).json().note).toBe("ann's note");
    // One price history between them: the dearest printing (Normal), read once.
    expect(prices()).toEqual([{ card_id: 'sv1-1', variant: 'normal', p: 1.5 }]);
    expect(a[0].trend.now).toBe(1.5);
  });

  it('counts a card moved to the other list, either way, as newly added there', async () => {
    const old = '2026-01-02T03:04:05.000Z';
    const age = () => db.prepare("UPDATE cards SET added_at = ? WHERE id = 'sv1-1'").run(old);
    const added = async (who: typeof boss) => ((await who.get('/api/cards')).json() as { id: string; addedAt: string }[]).find((c) => c.id === 'sv1-1')!.addedAt;
    age();
    // Anything else about the card, or the list it is on already, leaves the date alone.
    await boss.send('PATCH', '/api/cards/sv1-1', { note: "boss's note", list: 'binder', qty: 1 });
    expect(await added(boss)).toBe(old);
    for (const list of ['wish', 'binder']) {
      age();
      const began = new Date().toISOString();
      expect((await boss.send('PATCH', '/api/cards/sv1-1', { list })).json()).toMatchObject({ list, note: "boss's note", target: 5 });
      expect((await added(boss)) >= began).toBe(true);
    }
    // Someone else's copy of the same card keeps its own date.
    expect(await added(ann)).toBe(old);
  });

  it("does not show one collection another's card", async () => {
    await boss.send('POST', '/api/cards', { id: 'sv1-2', list: 'binder' });
    expect((await ann.get('/api/cards/sv1-2')).statusCode).toBe(404);
    expect((await ann.send('PATCH', '/api/cards/sv1-2', { note: 'mine now' })).statusCode).toBe(404);
    await ann.send('DELETE', '/api/cards/sv1-2');
    expect((await boss.get('/api/cards/sv1-2')).json()).toMatchObject({ id: 'sv1-2', note: '' });
    // Looked at from outside, it is a card like any other: not saved, no notes.
    expect((await ann.get('/api/look/sv1-2')).json()).toMatchObject({ saved: false, note: '' });
  });

  it("removing one collection's card leaves the other's, and the prices", async () => {
    expect((await ann.send('DELETE', '/api/cards/sv1-1')).json()).toEqual({ ok: true });
    expect((await ann.get('/api/cards')).json()).toEqual([]);
    expect((await boss.get('/api/cards/sv1-1')).json()).toMatchObject({ note: "boss's note", list: 'binder' });
    expect(prices()).toContainEqual({ card_id: 'sv1-1', variant: 'normal', p: 1.5 });
  });

  it('keeps a printing\'s prices while anyone has it, and drops them with its last card', async () => {
    await ann.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' });
    // Ann's is the reverse holo: its own price, and the first printing's untouched.
    expect((await ann.send('PATCH', '/api/cards/sv1-1', { variant: 'Reverse Holofoil' })).json()).toMatchObject({ variant: 'Reverse Holofoil', trend: { now: 0.75 } });
    expect((await boss.get('/api/cards/sv1-1')).json()).toMatchObject({ variant: 'Normal', trend: { now: 1.5 } });
    expect(prices().filter((p) => p.card_id === 'sv1-1')).toEqual([
      { card_id: 'sv1-1', variant: 'normal', p: 1.5 },
      { card_id: 'sv1-1', variant: 'reverseholofoil', p: 0.75 },
    ]);
    // A printing the card doesn't come in is ignored.
    expect((await ann.send('PATCH', '/api/cards/sv1-1', { variant: 'Made Up' })).json().variant).toBe('Reverse Holofoil');
    await boss.send('DELETE', '/api/cards/sv1-1');
    expect(prices().filter((p) => p.card_id === 'sv1-1')).toEqual([{ card_id: 'sv1-1', variant: 'reverseholofoil', p: 0.75 }]);
    await ann.send('DELETE', '/api/cards/sv1-1');
    expect(prices().filter((p) => p.card_id === 'sv1-1')).toEqual([]);
  });

  it('keeps pages, nicknames and the export apart', async () => {
    await boss.send('PUT', '/api/pages', { pages: [{ title: 'Starters', size: 4, slots: ['sv1-2', null, null, null] }] });
    expect((await boss.get('/api/pages')).json()).toEqual([{ title: 'Starters', size: 4, slots: ['sv1-2', null, null, null], shown: false }]);
    expect((await ann.get('/api/pages')).json()).toEqual([]);
    // Ann can't put Boss's card in her pages.
    expect((await ann.send('PUT', '/api/pages', { pages: [{ title: 'x', size: 4, slots: ['sv1-2', null, null, null] }] })).json()).toEqual([{ title: 'x', size: 4, slots: [null, null, null, null], shown: false }]);
    // Nicknames are one list the owners keep: Ann can read it but not change it.
    expect((await ann.send('POST', '/api/nicknames', { nick: 'grass cat', pokemon: 'Sprigatito' })).statusCode).toBe(403);
    await boss.send('POST', '/api/nicknames', { nick: 'grass cat', pokemon: 'Sprigatito' });
    const seen = (await ann.get('/api/nicknames')).json() as { nick: string; name: string; added: boolean }[];
    expect(seen).toContainEqual({ nick: 'grass cat', name: 'Sprigatito', added: true });
    expect(seen.some((n) => !n.added)).toBe(true);
    expect((await ann.send('DELETE', '/api/nicknames?nick=grass%20cat')).statusCode).toBe(403);
    expect((await boss.get('/api/export')).json().cards.map((c: { id: string }) => c.id)).toEqual(['sv1-2']);
    expect((await ann.get('/api/export')).json().cards).toEqual([]);
  });

  it('keeps the careful photo reader for collection 1', async () => {
    const photo = { method: 'POST' as const, headers: { 'content-type': 'image/jpeg' }, payload: Buffer.alloc(2000, 1) };
    const mine = await app.inject({ ...photo, url: '/api/scan?deep=1', headers: { ...photo.headers, cookie: (await signIn('ann')).cookie! } });
    // 501 means the scanner isn't built on this machine at all, which is decided first.
    expect([403, 501]).toContain(mine.statusCode);
  });
});

describe('removing a person', () => {
  it('signs them out and keeps their cards; a request from another site is refused', async () => {
    const boss = as((await signIn('boss')).cookie!);
    const annCookie = (await signIn('ann')).cookie!;
    const ann = as(annCookie);
    await ann.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' });
    expect((await app.inject({ method: 'POST', url: '/api/cards', headers: { cookie: annCookie, 'sec-fetch-site': 'cross-site' }, payload: { id: 'sv1-2' } })).statusCode).toBe(403);
    const annId = (db.prepare('SELECT id, owner_id FROM users WHERE github_id = 2').get() as { id: number; owner_id: number });
    expect((await boss.send('DELETE', `/api/admin/users/${annId.id}`)).statusCode).toBe(200);
    expect((await ann.get('/api/cards')).statusCode).toBe(401);
    expect(db.prepare('SELECT COUNT(*) AS n FROM cards WHERE owner = ?').get(annId.owner_id)).toEqual({ n: 1 });
    // No longer invited, so GitHub alone doesn't bring them back.
    expect((await signIn('ann')).location).toBe('/?denied=1');
    expect((await boss.send('DELETE', `/api/admin/users/${(db.prepare('SELECT id FROM users WHERE github_id = 1').get() as { id: number }).id}`)).statusCode).toBe(400);
  });
});
