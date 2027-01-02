import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { readTrend } from '../shared/trend.ts';
import type { BinderPage, CardDetail, FriendState, ListName, Person, PersonBinder, PricePoint, Profile, SearchHit, SharedPiles, Status, TallyCard, WishCard } from '../shared/types.ts';
import { collectionOf, decide, githubOn, googleOn, hideCollection, isAdmin, lockTheDoor, passwordSet, peopleIn, plainText, removePerson, setApproval, signupState, userById } from './auth.ts';
import { backUp, exportLists } from './backup.ts';
import { DATA_DIR, allCards, allOwners, artistOf, db, history, HOME, nicknamesOf, oneCard, ownerById, ownerBySlug, pricedGroups, removeCard, saveArtist, savePrice, type CardRow, type OwnerRow } from './db.ts';
import { backfillCard, historyIsQuick, historyOf, latestPrice, refreshIndex, progress, syncHistory } from './history.ts';
import { addressOf, allowance, PROXY } from './limits.ts';
import { knownPackSet, openPacks, packPrice, packSets } from './packs.ts';
import { scan, scannerReady } from './scan.ts';
import { shopPicture } from './sources.ts';
import { builtIn } from './sources.ts';
import { allSeries, artistName, artistsCalled, fetchCard, pokemonCalled, search, setCards, variantKey, type Hit } from './sources.ts';

// Behind a tunnel or proxy, TRUST_PROXY (1, or `cloudflare`) lets the server see the visitor's real
// address and that the page is on HTTPS. Exactly one proxy is believed: the visitor's address is the
// one that proxy wrote, not whatever the visitor put in X-Forwarded-For themselves (see limits.ts).
export const app = Fastify({ logger: { level: 'warn' }, trustProxy: PROXY ? (_address: string, hop: number) => hop === 0 : false, bodyLimit: 16_384 });
lockTheDoor(app);

// What goes wrong inside stays inside: the log gets the details, the visitor a plain sentence.
// Refusals the server makes on purpose (a body too big, not JSON, the wrong kind) keep their own words.
app.setErrorHandler((err: { statusCode?: number; message: string }, _req, reply) => {
  const status = err.statusCode != null && err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500;
  if (status === 500) app.log.error(err);
  return reply.code(status).send({ error: status === 500 ? 'Something went wrong on the server.' : err.message });
});

/** Why an outside source failed, as far as a visitor needs to know: its status, or nothing more than that it didn't answer. */
const why = (err: unknown) => (/^\d{3} from [\w.-]+$/.test((err as Error).message) ? (err as Error).message : 'no answer');

/**
 * A card or set id as the card database writes them ("sv03.5-123", "swsh12.5-GG69", "ex10-!"): short,
 * no slashes or control characters, and not a dot path, since it becomes part of an address we fetch.
 */
const idLike = (id: unknown): id is string => typeof id === 'string' && /^[^\s/\\\u0000-\u001f\u007f]{1,60}$/.test(id) && !/^\.+$/.test(id) && !id.includes('..');

// Routes that make this server work or ask other sites: each person gets so many a minute. A person
// is their account, or for the shared password their address.
const perMinute = allowance(300, 60_000);
const heavyPerMinute = allowance(60, 60_000);
const ASKS_OUT = new Set(['GET /api/search', 'GET /api/artists', 'GET /api/look/:id', 'GET /api/hits', 'GET /api/worth', 'GET /api/listings', 'POST /api/piles', 'GET /api/sets', 'GET /api/sets/:id/cards', 'GET /api/picture/:id', 'POST /api/cards', 'PATCH /api/cards/:id', 'GET /api/packs/sets', 'GET /api/packs/price/:id', 'GET /api/export', 'GET /api/people', 'GET /api/people/:slug', 'GET /api/people/:slug/binder', 'PATCH /api/collection', 'DELETE /api/friends/:slug']);
const HEAVY = new Set(['GET /api/look/:id/history', 'POST /api/packs/open', 'POST /api/scan', 'POST /api/refresh', 'PUT /api/pages']);
app.addHook('onRequest', async (req, reply) => {
  const route = `${req.method} ${req.routeOptions.url ?? ''}`;
  const heavy = HEAVY.has(route);
  if (!heavy && !ASKS_OUT.has(route)) return;
  const who = req.userId != null ? `user ${req.userId}` : addressOf(req);
  if (!(heavy ? heavyPerMinute : perMinute)(who)) return reply.code(429).send({ error: 'That is a lot at once. Wait a minute and try again.' });
});
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
let lastRefresh: string | null = null;

/**
 * A card's page on TCGplayer, showing Near Mint copies in English only: it lists the cheapest first
 * whatever their condition, and the owner only buys Near Mint (1 Jan 2027). A card with no product
 * number gets a search instead, left open, since the filter there would hide a card with none for sale.
 */
function tcgplayerUrl(c: CardRow) {
  return c.product_id != null ? `https://www.tcgplayer.com/product/${c.product_id}?Language=English&Condition=Near+Mint` : `https://www.tcgplayer.com/search/all/product?q=${encodeURIComponent(`${c.name} ${c.number}`)}`;
}

function view(c: CardRow): CardDetail {
  const points = history(c.id, c.variant);
  const since = daysAgo(92);
  return {
    id: c.id,
    name: c.name,
    setId: c.set_id,
    setName: c.set_name,
    number: c.number,
    rarity: c.rarity,
    artist: artistOf(c.id),
    image: c.image,
    variant: c.variant,
    variants: JSON.parse(c.variants) as string[],
    productId: c.product_id,
    tcgplayerUrl: tcgplayerUrl(c),
    note: c.note,
    target: c.target,
    want: c.want,
    list: c.list,
    qty: c.qty,
    gotBy: c.got_by ?? null,
    addedAt: c.added_at,
    priceUpdated: points[points.length - 1]?.d ?? null,
    trend: readTrend(points),
    spark: points.filter((p) => p.d >= since),
    history: points,
    saved: true,
  };
}
const brief = (c: CardRow): WishCard => {
  const { history: _h, saved: _s, ...rest } = view(c);
  return rest;
};

/** Says which list, if any, each found card is already on. */
function marked(owner: number, hits: Hit[]): SearchHit[] {
  const on = new Map(allCards(owner).map((c) => [c.id, c.list]));
  return hits.map((h) => ({ ...h, list: on.get(h.id) ?? null }));
}

/**
 * Reads a card's live price and, if the source now knows its printings or product id, those too.
 * `rows` are every collection's copy of one card in one printing: the price is read once and kept
 * once, and each copy gets the rest.
 */
