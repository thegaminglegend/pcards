import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Asking to join, an admin's answer, and signing in with Google. A new database in a temporary
 * folder; GitHub and Google answer from this file (Google's tokens are signed with a key made
 * here, whose public half the pretend Google publishes). Nothing reaches the real ones.
 */
const dir = mkdtempSync(join(tmpdir(), 'wishlist-join-'));

const github: Record<string, { id: number; login: string }> = {
  boss: { id: 1, login: 'Boss' },
  member: { id: 2, login: 'member' },
  asker: { id: 10, login: 'asker' },
  second: { id: 11, login: 'second' },
  refused: { id: 12, login: 'refused' },
  pest: { id: 13, login: 'pest' },
  invited: { id: 14, login: 'Invited-One' },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`crowd${n}`, { id: 20 + n, login: `crowd${n}` }])),
};

const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
const CLIENT = 'test-client.apps.googleusercontent.com';
const b64 = (o: object | Buffer) => (Buffer.isBuffer(o) ? o : Buffer.from(JSON.stringify(o))).toString('base64url');
/** An ID token as Google would send it, unless `over` says otherwise. */
function idToken(claims: Record<string, unknown>, over: { alg?: string; kid?: string; key?: typeof google.privateKey; unsigned?: boolean } = {}) {
  const head = b64({ alg: over.alg ?? 'RS256', kid: over.kid ?? 'key-1', typ: 'JWT' });
  const body = b64({ iss: 'https://accounts.google.com', aud: CLIENT, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, ...claims });
  const signature = over.unsigned ? '' : b64(sign('RSA-SHA256', Buffer.from(`${head}.${body}`), over.key ?? google.privateKey));
  return `${head}.${body}.${signature}`;
}
/** code → the token Google answers with, given the nonce this sign-in was started with. */
const googleCodes: Record<string, (nonce: string) => string> = {
  gina: (nonce) => idToken({ sub: '1001', nonce, name: 'Gina  G\u202E', picture: 'https://lh3.googleusercontent.com/a/abc=s96-c', email: 'gina@private.example', email_verified: true }),
  'gina-renamed': (nonce) => idToken({ sub: '1001', nonce, name: 'Gina Married', picture: 'https://evil.example/x.png' }),
  'named-boss': (nonce) => idToken({ sub: '1002', nonce, name: 'Boss' }),
  'named-invited': (nonce) => idToken({ sub: '1003', nonce, name: 'invited-one' }),
  'same-number-as-boss': (nonce) => idToken({ sub: '1', nonce, name: 'One' }),
  'other-site': (nonce) => idToken({ sub: '1001', nonce, aud: 'someone-else.apps.googleusercontent.com' }),
  'two-sites': (nonce) => idToken({ sub: '1001', nonce, aud: [CLIENT, 'someone-else.apps.googleusercontent.com'] }),
  'not-google': (nonce) => idToken({ sub: '1001', nonce, iss: 'https://accounts.evil.example' }),
  expired: (nonce) => idToken({ sub: '1001', nonce, exp: Math.floor(Date.now() / 1000) - 5 }),
  'from-the-future': (nonce) => idToken({ sub: '1001', nonce, iat: Math.floor(Date.now() / 1000) + 3600 }),
  'old-nonce': () => idToken({ sub: '1001', nonce: 'a-nonce-from-another-sign-in' }),
  'no-nonce': () => idToken({ sub: '1001' }),
  forged: (nonce) => idToken({ sub: '1001', nonce }, { key: stranger.privateKey }),
  'unknown-key': (nonce) => idToken({ sub: '1001', nonce }, { key: stranger.privateKey, kid: 'key-9' }),
  unsigned: (nonce) => idToken({ sub: '1001', nonce }, { alg: 'none', unsigned: true }),
  'wrong-alg': (nonce) => idToken({ sub: '1001', nonce }, { alg: 'HS256' }),
  'no-sub': (nonce) => idToken({ nonce, name: 'Nobody' }),
  garbage: () => 'not.a-token',
};
let nonce = '';
const asked: { url: string; body: string }[] = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  asked.push({ url, body: String(init?.body ?? '') });
  if (url === 'https://github.com/login/oauth/access_token') {
    const body = JSON.parse(String(init?.body)) as { code: string };
    return github[body.code] ? json({ access_token: `token-for-${body.code}` }) : json({ error: 'bad_verification_code' });
  }
  if (url === 'https://api.github.com/user') {
    const code = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer token-for-', '');
    return github[code] ? json(github[code]) : json({}, 401);
  }
  if (url === 'https://oauth2.googleapis.com/token') {
    const form = new URLSearchParams(String(init?.body));
    expect(form.get('client_id')).toBe(CLIENT);
    expect(form.get('client_secret')).toBe('test-google-secret');
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('redirect_uri')).toBe('http://localhost:80/api/auth/google/callback');
    expect(form.get('code_verifier')!.length).toBeGreaterThan(40);
    const make = googleCodes[form.get('code') ?? ''];
    return make ? json({ access_token: 'unused', id_token: make(nonce), token_type: 'Bearer' }) : json({ error: 'invalid_grant' }, 400);
  }
  if (url === 'https://www.googleapis.com/oauth2/v3/certs') return json({ keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'RS256', use: 'sig' }] });
  return json({ error: 'not in this test' }, 404);
});

