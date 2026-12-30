import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Profiles, shown pages, friends and sharing one collection (docs/SOCIAL-DESIGN.md), end to end
 * against a new database in a temporary folder with the network replaced. Each rule about who sees
 * what is asked from four places: a member who is a stranger to the collection, a friend of it,
 * someone inside it, and a visitor who isn't signed in.
 */
const dir = mkdtempSync(join(tmpdir(), 'wishlist-social-'));

const github: Record<string, { id: number; login: string; avatar_url?: string }> = {
  boss: { id: 1, login: 'Boss', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
  wife: { id: 2, login: 'wife', avatar_url: 'https://avatars.githubusercontent.com/u/2?v=4' },
  friend: { id: 3, login: 'friend' },
  stranger: { id: 4, login: 'stranger' },
  mover: { id: 5, login: 'mover' },
  third: { id: 6, login: 'third' },
  fourth: { id: 7, login: 'fourth' },
  fifth: { id: 8, login: 'fifth' },
  pest: { id: 9, login: 'pest' },
  nobody: { id: 10, login: 'nobody' },
};
const cardNames: Record<string, string> = { 'sv1-1': 'Sprigatito', 'sv1-2': 'Floragato', 'sv1-3': 'Meowscarada', 'sv2-1': 'Pineco' };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === 'https://github.com/login/oauth/access_token') {
    const body = JSON.parse(String(init?.body)) as { code: string };
    return github[body.code] ? json({ access_token: `token-for-${body.code}` }) : json({ error: 'bad_verification_code' });
  }
  if (url === 'https://api.github.com/user') {
    const code = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer token-for-', '');
    return github[code] ? json(github[code]) : json({}, 401);
  }
  const card = /api\.tcgdex\.net\/v2\/en\/cards\/([^/?]+)$/.exec(url)?.[1];
  if (card && cardNames[card]) {
    const set = card.split('-')[0]!;
    return json({ id: card, name: cardNames[card], localId: card.split('-')[1], rarity: 'Common', image: `https://assets.tcgdex.net/en/sv/${set}/${card}`, set: { id: set, name: set === 'sv1' ? 'Scarlet & Violet' : 'Paldea Evolved' }, pricing: { tcgplayer: { normal: { productId: 100, marketPrice: card === 'sv1-3' ? 20 : 1.5, lowPrice: 1 } } } });
  }
  return json({ error: 'not in this test' }, 404);
});

type App = (typeof import('./index.ts'))['app'];
let app: App;
let db: (typeof import('./db.ts'))['db'];
let limits: typeof import('./limits.ts');

