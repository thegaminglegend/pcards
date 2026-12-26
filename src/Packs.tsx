import { Loader, Placeholders } from './Loading.tsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { setCount, SetLogo } from './SetLogo.tsx';
import { Icon } from './Icon.tsx';
import { HIT_ORDER, isHit, KIND_NAME, type Kind } from '../shared/pulls.ts';
import { otherPicture, pic, type ListName, type PackSet, type PulledCard } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { Detail } from './Detail.tsx';
import { money } from './format.ts';
import { Hits } from './Hits.tsx';
import { t } from './i18n/index.ts';
import { LitePack } from './pack/LitePack.tsx';
import { Pack } from './pack/Pack.tsx';
import { ToTop } from './ToTop.tsx';

/**
 * Pretend booster packs. Pick a set, tear the pack across its top, and its cards turn over one by
 * one, the hits last. The odds are the ones people measured by opening real packs (shared/pulls.ts);
 * the page says whose count it is. Ten packs or a whole booster box can be opened at once.
 *
 * Every visit is a session that keeps the bill: what the packs would have cost at today's sealed
 * price, what the hits sell for, and the difference. The owner wants it to show plainly that
 * opening packs loses money far more often than not.
 */

/** How often a kind of card comes, in words: "1 in 87 packs". */
const oneIn = (p: number) => (p >= 0.5 ? t.packs.oddsPercent(Math.round(p * 100)) : t.packs.oddsOneIn(String(1 / p >= 20 ? Math.round(1 / p) : (1 / p).toFixed(1))));
/** The foil's colours by era, so packs of one series look alike without copying the real wrappers. */
const foil = (id: string) => (id === '30th' ? { a: '#c79a2e', b: '#8a6412', c: '#4d3606' } : id.startsWith('me') ? { a: '#2f7f8f', b: '#1c4f66', c: '#102f45' } : { a: '#8a3f6b', b: '#5a2550', c: '#33143a' });
/** Pondlight's pack curls its foil in 3D, which a phone can't keep up with; phones get the light one. */
const lightPack = () => matchMedia('(pointer: coarse)').matches || innerWidth < 700;

interface Session {
  /** When it started; also what tells sessions apart. */
  id: number;
  packs: number;
  /** What the packs would have cost at today's sealed price. */
  spent: number;
  /** What the hits sell for today. */
  back: number;
  kinds: Partial<Record<Kind, number>>;
}
const newSession = (): Session => ({ id: Date.now(), packs: 0, spent: 0, back: 0, kinds: {} });
const worth = (packs: PulledCard[][]) => packs.flat().reduce((sum, c) => sum + (c.price ?? 0), 0);
const pastSessions = (): Session[] => {
  try {
    return JSON.parse(localStorage.getItem('packSessions') ?? '[]') as Session[];
  } catch {
    return [];
  }
};

/** The bill for some packs: the one number that matters (how far ahead or down), then where it came from, and a thin bar of how much came back. */
function Bill({ title, spent, back, small = false }: { title?: string; spent: number; back: number; small?: boolean }) {
  const net = back - spent;
  const part = spent > 0 ? Math.min(1, back / spent) : 0;
  const perDollar = spent > 0 ? back / spent : 0;
  return (
    <div className={`bill ${small ? 'bill--small' : ''}`}>
      {title && <span className="eyebrow">{title}</span>}
      <b className={`figure ${net >= 0 ? 'is-up' : 'is-down'}`}>
        {net >= 0 ? '+' : '−'}
        {money(Math.abs(net))}
      </b>
      <p className="bill-line">
        {t.packs.billLine(money(back), money(spent), spent > 0 ? (perDollar >= 1 ? money(perDollar) : t.packs.cents(Math.round(perDollar * 100))) : null)}
      </p>
      <div className="bill-bar" role="img" aria-label={t.packs.billBar(Math.round(part * 100))}>
        <i style={{ width: `${part * 100}%` }} />
      </div>
    </div>
  );
}

/** "4 hits: 1 special illustration rare, 3 double rares", in words, best first. */
function hitsLine(kinds: Partial<Record<Kind, number>>) {
  const got = HIT_ORDER.filter((k) => kinds[k]);
  const total = got.reduce((n, k) => n + kinds[k]!, 0);
  if (total === 0) return t.packs.noHits;
  return t.packs.hitsLine(
    total,
    got.map((k) => [kinds[k]!, KIND_NAME[k]]),
  );
}
/** How many of the hits have no price to count (some new cards have none yet). */
const unpriced = (packs: PulledCard[][]) => packs.flat().filter((c) => isHit(c.kind) && c.price == null).length;

