import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The holes found in the December 2026 security review (docs/SECURITY-REVIEW.md), each kept shut by
 * a test. A new database in a temporary folder, the network replaced, and the site told it sits
 * behind Cloudflare, as it does on the Pi. Nothing here reaches GitHub, TCGdex or the real lists.
 */
const dir = mkdtempSync(join(tmpdir(), 'wishlist-security-'));

const people: Record<string, { id: number; login: string; avatar_url?: string }> = {
  boss: { id: 1, login: 'Boss', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
  ann: { id: 2, login: 'ann' },
  ben: { id: 3, login: 'ben' },
  cat: { id: 4, login: 'cat' },
  dan: { id: 5, login: 'dan' },
  late: { id: 6, login: 'late' },
  numbered: { id: 77, login: 'renamed-admin' },
  squatter: { id: 78, login: 'old-admin-name' },
};
const cardNames: Record<string, string> = { 'sv1-1': 'Sprigatito', 'sv1-2': 'Floragato' };
const asked: string[] = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  asked.push(url);
  if (url === 'https://github.com/login/oauth/access_token') {
    const body = JSON.parse(String(init?.body)) as { code: string };
    return people[body.code] ? json({ access_token: `token-for-${body.code}` }) : json({ error: 'bad_verification_code' });
  }
  if (url === 'https://api.github.com/user') {
    const code = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer token-for-', '');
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
      pricing: { tcgplayer: { normal: { productId: 100, marketPrice: 1.5, lowPrice: 1 } } },
    });
  }
  return json({ error: 'not in this test' }, 404);
});

type App = (typeof import('./index.ts'))['app'];
let app: App;
let db: (typeof import('./db.ts'))['db'];
let auth: typeof import('./auth.ts');
let limits: typeof import('./limits.ts');

const cookiesOf = (res: { headers: Record<string, unknown> }) => ([] as string[]).concat((res.headers['set-cookie'] as string | string[] | undefined) ?? []);
const valueOf = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`${name}=`))?.split(';')[0];

async function signIn(code: string) {
  const start = await app.inject({ method: 'GET', url: '/api/auth/github' });
  const to = new URL(String(start.headers.location));
  const state = valueOf(cookiesOf(start), 'wl_oauth')!;
  const back = await app.inject({ method: 'GET', url: `/api/auth/github/callback?code=${code}&state=${to.searchParams.get('state')}`, headers: { cookie: state } });
  return { to, location: String(back.headers.location), cookie: valueOf(cookiesOf(back), 'wl_session') ?? null };
}
const as = (cookie: string) => ({
  get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
  send: (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: object) => app.inject({ method, url, headers: { cookie }, ...(body ? { payload: body } : {}) }),
});
const userOf = (githubId: number) => db.prepare('SELECT id, owner_id FROM users WHERE github_id = ?').get(githubId) as { id: number; owner_id: number } | undefined;
const count = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  process.env.GITHUB_CLIENT_ID = 'test-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  process.env.ADMIN_GITHUB = 'boss, id:77, old-admin-name';
  process.env.TRUST_PROXY = 'cloudflare';
  process.env.PUBLIC_ORIGIN = 'https://cards.example';
  vi.stubGlobal('fetch', fakeFetch);
  ({ app } = await import('./index.ts'));
  ({ db } = await import('./db.ts'));
  auth = await import('./auth.ts');
  limits = await import('./limits.ts');
  await app.ready();
});
afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
// Every test starts with nobody having used up any allowance.
beforeEach(() => limits.forgetAll());

describe('the door cannot be walked around', () => {
  it('asks for a session however the address is spelled', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' });
    await boss.send('PATCH', '/api/collection', { shared: true });
    // "%61" is "a": the router reads it as /api/people, so the door has to as well.
    for (const url of ['/%61pi/people', '/%61pi/people/ours', '/a%70i/cards', '/%61pi/nicknames', '/%61pi/export', '/%61pi/card-index/manifest.json']) {
      const res = await app.inject({ method: 'GET', url });
      expect([401, 404], url).toContain(res.statusCode);
      expect(res.body, url).not.toContain('sv1-1');
    }
    expect((await app.inject({ method: 'POST', url: '/%61pi/cards', payload: { id: 'sv1-2' } })).statusCode).toBe(401);
    expect(count('SELECT COUNT(*) AS n FROM cards WHERE owner = 0')).toBe(0);
    await boss.send('PATCH', '/api/collection', { shared: false });
  });

  it('refuses a change sent from another site, with or without the newer browser header', async () => {
    const { cookie } = await signIn('boss');
    const post = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/api/cards', headers: { cookie: cookie!, ...headers }, payload: { id: 'sv1-1' } });
    expect((await post({ 'sec-fetch-site': 'cross-site' })).statusCode).toBe(403);
    expect((await post({ 'sec-fetch-site': 'same-site' })).statusCode).toBe(403);
    // An older browser sends only Origin. Another of the owner's sites on the same domain is still another site.
    expect((await post({ origin: 'https://evil.example' })).statusCode).toBe(403);
    expect((await post({ origin: 'https://other.cards.example' })).statusCode).toBe(403);
    expect((await post({ origin: 'https://cards.example' })).statusCode).toBe(200);
    expect((await post({})).statusCode).toBe(200);
  });

  it('only takes a photo where a photo is meant to go', async () => {
    const photo = Buffer.alloc(200_000, 1);
    const res = await app.inject({ method: 'POST', url: '/api/login', headers: { 'content-type': 'image/jpeg' }, payload: photo });
    expect(res.statusCode).toBe(415);
  });
});