async function refreshCard(rows: CardRow[]) {
  const first = rows[0];
  if (!first) return;
  const src = await fetchCard(first.id);
  saveArtist(src.id, src.artist);
  const v = src.variants.find((x) => variantKey(x.variant) === variantKey(first.variant)) ?? src.variants[0];
  const put = db.prepare("UPDATE cards SET variants = ?, product_id = COALESCE(?, product_id), price_updated = ?, image = CASE WHEN image = '' THEN ? ELSE image END WHERE owner = ? AND id = ?");
  // A card added before its listing was known was filed as "Normal" for want of anything better; once the
  // listing is found and names another printing, the card takes that name (it has no saved prices to lose).
  let variant = first.variant;
  if (v && variantKey(v.variant) !== variantKey(first.variant) && rows.every((r) => r.product_id == null)) {
    variant = v.variant;
    const rename = db.prepare('UPDATE cards SET variant = ? WHERE owner = ? AND id = ? AND product_id IS NULL');
    for (const row of rows) rename.run(variant, row.owner, row.id);
  }
  for (const row of rows) put.run(JSON.stringify(src.variants.map((x) => x.variant)), v?.productId ?? null, v?.market != null ? new Date().toISOString() : row.price_updated, src.image, row.owner, row.id);
  if (v?.market != null) savePrice(first.id, variant, today(), v.market, v.low, true);
  // A card that has only just got its TCGplayer id can now be filled in from the kept price files.
  if (v?.productId != null && rows.some((r) => r.product_id == null)) await backfillCard({ id: first.id, variant, product_id: v.productId });
}

let refreshing: Promise<void> | null = null;
/** Every card on anybody's list, each card and printing once. Asked for again while it runs, it is the same round. */
function refreshAll() {
  refreshing ??= (async () => {
    for (const rows of pricedGroups()) {
      try {
        await refreshCard(rows);
      } catch (err) {
        app.log.warn(`refresh ${rows[0]!.id}: ${(err as Error).message}`);
      }
    }
    lastRefresh = new Date().toISOString();
    void syncHistory((m) => app.log.warn(m));
  })().finally(() => (refreshing = null));
  return refreshing;
}

// Every route below reads and writes the signed-in collection only (`req.owner`, set in auth.ts).
app.get('/api/cards', (req) => allCards(req.owner).map(brief));

app.get<{ Params: { id: string } }>('/api/cards/:id', (req, reply) => {
  const row = oneCard(req.owner, req.params.id);
  return row ? view(row) : reply.code(404).send({ error: 'Not on the list' });
});

/**
 * A close look at any card. One that's on a list comes back as usual; any other is read from the card
 * database with today's price, as it would be if added, but nothing is saved. Its price history
 * comes with it once the price index is made; before that it takes many seconds to gather, so the
 * page asks for it separately (`/history`).
 */
app.get<{ Params: { id: string } }>('/api/look/:id', async (req, reply) => {
  if (!idLike(req.params.id)) return reply.code(400).send({ error: "That isn't a card." });
  const row = oneCard(req.owner, req.params.id);
  if (row) return view(row);
  try {
    const src = await fetchCard(req.params.id);
    const v = src.variants[0];
    // The history comes along when it is a quick read; otherwise the page asks for it separately.
    const now: PricePoint[] = v?.productId != null && historyIsQuick() ? (await historyOf(v.productId, v.variant)).map((p) => (p.low == null ? { d: p.d, p: p.p } : { d: p.d, p: p.p, low: p.low })) : [];
    const live = v?.market != null ? [{ d: today(), p: v.market, ...(v.low != null ? { low: v.low } : {}) }] : [];
    if (live[0]) {
      if (now.at(-1)?.d === live[0].d) now.pop();
      now.push(live[0]);
    }
    const fake = { product_id: v?.productId ?? null, name: src.name, number: src.number } as CardRow;
    const card: CardDetail = {
      id: src.id,
      name: src.name,
      setId: src.setId,
      setName: src.setName,
      number: src.number,
      rarity: src.rarity,
      artist: src.artist,
      image: src.image,
      variant: v?.variant ?? 'Normal',
      variants: src.variants.map((x) => x.variant),
      productId: v?.productId ?? null,
      tcgplayerUrl: tcgplayerUrl(fake),
      note: '',
      target: null,
      want: 1,
      list: 'wish',
      qty: 1,
      gotBy: null,
      addedAt: '',
      priceUpdated: now.at(-1)?.d ?? null,
      trend: readTrend(now),
      spark: now.filter((p) => p.d >= daysAgo(92)),
      history: now,
      saved: false,
    };
    return card;
  } catch (err) {
    return reply.code(502).send({ error: `Couldn't read that card (${why(err)}).` });
  }
});

app.get<{ Params: { id: string }; Querystring: { product?: string; variant?: string; now?: string } }>('/api/look/:id/history', async (req, reply) => {
  const product = Number(req.query.product);
  const variant = typeof req.query.variant === 'string' ? req.query.variant.slice(0, 60) : 'Normal';
  if (!Number.isSafeInteger(product) || product <= 0) return { history: [], trend: readTrend([]) };
  let kept;
  try {
    kept = await historyOf(product, variant);
  } catch {
    return reply.code(503).send({ error: 'Busy reading other price histories. Try again in a moment.' });
  }
  const points = kept.map((p) => (p.low == null ? { d: p.d, p: p.p } : { d: p.d, p: p.p, low: p.low }));
  // Today's live price, when the page has one, goes on the end.
  const live = Number(req.query.now);
  if (Number.isFinite(live) && live > 0 && points[points.length - 1]?.d !== today()) points.push({ d: today(), p: live });
  return { history: points, trend: readTrend(points) };
});

// `set` and `artist` keep the search inside one expansion or one artist's cards (both may be given).
app.get<{ Querystring: { q?: string; fancy?: string; set?: string; artist?: string } }>('/api/search', async (req, reply) => {
  const set = idLike(req.query.set) ? req.query.set : undefined;
  const artist = typeof req.query.artist === 'string' ? artistName(req.query.artist) || undefined : undefined;
  try {
    return marked(req.owner, await search(String(req.query.q ?? '').slice(0, 80), req.query.fancy === '1', nicknamesOf(HOME), { set, artist }));
  } catch (err) {
    return reply.code(502).send({ error: `Card search isn't answering (${why(err)}).` });
  }
});

// Artists whose name matches what is being typed, offered above the found cards.
app.get<{ Querystring: { q?: string } }>('/api/artists', async (req) => {
  try {
    return await artistsCalled(String(req.query.q ?? '').slice(0, 60));
  } catch {
    return [];
  }
});

// Nicknames for Pokémon, used by everyone's searches. There is one list and the site's owners keep
// it (owner, 22 Dec: "we should be the source of truth"): the ones that come with the site plus the
// ones added from collection 1. Everyone can read it; other people suggest additions on GitHub.
const nicknameRows = () => {
  const added = nicknamesOf(HOME);
  return [...[...added].map(([nick, name]) => ({ nick, name, added: true })), ...[...builtIn].filter(([nick]) => !added.has(nick)).map(([nick, name]) => ({ nick, name, added: false }))].sort((a, b) => a.name.localeCompare(b.name) || a.nick.localeCompare(b.nick));
};
const keepsNicknames = (req: { owner: number }) => req.owner === HOME;

