// Made-up accounts for looking at People, profiles and shared lists: a household of two in
// collection 1, a friend, a couple who are strangers, someone asking to be friends, someone hidden
// and a newcomer. Each gets a session whose cookie is `wl_session=tok-<login>` (tok-moses, tok-lin,
// tok-kai, tok-rin, tok-sol, tok-mika, tok-hidden, tok-newcomer).
//
//   node scripts/social-seed.mjs <scratch folder>/wishlist.db
//
// For a scratch copy only (CLAUDE.md, "To review the look again"), after the server has opened it
// once. It refuses the real data folder. Run the review server with GITHUB_CLIENT_ID and
// GITHUB_CLIENT_SECRET set to anything, so that it asks for a session, and ADMIN_GITHUB=moses.
import { resolve } from 'node:path';
if (!process.argv[2] || /card-wishlist\/data\//.test(resolve(process.argv[2]))) throw new Error('Give the path of a scratch copy of wishlist.db, never the real one.');
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
const db = new DatabaseSync(process.argv[2]);
const now = new Date().toISOString();
const face = (letter, colour) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${colour}"/><text x="32" y="43" font-family="Helvetica" font-size="30" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>`);
const binder = db.prepare("SELECT * FROM cards WHERE owner = 1 AND list = 'binder' AND image <> '' ORDER BY id").all();
console.log('binder cards in collection 1:', binder.length, 'pages:', db.prepare('SELECT COUNT(*) AS n FROM pages WHERE owner = 1').get().n);
const cols = Object.keys(binder[0]).filter((k) => k !== 'owner');
const put = db.prepare(`INSERT OR IGNORE INTO cards (owner, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`);
const owner = db.prepare('INSERT INTO owners (id, name, slug, shared, created_at, profile, binder_for, show_value, favourite) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)');
const user = db.prepare('INSERT INTO users (id, github_id, login, avatar, owner_id, admin, created_at, last_seen) VALUES (?, ?, ?, ?, ?, 0, ?, ?)');
const ident = db.prepare("INSERT INTO identities (provider, subject, user_id) VALUES ('github', ?, ?)");
const session = db.prepare('INSERT INTO sessions (id, expires, owner, user_id) VALUES (?, ?, ?, ?)');
const page = db.prepare('INSERT INTO pages (owner, pos, title, size, slots, shown) VALUES (?, ?, ?, ?, ?, ?)');
const person = (id, login, letter, colour, ownerId) => {
  user.run(id, 9000 + id, login, face(letter, colour), ownerId, now, now);
  ident.run(String(9000 + id), id);
  session.run(createHash('sha256').update(`tok-${login}`).digest('hex'), Date.now() + 86_400_000 * 30, ownerId, id);
};
const give = (ownerId, cards) => cards.forEach((c) => put.run(ownerId, ...cols.map((k) => (k === 'note' ? '' : k === 'target' ? null : c[k]))));
const slots = (cards, size) => JSON.stringify(Array.from({ length: size }, (_, i) => cards[i]?.id ?? null));
const pick = (from, n, step) => Array.from({ length: n }, (_, i) => binder[(from + i * step) % binder.length]);

// The household: collection 1, two people. Its own pages, if it has any, are left as they are.
person(1, 'moses', 'M', '#3b6fb5', 1);
// Moses is the site's admin when the review server runs with ADMIN_GITHUB=moses: one person waiting, one invited.
db.prepare('UPDATE users SET admin = 1 WHERE id = 1').run();
db.prepare("INSERT INTO requests (provider, subject, login, avatar, note, status, asked_at) VALUES ('github', '9900', 'tomo', NULL, 'Kai told me about this. I collect Eeveelutions.', 'pending', ?)").run(now);
db.prepare("INSERT INTO invites (login, owner_id, added_at) VALUES ('yuki', NULL, ?)").run(now);
person(2, 'lin', 'L', '#b5533b', 1);
db.prepare("UPDATE owners SET profile = 1, binder_for = 'friends', show_value = 0, favourite = ? WHERE id = 1").run(binder[3].id);
if (db.prepare('SELECT COUNT(*) AS n FROM pages WHERE owner = 1').get().n === 0) {
  page.run(1, 0, 'Favourites', 9, slots(pick(0, 9, 5), 9), 1);
  page.run(1, 1, 'Eeveelutions', 4, slots(pick(2, 4, 9), 4), 1);
  page.run(1, 2, 'Trade pile', 12, slots(pick(1, 10, 3), 12), 0);
} else db.prepare('UPDATE pages SET shown = 1 WHERE owner = 1 AND pos < 2').run();

// A friend: shows two pages and a favourite, whole binder for friends.
const kai = pick(4, 16, 7);
owner.run(2, 'Kai', 'kai', now, 1, 'friends', 0, kai[0].id);
person(3, 'kai', 'K', '#2f8f6b', 2);
give(2, kai);
page.run(2, 0, 'Top shelf', 9, slots(kai.slice(1, 9), 9), 1);
page.run(2, 1, 'Four I love', 4, slots(kai.slice(9, 13), 4), 1);
page.run(2, 2, 'The rest', 9, slots(kai.slice(13), 9), 0);
db.prepare("INSERT INTO friends (a, b, accepted, asked_at) VALUES (2, 1, 1, ?)").run(now);

// A stranger: a couple with one shown page of twelve and their worth shown; binder shut.
const rin = pick(6, 14, 11);
owner.run(3, 'Rin & Sol', 'rin-sol', now, 1, 'nobody', 1, rin[2].id);
person(4, 'rin', 'R', '#7a4fb5', 3);
person(5, 'sol', 'S', '#b58f2f', 3);
give(3, rin);
page.run(3, 0, 'Pulled this year', 12, slots(rin.slice(0, 12), 12), 1);

// Someone asking to be friends: a favourite and nothing else shown yet.
const mika = pick(9, 5, 13);
owner.run(4, 'Mika with a very long binder name', 'mika', now, 1, 'everyone', 0, mika[1].id);
person(6, 'mika', 'K', '#b53b7a', 4);
give(4, mika);
db.prepare("INSERT INTO friends (a, b, accepted, asked_at) VALUES (4, 1, 0, ?)").run(now);

// Someone whose profile is off: must appear nowhere.
owner.run(5, 'Hidden one', 'hidden', now, 0, 'everyone', 1, null);
person(7, 'hidden', 'H', '#555', 5);
give(5, pick(0, 4, 2));

// Someone showing a profile with nothing in it at all.
owner.run(6, 'Newcomer', 'newcomer', now, 1, 'nobody', 0, null);
person(8, 'newcomer', 'N', '#3b9db5', 6);
db.close();
console.log('seeded');