const cookiesOf = (res: { headers: Record<string, unknown> }) => ([] as string[]).concat((res.headers['set-cookie'] as string | string[] | undefined) ?? []);
const valueOf = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`))?.split(';')[0];

/** Walks the GitHub sign-in as a browser would: the session cookie if let in, the "asking" cookie if not. */
async function signIn(code: string) {
  const start = await app.inject({ method: 'GET', url: '/api/auth/github' });
  const to = new URL(String(start.headers.location));
  const back = await app.inject({ method: 'GET', url: `/api/auth/github/callback?code=${code}&state=${to.searchParams.get('state')}`, headers: { cookie: valueOf(cookiesOf(start), 'wl_oauth')! } });
  return { location: String(back.headers.location), cookie: valueOf(cookiesOf(back), 'wl_session') ?? null, asking: valueOf(cookiesOf(back), 'wl_asking') ?? null };
}
const as = (cookie: string) => ({
  get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
  send: (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: object) => app.inject({ method, url, headers: { cookie }, ...(body ? { payload: body } : {}) }),
});
type Who = ReturnType<typeof as>;
const count = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const invited = async (code: string) => {
  await boss.send('POST', '/api/admin/invites', { login: github[code]!.login });
  return as((await signIn(code)).cookie!);
};
const slugs = async (who: Who) => ((await who.get('/api/people')).json() as { slug: string }[]).map((p) => p.slug);
const newLink = async (who: Who) => ((await who.send('POST', '/api/household/link')).json() as { token: string }).token;

let boss: Who;
let friend: Who;
let stranger: Who;
const out = { get: (url: string) => app.inject({ method: 'GET', url }), send: (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: object) => app.inject({ method, url, ...(body ? { payload: body } : {}) }) };

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  process.env.GITHUB_CLIENT_ID = 'test-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  process.env.ADMIN_GITHUB = 'boss';
  vi.stubGlobal('fetch', fakeFetch);
  ({ app } = await import('./index.ts'));
  ({ db } = await import('./db.ts'));
  limits = await import('./limits.ts');
  await app.ready();
  boss = as((await signIn('boss')).cookie!);
  friend = await invited('friend');
  stranger = await invited('stranger');
  // The household: three cards in the binder (one with a note and a target), one on the wish list, two pages.
  for (const id of ['sv1-1', 'sv1-2', 'sv1-3']) await boss.send('POST', '/api/cards', { id, list: 'binder' });
  await boss.send('POST', '/api/cards', { id: 'sv2-1', list: 'wish' });
  await boss.send('PATCH', '/api/cards/sv1-2', { note: 'bought in Osaka', target: 3, qty: 2, want: 3 });
  await boss.send('PATCH', '/api/cards/sv2-1', { note: 'wanted badly' });
  await boss.send('PUT', '/api/pages', { pages: [{ title: 'Private page', size: 4, slots: ['sv1-1', null, null, null], shown: false }, { title: 'Starters', size: 4, slots: ['sv1-2', null, null, null], shown: true }] });
  await friend.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' });
});
beforeEach(() => limits.forgetAll());
afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('nothing is shown until a profile is switched on', () => {
  it('lists nobody and answers for every collection as for none', async () => {
    for (const who of [boss, friend, stranger]) expect((await who.get('/api/people')).json()).toEqual([]);
    for (const url of ['/api/people/ours', '/api/people/ours/binder', '/api/people/friend', '/api/people/no-such-one', '/api/people/no-such-one/binder']) {
      const res = await stranger.get(url);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: "There's no profile there." });
    }
    expect((await stranger.send('POST', '/api/friends/ours')).statusCode).toBe(404);
    expect(count('SELECT COUNT(*) AS n FROM friends')).toBe(0);
  });

  it('shows you your own, as others would get it, and your own binder', async () => {
    expect((await boss.get('/api/people/ours')).json()).toMatchObject({ you: true, slug: 'ours', binder: true, value: null });
    expect((await boss.get('/api/people/ours/binder')).statusCode).toBe(200);
  });

  it('needs a session for every one of these routes', async () => {
    const routes: ['GET' | 'POST' | 'PATCH' | 'DELETE', string, object?][] = [
      ['GET', '/api/people'],
      ['GET', '/api/people/ours'],
      ['GET', '/api/people/ours/binder'],
      ['POST', '/api/friends/ours'],
      ['DELETE', '/api/friends/ours'],
      ['PATCH', '/api/collection', { profile: true }],
      ['GET', '/api/household'],
      ['POST', '/api/household/link'],
      ['DELETE', '/api/household/link'],
      ['POST', '/api/household/leave', { confirm: true }],
      ['POST', '/api/household/peek', { token: 'x'.repeat(43) }],
      ['POST', '/api/household/join', { token: 'x'.repeat(43) }],
    ];
    for (const [method, url, body] of routes) {
      const res = method === 'GET' ? await out.get(url) : await out.send(method, url, body);
      expect([url, res.statusCode]).toEqual([url, 401]);
    }
  });
});

describe('a profile, to a member who is a stranger', () => {
  beforeAll(async () => {
    expect((await boss.send('PATCH', '/api/collection', { profile: true, name: '  The \u202EBosses\u200B ', favourite: 'sv1-3', binderFor: 'friends' })).json()).toEqual({ name: 'The Bosses', slug: 'ours', profile: true, binderFor: 'friends', showValue: false, favourite: 'sv1-3' });
  });

  it('is listed with what was chosen and nothing else', async () => {
    expect((await stranger.get('/api/people')).json()).toEqual([
      { name: 'The Bosses', slug: 'ours', avatars: ['https://avatars.githubusercontent.com/u/1?v=4'], cards: 4, sets: 1, value: null, friend: 'none', binder: false, favourite: { id: 'sv1-3', image: 'https://assets.tcgdex.net/en/sv/sv1/sv1-3', name: 'Meowscarada' }, preview: [{ id: 'sv1-2', image: 'https://assets.tcgdex.net/en/sv/sv1/sv1-2' }] },
    ]);
    // Not to itself.
    expect(await slugs(boss)).toEqual([]);
  });

  it('shows the favourite and the shown page: no other page, no quantity, note, target, wish list or worth', async () => {
    const res = await stranger.get('/api/people/ours');
    const p = res.json();
    expect(p).toMatchObject({ name: 'The Bosses', you: false, cards: 4, sets: 1, value: null, friend: 'none', binder: false });
    expect(p.pages).toEqual([{ title: 'Starters', size: 4, slots: ['sv1-2', null, null, null] }]);
    expect(p.shown.map((c: { id: string }) => c.id)).toEqual(['sv1-2']);
    expect(p.shown[0]).toMatchObject({ qty: 1, note: '', target: null, want: 1, addedAt: '' });
    expect(p.favourite).toMatchObject({ id: 'sv1-3', qty: 1, note: '' });
    for (const hidden of ['Osaka', 'Private page', 'sv1-1', 'sv2-1', 'wanted badly', 'Boss"', 'history']) expect(res.body).not.toContain(hidden);
    expect((await stranger.get('/api/people')).body).not.toContain('Osaka');
  });

  it('keeps the whole binder shut, with the answer a missing one gets', async () => {
    const res = await stranger.get('/api/people/ours/binder');
    expect([res.statusCode, res.json()]).toEqual([404, { error: "There's no profile there." }]);
  });

  it('shows the worth only when that is switched on', async () => {
    await boss.send('PATCH', '/api/collection', { showValue: true });
    expect((await stranger.get('/api/people/ours')).json().value).toBe(1.5 + 2 * 1.5 + 20);
    expect(((await stranger.get('/api/people')).json() as { value: number }[])[0]!.value).toBe(24.5);
    await boss.send('PATCH', '/api/collection', { showValue: false });
    expect((await stranger.get('/api/people/ours')).json().value).toBeNull();
  });

  it('is read-only: a stranger changes nothing of it', async () => {
    for (const [method, url] of [['DELETE', '/api/people/ours'], ['PATCH', '/api/people/ours'], ['PUT', '/api/people/ours/binder']] as const) expect((await stranger.send(method, url, {})).statusCode).toBe(404);
    await stranger.send('PATCH', '/api/collection', { favourite: null, profile: false });
    expect((await boss.get('/api/session')).json().me.collection).toMatchObject({ profile: true, favourite: 'sv1-3' });
  });
});

describe('what a collection may set', () => {
  it('takes a favourite only from its own binder', async () => {
    for (const favourite of ['sv2-1', 'no-such', '../../etc', 'a'.repeat(80), 7, {}]) expect((await boss.send('PATCH', '/api/collection', { favourite })).statusCode).toBe(400);
    // The friend has sv1-1; the stranger has nothing.
    expect((await stranger.send('PATCH', '/api/collection', { favourite: 'sv1-1' })).statusCode).toBe(400);
    expect((await boss.get('/api/session')).json().me.collection.favourite).toBe('sv1-3');
  });

  it('refuses any other answer to who may open the binder', async () => {
    for (const binderFor of ['all', '', 'Everyone', 1, null]) expect((await boss.send('PATCH', '/api/collection', { binderFor })).statusCode).toBe(400);
    expect((await boss.get('/api/session')).json().me.collection.binderFor).toBe('friends');
  });

  it('shows three pages at most, in page order, with titles as plain text', async () => {
    const page = (title: string, shown: boolean) => ({ title, size: 4, slots: [null, null, null, null], shown });
    const saved = (await stranger.send('PUT', '/api/pages', { pages: [page('one\u202E\u0007', true), page('two', true), page('three', false), page('four', true), page('five', true)] })).json() as { title: string; shown: boolean }[];
    expect(saved.map((p) => [p.title, p.shown])).toEqual([['one', true], ['two', true], ['three', false], ['four', true], ['five', false]]);
    await stranger.send('PATCH', '/api/collection', { profile: true });
    expect(((await boss.get('/api/people/stranger')).json().pages as { title: string }[]).map((p) => p.title)).toEqual(['one', 'two', 'four']);
    // A save from a build that knows nothing of shown pages leaves them as they were.
    const old = (await stranger.send('PUT', '/api/pages', { pages: [{ title: 'one', size: 9, slots: [] }, { title: 'two', size: 4, slots: [] }] })).json() as { shown: boolean }[];
    expect(old.map((p) => p.shown)).toEqual([true, true]);
    await stranger.send('PATCH', '/api/collection', { profile: false });
    await stranger.send('PUT', '/api/pages', { pages: [] });
  });

  it('a favourite that has left the binder is no longer shown', async () => {
    await boss.send('PATCH', '/api/cards/sv1-3', { list: 'wish' });
    expect((await stranger.get('/api/people/ours')).json().favourite).toBeNull();
    expect((await stranger.get('/api/people/ours')).body).not.toContain('sv1-3');
    await boss.send('PATCH', '/api/cards/sv1-3', { list: 'binder' });
    expect((await stranger.get('/api/people/ours')).json().favourite.id).toBe('sv1-3');
  });

  it('the old single switch still means what it meant', async () => {
    expect((await friend.send('PATCH', '/api/collection', { shared: true })).json()).toMatchObject({ profile: true, binderFor: 'everyone', showValue: true });
    expect(db.prepare("SELECT shared FROM owners WHERE slug = 'friend'").get()).toEqual({ shared: 1 });
    expect((await stranger.get('/api/people/friend/binder')).statusCode).toBe(200);
    expect((await friend.send('PATCH', '/api/collection', { shared: false })).json()).toMatchObject({ profile: false });
    expect(db.prepare("SELECT shared FROM owners WHERE slug = 'friend'").get()).toEqual({ shared: 0 });
    expect((await stranger.get('/api/people/friend/binder')).statusCode).toBe(404);
    await friend.send('PATCH', '/api/collection', { binderFor: 'nobody', showValue: false });
  });
});

describe('friends', () => {
  it('needs both profiles on, and a real profile to ask', async () => {
    expect((await friend.send('POST', '/api/friends/ours')).statusCode).toBe(403);
    await friend.send('PATCH', '/api/collection', { profile: true });
    for (const slug of ['friend', 'stranger', 'no-such-one', 'Ours', 'a b', '%2e%2e']) expect((await friend.send('POST', `/api/friends/${slug}`)).statusCode).toBe(404);
    expect(count('SELECT COUNT(*) AS n FROM friends')).toBe(0);
  });

  it('is asked, seen by the one asked, and by nobody else', async () => {
    expect((await friend.send('POST', '/api/friends/ours')).json()).toEqual({ friend: 'asked' });
    expect((await friend.send('POST', '/api/friends/ours')).json()).toEqual({ friend: 'asked' });
    expect(count('SELECT COUNT(*) AS n FROM friends')).toBe(1);
    expect((await boss.get('/api/people')).json()).toMatchObject([{ slug: 'friend', friend: 'asking' }]);
    expect((await friend.get('/api/people/ours')).json()).toMatchObject({ friend: 'asked', binder: false });
    expect((await stranger.get('/api/people')).json().map((p: { slug: string; friend: string }) => [p.slug, p.friend])).toEqual([['friend', 'none'], ['ours', 'none']]);
    // Asking opens nothing.
    expect((await friend.get('/api/people/ours/binder')).statusCode).toBe(404);
  });

  it('once accepted, opens the whole binder to the friend: quantities and every page, never notes, targets or the wish list', async () => {
    expect((await boss.send('POST', '/api/friends/friend')).json()).toEqual({ friend: 'friends' });
    expect((await friend.get('/api/people')).json()).toMatchObject([{ slug: 'ours', friend: 'friends', binder: true }]);
    const res = await friend.get('/api/people/ours/binder');
    const binder = res.json();
    expect(binder).toMatchObject({ name: 'The Bosses', showValue: false });
    expect(binder.cards.map((c: { id: string; qty: number }) => [c.id, c.qty]).sort()).toEqual([['sv1-1', 1], ['sv1-2', 2], ['sv1-3', 1]]);
    expect(binder.pages).toEqual([{ title: 'Private page', size: 4, slots: ['sv1-1', null, null, null] }, { title: 'Starters', size: 4, slots: ['sv1-2', null, null, null] }]);
    for (const hidden of ['Osaka', 'sv2-1', 'wanted badly', '"target":3', '"want":3', 'history']) expect(res.body).not.toContain(hidden);
    expect(binder.cards.every((c: { note: string; target: null; addedAt: string }) => c.note === '' && c.target === null && c.addedAt === '')).toBe(true);
  });

  it('stays shut to a stranger and to a visitor', async () => {
    expect((await stranger.get('/api/people/ours/binder')).statusCode).toBe(404);
    expect((await out.get('/api/people/ours/binder')).statusCode).toBe(401);
    expect((await stranger.get('/api/people/ours')).json()).toMatchObject({ friend: 'none', binder: false });
  });

  it('counts only while both can be seen', async () => {
    await friend.send('PATCH', '/api/collection', { profile: false });
    expect((await friend.get('/api/people/ours/binder')).statusCode).toBe(404);
    expect(await slugs(boss)).toEqual([]);
    await friend.send('PATCH', '/api/collection', { profile: true });
    expect((await friend.get('/api/people/ours/binder')).statusCode).toBe(200);
  });

  it('follows who may open the binder: everyone, friends, nobody', async () => {
    await boss.send('PATCH', '/api/collection', { binderFor: 'everyone' });
    expect((await stranger.get('/api/people/ours/binder')).statusCode).toBe(200);
    expect(db.prepare('SELECT shared FROM owners WHERE id = 1').get()).toEqual({ shared: 1 });
    await boss.send('PATCH', '/api/collection', { binderFor: 'nobody' });
    for (const who of [stranger, friend]) expect((await who.get('/api/people/ours/binder')).statusCode).toBe(404);
    expect((await boss.get('/api/people/ours/binder')).statusCode).toBe(200);
    expect(db.prepare('SELECT shared FROM owners WHERE id = 1').get()).toEqual({ shared: 0 });
    await boss.send('PATCH', '/api/collection', { binderFor: 'friends' });
  });

  it('ends from either side, and the binder shuts again', async () => {
    expect((await friend.send('DELETE', '/api/friends/ours')).json()).toEqual({ friend: 'none' });
    expect((await friend.get('/api/people/ours/binder')).statusCode).toBe(404);
    // The same answer whether or not there is anyone there.
    expect((await friend.send('DELETE', '/api/friends/no-such-one')).json()).toEqual({ friend: 'none' });
    expect(count('SELECT COUNT(*) AS n FROM friends')).toBe(0);
  });

  it('a request waiting is dropped when either profile is switched off', async () => {
    await friend.send('POST', '/api/friends/ours');
    await friend.send('PATCH', '/api/collection', { profile: false });
    expect(count('SELECT COUNT(*) AS n FROM friends')).toBe(0);
    await friend.send('PATCH', '/api/collection', { profile: true });
  });

  it('only so many requests an hour from one collection', async () => {
    for (let i = 0; i < 20; i++) {
      expect((await friend.send('POST', '/api/friends/ours')).statusCode).toBe(200);
      await friend.send('DELETE', '/api/friends/ours');
    }
    expect((await friend.send('POST', '/api/friends/ours')).statusCode).toBe(429);
    expect(count('SELECT COUNT(*) AS n FROM friends')).toBe(0);
    limits.forgetAll();
    await friend.send('POST', '/api/friends/ours');
    await boss.send('POST', '/api/friends/friend');
  });
});

describe('sharing one collection', () => {
  let wife: Who;
  let token: string;

  it('any member makes one link at a time; it is shown once and kept only as a hash', async () => {
    const made = (await boss.send('POST', '/api/household/link')).json();
    token = made.token;
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(made).toMatchObject({ members: [{ name: 'Boss', you: true }], max: 4, canInvite: true, canLeave: false });
    const seen = await boss.get('/api/household');
    expect(seen.json().link.expires > new Date().toISOString()).toBe(true);
    expect(seen.body).not.toContain(token);
    expect(JSON.stringify(db.prepare('SELECT * FROM join_links').all())).not.toContain(token);
    // A new link replaces the old one.
    const second = await newLink(boss);
    expect(count('SELECT COUNT(*) AS n FROM join_links')).toBe(1);
    expect((await friend.send('POST', '/api/household/peek', { token })).statusCode).toBe(404);
    token = second;
  });

  it('tells nothing of a link to someone who has not signed in, or who guesses', async () => {
    expect((await out.send('POST', '/api/household/peek', { token })).statusCode).toBe(401);
    expect((await out.send('POST', '/api/household/join', { token })).statusCode).toBe(401);
    for (const guess of ['', 'short', 'x'.repeat(43), `${token}x`, '../' + token, 12, null, { $ne: '' }]) {
      expect((await friend.send('POST', '/api/household/peek', { token: guess })).statusCode).toBe(404);
      expect((await friend.send('POST', '/api/household/join', { token: guess })).statusCode).toBe(404);
    }
    limits.forgetAll();
    for (let i = 0; i < 20; i++) await friend.send('POST', '/api/household/peek', { token: 'x'.repeat(43) });
    expect((await friend.send('POST', '/api/household/peek', { token })).statusCode).toBe(429);
    expect((await friend.send('POST', '/api/household/join', { token })).statusCode).toBe(429);
  });

  it('lets in someone who signed in but was never invited, as themselves, into that collection', async () => {
    const knock = await signIn('wife');
    expect([knock.location, knock.cookie]).toEqual(['/?denied=1', null]);
    const asking = as(knock.asking!);
    expect((await asking.send('POST', '/api/household/peek', { token })).json()).toEqual({ name: 'The Bosses', avatars: ['https://avatars.githubusercontent.com/u/1?v=4'], already: false, full: false, leaving: false, yours: 0 });
    expect((await asking.get('/api/cards')).statusCode).toBe(401);
    const joined = await asking.send('POST', '/api/household/join', { token });
    expect(joined.statusCode).toBe(200);
    wife = as(valueOf(cookiesOf(joined), 'wl_session')!);
    expect((await wife.get('/api/session')).json().me).toMatchObject({ login: 'wife', admin: false, collection: { slug: 'ours', name: 'The Bosses' } });
    expect(db.prepare("SELECT owner_id, admin FROM users WHERE login = 'wife'").get()).toEqual({ owner_id: 1, admin: 0 });
    // And from then on by signing in.
    expect((await signIn('wife')).location).toBe('/');
  });

  it('the two of them have the same lists, notes and all, and one profile and one set of friends', async () => {
    expect((await wife.get('/api/cards')).json()).toHaveLength(4);
    expect((await wife.get('/api/cards/sv1-2')).json().note).toBe('bought in Osaka');
    await wife.send('PATCH', '/api/cards/sv1-1', { note: 'from her' });
    expect((await boss.get('/api/cards/sv1-1')).json().note).toBe('from her');
    expect((await wife.get('/api/pages')).json()).toHaveLength(2);
    expect((await wife.get('/api/people')).json()).toMatchObject([{ slug: 'friend', friend: 'friends' }]);
    expect((await wife.get('/api/people/ours')).json()).toMatchObject({ you: true });
    expect((await stranger.get('/api/people/ours')).json().avatars).toEqual(['https://avatars.githubusercontent.com/u/1?v=4', 'https://avatars.githubusercontent.com/u/2?v=4']);
    expect((await wife.get('/api/household')).json()).toMatchObject({ members: [{ name: 'Boss', you: false }, { name: 'wife', you: true }], link: null, canLeave: true });
    // She is in the household, not an admin of the site.
    expect((await wife.get('/api/admin/people')).statusCode).toBe(403);
  });

  it('a price check goes to someone on the same lists or to a friend, and to nobody else', async () => {
    const pilesOf = async (who: Who) => (await who.get('/api/piles')).json() as { received: { id: number; from: string; cards: { id: string; name: string }[] }[]; to: { member?: number; friend?: string; name: string }[] };
    const idOf = (login: string) => (db.prepare('SELECT id FROM users WHERE login = ?').get(login) as { id: number }).id;
    expect((await out.get('/api/piles')).statusCode).toBe(401);
    expect((await pilesOf(boss)).to).toEqual([{ member: idOf('wife'), name: 'wife', avatars: expect.any(Array) }, { friend: 'friend', name: 'friend', avatars: [] }]);
    expect((await pilesOf(stranger)).to).toEqual([]);
    // Across the table: she picked them, he buys them. What arrives is looked up by the server, not taken from her.
    expect((await wife.send('POST', '/api/piles', { member: idOf('Boss'), ids: ['sv1-1', 'sv1-3'], cards: [{ name: 'made up' }] })).statusCode).toBe(200);
    const got = (await pilesOf(boss)).received;
    expect(got).toMatchObject([{ from: 'wife', cards: [{ id: 'sv1-1', name: 'Sprigatito' }, { id: 'sv1-3', name: 'Meowscarada' }] }]);
    expect(JSON.stringify(got)).not.toMatch(/from her|Osaka|made up/);
    // A newer one takes the place of the last. It is his alone: she and a friend don't see it, or get rid of it.
    await wife.send('POST', '/api/piles', { member: idOf('Boss'), ids: ['sv2-1'] });
    const [one, ...more] = (await pilesOf(boss)).received;
    expect([one!.cards.map((c) => c.id), more]).toEqual([['sv2-1'], []]);
    expect((await pilesOf(wife)).received).toEqual([]);
    await friend.send('DELETE', `/api/piles/${one!.id}`);
    expect((await pilesOf(boss)).received).toHaveLength(1);
    await boss.send('DELETE', `/api/piles/${one!.id}`);
    expect((await pilesOf(boss)).received).toEqual([]);
    // A friend's goes to everyone on those lists, under the friend's profile name.
    expect((await friend.send('POST', '/api/piles', { friend: 'ours', ids: ['sv1-2'] })).json()).toEqual({ ok: true, to: 2 });
    for (const who of [boss, wife]) expect((await pilesOf(who)).received).toMatchObject([{ from: 'friend' }]);
    // Nobody else: a stranger, by either way in; someone else's housemate; yourself; nonsense.
    for (const to of [{ friend: 'ours' }, { member: idOf('Boss') }, { friend: 'no-such-one' }, { member: 'x' }, {}]) expect((await stranger.send('POST', '/api/piles', { ...to, ids: ['sv1-1'] })).statusCode).toBe(404);
    expect((await boss.send('POST', '/api/piles', { member: idOf('Boss'), ids: ['sv1-1'] })).statusCode).toBe(404);
    for (const ids of [undefined, [], 'sv1-1', ['../x'], [{}], Array.from({ length: 61 }, (_, i) => `sv1-${i}`)]) expect((await boss.send('POST', '/api/piles', { friend: 'friend', ids })).statusCode).toBe(400);
    // A profile switched off ends it at once, for what is waiting too.
    await friend.send('PATCH', '/api/collection', { profile: false });
    expect((await pilesOf(boss)).received).toEqual([]);
    expect((await boss.send('POST', '/api/piles', { friend: 'friend', ids: ['sv1-1'] })).statusCode).toBe(404);
    await friend.send('PATCH', '/api/collection', { profile: true });
    db.exec("UPDATE piles SET sent_at = '2020-01-01T00:00:00.000Z'");
    expect((await pilesOf(boss)).received).toEqual([]);
    db.exec('DELETE FROM piles');
  });

  it('knows the TCGplayer listing of each card on a price check', async () => {
    expect((await friend.get('/api/listings?ids=sv1-1,sv1-3,sv9-9')).json()).toEqual({ 'sv1-1': 100, 'sv1-3': 100, 'sv9-9': null });
  });

  it('says, to someone who shares lists already, that joining means leaving those', async () => {
    const theirs = await newLink(friend);
    expect((await wife.send('POST', '/api/household/peek', { token: theirs })).json()).toMatchObject({ name: 'friend', leaving: true, yours: 0 });
    expect((await stranger.send('POST', '/api/household/peek', { token: theirs })).json()).toMatchObject({ leaving: false });
    await friend.send('DELETE', '/api/household/link');
  });

  it('a link works once', async () => {
    const knock = await signIn('nobody');
    expect((await as(knock.asking!).send('POST', '/api/household/join', { token })).statusCode).toBe(404);
    expect((await friend.send('POST', '/api/household/join', { token })).statusCode).toBe(404);
    expect(count("SELECT COUNT(*) AS n FROM users WHERE login = 'nobody'")).toBe(0);
  });

  it('someone an admin blocked is not let in by a link', async () => {
    const knock = await signIn('pest');
    await as(knock.asking!).send('POST', '/api/join', { note: 'hi' });
    const id = (db.prepare("SELECT id FROM requests WHERE login = 'pest'").get() as { id: number }).id;
    await boss.send('POST', `/api/admin/requests/${id}`, { action: 'block' });
    const link = await newLink(boss);
    expect((await as(knock.asking!).send('POST', '/api/household/join', { token: link })).statusCode).toBe(403);
    expect(count("SELECT COUNT(*) AS n FROM users WHERE login = 'pest'")).toBe(0);
    // The link wasn't spent on them.
    expect(count('SELECT COUNT(*) AS n FROM join_links')).toBe(1);
  });

  it('someone already here moves in, and says first whether their own cards come', async () => {
    const mover = await invited('mover');
    await mover.send('POST', '/api/cards', { id: 'sv2-1', list: 'binder' });
    await mover.send('POST', '/api/cards', { id: 'sv1-2', list: 'binder' });
    await mover.send('PATCH', '/api/cards/sv1-2', { note: "mover's copy" });
    await mover.send('PATCH', '/api/collection', { profile: true });
    await mover.send('POST', '/api/friends/friend');
    const old = (db.prepare("SELECT owner_id FROM users WHERE login = 'mover'").get() as { owner_id: number }).owner_id;
    const link = await newLink(wife);
    expect((await mover.send('POST', '/api/household/peek', { token: link })).json()).toMatchObject({ name: 'The Bosses', already: false, yours: 2 });
    expect((await boss.send('POST', '/api/household/peek', { token: link })).json()).toMatchObject({ already: true, leaving: false, yours: 0 });
    expect((await boss.send('POST', '/api/household/join', { token: link })).statusCode).toBe(400);
    const asked = await mover.send('POST', '/api/household/join', { token: link });
    expect([asked.statusCode, asked.json().cards]).toEqual([409, 2]);
    expect(count('SELECT COUNT(*) AS n FROM cards WHERE owner = ?', old)).toBe(2);
    expect((await mover.send('POST', '/api/household/join', { token: link, bring: true })).statusCode).toBe(200);
    // Same session, new lists: the card the household lacked came over; the one it had is as it was there.
    expect((await mover.get('/api/session')).json().me.collection.slug).toBe('ours');
    const cards = (await boss.get('/api/cards')).json() as { id: string; note: string; list: string }[];
    expect(cards).toHaveLength(4);
    expect(cards.find((c) => c.id === 'sv2-1')).toMatchObject({ list: 'wish', note: 'wanted badly' });
    expect(cards.find((c) => c.id === 'sv1-2')).toMatchObject({ note: 'bought in Osaka' });
    // Nothing of the collection they left remains for a later one to inherit.
    for (const [table, column] of [['owners', 'id'], ['cards', 'owner'], ['pages', 'owner'], ['users', 'owner_id'], ['sessions', 'owner'], ['join_links', 'owner_id'], ['friends', 'a'], ['friends', 'b']] as const) expect([table, count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`, old)]).toEqual([table, 0]);
    expect((await stranger.get('/api/people/mover')).statusCode).toBe(404);
  });

  it('holds four people and no more', async () => {
    const link = await newLink(boss);
    const knock = await signIn('fourth');
    expect((await as(knock.asking!).send('POST', '/api/household/join', { token: link })).statusCode).toBe(200);
    expect((await boss.get('/api/household')).json()).toMatchObject({ canInvite: false });
    expect((await boss.send('POST', '/api/household/link')).statusCode).toBe(400);
    // A link made before it filled up opens nothing now.
    db.prepare('INSERT INTO join_links (id, owner_id, expires, made_at) VALUES (?, 1, ?, ?)').run((await import('node:crypto')).createHash('sha256').update('k'.repeat(43)).digest('hex'), Date.now() + 60_000, new Date().toISOString());
    const fifth = await signIn('fifth');
    expect((await as(fifth.asking!).send('POST', '/api/household/peek', { token: 'k'.repeat(43) })).json()).toMatchObject({ full: true });
    expect((await as(fifth.asking!).send('POST', '/api/household/join', { token: 'k'.repeat(43) })).statusCode).toBe(409);
    expect(count('SELECT COUNT(*) AS n FROM users WHERE owner_id = 1')).toBe(4);
  });

  it('a link that has run out opens nothing', async () => {
    db.prepare('UPDATE join_links SET expires = ?').run(Date.now() - 1);
    expect((await friend.send('POST', '/api/household/peek', { token: 'k'.repeat(43) })).statusCode).toBe(404);
    expect((await boss.get('/api/household')).json().link).toBeNull();
  });

  it('leaving gives you empty lists of your own; the cards stay', async () => {
    expect((await wife.send('POST', '/api/household/leave')).statusCode).toBe(400);
    expect((await wife.send('POST', '/api/household/leave', { confirm: true })).json()).toEqual({ ok: true });
    expect((await wife.get('/api/session')).json().me.collection).toMatchObject({ slug: 'wife', profile: false, binderFor: 'nobody' });
    expect((await wife.get('/api/cards')).json()).toEqual([]);
    expect((await wife.get('/api/people/ours/binder')).statusCode).toBe(404);
    expect((await boss.get('/api/cards')).json()).toHaveLength(4);
    expect((await boss.get('/api/household')).json().members).toHaveLength(3);
    // Alone, there is nothing to leave; and the shared password has nobody to leave as.
    expect((await wife.send('POST', '/api/household/leave', { confirm: true })).statusCode).toBe(400);
  });

  it('a collection left with nobody shows nothing any more', async () => {
    await wife.send('PATCH', '/api/collection', { profile: true, binderFor: 'everyone' });
    expect(await slugs(stranger)).toContain('wife');
    const id = (db.prepare("SELECT id FROM users WHERE login = 'wife'").get() as { id: number }).id;
    await boss.send('DELETE', `/api/admin/users/${id}`);
    expect(await slugs(stranger)).not.toContain('wife');
    expect((await stranger.get('/api/people/wife/binder')).statusCode).toBe(404);
  });
});