describe('the guess limit sees the real visitor', () => {
  it('counts wrong passwords by the address Cloudflare gives, not one the visitor made up', async () => {
    auth.setPassword('correct horse battery');
    const guess = (n: number) => app.inject({ method: 'POST', url: '/api/login', headers: { 'x-forwarded-for': `10.9.8.${n}`, 'cf-connecting-ip': '203.0.113.7' }, payload: { password: `wrong ${n}` } });
    for (let n = 1; n <= 5; n++) expect((await guess(n)).statusCode).toBe(401);
    expect((await guess(6)).statusCode).toBe(429);
    // Somebody else, somewhere else, can still sign in.
    const other = await app.inject({ method: 'POST', url: '/api/login', headers: { 'cf-connecting-ip': '198.51.100.1' }, payload: { password: 'correct horse battery' } });
    expect(other.statusCode).toBe(200);
    expect(valueOf(cookiesOf(other), 'wl_session')).toBeTruthy();
  });

  it('treats one home IPv6 network as one visitor', () => {
    expect(limits.sameVisitor('2001:db8:1:2:aaaa::1')).toBe(limits.sameVisitor('2001:db8:1:2:bbbb::2'));
    expect(limits.sameVisitor('2001:db8:1:3::1')).not.toBe(limits.sameVisitor('2001:db8:1:2::1'));
    expect(limits.sameVisitor('203.0.113.7')).toBe('203.0.113.7');
  });
});

describe('sign-in with GitHub', () => {
  it('stops one address from making the site ask GitHub over and over', async () => {
    let refused = 0;
    for (let i = 0; i < 40; i++) {
      const start = await app.inject({ method: 'GET', url: '/api/auth/github', headers: { 'cf-connecting-ip': '203.0.113.50' } });
      if (start.statusCode === 429) {
        refused++;
        continue;
      }
      const state = valueOf(cookiesOf(start), 'wl_oauth')!;
      const back = await app.inject({ method: 'GET', url: `/api/auth/github/callback?code=nobody&state=${new URL(String(start.headers.location)).searchParams.get('state')}`, headers: { cookie: state, 'cf-connecting-ip': '203.0.113.50' } });
      if (back.statusCode === 429) refused++;
    }
    expect(refused).toBeGreaterThan(0);
    expect(asked.filter((u) => u === 'https://github.com/login/oauth/access_token').length).toBeLessThanOrEqual(25);
  });

  it('sends GitHub back to the site\'s own address, whatever host the request claimed', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/github', headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example' } });
    expect(new URL(String(start.headers.location)).searchParams.get('redirect_uri')).toBe('https://cards.example/api/auth/github/callback');
  });

  it('lets an invitation lapse after thirty days', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/admin/invites', { login: 'late' });
    db.prepare('UPDATE invites SET added_at = ? WHERE login = ?').run(new Date(Date.now() - 31 * 86_400_000).toISOString(), 'late');
    expect((await signIn('late')).location).toBe('/?denied=1');
    expect(userOf(6)).toBeUndefined();
    // Inviting again starts the thirty days again.
    await boss.send('POST', '/api/admin/invites', { login: 'late' });
    expect((await signIn('late')).location).toBe('/');
  });

  it('can name an admin by GitHub\'s number, which a renamed or re-registered login cannot take', async () => {
    const numbered = as((await signIn('numbered')).cookie!);
    expect((await numbered.get('/api/admin/people')).statusCode).toBe(200);
    expect((await numbered.get('/api/session')).json().me.admin).toBe(true);
  });
});