app.get('/api/nicknames', () => nicknameRows());

app.post<{ Body: { nick?: string; pokemon?: string } }>('/api/nicknames', (req, reply) => {
  if (!keepsNicknames(req)) return reply.code(403).send({ error: 'Only the site owners add nicknames. Suggest one on GitHub.' });
  const nick = (req.body?.nick ?? '').trim().toLowerCase().slice(0, 40);
  const name = pokemonCalled(req.body?.pokemon ?? '');
  if (nick.length < 1) return reply.code(400).send({ error: 'Type the nickname.' });
  if (!name) return reply.code(400).send({ error: "That isn't a Pokémon's English or official Chinese name." });
  if (nicknamesOf(HOME).size >= 300) return reply.code(400).send({ error: 'That is a lot of nicknames. Remove one first.' });
  db.prepare('INSERT INTO nicknames (owner, nick, name) VALUES (?, ?, ?) ON CONFLICT (owner, nick) DO UPDATE SET name = excluded.name').run(HOME, nick, name);
  return nicknameRows();
});

app.delete<{ Querystring: { nick?: string } }>('/api/nicknames', (req, reply) => {
  if (!keepsNicknames(req)) return reply.code(403).send({ error: 'Only the site owners remove nicknames.' });
  db.prepare('DELETE FROM nicknames WHERE owner = ? AND nick = ?').run(HOME, (req.query.nick ?? '').toLowerCase());
  return nicknameRows();
});

// A card whose scan won't load: send TCGplayer's photo of it, and remember that for a card on a list.
app.get<{ Params: { id: string } }>('/api/picture/:id', async (req, reply) => {
  try {
    if (!idLike(req.params.id)) return reply.code(404).send({ error: 'No picture' });
    const row = oneCard(req.owner, req.params.id);
    const productId = row?.product_id ?? (await fetchCard(req.params.id)).variants[0]?.productId ?? null;
    if (productId == null) return reply.code(404).send({ error: 'No picture' });
    const url = shopPicture(productId);
    if (row && row.image !== url) db.prepare('UPDATE cards SET image = ? WHERE owner = ? AND id = ?').run(url, row.owner, row.id);
    return reply.redirect(url);
  } catch {
    return reply.code(404).send({ error: 'No picture' });
  }
});

// Cards named by the live scanner (it only knows ids and names): the same shape search gives, with pictures.
app.get<{ Querystring: { ids?: string } }>('/api/hits', async (req) => {
  const ids = String(req.query.ids ?? '').split(',').filter((id) => /^[\w.-]{3,40}$/.test(id) && idLike(id)).slice(0, 8);
  const found = await Promise.all(
    ids.map((id) =>
      fetchCard(id)
        .then((c): Hit => ({ id: c.id, name: c.name, number: c.number, setName: c.setName, image: c.image || null }))
        .catch(() => null),
    ),
  );
  return marked(req.owner, found.filter((h): h is Hit => !!h));
});

// Today's price for a handful of cards, for adding them up at a table (the price check). A card on
// one of the asker's lists answers from what is kept; any other is asked of the card database.
app.get<{ Querystring: { ids?: string } }>('/api/worth', async (req) => {
  const ids = [...new Set(String(req.query.ids ?? '').split(','))].filter((id) => /^[\w.-]{3,40}$/.test(id) && idLike(id)).slice(0, 30);
  const prices = await Promise.all(
    ids.map(async (id): Promise<[string, number | null]> => {
      const row = oneCard(req.owner, id);
      if (row) return [id, view(row).trend.now ?? null];
      try {
        const v = (await fetchCard(id)).variants[0];
        // No price from the card database (Trainer Gallery and some new sets): the newest kept day has it.
        return [id, v?.market ?? (v?.productId != null ? await latestPrice(v.productId, v.variant) : null)];
      } catch {
        return [id, null];
      }
    }),
  );
  return Object.fromEntries(prices);
});

// The TCGplayer listing of each card on the price check, for filling a cart there with exactly those cards.
app.get<{ Querystring: { ids?: string } }>('/api/listings', async (req) => {
  const ids = [...new Set(String(req.query.ids ?? '').split(','))].filter((id) => /^[\w.-]{3,40}$/.test(id) && idLike(id)).slice(0, 30);
  const listed = await Promise.all(
    ids.map(async (id): Promise<[string, number | null]> => {
      const kept = oneCard(req.owner, id)?.product_id;
      if (kept != null) return [id, kept];
      try {
        return [id, (await fetchCard(id)).variants[0]?.productId ?? null];
      } catch {
        return [id, null];
      }
    }),
  );
  return Object.fromEntries(listed);
});

// The live scanner's index of every card (built by ../card-scanner, kept in data/card-index, never in git).
const cardIndex = join(DATA_DIR, 'card-index');
mkdirSync(cardIndex, { recursive: true });
app.get('/api/scanner', () => ({ ready: existsSync(join(cardIndex, 'manifest.json')) }));
// The big pack files carry a checksum in their names, so a browser may keep them for good; the small files that point at them are asked for afresh.
await app.register(fastifyStatic, {
  root: cardIndex,
  prefix: '/api/card-index/',
  decorateReply: false,
  cacheControl: false,
  setHeaders: (res, path) => void res.header('cache-control', path.endsWith('.pack') ? 'private, max-age=31536000, immutable' : 'private, no-cache'),
});

app.get('/api/sets', async (_req, reply) => {
  try {
    return (await allSeries()).series;
  } catch (err) {
    return reply.code(502).send({ error: `The card database isn't answering (${why(err)}).` });
  }
});

app.get<{ Params: { id: string }; Querystring: { fancy?: string } }>('/api/sets/:id/cards', async (req, reply) => {
  if (!idLike(req.params.id)) return reply.code(400).send({ error: "That isn't a set." });
  try {
    return marked(req.owner, await setCards(req.params.id, req.query.fancy === '1'));
  } catch (err) {
    return reply.code(502).send({ error: `Couldn't read that set (${why(err)}).` });
  }
});

