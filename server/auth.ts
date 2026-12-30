/**
 * The lock on the door, for when the site is reachable from the internet. Two ways in:
 *
 *  - The shared password (set with `npm run set-password`; only its scrypt hash is kept, in
 *    data/auth.json). It opens collection 1, the owners' own, as it always has.
 *  - Sign in with GitHub, by invitation. Each person gets a collection of their own, or joins one
 *    their invite names. Offered only when GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are set.
 *
 * Either way a device gets a long random session cookie, and the session says which collection its
 * requests read and write (`req.owner`). With neither a password nor GitHub set up the site is
 * open, every request is collection 1, and the server refuses to listen anywhere but this machine.
 */
import { createHash, createHmac, createPublicKey, randomBytes, scryptSync, timingSafeEqual, verify, type KeyObject } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { scannerReady } from './scan.ts';
import type { Collection, Household, JoinOffer } from '../shared/types.ts';
import { DATA_DIR, db, deleteCollection, HOME, ownerById, type OwnerRow, type UserRow } from './db.ts';
import { addressOf, allowance } from './limits.ts';

declare module 'fastify' {
  interface FastifyRequest {
    /** The collection this request reads and writes. */
    owner: number;
    /** The GitHub user behind it, or null for the password and for the open local mode. */
    userId: number | null;
  }
}

const FILE = join(DATA_DIR, 'auth.json');
const COOKIE = 'wl_session';
const STATE_COOKIE = 'wl_oauth';
// A device stays signed in for a year, so the owners rarely type the password.
const DAYS = 365;
const WINDOW = 15 * 60_000;
const PER_ADDRESS = 5;
const EVERYONE = 40;
/** An invitation that nobody has used lapses, so a login that later changes hands doesn't inherit it. */
const INVITE_DAYS = 30;

const scrypt = (password: string, salt: Buffer) => scryptSync(password.normalize('NFKC'), salt, 64, { N: 1 << 15, r: 8, p: 1, maxmem: 128 << 20 });
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const now = () => new Date().toISOString();

export const passwordSet = () => existsSync(FILE);
/** GitHub sign-in is offered only when the OAuth app's id and secret are both given. */
export const githubOn = () => !!process.env.GITHUB_CLIENT_ID && !!process.env.GITHUB_CLIENT_SECRET;
/** With no way to sign in set up, the site is open: local use on this machine only. */
/** Google sign-in likewise: only with GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. */
export const googleOn = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
export const doorOpen = () => !passwordSet() && !githubOn() && !googleOn();

/** Who signed in, as their provider tells it. A person is that provider's id for them and nothing else: accounts are never matched up by name or email. */
export type Provider = 'github' | 'google';
export interface Person {
  provider: Provider;
  /** The provider's own, unchanging id for the account (GitHub's number, Google's `sub`). */
  subject: string;
  /** What to call them: a GitHub login, or the name on a Google account. */
  login: string;
  avatar: string | null;
}

/** Text a person typed that other people will read: nothing invisible, no control characters or direction marks, one line. */
export const plainText = (s: unknown, max: number) =>
  (typeof s === 'string' ? s : '')
    .replace(/[\t\n\r\u2028\u2029]/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202f\u2060-\u206f\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
/**
 * The GitHub accounts that may always sign in and may invite others (ADMIN_GITHUB, comma-separated).
 * Each is a login, or better `id:12345`, GitHub's own number for the account: a login can be
 * renamed, and somebody else can then register the old one, but the number never changes hands.
 */
export const adminLogins = () =>
  new Set(
    (process.env.ADMIN_GITHUB ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
// Only a GitHub account can be an admin: a Google account's name is whatever its owner typed.
const listedAdmin = (who: Person, admins = adminLogins()) => who.provider === 'github' && (admins.has(who.login.toLowerCase()) || admins.has(`id:${who.subject}`));

/**
 * The site's own address (PUBLIC_ORIGIN, such as https://cards.example.com), when it is given. GitHub
 * is then always sent back there, and it is what a change's Origin is checked against, whatever
 * Host a request claims.
 */
export function publicOrigin(): string | null {
  try {
    return process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : null;
  } catch {
    return null;
  }
}

export function setPassword(password: string) {
  const salt = randomBytes(16);
  writeFileSync(FILE, JSON.stringify({ salt: salt.toString('hex'), hash: scrypt(password, salt).toString('hex') }), { mode: 0o600 });
  // A new password signs out every device that came in by the password. People signed in with GitHub stay.
  db.exec('DELETE FROM sessions WHERE user_id IS NULL');
}

function rightPassword(password: string) {
  const { salt, hash } = JSON.parse(readFileSync(FILE, 'utf8')) as { salt: string; hash: string };
  return timingSafeEqual(scrypt(password, Buffer.from(salt, 'hex')), Buffer.from(hash, 'hex'));
}

function cookieOf(req: FastifyRequest, name = COOKIE) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === name && v) return v;
  }
  return null;
}

export const userById = (id: number) => db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow | undefined;

/** When each person was last noted as seen, so that isn't written on every request. */
const seen = new Map<number, number>();

function sessionOf(req: FastifyRequest): { owner: number; userId: number | null } | null {
  const token = cookieOf(req);
  if (!token) return null;
  const row = db.prepare('SELECT expires, owner, user_id FROM sessions WHERE id = ?').get(sha(token)) as { expires: number; owner: number; user_id: number | null } | undefined;
  if (!row || row.expires <= Date.now()) return null;
  if (row.user_id == null) return { owner: row.owner, userId: null };
  // A person's session follows the person: it ends when they are removed.
  const user = userById(row.user_id);
  if (!user) return null;
  if (Date.now() - (seen.get(user.id) ?? 0) > 10 * 60_000) {
    seen.set(user.id, Date.now());
    db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(now(), user.id);
  }
  return { owner: user.owner_id, userId: user.id };
}

function setCookie(req: FastifyRequest, value: string, maxAge: number, name = COOKIE, path = '/') {
  const secure = req.protocol === 'https' ? '; Secure' : '';
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function startSession(req: FastifyRequest, owner: number, userId: number | null) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (id, expires, owner, user_id) VALUES (?, ?, ?, ?)').run(sha(token), Date.now() + DAYS * 86_400_000, owner, userId);
  return setCookie(req, token, DAYS * 86_400);
}