type App = (typeof import('./index.ts'))['app'];
let app: App;
let db: (typeof import('./db.ts'))['db'];
let limits: typeof import('./limits.ts');

const cookiesOf = (res: { headers: Record<string, unknown> }) => ([] as string[]).concat((res.headers['set-cookie'] as string | string[] | undefined) ?? []);
const valueOf = (cookies: string[], name: string) => cookies.find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`))?.split(';')[0];

/** Walks a whole sign-in as a browser would. Returns where it ended, the session cookie if let in, and the "asking" cookie if not. */
async function signIn(code: string, provider: 'github' | 'google' = 'github') {
  const start = await app.inject({ method: 'GET', url: `/api/auth/${provider}` });
  expect(start.statusCode).toBe(302);
  const to = new URL(String(start.headers.location));
  nonce = to.searchParams.get('nonce') ?? '';
  const back = await app.inject({ method: 'GET', url: `/api/auth/${provider}/callback?code=${code}&state=${to.searchParams.get('state')}`, headers: { cookie: valueOf(cookiesOf(start), 'wl_oauth')! } });
  return { to, start, location: String(back.headers.location), cookie: valueOf(cookiesOf(back), 'wl_session') ?? null, asking: valueOf(cookiesOf(back), 'wl_asking') ?? null, cookies: cookiesOf(back) };
}
const as = (cookie: string) => ({
  get: (url: string) => app.inject({ method: 'GET', url, headers: { cookie } }),
  send: (method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: object) => app.inject({ method, url, headers: { cookie }, ...(body ? { payload: body } : {}) }),
});
const count = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const requests = () => db.prepare('SELECT provider, subject, login, note, status FROM requests ORDER BY id').all() as { provider: string; subject: string; login: string; note: string; status: string }[];
const everything = () => JSON.stringify(['owners', 'users', 'identities', 'invites', 'requests', 'sessions', 'cards'].map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
let boss: ReturnType<typeof as>;
const waiting = async () => ((await boss.get('/api/admin/people')).json() as { requests: { id: number; name: string; via: string; note: string; avatar: string | null }[]; blocked: { id: number; name: string }[] });

/** Every admin route, to be refused to everyone who isn't one. */
const ADMIN_ROUTES: ['GET' | 'POST' | 'DELETE', string, object?][] = [
  ['GET', '/api/admin/people'],
  ['POST', '/api/admin/invites', { login: 'friend-of-mine' }],
  ['DELETE', '/api/admin/invites/someone'],
  ['POST', '/api/admin/requests/1', { action: 'approve' }],
  ['POST', '/api/admin/requests/1', { action: 'block' }],
  ['DELETE', '/api/admin/requests/1'],
  ['DELETE', '/api/admin/users/1'],
  ['DELETE', '/api/admin/users/1?lists=delete'],
];
/** Routes that hold or change somebody's data. */
const DATA_ROUTES: ['GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', string, object?][] = [
  ['GET', '/api/cards'],
  ['GET', '/api/cards/sv1-1'],
  ['GET', '/api/look/sv1-1'],
  ['GET', '/api/search?q=pikachu'],
  ['GET', '/api/hits?ids=sv1-1'],
  ['GET', '/api/pages'],
  ['GET', '/api/export'],
  ['GET', '/api/people'],
  ['GET', '/api/people/ours'],
  ['GET', '/api/nicknames'],
  ['GET', '/api/sets'],
  ['GET', '/api/status'],
  ['GET', '/api/card-index/manifest.json'],
  ['POST', '/api/cards', { id: 'sv1-1' }],
  ['PATCH', '/api/cards/sv1-1', { note: 'x' }],
  ['DELETE', '/api/cards/sv1-1'],
  ['PUT', '/api/pages', { pages: [] }],
  ['PATCH', '/api/collection', { shared: true }],
  ['POST', '/api/packs/open', { setId: 'sv01' }],
  ['POST', '/api/refresh'],
  ['POST', '/api/logout'],
  ['DELETE', '/api/account', { confirm: 'asker' }],
];

beforeAll(async () => {
  process.env.DATA_DIR = dir;
  process.env.GITHUB_CLIENT_ID = 'test-id';
  process.env.GITHUB_CLIENT_SECRET = 'test-secret';
  process.env.GOOGLE_CLIENT_ID = CLIENT;
  process.env.GOOGLE_CLIENT_SECRET = 'test-google-secret';
  process.env.ADMIN_GITHUB = 'boss';
  delete process.env.TRUST_PROXY;
  delete process.env.PUBLIC_ORIGIN;
  vi.stubGlobal('fetch', fakeFetch);
  ({ app } = await import('./index.ts'));
  ({ db } = await import('./db.ts'));
  limits = await import('./limits.ts');
  await app.ready();
  boss = as((await signIn('boss')).cookie!);
  await boss.send('POST', '/api/admin/invites', { login: 'member' });
});
afterAll(async () => {
  await app.close();
  vi.unstubAllGlobals();
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => limits.forgetAll());

describe('asking to join', () => {
  it('puts someone who signed in uninvited on the waiting list and nothing more, and lets them see only their own standing', async () => {
    const before = everything();
    const came = await signIn('asker');
    expect(came.location).toBe('/?denied=1');
    expect(came.cookie).toBeNull();
    expect(came.asking).toBeTruthy();
    expect(came.cookies.find((c) => c.startsWith('wl_asking='))).toMatch(/HttpOnly; SameSite=Lax; Max-Age=3600/);
    // Signing in files the request by itself (the owner approves from a list); no account, session or list is made.
    expect(requests()).toEqual([{ provider: 'github', subject: '10', login: 'asker', note: '', status: 'pending' }]);
    db.prepare('DELETE FROM requests').run();
    expect(everything()).toBe(before);
    expect((await signIn('asker')).location).toBe('/?denied=1');
    expect(requests()).toHaveLength(1);
    const session = (await as(came.asking!).get('/api/session')).json();
    expect(session).toMatchObject({ locked: true, me: null, asking: { name: 'asker', provider: 'github', status: 'pending' } });
    // Nobody else's browser is told anything.
    expect((await app.inject({ method: 'GET', url: '/api/session' })).json().asking).toBeNull();
  });

  it('opens no data to someone who has asked and is waiting', async () => {
    const { asking } = await signIn('asker');
    expect((await as(asking!).send('POST', '/api/join', { note: 'hello' })).json()).toEqual({ status: 'pending' });
    for (const [method, url, body] of [...DATA_ROUTES, ...ADMIN_ROUTES]) {
      limits.forgetAll();
      const res = method === 'GET' ? await as(asking!).get(url) : await as(asking!).send(method, url, body);
      expect(res.statusCode, `${method} ${url}`).toBe(401);
      // The cookie that lets them ask is no session, under either name.
      const dressed = await app.inject({ method, url, headers: { cookie: asking!.replace('wl_asking=', 'wl_session=') }, ...(body ? { payload: body } : {}) });
      expect(dressed.statusCode, `${method} ${url}`).toBe(401);
    }
    expect(count('SELECT COUNT(*) AS n FROM users WHERE github_id = 10')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM sessions WHERE user_id IS NULL AND owner <> 1')).toBe(0);
  });

  it('keeps one waiting request per person, with the note as plain text of 200 characters at most', async () => {
    expect(requests()).toEqual([{ provider: 'github', subject: '10', login: 'asker', note: 'hello', status: 'pending' }]);
    const { asking } = await signIn('asker');
    // Asking again changes nothing while one is waiting.
    expect((await as(asking!).send('POST', '/api/join', { note: 'again, louder' })).json()).toEqual({ status: 'pending' });
    expect(requests()).toHaveLength(1);
    expect(requests()[0]!.note).toBe('hello');
    const second = (await signIn('second')).asking!;
    const note = `<img src=x onerror=alert(1)>\n\u202Ehi\u0000\u200B ${'x'.repeat(400)}`;
    expect((await as(second).send('POST', '/api/join', { note })).statusCode).toBe(200);
    const kept = requests()[1]!.note;
    expect(kept).toHaveLength(200);
    expect(kept.startsWith('<img src=x onerror=alert(1)> hi x')).toBe(true);
    expect(kept).not.toMatch(/[\u0000-\u001f\u200b\u202e]/);
    // A note that isn't text is no note.
    const third = (await signIn('refused')).asking!;
    expect((await as(third).send('POST', '/api/join', { note: { $gt: '' } })).statusCode).toBe(200);
    expect(requests()[2]).toMatchObject({ login: 'refused', note: '' });
    // The admin is given it back as the same text, for the page to show as text.
    expect((await waiting()).requests.map((r) => r.note)).toEqual(['hello', kept, '']);
  });

  it('needs the signed cookie from a real sign-in: none, a made-up one or an altered one asks nothing', async () => {
    const { asking } = await signIn('pest');
    const [payload, mac] = asking!.replace('wl_asking=', '').split('.') as [string, string];
    const other = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), s: '1', l: 'Boss' })).toString('base64url');
    for (const cookie of ['', 'wl_asking=abc.def', `wl_asking=${other}.${mac}`, `wl_asking=${payload}.`, `wl_asking=${payload}.${mac.slice(0, -2)}xx`]) {
      const res = await app.inject({ method: 'POST', url: '/api/join', headers: { cookie }, payload: { note: 'let me in' } });
      expect(res.statusCode, cookie).toBe(401);
      expect((await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } })).json().asking, cookie).toBeNull();
    }
    expect(requests().filter((r) => r.login === 'pest')).toEqual([{ provider: 'github', subject: '13', login: 'pest', note: '', status: 'pending' }]);
    expect(requests().some((r) => r.login === 'Boss' || r.subject === '1')).toBe(false);
    // And it must come from our own page.
    expect((await app.inject({ method: 'POST', url: '/api/join', headers: { cookie: asking!, 'sec-fetch-site': 'cross-site' }, payload: {} })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/join', headers: { cookie: asking!, origin: 'https://evil.example' }, payload: { note: 'from elsewhere' } })).statusCode).toBe(403);
    expect(requests().find((r) => r.login === 'pest')!.note).toBe('');
  });

  it('lets one address add only so many people an hour, and stops taking requests when 200 are waiting', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await app.inject({ method: 'POST', url: '/api/join', headers: { cookie: 'wl_asking=abc.def' }, payload: {} })).statusCode);
    expect(codes).toEqual([401, 401, 401, 401, 401, 401, 401]);
    limits.forgetAll();
    const put = db.prepare("INSERT INTO requests (provider, subject, login, note, status, asked_at) VALUES ('github', ?, ?, '', 'pending', ?)");
    const already = count("SELECT COUNT(*) AS n FROM requests WHERE status = 'pending'");
    for (let i = already; i < 200; i++) put.run(`9000${i}`, `filler-${i}`, new Date().toISOString());
    // Full: a new person signing in is not added, and asking by hand is told so.
    const late = await signIn('crowd1');
    expect(late.location).toBe('/?denied=1');
    expect(requests().some((r) => r.login === 'crowd1')).toBe(false);
    expect((await as(late.asking!).get('/api/session')).json().asking.status).toBe('new');
    expect((await as(late.asking!).send('POST', '/api/join', {})).statusCode).toBe(503);
    db.prepare("DELETE FROM requests WHERE login LIKE 'filler-%'").run();
    // With room again: five new people an hour from one address (the two tries above were the first two), then no more.
    for (const who of ['crowd1', 'crowd2', 'crowd3', 'crowd4', 'crowd5', 'crowd6']) await signIn(who);
    expect(requests().filter((r) => r.login.startsWith('crowd')).map((r) => r.login)).toEqual(['crowd1', 'crowd2', 'crowd3']);
    expect((await as((await signIn('crowd7')).asking!).send('POST', '/api/join', {})).statusCode).toBe(429);
    // Someone already waiting can sign in as often as they like: it costs nothing and adds nothing.
    for (let i = 0; i < 8; i++) expect((await signIn('pest')).location).toBe('/?denied=1');
    expect(requests().filter((r) => r.login === 'pest')).toHaveLength(1);
    db.prepare("DELETE FROM requests WHERE login LIKE 'crowd%'").run();
  });

  it('shows requests to admins only, and refuses every admin route to everyone else', async () => {
    const member = as((await signIn('member')).cookie!);
    const { asking } = await signIn('asker');
    process.env.ADMIN_GITHUB = 'boss';
    for (const [method, url, body] of ADMIN_ROUTES) {
      limits.forgetAll();
      const res = method === 'GET' ? await member.get(url) : await member.send(method, url, body);
      expect(res.statusCode, `${method} ${url}`).toBe(403);
      expect(res.body, `${method} ${url}`).not.toContain('asker');
      expect((await app.inject({ method, url, ...(body ? { payload: body } : {}) })).statusCode, `${method} ${url}`).toBe(401);
    }
    // Nothing a member can read names the people waiting.
    for (const url of ['/api/session', '/api/people', '/api/cards', '/api/export', '/api/nicknames', '/api/status']) expect((await member.get(url)).body, url).not.toMatch(/asker|second|hello/);
    // One asker sees their own standing and nothing of the others.
    const own = (await as(asking!).get('/api/session')).body;
    expect(own).toContain('asker');
    expect(own).not.toMatch(/second|refused|pest|onerror/);
    // Still all there, untouched by the refused tries.
    expect((await waiting()).requests.map((r) => r.name)).toEqual(['asker', 'second', 'refused', 'pest']);
    expect(count("SELECT COUNT(*) AS n FROM invites WHERE login = 'friend-of-mine'")).toBe(0);
    // An admin who is taken off the list stops being one at once, on the session they already have.
    process.env.ADMIN_GITHUB = 'somebody-else';
    for (const [method, url, body] of ADMIN_ROUTES) expect((method === 'GET' ? await boss.get(url) : await boss.send(method, url, body)).statusCode, `${method} ${url}`).toBe(403);
    process.env.ADMIN_GITHUB = 'boss';
    expect((await waiting()).requests).toHaveLength(4);
  });

  it('approving gives them an account and a new collection of their own, as a used invitation would', async () => {
    const { asking } = await signIn('asker');
    const id = (await waiting()).requests.find((r) => r.name === 'asker')!.id;
    const owners = count('SELECT COUNT(*) AS n FROM owners');
    expect((await boss.send('POST', `/api/admin/requests/${id}`, { action: 'nonsense' })).statusCode).toBe(400);
    expect((await boss.send('POST', `/api/admin/requests/${id}`, { action: 'approve' })).statusCode).toBe(200);
    expect((await waiting()).requests.map((r) => r.name)).toEqual(['second', 'refused', 'pest']);
    expect(count('SELECT COUNT(*) AS n FROM owners')).toBe(owners + 1);
    const user = db.prepare('SELECT u.owner_id, u.admin, o.name, o.shared FROM users u JOIN owners o ON o.id = u.owner_id WHERE u.github_id = 10').get();
    expect(user).toMatchObject({ admin: 0, name: 'asker', shared: 0 });
    expect((user as { owner_id: number }).owner_id).not.toBe(1);
    // Approving twice, or something no longer waiting, does nothing more.
    expect((await boss.send('POST', `/api/admin/requests/${id}`, { action: 'approve' })).statusCode).toBe(404);
    expect(count('SELECT COUNT(*) AS n FROM users WHERE github_id = 10')).toBe(1);
    // On their next visit the page says so, and signing in now lets them in, to their own empty lists.
    expect((await as(asking!).get('/api/session')).json().asking.status).toBe('approved');
    expect((await as(asking!).get('/api/cards')).statusCode).toBe(401);
    const back = await signIn('asker');
    expect(back.location).toBe('/');
    expect(back.cookies.some((c) => c.startsWith('wl_asking=;'))).toBe(true);
    expect((await as(back.cookie!).get('/api/cards')).json()).toEqual([]);
    expect((await as(back.cookie!).get('/api/admin/people')).statusCode).toBe(403);
  });

  it('declining says "not this time", and they may ask again only after thirty days', async () => {
    const { asking } = await signIn('refused');
    const id = (await waiting()).requests.find((r) => r.name === 'refused')!.id;
    expect((await boss.send('POST', `/api/admin/requests/${id}`, { action: 'decline' })).statusCode).toBe(200);
    expect((await waiting()).requests.map((r) => r.name)).toEqual(['second', 'pest']);
    expect((await as(asking!).get('/api/session')).json().asking.status).toBe('declined');
    expect((await as(asking!).send('POST', '/api/join', { note: 'please' })).json()).toEqual({ status: 'declined' });
    expect((await signIn('refused')).location).toBe('/?denied=1');
    expect(requests().find((r) => r.login === 'refused')).toMatchObject({ status: 'declined', note: '' });
    db.prepare('UPDATE requests SET decided_at = ? WHERE id = ?').run(new Date(Date.now() - 31 * 86_400_000).toISOString(), id);
    expect((await as(asking!).get('/api/session')).json().asking.status).toBe('new');
    expect((await as(asking!).send('POST', '/api/join', { note: 'a month on' })).json()).toEqual({ status: 'pending' });
    expect(requests().filter((r) => r.login === 'refused')).toEqual([{ provider: 'github', subject: '12', login: 'refused', note: 'a month on', status: 'pending' }]);
  });

  it('blocking ignores them from then on, until an admin lifts it', async () => {
    const { asking } = await signIn('pest');
    const id = (await waiting()).requests.find((r) => r.name === 'pest')!.id;
    expect((await boss.send('POST', `/api/admin/requests/${id}`, { action: 'block' })).statusCode).toBe(200);
    const now = await waiting();
    expect(now.requests.map((r) => r.name)).not.toContain('pest');
    expect(now.blocked).toEqual([{ id, name: 'pest', via: 'github' }]);
    db.prepare('UPDATE requests SET decided_at = ?, asked_at = ? WHERE id = ?').run(new Date(Date.now() - 400 * 86_400_000).toISOString(), new Date(Date.now() - 400 * 86_400_000).toISOString(), id);
    expect((await as(asking!).send('POST', '/api/join', { note: 'me again' })).json()).toEqual({ status: 'declined' });
    expect((await as((await signIn('pest')).asking!).send('POST', '/api/join', { note: 'and again' })).json()).toEqual({ status: 'declined' });
    expect(requests().find((r) => r.login === 'pest')).toMatchObject({ status: 'blocked', note: '' });
    expect((await boss.send('POST', `/api/admin/requests/${id}`, { action: 'approve' })).statusCode).toBe(404);
    expect(count('SELECT COUNT(*) AS n FROM users WHERE github_id = 13')).toBe(0);
    // Lifting the block forgets them; a waiting request is not something this route removes.
    const second = (await waiting()).requests.find((r) => r.name === 'second')!.id;
    await boss.send('DELETE', `/api/admin/requests/${second}`);
    expect((await waiting()).requests.map((r) => r.name)).toContain('second');
    expect((await boss.send('DELETE', `/api/admin/requests/${id}`)).json().blocked).toEqual([]);
    expect((await as(asking!).get('/api/session')).json().asking.status).toBe('new');
  });

  it('still lets in an invited GitHub login without asking, and clears a request they had made', async () => {
    const first = await signIn('invited');
    expect(first.location).toBe('/?denied=1');
    await as(first.asking!).send('POST', '/api/join', {});
    await boss.send('POST', '/api/admin/invites', { login: 'invited-one' });
    const back = await signIn('invited');
    expect(back.location).toBe('/');
    expect(requests().some((r) => r.login === 'Invited-One')).toBe(false);
    expect(count("SELECT COUNT(*) AS n FROM invites WHERE login = 'invited-one'")).toBe(0);
  });
});

describe('letting people straight in', () => {
  const signup = async () => ((await boss.get('/api/admin/people')).json() as { signup: { approval: boolean; capHit: boolean; cap: number; people: number } }).signup;
  it('keeps approval on until an admin turns it off, and only an admin can', async () => {
    expect(await signup()).toMatchObject({ approval: true, capHit: false, cap: 100 });
    const member = as((await signIn('member')).cookie!);
    expect((await member.send('POST', '/api/admin/signup', { approval: false })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/admin/signup', payload: { approval: false } })).statusCode).toBe(401);
    expect((await boss.send('POST', '/api/admin/signup', { approval: 'no' } as object)).statusCode).toBe(400);
    expect((await signup()).approval).toBe(true);
  });

  it('with approval off, someone new gets empty lists of their own and nothing else', async () => {
    expect((await boss.send('POST', '/api/admin/signup', { approval: false })).statusCode).toBe(200);
    const came = await signIn('crowd1');
    expect(came.location).toBe('/');
    const me = as(came.cookie!);
    expect((await me.get('/api/cards')).json()).toEqual([]);
    expect((await me.get('/api/session')).json().me).toMatchObject({ admin: false, collection: { name: 'crowd1', profile: false } });
    expect((await me.get('/api/admin/people')).statusCode).toBe(403);
    const row = db.prepare('SELECT u.owner_id, u.admin FROM users u WHERE u.github_id = 21').get() as { owner_id: number; admin: number };
    expect(row.admin).toBe(0);
    expect(row.owner_id).not.toBe(1);
    expect(requests().some((r) => r.login === 'crowd1')).toBe(false);
  });

  it('still keeps out someone an admin declined or blocked, and lets one address add only so many', async () => {
    db.prepare("INSERT INTO requests (provider, subject, login, note, status, asked_at, decided_at) VALUES ('github', '22', 'crowd2', '', 'blocked', ?, ?)").run(new Date().toISOString(), new Date().toISOString());
    expect((await signIn('crowd2')).location).toBe('/?denied=1');
    expect(count('SELECT COUNT(*) AS n FROM users WHERE github_id = 22')).toBe(0);
    db.prepare("DELETE FROM requests WHERE subject = '22'").run();
    limits.forgetAll();
    const got: string[] = [];
    for (const who of ['crowd2', 'crowd3', 'crowd4', 'crowd5', 'crowd6', 'crowd7']) got.push((await signIn(who)).location);
    expect(got).toEqual(['/', '/', '/', '/', '/', '/?denied=1']);
    // The one over the hourly limit waits for approval like before.
    expect(requests().some((r) => r.login === 'crowd7' && r.status === 'pending')).toBe(false);
    limits.forgetAll();
  });

  it('switches approval back on by itself at the limit of accounts, and says so to the admin', async () => {
    const add = db.prepare("INSERT INTO users (github_id, login, avatar, owner_id, admin, created_at, last_seen) VALUES (?, ?, NULL, 1, 0, ?, ?)");
    const have = count('SELECT COUNT(*) AS n FROM users');
    for (let i = have; i < 99; i++) add.run(700000 + i, `fill-${i}`, new Date().toISOString(), new Date().toISOString());
    expect((await signIn('crowd7')).location).toBe('/');
    expect(await signup()).toMatchObject({ approval: true, capHit: true, people: 100 });
    // Nobody else comes straight in, and it can't be switched off while full.
    db.prepare("DELETE FROM requests WHERE login = 'pest'").run();
    expect((await signIn('pest')).location).toBe('/?denied=1');
    expect((await boss.send('POST', '/api/admin/signup', { approval: false })).statusCode).toBe(409);
    db.prepare("DELETE FROM users WHERE login LIKE 'fill-%'").run();
    expect((await boss.send('POST', '/api/admin/signup', { approval: true })).statusCode).toBe(200);
    expect(await signup()).toMatchObject({ approval: true, capHit: false });
  });
});

describe('signing in with Google', () => {
  it('is only offered when its id and secret are both set', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/session' })).json()).toMatchObject({ github: true, google: true });
    const secret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect((await app.inject({ method: 'GET', url: '/api/session' })).json().google).toBe(false);
    expect((await app.inject({ method: 'GET', url: '/api/auth/google' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/auth/google/callback?code=gina&state=x' })).statusCode).toBe(404);
    process.env.GOOGLE_CLIENT_SECRET = secret;
  });

  it('sends the browser to Google with a state, a nonce, a PKCE challenge and no more than openid and profile', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/google' });
    const to = new URL(String(start.headers.location));
    expect(to.origin + to.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(to.searchParams)).toMatchObject({ client_id: CLIENT, response_type: 'code', scope: 'openid profile', code_challenge_method: 'S256', redirect_uri: 'http://localhost:80/api/auth/google/callback' });
    expect(to.searchParams.get('scope')).not.toContain('email');
    for (const name of ['state', 'nonce', 'code_challenge']) expect(to.searchParams.get(name)!.length, name).toBeGreaterThan(20);
    const cookie = cookiesOf(start).find((c) => c.startsWith('wl_oauth='))!;
    expect(cookie).toMatch(/HttpOnly; SameSite=Lax; Max-Age=600/);
    expect(cookie.split(';')[0]!.split('=')[1]!.split('.')).toEqual([to.searchParams.get('state'), expect.any(String), to.searchParams.get('nonce')]);
    // The secret never goes to the browser.
    expect(String(start.headers.location)).not.toContain('test-google-secret');
  });

  it('refuses an answer that did not start in this browser', async () => {
    const start = await app.inject({ method: 'GET', url: '/api/auth/google' });
    const state = new URL(String(start.headers.location)).searchParams.get('state');
    const cookie = valueOf(cookiesOf(start), 'wl_oauth')!;
    const before = asked.length;
    for (const [url, headers] of [
      [`/api/auth/google/callback?code=gina&state=${state}`, {}],
      ['/api/auth/google/callback?code=gina&state=somebody-elses', { cookie }],
      [`/api/auth/google/callback?state=${state}`, { cookie }],
      // A cookie from the GitHub button has no nonce in it.
      [`/api/auth/google/callback?code=gina&state=${state}`, { cookie: cookie.split('.').slice(0, 2).join('.') }],
    ] as [string, Record<string, string>][]) {
      const res = await app.inject({ method: 'GET', url, headers });
      expect(res.headers.location, url).toBe('/?signin=failed');
      expect(valueOf(cookiesOf(res), 'wl_session'), url).toBeUndefined();
    }
    expect(asked.length).toBe(before);
  });

  it('believes only a token Google signed, for this site, in date, for this very sign-in', async () => {
    const before = everything();
    for (const code of ['other-site', 'two-sites', 'not-google', 'expired', 'from-the-future', 'old-nonce', 'no-nonce', 'forged', 'unknown-key', 'unsigned', 'wrong-alg', 'no-sub', 'garbage', 'nobody']) {
      limits.forgetAll();
      const came = await signIn(code, 'google');
      expect(came.location, code).toBe('/?signin=failed');
      expect(came.cookie, code).toBeNull();
      expect(came.asking, code).toBeNull();
    }
    expect(everything()).toBe(before);
  });

  it('knows a Google person by Google\'s id for them, keeps no email, and makes them ask to join like anyone', async () => {
    const came = await signIn('gina', 'google');
    expect(came.location).toBe('/?denied=1');
    expect(count('SELECT COUNT(*) AS n FROM users')).toBe(count("SELECT COUNT(*) AS n FROM identities WHERE provider = 'github'"));
    expect((await as(came.asking!).get('/api/session')).json().asking).toEqual({ name: 'Gina G', avatar: 'https://lh3.googleusercontent.com/a/abc=s96-c', provider: 'google', status: 'pending' });
    await as(came.asking!).send('POST', '/api/join', { note: 'from the card club' });
    const asked_ = (await waiting()).requests.find((r) => r.via === 'google')!;
    expect(asked_).toMatchObject({ name: 'Gina G', note: 'from the card club', avatar: 'https://lh3.googleusercontent.com/a/abc=s96-c' });
    await boss.send('POST', `/api/admin/requests/${asked_.id}`, { action: 'approve' });
    const gina = await signIn('gina', 'google');
    expect(gina.location).toBe('/');
    expect(db.prepare("SELECT i.subject, u.login, u.admin FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = 'google'").all()).toEqual([{ subject: '1001', login: 'Gina G', admin: 0 }]);
    expect((await as(gina.cookie!).get('/api/session')).json().me).toMatchObject({ name: 'Gina G', admin: false, collection: { name: 'Gina G', slug: 'gina-g', profile: false } });
    expect((await as(gina.cookie!).send('POST', '/api/cards', { id: 'sv1-1' })).statusCode).not.toBe(401);
    // The email Google sent along was never kept, here or in what was sent on.
    expect(everything()).not.toMatch(/private\.example|gina@/);
    expect(JSON.stringify((await boss.get('/api/admin/people')).json())).not.toMatch(/private\.example|gina@/);
    // A new name, and a picture from somewhere that isn't Google's: the same person, the picture dropped.
    const again = await signIn('gina-renamed', 'google');
    expect(again.location).toBe('/');
    expect(db.prepare("SELECT u.login, u.avatar FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = 'google' AND i.subject = '1001'").get()).toEqual({ login: 'Gina Married', avatar: null });
    expect(count("SELECT COUNT(*) AS n FROM identities WHERE provider = 'google'")).toBe(1);
  });

  it('never takes a Google name for a GitHub login: not for admin, not for an invitation, not for an existing account', async () => {
    await boss.send('POST', '/api/admin/invites', { login: 'invited-one-more' });
    db.prepare("UPDATE invites SET login = 'invited-one' WHERE login = 'invited-one-more'").run();
    const users = count('SELECT COUNT(*) AS n FROM users');
    for (const code of ['named-boss', 'named-invited', 'same-number-as-boss']) {
      const came = await signIn(code, 'google');
      expect(came.location, code).toBe('/?denied=1');
      expect(came.cookie, code).toBeNull();
    }
    expect(count('SELECT COUNT(*) AS n FROM users')).toBe(users);
    expect(count("SELECT COUNT(*) AS n FROM invites WHERE login = 'invited-one'")).toBe(1);
    // Even once approved, someone from Google called "Boss" is an ordinary person with lists of their own.
    const named = await signIn('named-boss', 'google');
    await as(named.asking!).send('POST', '/api/join', {});
    await boss.send('POST', `/api/admin/requests/${(await waiting()).requests.find((r) => r.name === 'Boss')!.id}`, { action: 'approve' });
    const fake = as((await signIn('named-boss', 'google')).cookie!);
    expect((await fake.get('/api/session')).json().me).toMatchObject({ name: 'Boss', admin: false });
    for (const [method, url, body] of ADMIN_ROUTES) expect((method === 'GET' ? await fake.get(url) : await fake.send(method, url, body)).statusCode, `${method} ${url}`).toBe(403);
    const row = db.prepare("SELECT u.owner_id, u.admin, u.github_id FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = 'google' AND i.subject = '1002'").get() as { owner_id: number; admin: number; github_id: number };
    expect(row.owner_id).not.toBe(1);
    expect(row.admin).toBe(0);
    expect(row.github_id).toBeLessThan(0);
    // The real Boss is still the real Boss.
    expect((await boss.get('/api/session')).json().me).toMatchObject({ login: 'Boss', admin: true });
  });

  it('sends the code and secret to Google only, and keeps no token', async () => {
    const sent = asked.filter((a) => a.body.includes('test-google-secret'));
    expect(sent.length).toBeGreaterThan(0);
    expect(new Set(sent.map((a) => a.url))).toEqual(new Set(['https://oauth2.googleapis.com/token']));
    expect(everything()).not.toMatch(/eyJ|unused|test-google-secret/);
  });
});