let scanning = Promise.resolve();
// The careful reader runs on the owner's ChatGPT plan, so it gets a share: 40 photos an hour and 200 a day.
const careful: number[] = [];
function carefulAllowed() {
  const now = Date.now();
  while (careful.length && careful[0]! < now - 86_400_000) careful.shift();
  if (careful.length >= 200 || careful.filter((t) => t > now - 3_600_000).length >= 40) return false;
  careful.push(now);
  return true;
}
// A photo for the scanner arrives as the picture itself. Only this one route takes pictures: anywhere
// else (the sign-in above all, which anyone can reach) a 12 MB body is refused unread.
await app.register(async (photos) => {
photos.addContentTypeParser(['image/jpeg', 'image/png', 'image/webp', 'image/heic'], { parseAs: 'buffer', bodyLimit: 12 << 20 }, (_req, body, done) => done(null, body));
photos.post<{ Querystring: { deep?: string; page?: string } }>('/api/scan', { bodyLimit: 12 << 20 }, async (req, reply) => {
  if (!scannerReady()) return reply.code(501).send({ error: "The scanner isn't set up on the server yet (npm run build:ocr)." });
  if (!Buffer.isBuffer(req.body) || req.body.length < 1000) return reply.code(400).send({ error: 'Send a photo.' });
  // The careful reader spends the site owner's own ChatGPT plan: it is for collection 1 only.
  if ((req.query.deep === '1' || req.query.page === '1') && req.owner !== HOME) return reply.code(403).send({ error: "The careful reader isn't part of your account. Try the photo again closer, or search by name." });
  if ((req.query.deep === '1' || req.query.page === '1') && !carefulAllowed()) return reply.code(429).send({ error: 'The careful reader has read a lot of photos lately. Try again in a while, or search by name.' });
  // One photo at a time, so a burst of scans can't swamp the Mac.
  // A binder page gets both readers: the Mac's quick one and the slower one, and whatever either is sure of counts.
  const both = async (photo: Buffer) => {
    const [quick, deep] = await Promise.all([scan(photo, false).catch(() => null), scan(photo, true).catch(() => null)]);
    if (!quick && !deep) throw new Error('neither reader could read the photo');
    const found = [...(deep?.found ?? [])];
    for (const c of quick?.found ?? []) if (!found.some((f) => f.id === c.id)) found.push(c);
    const maybe = [...(deep?.maybe ?? []), ...(quick?.maybe ?? [])].filter((c, i, all) => !found.some((f) => f.id === c.id) && all.findIndex((x) => x.id === c.id) === i);
    return { found, maybe, read: deep?.read ?? quick?.read ?? [] };
  };
  const turn = scanning.then(() => (req.query.page === '1' ? both(req.body as Buffer) : scan(req.body as Buffer, req.query.deep === '1')));
  scanning = turn.then(
    () => {},
    () => {},
  );
  try {
    const r = await turn;
    return { found: marked(req.owner, r.found), maybe: marked(req.owner, r.maybe), read: r.read };
  } catch (err) {
    app.log.warn(`scan: ${(err as Error).message}`);
    return reply.code(502).send({ error: req.query.deep === '1' || req.query.page === '1' ? "The slower reader didn't answer. Try again, or search by name." : "Couldn't read that photo." });
  }
});
});

app.post<{ Body: { id?: string; list?: ListName } }>('/api/cards', async (req, reply) => {
  const id = req.body?.id;
  if (!idLike(id)) return reply.code(400).send({ error: 'Which card?' });
  const owner = req.owner;
  if (oneCard(owner, id)) return brief(oneCard(owner, id)!);
  if (allCards(owner).length >= 5000) return reply.code(400).send({ error: 'That is as many cards as a collection holds.' });
  let src;
  try {
    src = await fetchCard(id);
  } catch (err) {
    return reply.code(502).send({ error: `Couldn't read that card (${why(err)}).` });
  }
  const v = src.variants[0];
  // Someone may have added it in the moments the card was being read.
  if (oneCard(owner, src.id)) return brief(oneCard(owner, src.id)!);
  db.prepare('INSERT INTO cards (owner, list, id, name, set_id, set_name, number, rarity, image, variant, variants, product_id, added_at, price_updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    owner,
    req.body?.list === 'binder' ? 'binder' : 'wish',
    src.id,
    src.name,
    src.setId,
    src.setName,
    src.number,
    src.rarity,
    src.image,
    v?.variant ?? 'Normal',
    JSON.stringify(src.variants.map((x) => x.variant)),
    v?.productId ?? null,
    new Date().toISOString(),
    v?.market != null ? new Date().toISOString() : null,
  );
  saveArtist(src.id, src.artist);
  const row = oneCard(owner, src.id)!;
  // With the price index this takes milliseconds, and the card is on the list with its price at once.
  await backfillCard(row).catch((err: Error) => app.log.warn(`history ${row.id}: ${err.message}`));
  if (v?.market != null) savePrice(row.id, row.variant, today(), v.market, v.low, true);
  return brief(row);
});

app.patch<{ Params: { id: string }; Body: { note?: string; target?: number | null; want?: number; list?: ListName; qty?: number; gotBy?: 'pulled' | 'bought' | null; variant?: string } }>('/api/cards/:id', async (req, reply) => {
  const row = oneCard(req.owner, req.params.id);
  if (!row) return reply.code(404).send({ error: 'Not on the list' });
  const b = req.body ?? {};
  const set = (column: string, value: string | number | null) => db.prepare(`UPDATE cards SET ${column} = ? WHERE owner = ? AND id = ?`).run(value, row.owner, row.id);
  if (typeof b.note === 'string') set('note', b.note.slice(0, 500));
  if (b.target === null || (typeof b.target === 'number' && b.target > 0)) set('target', b.target);
  if (typeof b.want === 'number') set('want', Math.max(1, Math.min(3, Math.round(b.want))));
  if ((b.list === 'wish' || b.list === 'binder') && b.list !== row.list) {
    // Moved to the other list: it is newly added there, so "Recently added" puts it first (owner, 29 Dec 2026).
    db.prepare('UPDATE cards SET list = ?, added_at = ? WHERE owner = ? AND id = ?').run(b.list, new Date().toISOString(), row.owner, row.id);
  }
  if (b.gotBy === 'pulled' || b.gotBy === 'bought' || b.gotBy === null) set('got_by', b.gotBy);
  if (typeof b.qty === 'number') set('qty', Math.max(1, Math.min(999, Math.round(b.qty))));
  if (typeof b.variant === 'string' && variantKey(b.variant) !== variantKey(row.variant) && (JSON.parse(row.variants) as string[]).some((x) => variantKey(x) === variantKey(b.variant!))) {
    // Another printing has its own prices, kept under its own name: read today's and fill in the rest.
    // The first printing's prices stay where they are, for anyone else who has it and for switching back.
    db.prepare('UPDATE cards SET variant = ?, price_updated = NULL WHERE owner = ? AND id = ?').run(b.variant, row.owner, row.id);
    try {
      await refreshCard([oneCard(row.owner, row.id)!]);
    } catch {
      /* the next refresh will pick it up */
    }
    await backfillCard(oneCard(row.owner, row.id)!).catch((err: Error) => app.log.warn(`history ${row.id}: ${err.message}`));
  }
  return view(oneCard(row.owner, row.id)!);
});

app.delete<{ Params: { id: string } }>('/api/cards/:id', (req) => {
  removeCard(req.owner, req.params.id);
  return { ok: true };
});

// Reading every card's price again asks the card database once per card on anybody's list, so
// however often it is asked for, it runs at most once in ten minutes.
let refreshAsked = 0;
app.post('/api/refresh', async () => {
  if (Date.now() - refreshAsked < 600_000) return { ok: true };
  refreshAsked = Date.now();
  await refreshAll();
  return { ok: true };
});