/** Wrong guesses in the last quarter of an hour, by address and in all. */
const misses: { at: number; ip: string }[] = [];
function tooMany(ip: string) {
  const since = Date.now() - WINDOW;
  while (misses.length && misses[0]!.at < since) misses.shift();
  return misses.length >= EVERYONE || misses.filter((m) => m.ip === ip).length >= PER_ADDRESS;
}

// What one address may ask of the door and of the site as a whole. Generous for a person, tight for a script.
const anything = allowance(600, 60_000);
const leaving = allowance(30, 10 * 60_000);
const toGithub = allowance(20, 10 * 60_000);
const mayAsk = allowance(5, 3600_000);

/**
 * Who may invite and remove people. A GitHub user is an admin while their login is listed in
 * ADMIN_GITHUB (checked when they signed in, and still listed now). The password, and the open
 * local mode, count as the admin of collection 1 only when no ADMIN_GITHUB is set.
 */
export function isAdmin(req: FastifyRequest) {
  const admins = adminLogins();
  if (req.userId == null) return req.owner === HOME && admins.size === 0;
  const user = userById(req.userId);
  const github = user && (db.prepare("SELECT subject FROM identities WHERE user_id = ? AND provider = 'github'").get(user.id) as { subject: string } | undefined);
  return !!user && !!github && user.admin === 1 && listedAdmin({ provider: 'github', subject: github.subject, login: user.login, avatar: null }, admins);
}

export interface GithubUser {
  id: number;
  login: string;
  avatar: string | null;
}

/** A collection's address: the name in plain letters, with a number on the end if that is taken. */
function freeSlug(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 39) || 'binder';
  const taken = (slug: string) => !!db.prepare('SELECT 1 FROM owners WHERE slug = ?').get(slug);
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
}

const userOf = (who: Pick<Person, 'provider' | 'subject'>) => db.prepare('SELECT u.* FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.subject = ?').get(who.provider, who.subject) as unknown as UserRow | undefined;

/**
 * Makes someone a person here: their account, their identity, and a collection of their own unless
 * one is given to join. The caller holds the transaction. `users.github_id` must be filled and
 * unique, so someone from another provider gets a negative placeholder there.
 */
function enrol(who: Person, owner: number | null, admin: number): { userId: number; owner: number } {
  const name = who.login.slice(0, 40);
  if (owner == null) owner = Number(db.prepare('INSERT INTO owners (name, slug, shared, created_at) VALUES (?, ?, 0, ?)').run(name, freeSlug(who.login), now()).lastInsertRowid);
  const githubId = who.provider === 'github' ? Number(who.subject) : Math.min(0, (db.prepare('SELECT MIN(github_id) AS n FROM users').get() as { n: number | null }).n ?? 0) - 1;
  const userId = Number(db.prepare('INSERT INTO users (github_id, login, avatar, owner_id, admin, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)').run(githubId, name, who.avatar, owner, admin, now(), now()).lastInsertRowid);
  db.prepare('INSERT INTO identities (provider, subject, user_id) VALUES (?, ?, ?)').run(who.provider, who.subject, userId);
  db.prepare('DELETE FROM requests WHERE provider = ? AND subject = ?').run(who.provider, who.subject);
  return { userId, owner };
}

/**
 * Lets someone in, or not. Someone who has signed in before is known by their provider's id for
 * them (a login or name can change), and their name and picture are brought up to date. Someone new
 * needs, with GitHub, their login in ADMIN_GITHUB or in the invites (capital letters don't matter);
 * a name from any other provider is whatever its owner typed, so it is never matched against either.
 * They then get a collection of their own, named after them, unless the invite names one to join;
 * an admin joins collection 1. A used invite is spent. Returns null, and stores nothing, for anyone
 * else: they may ask to join (see `/api/join`).
 */