describe('removing people and deleting accounts', () => {
  it('stops showing a binder once its only person is removed', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/admin/invites', { login: 'ann' });
    const ann = as((await signIn('ann')).cookie!);
    await ann.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' });
    await ann.send('PATCH', '/api/collection', { shared: true });
    expect((await boss.get('/api/people')).json()).toHaveLength(1);
    await boss.send('DELETE', `/api/admin/users/${userOf(2)!.id}`);
    expect((await boss.get('/api/people')).json()).toEqual([]);
    expect((await boss.get('/api/people/ann')).statusCode).toBe(404);
  });

  it('lets an admin remove a person together with their lists', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/admin/invites', { login: 'ben' });
    const ben = as((await signIn('ben')).cookie!);
    await ben.send('POST', '/api/cards', { id: 'sv1-2', list: 'binder' });
    const { id, owner_id } = userOf(3)!;
    expect((await boss.send('DELETE', `/api/admin/users/${id}?lists=delete`)).statusCode).toBe(200);
    expect(count('SELECT COUNT(*) AS n FROM cards WHERE owner = ?', owner_id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM owners WHERE id = ?', owner_id)).toBe(0);
  });

  it('lets a person delete their own account and everything in it', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/cards', { id: 'sv1-1', list: 'binder' });
    await boss.send('POST', '/api/admin/invites', { login: 'cat' });
    const first = (await signIn('cat')).cookie!;
    const second = (await signIn('cat')).cookie!;
    const cat = as(first);
    await cat.send('POST', '/api/cards', { id: 'sv1-1', list: 'wish' });
    await cat.send('POST', '/api/cards', { id: 'sv1-2', list: 'binder' });
    await cat.send('PATCH', '/api/cards/sv1-2', { note: 'a secret' });
    await cat.send('PUT', '/api/pages', { pages: [{ title: 'Mine', size: 4, slots: ['sv1-2'] }] });
    await cat.send('PATCH', '/api/collection', { shared: true });
    const { id, owner_id } = userOf(4)!;
    await cat.send('POST', '/api/tour');
    expect(count('SELECT COUNT(*) AS n FROM tours WHERE user_id = ?', id)).toBe(1);

    // It has to be meant: the login typed out, from our own page.
    expect((await cat.send('DELETE', '/api/account')).statusCode).toBe(400);
    expect((await cat.send('DELETE', '/api/account', { confirm: 'boss' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: '/api/account', headers: { cookie: first, 'sec-fetch-site': 'cross-site' }, payload: { confirm: 'cat' } })).statusCode).toBe(403);
    expect(userOf(4)).toBeDefined();

    const gone = await cat.send('DELETE', '/api/account', { confirm: 'Cat' });
    expect(gone.statusCode).toBe(200);
    expect(cookiesOf(gone).join()).toContain('Max-Age=0');
    // Every device is signed out, and nothing of theirs is left.
    expect((await as(first).get('/api/cards')).statusCode).toBe(401);
    expect((await as(second).get('/api/cards')).statusCode).toBe(401);
    expect(userOf(4)).toBeUndefined();
    expect(count('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM tours WHERE user_id = ?', id)).toBe(0);
    for (const table of ['cards', 'pages', 'nicknames', 'sessions']) expect(count(`SELECT COUNT(*) AS n FROM ${table} WHERE owner = ?`, owner_id), table).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM owners WHERE id = ?', owner_id)).toBe(0);
    expect((await boss.get('/api/people')).json()).toEqual([]);
    // Prices of a card only they had go too; a card somebody else still has keeps its prices.
    expect(count("SELECT COUNT(*) AS n FROM prices WHERE card_id = 'sv1-2'")).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM prices WHERE card_id = 'sv1-1'")).toBeGreaterThan(0);
    // They are not let back in without a new invitation.
    expect((await signIn('cat')).location).toBe('/?denied=1');
  });

  it('never deletes the household collection, and leaves it when one of its people goes', async () => {
    const boss = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/admin/invites', { login: 'dan', join: true });
    const dan = as((await signIn('dan')).cookie!);
    expect(userOf(5)!.owner_id).toBe(1);
    const before = count('SELECT COUNT(*) AS n FROM cards WHERE owner = 1');
    expect(before).toBeGreaterThan(0);
    expect((await dan.send('DELETE', '/api/account', { confirm: 'dan' })).statusCode).toBe(200);
    expect(count('SELECT COUNT(*) AS n FROM cards WHERE owner = 1')).toBe(before);
    expect(count('SELECT COUNT(*) AS n FROM owners WHERE id = 1')).toBe(1);
    expect((await boss.get('/api/cards')).statusCode).toBe(200);
    // The shared password has no account behind it.
    const household = await app.inject({ method: 'POST', url: '/api/login', headers: { 'cf-connecting-ip': '198.51.100.9' }, payload: { password: 'correct horse battery' } });
    const pw = as(valueOf(cookiesOf(household), 'wl_session')!);
    expect((await pw.send('DELETE', '/api/account', { confirm: 'ours' })).statusCode).toBe(400);
    expect(count('SELECT COUNT(*) AS n FROM cards WHERE owner = 1')).toBe(before);
  });
});