const kindsOf = (packs: PulledCard[][]) => {
  const kinds: Partial<Record<Kind, number>> = {};
  for (const c of packs.flat()) if (isHit(c.kind)) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
  return kinds;
};

function Face({ card, up, onClick }: { card: PulledCard; up: boolean; onClick?: () => void }) {
  return (
    <button className={`pull pull--${card.kind} ${up ? 'is-up' : ''} ${isHit(card.kind) ? 'pull--hit' : ''}`} onClick={onClick} aria-label={up ? t.packs.faceUp(card.name, KIND_NAME[card.kind]) : t.packs.faceDown}>
      <span className="pull-turn">
        <img className="pull-back" src="/card-back.jpg" alt="" draggable={false} />
        {card.image ? <img className="pull-front" src={pic(card.image, 'low')} onError={otherPicture(card.id)} alt="" draggable={false} /> : <span className="pull-front pull-blank">{card.name}</span>}
        {card.reverse && <i className="pull-reverse" />}
      </span>
      {up && isHit(card.kind) && (
        <span className="pull-label">
          <b>{KIND_NAME[card.kind]}</b>
          {card.price != null && ` · ${money(card.price)}`}
        </span>
      )}
    </button>
  );
}

/** The hits of some packs, best first, one of each with how many came. */
function HitList({ packs, onLook, onChange }: { packs: PulledCard[][]; onLook: (id: string) => void; onChange: (id: string, now: ListName | null) => void }) {
  const hits = new Map<string, { card: PulledCard; n: number }>();
  for (const c of packs.flat()) if (isHit(c.kind)) hits.set(c.id, { card: c, n: (hits.get(c.id)?.n ?? 0) + 1 });
  const sorted = [...hits.values()].sort((a, b) => HIT_ORDER.indexOf(a.card.kind) - HIT_ORDER.indexOf(b.card.kind) || (b.card.price ?? 0) - (a.card.price ?? 0));
  if (sorted.length === 0) return <p className="note">{t.packs.noHitsAbove}</p>;
  return <Hits hits={sorted.map((h) => ({ ...h.card, setName: `${KIND_NAME[h.card.kind]}${h.n > 1 ? ` ×${h.n}` : ''}`, number: h.card.price != null ? money(h.card.price) : t.packs.noPrice }))} onChange={onChange} onLook={onLook} />;
}

