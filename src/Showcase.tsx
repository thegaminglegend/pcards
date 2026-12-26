import { useEffect, useMemo, useState } from 'react';
import { otherPicture, pic, type BinderPage, type WishCard } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';
import { Loader } from './Loading.tsx';
import { SearchBox } from './SearchBox.tsx';

/** How many pages a collection may show on its profile (the server holds to the same number). */
export const MOST_SHOWN = 3;
const COLS = { 4: 2, 9: 3, 12: 4 } as const;

/** A binder page in small: its pockets as they are laid out. */
export function MiniPage({ page, byId }: { page: BinderPage; byId: Map<string, WishCard> }) {
  return (
    <span className="mini-page" style={{ ['--cols' as string]: COLS[page.size] }} aria-hidden>
      {page.slots.map((id, i) => {
        const card = id ? byId.get(id) : undefined;
        return card?.image ? <img key={i} src={pic(card.image, 'low')} onError={otherPicture(card.id)} alt="" loading="lazy" draggable={false} /> : <i key={i} />;
      })}
    </span>
  );
}

/**
 * Choosing what the profile shows of the binder: every page in small, to tick. Up to three, shown
 * in the binder's own page order, each ticked page numbered as it will appear. Nothing is saved
 * until Done.
 */
export function ShowcasePicker({ pages, cards, onSave, onClose }: { pages: BinderPage[]; cards: WishCard[]; onSave: (pages: BinderPage[]) => Promise<unknown>; onClose: () => void }) {
  useBackLayer(onClose);
  const [chosen, setChosen] = useState(() => new Set(pages.flatMap((p, i) => (p.shown ? [i] : []))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const order = [...chosen].sort((a, b) => a - b);
  const full = chosen.size >= MOST_SHOWN;
  const flip = (i: number) =>
    setChosen((was) => {
      const now = new Set(was);
      if (now.has(i)) now.delete(i);
      else if (now.size < MOST_SHOWN) now.add(i);
      return now;
    });
  const done = () => {
    setBusy(true);
    onSave(pages.map((p, i) => ({ ...p, shown: chosen.has(i) })))
      .then(goBack, (e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="sheet sheet--over" role="dialog" aria-modal="true" aria-label={t.people.pickPagesLabel}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.cancel}
        </button>
        <span className="where where--count">{t.people.chosen(chosen.size, MOST_SHOWN)}</span>
        <button className="btn btn--primary" disabled={busy} onClick={done}>
          {busy ? t.people.saving : t.common.done}
        </button>
      </header>
      <div className="sheet-body showcase">
        <div className="showcase-head">
          <h2>{t.people.pagesOnProfile}</h2>
          <p>{t.people.pagesOnProfileHint}</p>
        </div>
        {error && (
          <p className="note note--bad" role="alert">
            {error}
          </p>
        )}
        {pages.length === 0 ? (
          <p className="note">{t.people.noPages}</p>
        ) : (
          <ul className="showcase-pages">
            {pages.map((p, i) => {
              const on = chosen.has(i);
              const filled = p.slots.filter(Boolean).length;
              return (
                <li key={i}>
                  <button className={`showcase-page ${on ? 'on' : ''}`} role="checkbox" aria-checked={on} disabled={!on && full} onClick={() => flip(i)} aria-label={t.people.pageLabel(p.title || t.people.pageN(i + 1), filled, on ? order.indexOf(i) + 1 : null)}>
                    <MiniPage page={p} byId={byId} />
                    <span className="showcase-tick">{on ? order.indexOf(i) + 1 : ''}</span>
                    <b>{p.title || t.people.pageN(i + 1)}</b>
                    <small>{t.common.cards(filled)}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The same picker, for where the pages aren't already at hand (your profile): it reads them, and saves them itself. */
export function ShowcaseFromProfile({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [got, setGot] = useState<{ pages: BinderPage[]; cards: WishCard[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([api.pages(), api.cards()]).then(
      ([pages, cards]) => setGot({ pages, cards: cards.filter((c) => c.list === 'binder') }),
      (e: Error) => setError(e.message),
    );
  }, []);
  if (error) return null;
  if (!got) return null;
  return <ShowcasePicker pages={got.pages} cards={got.cards} onClose={onClose} onSave={(pages) => api.savePages(pages).then(onSaved)} />;
}

/** Picking the favourite card: the binder's cards as cards, dearest first, with a search. */
export function PickFavourite({ now, onPick, onClose }: { now: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
  useBackLayer(onClose);
  const [cards, setCards] = useState<WishCard[] | null>(null);
  const [find, setFind] = useState('');
  useEffect(() => void api.cards().then((all) => setCards(all.filter((c) => c.list === 'binder').sort((a, b) => (b.trend.now ?? 0) - (a.trend.now ?? 0))), () => setCards([])), []);
  const words = find.toLowerCase().trim();
  const shown = (cards ?? []).filter((c) => !words || `${c.name} ${c.setName} ${c.number}`.toLowerCase().includes(words));
  return (
    <div className="sheet sheet--over" role="dialog" aria-modal="true" aria-label={t.people.pickFavouriteLabel}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.cancel}
        </button>
        <SearchBox value={find} onChange={setFind} placeholder={t.people.searchYourBinder} label={t.people.searchYourBinder} />
      </header>
      <div className="sheet-body showcase">
        <div className="showcase-head">
          <h2>{t.people.favourite}</h2>
          <p>{t.people.pickFavouriteHint}</p>
        </div>
        {cards == null ? (
          <Loader label={t.people.readingBinder} />
        ) : cards.length === 0 ? (
          <p className="note">{t.people.emptyAddFirst}</p>
        ) : shown.length === 0 ? (
          <p className="note">{t.common.noMatch}</p>
        ) : (
          <ul className="fav-pick">
            {shown.map((c) => (
              <li key={c.id}>
                <button className={c.id === now ? 'on' : ''} aria-pressed={c.id === now} aria-label={`${c.name}, ${c.setName} ${c.number}`} onClick={() => (onPick(c.id), goBack())}>
                  {c.image ? <img src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" loading="lazy" draggable={false} /> : <span>{c.name}</span>}
                  {c.id === now && (
                    <i className="fav-pick-now">
                      <Icon name="check" size={16} />
                    </i>
                  )}
                </button>
                <b>{c.name}</b>
              </li>
            ))}
          </ul>
        )}
        {now && cards && cards.length > 0 && (
          <div className="fav-pick-foot">
            <button className="btn" onClick={() => (onPick(null), goBack())}>
              {t.people.noFavourite}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