/** How many binder pages a collection may show on its profile. */
const SHOWN_PAGES = 3;

/** The display binder's pages. A card that has left the binder leaves its pocket empty. */
function readPages(owner: number): BinderPage[] {
  const owned = new Set(allCards(owner).filter((c) => c.list === 'binder').map((c) => c.id));
  const rows = db.prepare('SELECT title, size, slots, shown FROM pages WHERE owner = ? ORDER BY pos').all(owner) as unknown as { title: string; size: number; slots: string; shown: number }[];
  return rows.map((r) => ({ title: r.title, size: r.size as BinderPage['size'], slots: (JSON.parse(r.slots) as (string | null)[]).map((id) => (id && owned.has(id) ? id : null)), shown: r.shown === 1 }));
}

app.get('/api/pages', (req) => readPages(req.owner));

// The whole arrangement is saved at once: it is small, and the two of them rarely edit at the same moment.
app.put<{ Body: { pages?: BinderPage[] } }>('/api/pages', (req, reply) => {
  const pages = req.body?.pages;
  if (!Array.isArray(pages) || pages.length > 80) return reply.code(400).send({ error: 'Too many pages.' });
  if (pages.some((p) => !p || typeof p !== 'object' || (p.slots !== undefined && !Array.isArray(p.slots)))) return reply.code(400).send({ error: "Those aren't binder pages." });
  const owned = new Set(allCards(req.owner).filter((c) => c.list === 'binder').map((c) => c.id));
  const placed = new Set<string>();
  // A page from a build that doesn't know about shown pages says nothing of them: those stay as they were, by position.
  const before = pages.some((p) => typeof p.shown === 'boolean') ? null : readPages(req.owner);
  let shown = 0;
  const clean = pages.map((p, at) => {
    const size = [4, 9, 12].includes(p.size) ? p.size : 9;
    const slots = Array.from({ length: size }, (_, i) => {
      const id = p.slots?.[i];
      // A card sits in one pocket only, and only if it's in the binder.
      if (typeof id !== 'string' || !owned.has(id) || placed.has(id)) return null;
      placed.add(id);
      return id;
    });
    // Other members read a shown page's title, so it is plain text. Three pages at most are shown.
    const show = (before ? before[at]?.shown === true : p.shown === true) && shown < SHOWN_PAGES;
    if (show) shown++;
    return { title: plainText(p.title, 60), size, slots, shown: show };
  });
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM pages WHERE owner = ?').run(req.owner);
    const put = db.prepare('INSERT INTO pages (owner, pos, title, size, slots, shown) VALUES (?, ?, ?, ?, ?, ?)');
    clean.forEach((p, i) => put.run(req.owner, i, p.title, p.size, JSON.stringify(p.slots), p.shown ? 1 : 0));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return readPages(req.owner);
});

app.get('/api/packs/sets', async (_req, reply) => {
  try {
    return await packSets();
  } catch (err) {
    return reply.code(502).send({ error: `The card database isn't answering (${why(err)}).` });
  }
});

app.get<{ Params: { id: string } }>('/api/packs/price/:id', (req, reply) => (knownPackSet(req.params.id) ? packPrice(req.params.id) : reply.code(404).send({ error: 'No such set.' })));

app.post<{ Body: { setId?: string; count?: number } }>('/api/packs/open', async (req, reply) => {
  if (!knownPackSet(req.body?.setId)) return reply.code(400).send({ error: 'No pull rates are known for that set.' });
  try {
    const count = Math.max(1, Math.min(36, Math.round(Number(req.body?.count) || 1)));
    const on = new Map(allCards(req.owner).map((c) => [c.id, c.list]));
    return { packs: (await openPacks(req.body.setId, count)).map((pack) => pack.map((c) => ({ ...c, list: on.get(c.id) ?? null }))) };
  } catch (err) {
    return reply.code(502).send({ error: `Couldn't open that pack (${why(err)}).` });
  }
});

// A copy of the collection's lists to keep somewhere else, from the button in Settings.
app.get('/api/export', (req, reply) => {
  void reply.header('content-disposition', `attachment; filename="card-lists-${today()}.json"`);
  return exportLists(req.owner);
});

/* ── Profiles, friends and invitations (docs/SOCIAL-DESIGN.md) ──────────────────────────────── */

const avatarsOf = (owner: number) => (db.prepare('SELECT avatar FROM users WHERE owner_id = ? ORDER BY id').all(owner) as unknown as { avatar: string | null }[]).flatMap((u) => (u.avatar ? [u.avatar] : []));

/**
 * A card as another member may see it: the card and its public price, never the note, the target
 * price, how much it is wanted or when it was added. The quantity only goes out with the whole binder.
 */
const shownCard = (c: CardRow, whole: boolean): WishCard => ({ ...brief(c), note: '', target: null, want: 1, addedAt: '', qty: whole ? c.qty : 1 });
const binderRows = (owner: number) => allCards(owner).filter((c) => c.list === 'binder');
const priceNow = db.prepare('SELECT p FROM prices WHERE card_id = ? AND variant = ? ORDER BY d DESC LIMIT 1');
const worthOf = (rows: CardRow[]) => rows.reduce((sum, c) => sum + ((priceNow.get(c.id, variantKey(c.variant)) as { p: number } | undefined)?.p ?? 0) * c.qty, 0);

/** How two collections stand with each other. */
function friendship(me: number, them: number): FriendState {
  const row = db.prepare('SELECT a, accepted FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').get(me, them, them, me) as { a: number; accepted: number } | undefined;
  return !row ? 'none' : row.accepted === 1 ? 'friends' : row.a === me ? 'asked' : 'asking';
}
/**
 * Whether `viewer` may open `o`'s whole binder: it is their own, or the profile is on and the
 * binder is open to everyone, or to friends and the two are friends. Being a friend counts only
 * while the viewer's own profile is on too: friends can see each other.
 */
function mayOpenBinder(viewer: number, o: OwnerRow) {
  if (o.id === viewer) return true;
  if (o.profile !== 1) return false;
  if (o.binder_for === 'everyone') return true;
  return o.binder_for === 'friends' && ownerById(viewer)?.profile === 1 && friendship(viewer, o.id) === 'friends';
}
/** The pages a collection shows on its profile, in page order. */
const shownPages = (owner: number) => readPages(owner).filter((p) => p.shown).slice(0, SHOWN_PAGES).map(({ shown: _s, ...page }) => page);

/** A profile's figures and the rest that both the list and the profile page give. */
function inBrief(viewer: number, o: OwnerRow) {
  const rows = binderRows(o.id);
  return {
    name: o.name,
    slug: o.slug,
    avatars: avatarsOf(o.id),
    cards: rows.reduce((n, c) => n + c.qty, 0),
    sets: new Set(rows.map((c) => c.set_id)).size,
    value: o.show_value === 1 ? worthOf(rows) : null,
    friend: o.id === viewer ? ('none' as const) : friendship(viewer, o.id),
    binder: mayOpenBinder(viewer, o),
    rows,
  };
}