function OpenSet({ set, session, onOpened, onClose }: { set: PackSet; session: Session; onOpened: (packs: PulledCard[][], cost: number) => void; onClose: () => void }) {
  useBackLayer(onClose);
  const [next, setNext] = useState<PulledCard[] | null>(null);
  const [pack, setPack] = useState<PulledCard[] | null>(null);
  const [up, setUp] = useState(0);
  const [many, setMany] = useState<{ packs: PulledCard[][]; cost: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [packNo, setPackNo] = useState(0);
  const [look, setLook] = useState<string | null>(null);
  const [price, setPrice] = useState<{ pack: number; box: number | null; basis: 'market' | 'list' } | null>(null);
  const [light] = useState(lightPack);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .packPrice(set.id)
      .then(setPrice)
      .catch(() => setPrice({ pack: 4.49, box: null, basis: 'list' }));
  }, [set.id]);

  // The next pack is fetched while the sealed one is still on screen, so tearing never waits.
  const fetchNext = useCallback(() => {
    setNext(null);
    api
      .openPacks(set.id, 1)
      .then((r) => setNext(r.packs[0]!))
      .catch((e: Error) => setError(e.message));
  }, [set.id]);
  useEffect(fetchNext, [fetchNext]);

  // Turn the cards over one at a time; a hit waits a beat longer.
  useEffect(() => {
    if (!pack || up >= pack.length) return;
    const wait = setTimeout(() => setUp((n) => n + 1), isHit(pack[up]!.kind) ? 900 : up === 0 ? 500 : 230);
    return () => clearTimeout(wait);
  }, [pack, up]);

  const cost = (n: number) => (n === 36 && price?.box ? price.box : n * (price?.pack ?? 4.49));
  const opened = () => {
    if (!next) return;
    setPack(next);
    setUp(0);
    onOpened([next], cost(1));
    fetchNext();
  };
  const again = () => {
    setPack(null);
    setMany(null);
    setPackNo((n) => n + 1);
    body.current?.scrollTo({ top: 0 });
  };
  const openMany = async (n: number) => {
    setBusy(true);
    setError('');
    try {
      const r = await api.openPacks(set.id, n);
      setMany({ packs: r.packs, cost: cost(n) });
      setPack(null);
      onOpened(r.packs, cost(n));
      body.current?.scrollTo({ top: 0 });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const mark = (id: string, now: ListName | null) => {
    const fix = (c: PulledCard) => (c.id === id ? { ...c, list: now } : c);
    setPack((p) => p?.map(fix) ?? null);
    setMany((m) => m && { ...m, packs: m.packs.map((p) => p.map(fix)) });
  };

  const colours = foil(set.id);
  const done = pack != null && up >= pack.length;
  const dry = many?.packs.filter((p) => !p.some((c) => isHit(c.kind))).length ?? 0;
  const o = set.odds;
  const size = o.layout === 'five' ? 5 : 10;
  const face = (
    <>
      <div className="pack-logo">{set.logo ? <img src={set.logo} alt="" draggable={false} /> : set.name}</div>
      <div className="pk-badge">BOOSTER PACK</div>
      <span className="pk-foot r">{t.packs.packCards(size)}</span>
    </>
  );
  const many10 = (
    <>
      <button className="btn" disabled={busy || !price} onClick={() => void openMany(10)}>
        {busy ? t.packs.opening : t.packs.open10(price ? money(cost(10)) : null)}
      </button>
      {size === 10 && (
        <button className="btn" disabled={busy || !price} onClick={() => void openMany(36)}>
          {t.packs.openBox(price ? money(cost(36)) : null)}
        </button>
      )}
    </>
  );

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={t.packs.openLabel(set.name)}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
        <span className="where">{set.name}</span>
      </header>
      <div className="sheet-body packs-body" ref={body}>
        {error && <p className="note note--bad">{error}</p>}

        {!pack && !many && (
          <>
            <div className={`pack-stage ${light ? 'pack-stage--light' : ''}`} style={{ ['--pk-a' as string]: colours.a, ['--pk-b' as string]: colours.b, ['--pk-c' as string]: colours.c }}>
              {light ? (
                <LitePack key={packNo} ready={next != null} onOpen={opened} front={face} />
              ) : (
                <Pack
                  key={packNo}
                  ready={next != null}
                  onOpen={opened}
                  deckTop={(w) => <img src="/card-back.jpg" alt="" style={{ width: w, borderRadius: w * 0.046, display: 'block' }} draggable={false} />}
                  front={face}
                  back={
                    <>
                      <i className="pk-fin" />
                      <p className="pk-blurb">
                        {set.name}
                        <br />
                        {t.packs.packCards(size)}
                      </p>
                    </>
                  }
                />
              )}
            </div>
            <p className="hint pack-hint">
              {!next ? t.packs.gettingReady : light ? t.packs.swipeOrTap : t.packs.dragToTear}
              {price && (
                <>
                  <br />
                  {t.packs.perPack(money(price.pack))}
                </>
              )}
            </p>
            <div className="actions pack-actions">
              {!light && (
                <button className="btn" disabled={!next} onClick={opened}>
                  {t.packs.justOpen}
                </button>
              )}
              {many10}
            </div>
          </>
        )}

        {pack && (
          <>
            <div className={`pulls pulls--${size}`} onClick={() => setUp(pack.length)}>
              {pack.map((c, i) => (
                <Face key={`${packNo}-${i}`} card={c} up={i < up} onClick={i < up ? () => setLook(c.id) : undefined} />
              ))}
            </div>
            {!done && <p className="hint pack-hint">{t.packs.turnAll}</p>}
            {done && (
              <section className="pack-after">
                <Bill small title={t.packs.thisPackSimulated} spent={cost(1)} back={worth([pack])} />
                {unpriced([pack]) > 0 && <p className="bill-note">{t.packs.unpriced(unpriced([pack])).trim()}</p>}
                <h2>{pack.some((c) => isHit(c.kind)) ? t.packs.hitsInPack : t.packs.thisPack}</h2>
                <HitList packs={[pack]} onLook={setLook} onChange={mark} />
              </section>
            )}
          </>
        )}

        {many && (
          <section className="pack-after">
            <Bill title={t.packs.manyOpened(many.packs.length)} spent={many.cost} back={worth(many.packs)} />
            <p className="bill-note">{t.packs.manyNote(hitsLine(kindsOf(many.packs)), dry, many.packs.length, t.packs.unpriced(unpriced(many.packs)))}</p>
            <h2>{t.packs.everyHit}</h2>
            <HitList packs={many.packs} onLook={setLook} onChange={mark} />
          </section>
        )}

        {(done || many) && (
          <div className="actions pack-actions">
            <button className="btn btn--primary" onClick={again}>
              {t.packs.openAnother(price ? money(price.pack) : null)}
            </button>
            {many10}
          </div>
        )}

        {session.packs > (many ? many.packs.length : pack ? 1 : 0) && (
          <section className="pack-tally">
            <Bill small title={t.packs.sessionSoFar(session.packs)} spent={session.spent} back={session.back} />
          </section>
        )}

        <details className="odds">
          <summary>{t.packs.pullRates}</summary>
          <table>
            <tbody>
              {HIT_ORDER.filter((k) => o.p[k as keyof typeof o.p]).map((k) => (
                <tr key={k}>
                  <th>{KIND_NAME[k]}</th>
                  <td>{oneIn(o.p[k as keyof typeof o.p]!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {t.packs.oddsFrom(
              o.basis,
              o.packs ? o.packs.toLocaleString('en-US') : null,
              <a href={o.url} target="_blank" rel="noreferrer">
                {t.packs.source(o.source)}
              </a>,
              o.note && t.packs.note(o.note),
            )}
          </p>
          <p>{t.packs.notOfficial(size === 10)}</p>
          {price && (
            <p>{t.packs.money(price.basis === 'market', money(price.pack), price.box ? money(price.box) : null)}</p>
          )}
        </details>
      </div>
      <ToTop target={body} className="to-top--sheet" />
      {look && <Detail id={look} onClose={() => setLook(null)} onChanged={() => {}} onListChange={mark} />}
    </div>
  );
}

export function Packs({ onChanged }: { onChanged: () => void }) {
  const [sets, setSets] = useState<PackSet[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<PackSet | null>(null);
  // A new session every time the Packs tab is opened; earlier ones are kept on this device for the running total.
  const [session, setSession] = useState(newSession);
  const [past, setPast] = useState(pastSessions);

  useEffect(() => {
    api
      .packSets()
      .then(setSets)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    if (session.packs === 0) return;
    const all = [...pastSessions().filter((s) => s.id !== session.id), session].slice(-60);
    localStorage.setItem('packSessions', JSON.stringify(all));
    setPast(all);
  }, [session]);

  const onOpened = (packs: PulledCard[][], cost: number) =>
    setSession((s) => {
      const kinds = { ...s.kinds };
      for (const c of packs.flat()) if (isHit(c.kind)) kinds[c.kind] = (kinds[c.kind] ?? 0) + 1;
      return { ...s, packs: s.packs + packs.length, spent: s.spent + cost, back: s.back + worth(packs), kinds };
    });
  const total = past.reduce((sum, s) => ({ packs: sum.packs + s.packs, spent: sum.spent + s.spent, back: sum.back + s.back }), { packs: 0, spent: 0, back: 0 });
  const others = past.filter((s) => s.id !== session.id);

  return (
    <main className="packs">
      <p className="top-sum top-sum--wrap">{t.packs.intro}</p>
      {error && <p className="note note--bad">{error}</p>}

      {session.packs > 0 && (
        <section className="pack-tally">
          <Bill title={t.packs.session(session.packs)} spent={session.spent} back={session.back} />
          <p className="bill-note">{hitsLine(session.kinds)}</p>
          <button className="btn btn--outline" onClick={() => setSession(newSession())}>
            {t.packs.newSession}
          </button>
        </section>
      )}
      {others.length > 0 && (
        <details className="odds">
          <summary>{t.packs.allSessions(total.packs, total.back >= total.spent, money(Math.abs(total.back - total.spent)))}</summary>
          <Bill small spent={total.spent} back={total.back} />
          <table>
            <tbody>
              {[...past].reverse().map((s) => (
                <tr key={s.id}>
                  <th>{t.packs.sessionRow(new Date(s.id).getDate(), new Date(s.id).getMonth() + 1, s.packs)}</th>
                  <td>{t.packs.sessionMoney(money(s.spent), money(s.back))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            className="btn btn--quiet"
            onClick={() => {
              localStorage.removeItem('packSessions');
              setPast([]);
              setSession(newSession());
            }}
          >
            {t.packs.forget}
          </button>
        </details>
      )}

      {!sets && !error && <Placeholders kind="sets" count={16} />}
      <ul className="sets">
        {sets?.map((x) => (
          <li key={x.id}>
            <button className="set" onClick={() => setOpen(x)} aria-label={t.packs.openLabel(x.name)}>
              <SetLogo name={x.name} logo={x.logo} symbol={x.symbol} />
              <span className="set-name">{setCount(x.name, x.total, !!x.logo)}</span>
              <span className={`set-basis set-basis--${x.odds.basis}`}>{x.odds.basis === 'typical' ? t.packs.estimated : t.packs.counted((x.odds.packs ?? 0).toLocaleString('en-US'))}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <OpenSet
          set={open}
          session={session}
          onOpened={onOpened}
          onClose={() => {
            setOpen(null);
            onChanged();
          }}
        />
      )}
    </main>
  );
}
