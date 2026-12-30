// How long a card that is on no list takes to show its price and history, and to be added with both.
//   node scripts/price-speed.mjs <site address> [cookie]
// It adds cards and takes them off again: use a review copy seeded with scripts/social-seed.mjs.
const [site, cookie = 'tok-moses'] = process.argv.slice(2);
const api = async (path, method = 'GET', body) => {
  const at = performance.now();
  const r = await fetch(site + '/api' + path, { method, headers: { cookie: `wl_session=${cookie}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const json = await r.json().catch(() => null);
  return { ms: Math.round(performance.now() - at), status: r.status, json };
};
const mine = new Set((await api('/cards')).json.map((c) => c.id));
let bad = 0;
// Trainer galleries and Diamond & Pearl have cards the card database gives no price for; the rest do.
for (const id of ['swsh11tg-TG17', 'swsh11tg-TG05', 'swsh12tg-TG10', 'swsh9tg-TG03', 'dp1-1', 'dp1-120', 'base1-4', 'neo1-9', 'xy1-1', 'sv01-200', 'me01-100']) {
  if (mine.has(id)) continue;
  const look = await api(`/look/${id}`);
  if (look.status !== 200) { console.log(id, look.status); continue; }
  const c = look.json;
  const ask = c.productId != null && c.history.length < 2 ? await api(`/look/${id}/history?product=${c.productId}&variant=${encodeURIComponent(c.variant)}&now=${c.trend.now ?? ''}`) : null;
  const add = await api('/cards', 'POST', { id, list: 'wish' });
  await api(`/cards/${id}`, 'DELETE');
  const ok = c.trend.now != null && c.history.length > 30 && add.json.trend.now != null;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${id.padEnd(14)} ${c.name.padEnd(22)} opens in ${String(look.ms + (ask?.ms ?? 0)).padStart(5)} ms: $${c.trend.now ?? '-'}, ${c.history.length} days; added in ${add.ms} ms with $${add.json.trend.now ?? '-'}`);
}
process.exit(bad ? 1 : 0);