describe('what a signed-in person can make the server do', () => {
  let boss: ReturnType<typeof as>;
  beforeAll(async () => {
    boss = as((await signIn('boss')).cookie!);
  });

  it('only asks the card database for things that look like card ids', async () => {
    const before = asked.length;
    for (const id of ['..', '.', 'a/b', '../sets/sv1', 'x'.repeat(80), 'sv1-1\n']) {
      expect((await boss.send('POST', '/api/cards', { id })).statusCode, id).toBe(400);
      expect((await boss.get(`/api/look/${encodeURIComponent(id)}`)).statusCode, id).toBeGreaterThanOrEqual(400);
    }
    expect((await boss.send('POST', '/api/cards', { id: { $ne: 1 } })).statusCode).toBe(400);
    expect((await boss.get('/api/sets/..%2F..%2Fseries/cards')).statusCode).toBe(400);
    expect(asked.length).toBe(before);
  });

  it('opens packs and prices them only for sets it knows', async () => {
    const before = asked.length;
    for (const setId of ['constructor', '__proto__', 'toString', 'nope']) {
      expect((await boss.send('POST', '/api/packs/open', { setId })).statusCode, setId).toBe(400);
      expect((await boss.get(`/api/packs/price/${setId}`)).statusCode, setId).toBe(404);
    }
    expect(asked.length).toBe(before);
  });

  it('answers a broken request with a plain refusal, not the server\'s insides', async () => {
    const bad = await boss.send('PUT', '/api/pages', { pages: [null, 7, 'x'] });
    expect(bad.statusCode).toBe(400);
    const res = await app.inject({ method: 'POST', url: '/api/cards', headers: { cookie: (await signIn('boss')).cookie!, 'content-type': 'application/json' }, payload: '{"id": ' });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toMatch(/at |node:|\.ts/);
    const history = await boss.get('/api/look/sv1-1/history?product=abc');
    expect(history.json()).toMatchObject({ history: [] });
    expect((await boss.get('/api/look/sv1-1/history?product=-5')).json()).toMatchObject({ history: [] });
    expect((await boss.get('/api/look/sv1-1/history?product=1.5')).json()).toMatchObject({ history: [] });
  });

  it('slows down one person who asks for far too much, and nobody else', async () => {
    const ann = as((await signIn('boss')).cookie!);
    await boss.send('POST', '/api/admin/invites', { login: 'ann' });
    const other = as((await signIn('ann')).cookie!);
    let refused = 0;
    for (let i = 0; i < 400; i++) if ((await ann.get('/api/hits?ids=sv1-1')).statusCode === 429) refused++;
    expect(refused).toBeGreaterThan(0);
    expect((await other.get('/api/hits?ids=sv1-1')).statusCode).toBe(200);
  });

  it('does not let a stranger run the whole price refresh again and again', async () => {
    const before = asked.length;
    for (let i = 0; i < 5; i++) expect((await boss.send('POST', '/api/refresh')).statusCode).toBe(200);
    const fetched = asked.length - before;
    for (let i = 0; i < 5; i++) await boss.send('POST', '/api/refresh');
    expect(asked.length - before).toBe(fetched);
  });

  it('keeps names free of invisible characters', async () => {
    const res = await boss.send('PATCH', '/api/collection', { name: 'Our\u202E binder\u0000\u200B!' });
    expect(res.json().name).toBe('Our binder!');
    await boss.send('PATCH', '/api/collection', { name: 'Our binder' });
  });
});

describe('what every answer carries', () => {
  it('tells the browser what the page may load, and to stay on HTTPS', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/session', headers: { 'x-forwarded-proto': 'https' } });
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(String(res.headers['strict-transport-security'])).toContain('max-age=');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(String(res.headers['permissions-policy'])).toContain('camera=(self)');
    expect((await app.inject({ method: 'GET', url: '/api/session' })).headers['strict-transport-security']).toBeUndefined();
  });

  it('keeps private answers out of shared caches', async () => {
    const boss = as((await signIn('boss')).cookie!);
    expect(String((await boss.get('/api/cards')).headers['cache-control'])).toContain('no-store');
    expect(String((await boss.get('/api/export')).headers['cache-control'])).toContain('no-store');
  });

  it('marks the session cookie HttpOnly, SameSite and, on HTTPS, Secure', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/github', headers: { 'x-forwarded-proto': 'https' } });
    const state = valueOf(cookiesOf(start), 'wl_oauth')!;
    const back = await app.inject({ method: 'GET', url: `/api/auth/github/callback?code=boss&state=${new URL(String(start.headers.location)).searchParams.get('state')}`, headers: { cookie: state, 'x-forwarded-proto': 'https' } });
    const cookie = cookiesOf(back).find((c) => c.startsWith('wl_session='))!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    // Only a hash of the cookie is kept.
    expect(count('SELECT COUNT(*) AS n FROM sessions WHERE id = ?', cookie.split(';')[0]!.split('=')[1]!)).toBe(0);
  });
});