// The collection's own name and what it shows other members. Anyone in the collection may change them.
app.patch<{ Body: { name?: string; profile?: boolean; binderFor?: string; showValue?: boolean; favourite?: string | null; shared?: boolean } }>('/api/collection', (req, reply) => {
  const b = req.body ?? {};
  const set = (column: 'name' | 'profile' | 'binder_for' | 'show_value' | 'favourite', value: string | number | null) => db.prepare(`UPDATE owners SET ${column} = ? WHERE id = ?`).run(value, req.owner);
  if (b.name !== undefined) {
    // Other people see this name, so nothing invisible in it: no control characters, and none of the
    // marks that hide text or turn its direction around.
    const name = plainText(b.name, 60);
    if (name.length < 2 || name.length > 40) return reply.code(400).send({ error: 'Give it a name of 2 to 40 characters.' });
    set('name', name);
  }
  if (b.binderFor !== undefined) {
    if (b.binderFor !== 'nobody' && b.binderFor !== 'friends' && b.binderFor !== 'everyone') return reply.code(400).send({ error: 'Nobody, friends or everyone.' });
    set('binder_for', b.binderFor);
  }
  if (b.favourite !== undefined) {
    if (b.favourite !== null && (!idLike(b.favourite) || oneCard(req.owner, b.favourite)?.list !== 'binder')) return reply.code(400).send({ error: 'Pick a card from your binder.' });
    set('favourite', b.favourite);
  }
  if (typeof b.showValue === 'boolean') set('show_value', b.showValue ? 1 : 0);
  if (typeof b.profile === 'boolean') set('profile', b.profile ? 1 : 0);
  // A build from before profiles has one switch: on shows the whole binder and its worth to everyone, off shows nothing.
  if (typeof b.shared === 'boolean' && b.profile === undefined && b.binderFor === undefined && b.showValue === undefined) {
    set('profile', b.shared ? 1 : 0);
    if (b.shared) (set('binder_for', 'everyone'), set('show_value', 1));
  }
  const o = ownerById(req.owner)!;
  if (o.profile !== 1) hideCollection(o.id);
  db.prepare('UPDATE owners SET shared = ? WHERE id = ?').run(o.profile === 1 && o.binder_for === 'everyone' ? 1 : 0, o.id);
  return collectionOf(o);
});

/** A collection's address as this site makes them. Anything else is nobody. */
const slugLike = (slug: unknown): slug is string => typeof slug === 'string' && /^[a-z0-9-]{1,60}$/.test(slug);
const NOBODY = { error: "There's no profile there." };

// Everyone who shows a profile. Only for the signed in (the hook in auth.ts sees to that). Requests
// to answer come first, then friends, then the rest by name.
app.get('/api/people', (req): Person[] => {
  const order: Record<FriendState, number> = { asking: 0, friends: 1, asked: 2, none: 3 };
  return allOwners()
    .filter((o) => o.profile === 1 && o.id !== req.owner)
    .map((o) => {
      const { rows, ...p } = inBrief(req.owner, o);
      const by = new Map(rows.map((c) => [c.id, c]));
      const fav = o.favourite ? by.get(o.favourite) : undefined;
      // A few cards to show beside the name: from the pages they chose; from the binder itself only for those who may open it.
      const onPages = shownPages(o.id).flatMap((page) => page.slots).flatMap((id) => (id && by.get(id)?.image ? [by.get(id)!] : []));
      const each = new Map(p.binder && !onPages.length ? rows.map((c) => [c.id, worthOf([c]) / c.qty]) : []);
      const dearest = [...rows].filter((c) => c.image && each.has(c.id)).sort((x, y) => each.get(y.id)! - each.get(x.id)!);
      const preview = (onPages.length ? onPages : dearest).filter((c) => c.id !== fav?.id).slice(0, 4).map((c) => ({ id: c.id, image: c.image }));
      return { ...p, favourite: fav ? { id: fav.id, image: fav.image, name: fav.name } : null, preview };
    })
    .sort((x, y) => order[x.friend] - order[y.friend] || x.name.localeCompare(y.name));
});

// One profile: what its collection chose to show. Your own answers too, as others get it, so you can check it.
app.get<{ Params: { slug: string } }>('/api/people/:slug', (req, reply): Profile | ReturnType<typeof reply.send> => {
  const o = slugLike(req.params.slug) ? ownerBySlug(req.params.slug) : undefined;
  // A profile that is switched off answers exactly as one that doesn't exist.
  if (!o || (o.profile !== 1 && o.id !== req.owner)) return reply.code(404).send(NOBODY);
  const { rows, ...p } = inBrief(req.owner, o);
  const by = new Map(rows.map((c) => [c.id, c]));
  const pages = shownPages(o.id);
  const fav = o.favourite ? by.get(o.favourite) : undefined;
  const onPages = [...new Set(pages.flatMap((page) => page.slots))].flatMap((id) => (id && by.has(id) ? [shownCard(by.get(id)!, false)] : []));
  return { ...p, you: o.id === req.owner, favourite: fav ? shownCard(fav, false) : null, pages, shown: onPages };
});

// The whole binder, for those its collection opened it to. Anyone else gets the same answer as for nobody at all.
app.get<{ Params: { slug: string } }>('/api/people/:slug/binder', (req, reply): PersonBinder | ReturnType<typeof reply.send> => {
  const o = slugLike(req.params.slug) ? ownerBySlug(req.params.slug) : undefined;
  if (!o || !mayOpenBinder(req.owner, o)) return reply.code(404).send(NOBODY);
  return { name: o.name, slug: o.slug, avatars: avatarsOf(o.id), cards: binderRows(o.id).map((c) => shownCard(c, true)), pages: readPages(o.id).map(({ shown: _s, ...page }) => page), showValue: o.show_value === 1 };
});

// Friends are between collections. Asking needs both profiles on (so each can see who the other is);
// asking someone who has asked you accepts. One collection may only ask so often, and have so many waiting.
const asksFriends = allowance(20, 3600_000);
const MOST_ASKED = 30;
app.post<{ Params: { slug: string } }>('/api/friends/:slug', (req, reply) => {
  const them = slugLike(req.params.slug) ? ownerBySlug(req.params.slug) : undefined;
  if (!them || them.profile !== 1 || them.id === req.owner) return reply.code(404).send(NOBODY);
  if (ownerById(req.owner)?.profile !== 1) return reply.code(403).send({ error: 'Switch your own profile on first, so they can see who is asking.' });
  const now = friendship(req.owner, them.id);
  if (now === 'asking') db.prepare('UPDATE friends SET accepted = 1 WHERE a = ? AND b = ?').run(them.id, req.owner);
  if (now === 'none') {
    if (!asksFriends(`owner ${req.owner}`)) return reply.code(429).send({ error: 'That is a lot of requests. Try again in an hour.' });
    if ((db.prepare('SELECT COUNT(*) AS n FROM friends WHERE a = ? AND accepted = 0').get(req.owner) as { n: number }).n >= MOST_ASKED) return reply.code(400).send({ error: 'You have a lot of requests waiting already.' });
    db.prepare('INSERT OR IGNORE INTO friends (a, b, accepted, asked_at) VALUES (?, ?, 0, ?)').run(req.owner, them.id, new Date().toISOString());
  }
  return { friend: friendship(req.owner, them.id) };
});