export function admitPerson(who: Person): { userId: number; owner: number } | null {
  const login = who.login.toLowerCase();
  const admin = listedAdmin(who) ? 1 : 0;
  const known = userOf(who);
  if (known) {
    db.prepare('UPDATE users SET login = ?, avatar = ?, admin = ?, last_seen = ? WHERE id = ?').run(who.login.slice(0, 40), who.avatar, admin, now(), known.id);
    return { userId: known.id, owner: known.owner_id };
  }
  db.prepare('DELETE FROM invites WHERE added_at < ?').run(new Date(Date.now() - INVITE_DAYS * 86_400_000).toISOString());
  const invite = who.provider === 'github' ? (db.prepare('SELECT owner_id FROM invites WHERE login = ?').get(login) as { owner_id: number | null } | undefined) : undefined;
  if (!admin && !invite) return null;
  db.exec('BEGIN IMMEDIATE');
  try {
    const let_in = enrol(who, invite?.owner_id != null && ownerById(invite.owner_id) ? invite.owner_id : admin ? HOME : null, admin);
    db.prepare('DELETE FROM invites WHERE login = ?').run(login);
    db.exec('COMMIT');
    return let_in;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
/* ── Letting people straight in (open sign-up) ──────────────────────────────────────────────── */

/**
 * The owner's choice for the first release (25 Dec 2026): while approval is switched off, anyone who
 * signs in with GitHub or Google gets lists of their own at once, up to OPEN_CAP accounts. At the cap
 * approval switches itself back on and the admin screen says so. The choice is one small file in the
 * data folder, so no table changes. Approval is on until an admin turns it off.
 */
export const OPEN_CAP = 100;
const signupFile = () => join(DATA_DIR, 'signup.json');
interface Signup {
  approval: boolean;
  /** The cap was reached and approval came back on by itself: shown to the admin until they next choose. */
  capHit: boolean;
}
function readSignup(): Signup {
  try {
    const s = JSON.parse(readFileSync(signupFile(), 'utf8')) as Partial<Signup>;
    return { approval: s.approval !== false, capHit: s.capHit === true };
  } catch {
    return { approval: true, capHit: false };
  }
}
const writeSignup = (s: Signup) => writeFileSync(signupFile(), JSON.stringify(s), { mode: 0o600 });
const accounts = () => (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
export const signupState = () => ({ ...readSignup(), cap: OPEN_CAP, people: accounts() });
/** An admin's choice. Approval can't be switched off at or over the cap. */
export function setApproval(approval: boolean): boolean {
  if (!approval && accounts() >= OPEN_CAP) return false;
  writeSignup({ approval, capHit: false });
  return true;
}
/**
 * Someone new, not invited, while approval is off: an account and empty lists of their own, exactly
 * what approving a request gives. Never for someone an admin declined or blocked. Null when approval
 * is on or the cap is reached (which switches approval back on).
 */
export function enrolOpen(who: Person): { userId: number; owner: number } | null {
  const s = readSignup();
  if (s.approval || userOf(who)) return null;
  const asked = requestOf(who);
  if (asked && asked.status !== 'pending') return null;
  if (accounts() >= OPEN_CAP) {
    writeSignup({ approval: true, capHit: true });
    return null;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    const let_in = enrol(who, null, 0);
    db.exec('COMMIT');
    if (accounts() >= OPEN_CAP) writeSignup({ approval: true, capHit: true });
    return let_in;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const admit = (gh: GithubUser) => admitPerson({ provider: 'github', subject: String(gh.id), login: gh.login, avatar: gh.avatar });

/* ── Asking to join ─────────────────────────────────────────────────────────────────────────── */

/** How long a "not this time" stands before the same person may ask again. */
const ASK_AGAIN_DAYS = 30;
/** How many requests may wait at once, however many people ask. */
const MOST_WAITING = 200;
const ASK_COOKIE = 'wl_asking';
// Signs the "who is asking" cookie. Made anew each time the server starts: such a cookie lasts an hour at most anyway.
const askKey = randomBytes(32);
const signed = (payload: string) => createHmac('sha256', askKey).update(payload).digest('base64url');

/**
 * Someone who signed in but isn't let in is remembered only in their own browser: a cookie that
 * says who their provider said they are, signed so it can't be made up or altered, good for an
 * hour. It opens nothing; it only lets them ask to join, and see what became of asking.
 */
function askingCookie(req: FastifyRequest, who: Person) {
  const payload = Buffer.from(JSON.stringify({ p: who.provider, s: who.subject, l: who.login.slice(0, 40), a: who.avatar, x: Date.now() + 3600_000 })).toString('base64url');
  return setCookie(req, `${payload}.${signed(payload)}`, 3600, ASK_COOKIE, '/api');
}
function askerOf(req: FastifyRequest): Person | null {
  const [payload, mac] = (cookieOf(req, ASK_COOKIE) ?? '').split('.');
  if (!payload || !mac || !same(mac, signed(payload))) return null;
  try {
    const c = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { p: Provider; s: string; l: string; a: string | null; x: number };
    return c.x > Date.now() && (c.p === 'github' || c.p === 'google') ? { provider: c.p, subject: c.s, login: c.l, avatar: c.a } : null;
  } catch {
    return null;
  }
}

interface RequestRow {
  id: number;
  provider: Provider;
  subject: string;
  login: string;
  avatar: string | null;
  note: string;
  status: 'pending' | 'declined' | 'blocked';
  asked_at: string;
  decided_at: string | null;
}
const requestOf = (who: Pick<Person, 'provider' | 'subject'>) => db.prepare('SELECT * FROM requests WHERE provider = ? AND subject = ?').get(who.provider, who.subject) as unknown as RequestRow | undefined;

/**
 * Where someone's asking stands, as they are told it: `new` (may ask), `pending`, `approved` (sign in
 * again), or `declined`. Someone blocked is told `declined` too, for good; a plain "not this time"
 * lets them ask again after thirty days.
 */
export type Asking = 'new' | 'pending' | 'approved' | 'declined';
function askingOf(who: Person): Asking {
  if (userOf(who)) return 'approved';
  const r = requestOf(who);
  if (!r) return 'new';
  if (r.status === 'pending') return 'pending';
  if (r.status === 'blocked') return 'declined';
  return Date.parse(r.decided_at ?? r.asked_at) > Date.now() - ASK_AGAIN_DAYS * 86_400_000 ? 'declined' : 'new';
}

/** What an admin does with a request. Approving makes the person an account with a new collection of their own, exactly as a used invitation would. */
export function decide(id: number, action: 'approve' | 'decline' | 'block'): boolean {
  const r = db.prepare('SELECT * FROM requests WHERE id = ?').get(id) as unknown as RequestRow | undefined;
  if (!r) return false;
  if (action !== 'approve') {
    db.prepare('UPDATE requests SET status = ?, decided_at = ? WHERE id = ?').run(action === 'block' ? 'blocked' : 'declined', now(), id);
    return true;
  }
  if (r.status !== 'pending') return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    const who: Person = { provider: r.provider, subject: r.subject, login: r.login, avatar: r.avatar };
    if (userOf(who)) db.prepare('DELETE FROM requests WHERE id = ?').run(id);
    else enrol(who, null, 0);
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const b64 = (b: Buffer) => b.toString('base64url');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Asks GitHub who this is: trades the code for a token, reads the account once, and lets the token
 * go. The token is never stored or logged. No scope is asked for, so it could only read what is
 * public about the account anyway.
 */
async function githubUser(code: string, verifier: string, redirectUri: string): Promise<GithubUser> {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'card-wishlist' },
    body: JSON.stringify({ client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET, code, redirect_uri: redirectUri, code_verifier: verifier }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`GitHub wouldn't trade the code (${body.error ?? res.status})`);
  const who = await fetch('https://api.github.com/user', {
    signal: AbortSignal.timeout(15_000),
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${body.access_token}`, 'user-agent': 'card-wishlist' },
  });
  const user = (await who.json().catch(() => ({}))) as { id?: unknown; login?: unknown; avatar_url?: unknown };
  if (!who.ok || !Number.isSafeInteger(user.id) || typeof user.login !== 'string' || !user.login) throw new Error(`GitHub didn't say who this is (${who.status})`);
  // Only GitHub's own picture host is ever shown as someone's picture.
  const avatar = typeof user.avatar_url === 'string' && /^https:\/\/avatars\.githubusercontent\.com\/[\w/.?=&%-]+$/.test(user.avatar_url) ? user.avatar_url : null;
  return { id: user.id as number, login: user.login, avatar };
}

const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
let googleKeys: { at: number; keys: Map<string, KeyObject> } | null = null;
/** Google's public signing keys, by key id. Kept for an hour; a key id not seen before fetches them again (they rotate), at most once a minute. */
async function googleKey(kid: string): Promise<KeyObject> {
  const age = googleKeys ? Date.now() - googleKeys.at : Infinity;
  if (!googleKeys || age > 3600_000 || (!googleKeys.keys.has(kid) && age > 60_000)) {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(15_000) });
    const body = (await res.json().catch(() => ({}))) as { keys?: { kid?: string; kty?: string; n?: string; e?: string }[] };
    if (!res.ok || !Array.isArray(body.keys)) throw new Error(`Google's keys couldn't be read (${res.status})`);
    const keys = new Map<string, KeyObject>();
    for (const k of body.keys) if (k.kid && k.kty === 'RSA' && k.n && k.e) keys.set(k.kid, createPublicKey({ key: { kty: 'RSA', n: k.n, e: k.e }, format: 'jwk' }));
    googleKeys = { at: Date.now(), keys };
  }
  const key = googleKeys.keys.get(kid);
  if (!key) throw new Error('signed with a key Google does not list');
  return key;
}

/**
 * Asks Google who this is: trades the code for an ID token and reads it. The token must be signed
 * by one of Google's own keys (RS256 only), issued by Google, for this site (`aud`), still in date,
 * and carry the nonce this browser was given. Only `openid profile` is asked for. Of what comes
 * back, the account's id (`sub`), name and picture are used; an email, if Google sends one anyway,
 * is never read. No token is stored or logged.
 */
async function googleUser(code: string, verifier: string, nonce: string, redirectUri: string): Promise<Person> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri, code_verifier: verifier }).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
  if (!res.ok || typeof body.id_token !== 'string' || body.id_token.length > 8192) throw new Error(`Google wouldn't trade the code (${typeof body.error === 'string' ? body.error.slice(0, 60) : res.status})`);
  const parts = body.id_token.split('.');
  if (parts.length !== 3) throw new Error("Google's answer isn't a token");
  const [head, payload, signature] = parts as [string, string, string];
  let header: { alg?: unknown; kid?: unknown };
  let claims: { iss?: unknown; aud?: unknown; exp?: unknown; iat?: unknown; nonce?: unknown; sub?: unknown; name?: unknown; picture?: unknown };
  try {
    header = JSON.parse(Buffer.from(head, 'base64url').toString()) as typeof header;
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as typeof claims;
  } catch {
    throw new Error("Google's token couldn't be read");
  }
  // The algorithm is ours to choose, not the token's: anything but RS256 (above all "none") is refused.
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200) throw new Error('token not signed the way Google signs');
  if (!verify('RSA-SHA256', Buffer.from(`${head}.${payload}`), await googleKey(header.kid), Buffer.from(signature, 'base64url'))) throw new Error("token signature isn't Google's");
  const at = Date.now() / 1000;
  if (typeof claims.iss !== 'string' || !GOOGLE_ISSUERS.has(claims.iss)) throw new Error('token not issued by Google');
  if (claims.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error('token is for another site');
  if (typeof claims.exp !== 'number' || claims.exp <= at || typeof claims.iat !== 'number' || claims.iat > at + 300) throw new Error('token out of date');
  if (typeof claims.nonce !== 'string' || !same(claims.nonce, nonce)) throw new Error("token isn't for this sign-in");
  if (typeof claims.sub !== 'string' || !/^[\w.-]{1,255}$/.test(claims.sub)) throw new Error("Google didn't say who this is");
  // Only Google's own picture host is ever shown as someone's picture.
  const avatar = typeof claims.picture === 'string' && /^https:\/\/lh\d\.googleusercontent\.com\/[\w/.?=&%-]+$/.test(claims.picture) ? claims.picture : null;
  return { provider: 'google', subject: claims.sub, login: plainText(claims.name, 40) || 'Google user', avatar };
}

export interface Me {
  /** The name to show: a GitHub login, or the collection's name for the shared password. */
  name: string;
  /** Has seen the welcome tour, on any device. */
  toured: boolean;
  login: string | null;
  avatar: string | null;
  admin: boolean;
  collection: Collection;
}

export const collectionOf = (o: OwnerRow): Collection => ({ name: o.name, slug: o.slug, profile: o.profile === 1, binderFor: o.binder_for === 'everyone' || o.binder_for === 'friends' ? o.binder_for : 'nobody', showValue: o.show_value === 1, favourite: o.favourite });

function meOf(req: FastifyRequest): Me | null {
  const owner = ownerById(req.owner);
  if (!owner) return null;
  const user = req.userId != null ? userById(req.userId) : undefined;
  return { name: user?.login ?? owner.name, login: user?.login ?? null, avatar: user?.avatar ?? null, admin: isAdmin(req), toured: !!user && !!db.prepare('SELECT 1 FROM tours WHERE user_id = ?').get(user.id), collection: collectionOf(owner) };
}

/** Whether a change's Origin header names this site. */
function ourOrigin(req: FastifyRequest, origin: string) {
  const ours = publicOrigin();
  if (ours) return origin === ours;
  try {
    return new URL(origin).host === req.host;
  } catch {
    return false;
  }
}

/**
 * What the page may load, sent with every answer. Scripts only from the site itself (the live
 * scanner reads card numbers with its own code since card-scanner 0.2, so nothing comes from a
 * CDN any more); pictures from anywhere over HTTPS (card scans,
 * TCGplayer photos, set logos, GitHub pictures); styles inline because React sets them that way.
 * CSP=off leaves it out and CSP=report only reports, should a new feature need loosening first.
 */
const CSP = (() => {
  if (process.env.CSP === 'off') return null;
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: mediastream:",
    "font-src 'self' data:",
    "connect-src 'self' data: blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
})();

/**
 * Takes a person off the site: their sign-ins and their account. When that leaves a collection
 * (never the household's) with nobody in it, its profile is switched off, since nobody is left
 * who could switch that off, and with `lists` the collection itself is deleted. Says whether it was.
 */
export function removePerson(userId: number, lists: boolean): boolean {
  const user = userById(userId);
  if (!user) return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM identities WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM tours WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM piles WHERE from_user = ?1 OR to_user = ?1').run(userId);
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    const empty = user.owner_id !== HOME && !db.prepare('SELECT 1 FROM users WHERE owner_id = ?').get(user.owner_id);
    if (empty && lists) deleteCollection(user.owner_id);
    else if (empty) hideCollection(user.owner_id);
    db.exec('COMMIT');
    seen.delete(userId);
    return empty && lists;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Switches a collection's profile off: nothing of it is shown to anyone, and requests it sent or was sent are dropped. */
export function hideCollection(owner: number) {
  db.prepare('UPDATE owners SET profile = 0, shared = 0 WHERE id = ?').run(owner);
  db.prepare('DELETE FROM friends WHERE accepted = 0 AND (a = ? OR b = ?)').run(owner, owner);
}

/* ── Sharing one collection (a household) ───────────────────────────────────────────────────── */

/** How many people one collection holds. */
export const HOUSEHOLD_MAX = 4;
/** How long an unused link to join a collection lasts. */
const LINK_DAYS = 7;
const makesLinks = allowance(10, 3600_000);
const triesLinks = allowance(20, 10 * 60_000);

export const peopleIn = (owner: number) => db.prepare('SELECT id, login, avatar FROM users WHERE owner_id = ? ORDER BY id').all(owner) as unknown as { id: number; login: string; avatar: string | null }[];
/** The link a token opens, if it is one of ours, unused and in date. Only the token's hash is kept. */
function linkOf(token: unknown) {
  if (typeof token !== 'string' || !/^[\w-]{40,64}$/.test(token)) return undefined;
  return db.prepare('SELECT id, owner_id, expires FROM join_links WHERE id = ? AND expires > ?').get(sha(token), Date.now()) as { id: string; owner_id: number; expires: number } | undefined;
}
const cardsIn = (owner: number) => (db.prepare('SELECT COUNT(*) AS n FROM cards WHERE owner = ?').get(owner) as { n: number }).n;
/** A person's own cards come with them only when the collection they leave is theirs alone (and never the household's). */
const wouldBring = (user: UserRow) => (user.owner_id !== HOME && peopleIn(user.owner_id).length === 1 ? cardsIn(user.owner_id) : 0);

/**
 * Moves a person who is already here into another collection. With `bring`, the cards of the
 * collection they leave move too (a card the new one already has stays as it is there), when that
 * collection was theirs alone; it is then deleted with whatever is left in it. The caller holds the
 * transaction.
 */
function moveInto(user: UserRow, to: number, bring: boolean) {
  const from = user.owner_id;
  if (bring && wouldBring(user) > 0) db.prepare('UPDATE OR IGNORE cards SET owner = ? WHERE owner = ?').run(to, from);
  db.prepare('UPDATE users SET owner_id = ? WHERE id = ?').run(to, user.id);
  db.prepare('UPDATE sessions SET owner = ? WHERE user_id = ?').run(to, user.id);
  if (from !== HOME && peopleIn(from).length === 0) deleteCollection(from);
}

/** The pages that are the way in, and so can't ask for a session. */
const WAY_IN = new Set(['/api/login', '/api/session', '/api/join', '/api/household/peek', '/api/household/join', '/api/auth/github', '/api/auth/github/callback', '/api/auth/google', '/api/auth/google/callback']);

export function lockTheDoor(app: FastifyInstance) {
  app.decorateRequest('owner', 0);
  app.decorateRequest('userId', null);

  app.addHook('onRequest', async (req, reply) => {
    void reply.headers({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'x-robots-tag': 'noindex, nofollow',
      'cross-origin-opener-policy': 'same-origin',
      'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
    });
    if (CSP) void reply.header(process.env.CSP === 'report' ? 'content-security-policy-report-only' : 'content-security-policy', CSP);
    if (req.protocol === 'https') void reply.header('strict-transport-security', 'max-age=31536000');
    // The door goes by the route the request was matched to, not by how its address was spelled:
    // the router reads "/%61pi/cards" as /api/cards, and so must this.
    const route = req.routeOptions.url ?? '';
    const path = req.url.split('?')[0]!;
    if (!route.startsWith('/api/') && !path.startsWith('/api/')) return;
    // Nothing under /api is for a shared cache to keep (the card index says otherwise for itself, privately).
    void reply.header('cache-control', 'no-store');
    if (!anything(addressOf(req))) return reply.code(429).send({ error: 'Too many requests. Wait a minute.' });
    if (doorOpen()) {
      req.owner = HOME;
      return;
    }
    const session = sessionOf(req);
    if (session) {
      req.owner = session.owner;
      req.userId = session.userId;
    }
    if (!session && !WAY_IN.has(route)) return reply.code(401).send({ error: 'Sign in first.' });
    // Anything that changes the list must come from our own page, not a form on another site (or on
    // another site of the same domain). Browsers say where a request came from in Sec-Fetch-Site;
    // older ones only in Origin.
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const from = req.headers['sec-fetch-site'];
      const origin = req.headers.origin;
      if (from ? !['same-origin', 'none'].includes(String(from)) : origin !== undefined && !ourOrigin(req, String(origin))) return reply.code(403).send({ error: 'Not from here.' });
    }
  });

  const asking = (req: FastifyRequest) => {
    const who = askerOf(req);
    return who ? { name: who.login, avatar: who.avatar, provider: who.provider, status: askingOf(who) } : null;
  };
  const forgetAsking = (req: FastifyRequest) => setCookie(req, '', 0, ASK_COOKIE, '/api');

  /**
   * Asking to join: for someone who has just signed in with a provider and isn't invited (the signed
   * cookie says who). It records one waiting request per person, with an optional short note, for
   * an admin to approve, decline or block. It makes no account and opens nothing. Someone blocked
   * or lately declined is answered with where they stand, and nothing changes.
   */
  app.post<{ Body: { note?: string } }>('/api/join', (req, reply) => {
    const who = askerOf(req);
    if (!who) return reply.code(401).send({ error: 'Sign in first, then ask.' });
    const filed = fileRequest(req, who, req.body?.note);
    if (filed === 'busy') return reply.code(429).send({ error: 'Too many requests from here. Try again in an hour.' });
    if (filed === 'full') return reply.code(503).send({ error: 'A lot of people are waiting already. Try again another day.' });
    return { status: filed };
  });

  /**
   * Records that someone is waiting to be let in, once per person. Signing in files it by itself
   * (owner, 25 Dec 2026: he wants to press Approve on a list, not type or remember a name), and
   * `/api/join` can still add a note or ask again. The limits are the same either way.
   */
  function fileRequest(req: FastifyRequest, who: Person, note?: string): Asking | 'busy' | 'full' {
    // An old "not this time" has run its thirty days: nothing more is kept about that person.
    db.prepare("DELETE FROM requests WHERE status = 'declined' AND COALESCE(decided_at, asked_at) < ?").run(new Date(Date.now() - ASK_AGAIN_DAYS * 86_400_000).toISOString());
    const status = askingOf(who);
    if (status === 'pending' && note) db.prepare("UPDATE requests SET note = ? WHERE provider = ? AND subject = ? AND status = 'pending' AND note = ''").run(plainText(note, 200), who.provider, who.subject);
    if (status !== 'new') return status;
    // Only a new request counts against the address: signing in again while waiting costs nothing.
    if (!mayAsk(addressOf(req))) return 'busy';
    if ((db.prepare("SELECT COUNT(*) AS n FROM requests WHERE status = 'pending'").get() as { n: number }).n >= MOST_WAITING) return 'full';
    // One row per person. Asking again after an old "not this time" reuses it; a block is never overwritten.
    db.prepare(
      "INSERT INTO requests (provider, subject, login, avatar, note, status, asked_at) VALUES (?, ?, ?, ?, ?, 'pending', ?) ON CONFLICT (provider, subject) DO UPDATE SET login = excluded.login, avatar = excluded.avatar, note = excluded.note, status = 'pending', asked_at = excluded.asked_at, decided_at = NULL WHERE requests.status = 'declined'",
    ).run(who.provider, who.subject, plainText(who.login, 40) || 'Someone', who.avatar, plainText(note, 200), now());
    return askingOf(who);
  }

  app.get('/api/session', (req) => {
    const locked = req.owner === 0;
    return {
      locked,
      hasPassword: passwordSet(),
      github: githubOn(),
      google: googleOn(),
      me: locked ? null : meOf(req),
      // Someone who signed in but isn't let in: who they are and where their asking stands. Never anyone else's.
      asking: locked ? asking(req) : null,
      // The careful photo reader spends the site owner's own ChatGPT plan, so only collection 1 has it.
      careful: req.owner === HOME && scannerReady(),
      // Which scanners this server has: the photo reader needs the Mac; the live one needs its card index.
      photoScan: scannerReady(),
      liveScan: existsSync(join(DATA_DIR, 'card-index', 'manifest.json')),
    };
  });

  app.post<{ Body: { password?: string } }>('/api/login', (req, reply) => {
    if (!passwordSet()) return githubOn() ? reply.code(400).send({ error: 'There is no password here. Sign in with GitHub.' }) : { ok: true };
    const ip = addressOf(req);
    if (tooMany(ip)) return reply.code(429).send({ error: 'Too many wrong tries. Wait fifteen minutes.' });
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length > 200 || !rightPassword(password)) {
      misses.push({ at: Date.now(), ip });
      app.log.warn(`wrong password from ${ip}`);
      return reply.code(401).send({ error: "That isn't the password." });
    }
    // The password is the owners' own: it opens their collection.
    void reply.header('set-cookie', startSession(req, HOME, null));
    return { ok: true };
  });

  app.post('/api/logout', (req, reply) => {
    const token = cookieOf(req);
    if (token) db.prepare('DELETE FROM sessions WHERE id = ?').run(sha(token));
    void reply.header('set-cookie', [setCookie(req, '', 0), forgetAsking(req)]);
    return { ok: true };
  });

  /** The welcome tour has been seen. Kept per person, so installing the app doesn't start it again; the shared password has nobody to keep it for. */
  app.post('/api/tour', (req) => {
    if (req.userId != null) db.prepare('INSERT OR IGNORE INTO tours (user_id, seen_at) VALUES (?, ?)').run(req.userId, now());
    return { ok: true };
  });

  /**
   * Deleting your own account: the person, every device they are signed in on, and, when nobody
   * else is in their collection, the collection with all its cards, notes and pages. The household's
   * collection is never deleted this way, and the shared password has no account to delete. The
   * login has to be typed out, so it can't happen by a slip. Copies already in the daily backups
   * age out with them (see docs/SECURITY-REVIEW.md).
   */
  app.delete<{ Body: { confirm?: string } }>('/api/account', (req, reply) => {
    const user = req.userId != null ? userById(req.userId) : undefined;
    if (!user) return reply.code(400).send({ error: 'This is the shared sign-in. There is no account of your own to delete.' });
    if (typeof req.body?.confirm !== 'string' || req.body.confirm.trim().toLowerCase() !== user.login.toLowerCase()) return reply.code(400).send({ error: 'Type your GitHub username to confirm.' });
    const lists = removePerson(user.id, true);
    void reply.header('set-cookie', setCookie(req, '', 0));
    return { ok: true, listsDeleted: lists };
  });

  /**
   * Who shares this collection's lists. Any of them (the shared password too, which is the household
   * itself) may make one link at a time; whoever opens it and signs in joins the collection as
   * themselves. Only the link's hash is kept, so it is shown once, when made.
   */
  const household = (req: FastifyRequest): Household => {
    const members = peopleIn(req.owner);
    const link = db.prepare('SELECT expires FROM join_links WHERE owner_id = ? AND expires > ?').get(req.owner, Date.now()) as { expires: number } | undefined;
    return {
      members: members.map((m) => ({ id: m.id, name: m.login, avatar: m.avatar, you: m.id === req.userId })),
      link: link ? { expires: new Date(link.expires).toISOString() } : null,
      max: HOUSEHOLD_MAX,
      canInvite: (githubOn() || googleOn()) && members.length < HOUSEHOLD_MAX,
      canLeave: req.userId != null && members.length > 1,
    };
  };
  app.get('/api/household', (req) => household(req));

  app.post('/api/household/link', (req, reply) => {
    if (!githubOn() && !googleOn()) return reply.code(400).send({ error: 'People sign in with GitHub or Google to join, and neither is set up here.' });
    if (peopleIn(req.owner).length >= HOUSEHOLD_MAX) return reply.code(400).send({ error: `These lists already have ${HOUSEHOLD_MAX} people.` });
    if (!makesLinks(`owner ${req.owner}`)) return reply.code(429).send({ error: 'That is a lot of links. Try again in an hour.' });
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM join_links WHERE owner_id = ? OR expires < ?').run(req.owner, Date.now());
    db.prepare('INSERT INTO join_links (id, owner_id, expires, made_at) VALUES (?, ?, ?, ?)').run(sha(token), req.owner, Date.now() + LINK_DAYS * 86_400_000, now());
    return { ...household(req), token };
  });

  app.delete('/api/household/link', (req) => {
    db.prepare('DELETE FROM join_links WHERE owner_id = ?').run(req.owner);
    return household(req);
  });

  /** What a link leads to, for the person holding it. They must have signed in (let in or not): a link is never looked up for a stranger. */
  app.post<{ Body: { token?: string } }>('/api/household/peek', (req, reply) => {
    const who = req.owner === 0 ? askerOf(req) : null;
    if (req.owner === 0 && !who) return reply.code(401).send({ error: 'Sign in first.' });
    if (!triesLinks(addressOf(req))) return reply.code(429).send({ error: 'Too many tries. Wait ten minutes.' });
    const link = linkOf(req.body?.token);
    const to = link && ownerById(link.owner_id);
    if (!link || !to) return reply.code(404).send({ error: 'This link has been used or has run out. Ask for a new one.' });
    const user = req.userId != null ? userById(req.userId) : undefined;
    const members = peopleIn(to.id);
    const offer: JoinOffer = { name: to.name, avatars: members.flatMap((m) => (m.avatar ? [m.avatar] : [])), already: req.owner === to.id, full: members.length >= HOUSEHOLD_MAX, leaving: !!user && user.owner_id !== to.id && peopleIn(user.owner_id).length > 1, yours: user && user.owner_id !== to.id ? wouldBring(user) : 0 };
    return offer;
  });

  /**
   * Using a link. Someone already here moves into the collection (their own cards come too when they
   * say so with `bring`; with cards and no `bring` nothing happens and they are asked). Someone who
   * signed in but was never let in becomes a person here, in that collection: the member who made
   * the link vouches for them. A link works once. Someone an admin blocked is not let in this way.
   */
  app.post<{ Body: { token?: string; bring?: boolean } }>('/api/household/join', (req, reply) => {
    const who = req.owner === 0 ? askerOf(req) : null;
    if (req.owner === 0 && !who) return reply.code(401).send({ error: 'Sign in first.' });
    if (!triesLinks(addressOf(req))) return reply.code(429).send({ error: 'Too many tries. Wait ten minutes.' });
    const link = linkOf(req.body?.token);
    if (!link || !ownerById(link.owner_id)) return reply.code(404).send({ error: 'This link has been used or has run out. Ask for a new one.' });
    const to = link.owner_id;
    if (req.owner === to) return reply.code(400).send({ error: 'You already share these lists.' });
    if (peopleIn(to).length >= HOUSEHOLD_MAX) return reply.code(409).send({ error: `Those lists already have ${HOUSEHOLD_MAX} people.` });
    const user = req.userId != null ? userById(req.userId) : undefined;
    if (!who && !user) return reply.code(400).send({ error: 'Sign in as yourself first (GitHub or Google), then open the link again.' });
    if (who && (userOf(who) || requestOf(who)?.status === 'blocked')) return reply.code(403).send({ error: "This link can't be used with that account. Sign in again." });
    if (user && wouldBring(user) > 0 && req.body?.bring !== true) return reply.code(409).send({ error: 'You have cards in your own lists. Say whether they come with you.', cards: wouldBring(user) });
    let cookies: string[] | null = null;
    db.exec('BEGIN IMMEDIATE');
    try {
      // Used the moment it works: a second person with the same link finds nothing.
      if (db.prepare('DELETE FROM join_links WHERE id = ?').run(link.id).changes !== 1) throw Object.assign(new Error('This link has just been used.'), { statusCode: 404 });
      if (user) moveInto(user, to, true);
      else {
        const let_in = enrol(who!, to, listedAdmin(who!) ? 1 : 0);
        cookies = [forgetAsking(req), startSession(req, let_in.owner, let_in.userId)];
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    if (cookies) void reply.header('set-cookie', cookies);
    return { ok: true };
  });

  /** Leaving a shared collection: the person gets empty lists of their own. The cards stay with those who remain. */
  app.post<{ Body: { confirm?: boolean } }>('/api/household/leave', (req, reply) => {
    const user = req.userId != null ? userById(req.userId) : undefined;
    if (!user) return reply.code(400).send({ error: 'This is the shared sign-in. There is nobody to leave as.' });
    if (peopleIn(user.owner_id).length < 2) return reply.code(400).send({ error: 'These lists are yours alone.' });
    if (req.body?.confirm !== true) return reply.code(400).send({ error: 'Say that you mean it.' });
    db.exec('BEGIN IMMEDIATE');
    try {
      const own = Number(db.prepare('INSERT INTO owners (name, slug, shared, created_at) VALUES (?, ?, 0, ?)').run(user.login.slice(0, 40), freeSlug(user.login), now()).lastInsertRowid);
      moveInto(user, own, false);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { ok: true };
  });

  const callbackOf = (req: FastifyRequest, provider: Provider = 'github') => `${publicOrigin() ?? `${req.protocol}://${req.host}`}/api/auth/${provider}/callback`;

  // Off to GitHub. A random state, kept in a short-lived cookie, ties the answer to this browser;
  // the same cookie holds the PKCE verifier whose hash GitHub is given now and checks later.
  app.get('/api/auth/github', (req, reply) => {
    if (!githubOn()) return reply.code(404).send({ error: 'Not found' });
    if (!leaving(addressOf(req))) return reply.code(429).send({ error: 'Too many sign-in tries. Wait ten minutes.' });
    const state = b64(randomBytes(24));
    const verifier = b64(randomBytes(48));
    const to = new URL('https://github.com/login/oauth/authorize');
    to.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID!);
    to.searchParams.set('redirect_uri', callbackOf(req));
    to.searchParams.set('state', state);
    to.searchParams.set('code_challenge', b64(createHash('sha256').update(verifier).digest()));
    to.searchParams.set('code_challenge_method', 'S256');
    void reply.header('set-cookie', setCookie(req, `${state}.${verifier}`, 600, STATE_COOKIE, '/api/auth'));
    void reply.header('cache-control', 'no-store');
    return reply.redirect(to.toString());
  });

  app.get<{ Querystring: { code?: string; state?: string } }>('/api/auth/github/callback', async (req, reply) => {
    if (!githubOn()) return reply.code(404).send({ error: 'Not found' });
    const [state, verifier] = (cookieOf(req, STATE_COOKIE) ?? '').split('.');
    const forget = setCookie(req, '', 0, STATE_COOKIE, '/api/auth');
    void reply.header('cache-control', 'no-store');
    const back = (to: string, cookies: string[]) => reply.header('set-cookie', cookies).redirect(to);
    const { code, state: answered } = req.query;
    // No cookie, or a state that isn't ours: this answer didn't start in this browser.
    if (!state || !verifier || typeof answered !== 'string' || !same(state, answered) || typeof code !== 'string' || !code || code.length > 200) return back('/?signin=failed', [forget]);
    // Each answer makes this server ask GitHub twice, so one address only gets so many.
    if (!toGithub(addressOf(req))) return reply.code(429).send({ error: 'Too many sign-in tries. Wait ten minutes.' });
    let who: GithubUser;
    try {
      who = await githubUser(code, verifier, callbackOf(req));
    } catch (err) {
      app.log.warn(`github sign-in: ${(err as Error).message}`);
      return back('/?signin=failed', [forget]);
    }
    return arrive(req, back, forget, { provider: 'github', subject: String(who.id), login: who.login, avatar: who.avatar });
  });

  type Back = (to: string, cookies: string[]) => unknown;
  /** The end of any sign-in: in, with a session; or not let in, with only the cookie that lets them ask to join. */
  function arrive(req: FastifyRequest, back: Back, forget: string, who: Person) {
    // Not invited: straight in while approval is off (five new accounts an hour from one address), otherwise onto the waiting list.
    const let_in = admitPerson(who) ?? (readSignup().approval || !mayAsk(addressOf(req)) ? null : enrolOpen(who));
    if (!let_in) {
      fileRequest(req, who); // they are now on the admin's list; the cookie lets them see where it stands
      return back('/?denied=1', [forget, askingCookie(req, who)]);
    }
    return back('/', [forget, forgetAsking(req), startSession(req, let_in.owner, let_in.userId)]);
  }

  // Google, the same way: state and PKCE as with GitHub, and a nonce that must come back inside the signed token.
  app.get('/api/auth/google', (req, reply) => {
    if (!googleOn()) return reply.code(404).send({ error: 'Not found' });
    if (!leaving(addressOf(req))) return reply.code(429).send({ error: 'Too many sign-in tries. Wait ten minutes.' });
    const state = b64(randomBytes(24));
    const verifier = b64(randomBytes(48));
    const nonce = b64(randomBytes(24));
    const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    to.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!);
    to.searchParams.set('redirect_uri', callbackOf(req, 'google'));
    to.searchParams.set('response_type', 'code');
    // Who they are, and a name and picture to show. Not their email.
    to.searchParams.set('scope', 'openid profile');
    to.searchParams.set('state', state);
    to.searchParams.set('nonce', nonce);
    to.searchParams.set('code_challenge', b64(createHash('sha256').update(verifier).digest()));
    to.searchParams.set('code_challenge_method', 'S256');
    to.searchParams.set('prompt', 'select_account');
    void reply.header('set-cookie', setCookie(req, `${state}.${verifier}.${nonce}`, 600, STATE_COOKIE, '/api/auth'));
    void reply.header('cache-control', 'no-store');
    return reply.redirect(to.toString());
  });

  app.get<{ Querystring: { code?: string; state?: string } }>('/api/auth/google/callback', async (req, reply) => {
    if (!googleOn()) return reply.code(404).send({ error: 'Not found' });
    const [state, verifier, nonce] = (cookieOf(req, STATE_COOKIE) ?? '').split('.');
    const forget = setCookie(req, '', 0, STATE_COOKIE, '/api/auth');
    void reply.header('cache-control', 'no-store');
    const back = (to: string, cookies: string[]) => reply.header('set-cookie', cookies).redirect(to);
    const { code, state: answered } = req.query;
    // No cookie, a state that isn't ours, or a cookie from the GitHub button (no nonce): this answer didn't start here.
    if (!state || !verifier || !nonce || typeof answered !== 'string' || !same(state, answered) || typeof code !== 'string' || !code || code.length > 512) return back('/?signin=failed', [forget]);
    if (!toGithub(addressOf(req))) return reply.code(429).send({ error: 'Too many sign-in tries. Wait ten minutes.' });
    let who: Person;
    try {
      who = await googleUser(code, verifier, nonce, callbackOf(req, 'google'));
    } catch (err) {
      app.log.warn(`google sign-in: ${(err as Error).message}`);
      return back('/?signin=failed', [forget]);
    }
    return arrive(req, back, forget, who);
  });
}