// Taking back a request, saying no to one, or ending a friendship: all the same, and the other side is told nothing.
app.delete<{ Params: { slug: string } }>('/api/friends/:slug', (req) => {
  const them = slugLike(req.params.slug) ? ownerBySlug(req.params.slug) : undefined;
  if (them && them.id !== req.owner) db.prepare('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').run(req.owner, them.id, them.id, req.owner);
  return { friend: 'none' as FriendState };
});

/* ── Sharing a price check (owner, 30 Dec 2026: one picks the cards, another one buys them) ───── */

/** How many cards one price check holds; the same as `MOST` in src/Tally.tsx. */
const PILE_MOST = 60;
const PILE_DAYS = 30;
const sharesPiles = allowance(40, 3600_000);
/** Friends as the profiles have it: both said yes, and both profiles are on. */
const areFriends = (a: number, b: number) => ownerById(a)?.profile === 1 && ownerById(b)?.profile === 1 && friendship(a, b) === 'friends';

// The price checks people have shared with you, and who you can share yours with: the people who
// build these lists with you, and your friends. It is between people, so the shared password has neither.
app.get('/api/piles', (req): SharedPiles => {
  if (req.userId == null) return { received: [], to: [] };
  const rows = db.prepare('SELECT id, from_user, cards, sent_at FROM piles WHERE to_user = ? AND sent_at > ? ORDER BY sent_at DESC').all(req.userId, new Date(Date.now() - PILE_DAYS * 86_400_000).toISOString()) as unknown as { id: number; from_user: number; cards: string; sent_at: string }[];
  const received = rows.flatMap((r) => {
    const from = userById(r.from_user);
    // Asked again on reading: nothing arrives from someone who is no longer a friend or on the same lists.
    if (!from || (from.owner_id !== req.owner && !areFriends(from.owner_id, req.owner))) return [];
    // A friend is known by their profile's name, never by the account behind it.
    const same = from.owner_id === req.owner;
    return [{ id: r.id, from: same ? from.login : ownerById(from.owner_id)!.name, avatars: same ? (from.avatar ? [from.avatar] : []) : avatarsOf(from.owner_id), cards: JSON.parse(r.cards) as TallyCard[], sentAt: r.sent_at }];
  });
  const house = peopleIn(req.owner).filter((m) => m.id !== req.userId).map((m) => ({ member: m.id, name: m.login, avatars: m.avatar ? [m.avatar] : [] }));
  const friends = allOwners().filter((o) => o.id !== req.owner && areFriends(o.id, req.owner)).map((o) => ({ friend: o.slug, name: o.name, avatars: avatarsOf(o.id) }));
  return { received, to: [...house, ...friends] };
});

// Sharing one: to one person on the same lists, or to a friend (everyone who builds that friend's
// lists). Only card ids are taken; what the other person reads is looked up here. A newer one from
// the same person takes the place of the last, so nobody can fill somebody's screen.
app.post<{ Body: { member?: number; friend?: string; ids?: unknown } }>('/api/piles', async (req, reply) => {
  const { member, friend, ids } = req.body ?? {};
  const me = req.userId;
  if (me == null) return reply.code(400).send({ error: 'Sign in as yourself to share a price check.' });
  const recipients = () => {
    if (typeof member === 'number') return peopleIn(req.owner).filter((m) => m.id === member && m.id !== me);
    const them = slugLike(friend) ? ownerBySlug(friend) : undefined;
    return them && them.id !== req.owner && areFriends(them.id, req.owner) ? peopleIn(them.id) : [];
  };
  if (recipients().length === 0) return reply.code(404).send({ error: 'You can share with friends and the people on your lists.' });
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > PILE_MOST || !ids.every(idLike)) return reply.code(400).send({ error: 'Which cards?' });
  if (!sharesPiles(`user ${me}`)) return reply.code(429).send({ error: 'That is a lot of sharing. Try again in an hour.' });
  let cards: TallyCard[];
  try {
    cards = await Promise.all(
      [...new Set(ids as string[])].map(async (id) => {
        const c = oneCard(req.owner, id);
        if (c) return { id: c.id, name: c.name, number: c.number, setName: c.set_name, image: c.image || null };
        const s = await fetchCard(id);
        return { id: s.id, name: s.name, number: s.number, setName: s.setName, image: s.image || null };
      }),
    );
  } catch (err) {
    return reply.code(502).send({ error: `Couldn't read that card (${why(err)}).` });
  }
  // Asked again: the cards took a moment to look up, and a friendship can end in it.
  const to = recipients();
  db.prepare('DELETE FROM piles WHERE sent_at < ?').run(new Date(Date.now() - PILE_DAYS * 86_400_000).toISOString());
  for (const m of to) db.prepare('INSERT OR REPLACE INTO piles (from_user, to_user, cards, sent_at) VALUES (?, ?, ?, ?)').run(me, m.id, JSON.stringify(cards), new Date().toISOString());
  return { ok: true, to: to.length };
});

// Taken or turned away: either way it is gone. Only your own; the sender isn't told.
app.delete<{ Params: { id: string } }>('/api/piles/:id', (req) => {
  if (req.userId != null) db.prepare('DELETE FROM piles WHERE id = ? AND to_user = ?').run(Number(req.params.id) || 0, req.userId);
  return { ok: true };
});

/** A GitHub username: letters, digits and single hyphens, up to 39 characters. */
const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/;

function peopleForAdmin(req: { userId: number | null }) {
  const owners = new Map<number, OwnerRow>(allOwners().map((o) => [o.id, o]));
  const counts = new Map((db.prepare('SELECT owner, COUNT(*) AS n FROM cards GROUP BY owner').all() as unknown as { owner: number; n: number }[]).map((r) => [r.owner, r.n]));
  const users = db.prepare("SELECT u.id, u.login, u.avatar, u.owner_id, u.last_seen, COALESCE((SELECT provider FROM identities i WHERE i.user_id = u.id ORDER BY provider LIMIT 1), 'github') AS via FROM users u ORDER BY u.id").all() as unknown as { id: number; login: string; avatar: string | null; owner_id: number; last_seen: string | null; via: string }[];
  // People who signed in, aren't invited, and asked to join; and the ones an admin has blocked. A note is the asker's own words: plain text, shown as text.
  const asked = db.prepare("SELECT id, provider, login, avatar, note, status, asked_at FROM requests WHERE status IN ('pending', 'blocked') ORDER BY asked_at").all() as unknown as { id: number; provider: string; login: string; avatar: string | null; note: string; status: string; asked_at: string }[];
  const invites = db.prepare('SELECT login, owner_id, added_at FROM invites ORDER BY added_at DESC').all() as unknown as { login: string; owner_id: number | null; added_at: string }[];
  return {
    users: users.map((u) => ({ id: u.id, login: u.login, avatar: u.avatar, collection: owners.get(u.owner_id)?.name ?? '', cards: counts.get(u.owner_id) ?? 0, lastSeen: u.last_seen, you: u.id === req.userId, via: u.via })),
    requests: asked.filter((r) => r.status === 'pending').map((r) => ({ id: r.id, name: r.login, avatar: r.avatar, via: r.provider, note: r.note, askedAt: r.asked_at })),
    blocked: asked.filter((r) => r.status === 'blocked').map((r) => ({ id: r.id, name: r.login, via: r.provider })),
    signup: signupState(),
    invites: invites.map((i) => ({ login: i.login, joins: i.owner_id != null ? (owners.get(i.owner_id)?.name ?? null) : null, addedAt: i.added_at })),
  };
}

// Who may sign in: for admins only (see `isAdmin`).
app.register(async (admin) => {
  admin.addHook('preHandler', async (req, reply) => {
    if (!isAdmin(req)) return reply.code(403).send({ error: 'Only an admin can do that.' });
  });

  admin.get('/api/admin/people', (req) => peopleForAdmin(req));

  admin.post<{ Body: { login?: string; join?: boolean } }>('/api/admin/invites', (req, reply) => {
    const login = String(req.body?.login ?? '').trim().replace(/^@/, '').toLowerCase();
    if (!LOGIN.test(login)) return reply.code(400).send({ error: "That doesn't look like a GitHub username." });
    if (db.prepare("SELECT 1 FROM users u JOIN identities i ON i.user_id = u.id AND i.provider = 'github' WHERE lower(u.login) = ?").get(login)) return reply.code(400).send({ error: `${login} can already sign in.` });
    // "Join my collection" shares these very lists with them; otherwise they start their own.
    // Inviting someone again starts their thirty days again.
    db.prepare('INSERT INTO invites (login, owner_id, added_at) VALUES (?, ?, ?) ON CONFLICT (login) DO UPDATE SET owner_id = excluded.owner_id, added_at = excluded.added_at').run(login, req.body?.join === true ? req.owner : null, new Date().toISOString());
    return peopleForAdmin(req);
  });

  admin.delete<{ Params: { login: string } }>('/api/admin/invites/:login', (req) => {
    db.prepare('DELETE FROM invites WHERE login = ?').run(req.params.login.toLowerCase());
    return peopleForAdmin(req);
  });

  // A request to join: approve (they get an account and a collection of their own), decline (they may
  // ask again in a month) or block (they are never asked about again). Removing a block forgets them.
  admin.post<{ Params: { id: string }; Body: { action?: string } }>('/api/admin/requests/:id', (req, reply) => {
    const id = Number(req.params.id);
    const action = req.body?.action;
    if (action !== 'approve' && action !== 'decline' && action !== 'block') return reply.code(400).send({ error: 'Approve, decline or block.' });
    if (!Number.isInteger(id) || !decide(id, action)) return reply.code(404).send({ error: 'That request is no longer waiting.' });
    return peopleForAdmin(req);
  });

  admin.delete<{ Params: { id: string } }>('/api/admin/requests/:id', (req) => {
    const id = Number(req.params.id);
    if (Number.isInteger(id)) db.prepare("DELETE FROM requests WHERE id = ? AND status = 'blocked'").run(id);
    return peopleForAdmin(req);
  });

  // Whether new people wait for approval, or (up to the cap) come straight in.
  admin.post<{ Body: { approval?: boolean } }>('/api/admin/signup', (req, reply) => {
    if (typeof req.body?.approval !== 'boolean') return reply.code(400).send({ error: 'On or off.' });
    if (!setApproval(req.body.approval)) return reply.code(409).send({ error: 'The site is at its limit of accounts, so new people need approval.' });
    return peopleForAdmin(req);
  });

  // Removing a person signs them out everywhere and stops them coming back. Their collection's cards
  // are kept (no longer shared, if nobody else is in it) unless `?lists=delete` asks for those to go too.
  admin.delete<{ Params: { id: string }; Querystring: { lists?: string } }>('/api/admin/users/:id', (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return reply.code(404).send({ error: 'No such person.' });
    if (id === req.userId) return reply.code(400).send({ error: "You can't remove yourself." });
    removePerson(id, req.query.lists === 'delete');
    return peopleForAdmin(req);
  });
});

app.get('/api/status', (): Status => ({ historyDone: progress.done, historyWanted: progress.wanted, working: progress.working, lastRefresh }));

// Under test the routes are called directly (`app.inject`): nothing listens and nothing is fetched or backed up.
if (process.env.VITEST !== 'true') {
  // In production the same server hands out the built web app.
  const dist = join(import.meta.dirname, '..', 'dist');
  const production = process.env.NODE_ENV === 'production';
  if (production && existsSync(dist)) {
    // The built script and styles have their contents in their names, so a phone can keep them for good.
    await app.register(fastifyStatic, { root: dist, setHeaders: (res, path) => void res.header('cache-control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache') });
    app.setNotFoundHandler((req, reply) => (req.url.startsWith('/api') ? reply.code(404).send({ error: 'Not found' }) : reply.sendFile('index.html')));
  }

  // In development the web app's own server has the forwarded port and passes /api here.
  const port = production ? Number(process.env.PORT ?? 15177) : 15277;
  const host = process.env.HOST ?? '127.0.0.1';
  // PUBLIC=1 says a tunnel or proxy brings the internet to this port, so a way to sign in matters even on this machine's own address.
  if ((process.env.PUBLIC === '1' || !['127.0.0.1', 'localhost', '::1'].includes(host)) && !passwordSet() && !githubOn() && !googleOn()) {
    console.error('No password is set and neither GitHub nor Google sign-in is set up, so the site will not be served to the internet. Run `npm run set-password`, or set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, first.');
    process.exit(1);
  }
  await app.listen({ port, host });
  console.log(`wish list server on http://localhost:${port}`);
  // Have the list of sets ready before anyone opens the add screen.
  void allSeries().catch(() => {});
  // First, so price histories are quick from the start even while the round below is running.
  void refreshIndex((m) => app.log.warn(m));
  void refreshAll();
  setInterval(() => void refreshAll(), 3 * 3600_000);
  backUp((m) => app.log.warn(m));
  setInterval(() => backUp((m) => app.log.warn(m)), 3 * 3600_000);
}
