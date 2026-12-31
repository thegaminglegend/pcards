import { Loader, Placeholders } from './Loading.tsx';
import { SharedWithYou, TallyBar, TallySheet } from './Tally.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onFindFrom, type FindFrom } from './findFrom.ts';
import { Icon } from './Icon.tsx';
import type { ListName, Status, WishCard } from '../shared/types.ts';
import { AddCard, ScanButton } from './AddCard.tsx';
import { api } from './api.ts';
import { Detail } from './Detail.tsx';
import { DisplayBinder } from './DisplayBinder.tsx';
import { money, underTarget } from './format.ts';
import { BinderSummary, Grid, List } from './Gallery.tsx';
import { useSession } from './me.ts';
import { Packs } from './Packs.tsx';
import { JoinOffered } from './Join.tsx';
import { PeopleTab } from './People.tsx';
import { Avatar } from './Settings.tsx';
import { AdminPage, You } from './You.tsx';
import { Pick } from './Pick.tsx';
import { SearchBox } from './SearchBox.tsx';
import { Settings } from './Settings.tsx';
import { pendingJoin } from './join.ts';
import { matchTour, Tour, tourSeen } from './Tour.tsx';
import { DIM, useDim } from './theme.ts';
import { t } from './i18n/index.ts';
import { ToTop } from './ToTop.tsx';

type Sort = 'added' | 'want' | 'drop' | 'rise' | 'high' | 'low' | 'name';
type Filter = 'all' | 'dropping' | 'rising' | 'low' | 'target' | 'pulled' | 'bought';
const SORTS: Sort[] = ['added', 'want', 'drop', 'rise', 'high', 'low', 'name'];
const FILTERS: Record<ListName, Filter[]> = {
  wish: ['all', 'dropping', 'low', 'target'],
  binder: ['all', 'pulled', 'bought', 'rising', 'dropping'],
};
const saved = <T extends string>(key: string, fallback: T) => (localStorage.getItem(key) as T | null) ?? fallback;
const matches: Record<Filter, (c: WishCard) => boolean> = {
  all: () => true,
  dropping: (c) => c.trend.verdict === 'dropping',
  rising: (c) => c.trend.verdict === 'rising',
  low: (c) => c.trend.nearLow,
  target: underTarget,
  pulled: (c) => c.gotBy === 'pulled',
  bought: (c) => c.gotBy !== 'pulled',
};

export function App() {
  const { session } = useSession();
  // Other people's profiles: there to look at only where people sign in.
  const canSeePeople = session.hasPassword || session.github || !!session.google;
  const [cards, setCards] = useState<WishCard[] | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // The cards to step through from an open card's page: the list as it was showing, or the binder's pages in order.
  const [around, setAround] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  // Scan takes a photo where the server can read one (the Mac); where it can't (the Pi) it opens the live scanner.
  const [liveFirst, setLiveFirst] = useState(false);
  const { photoScan, liveScan } = useSession().session;
  const scanButton = photoScan ? (
    <ScanButton
      onPhoto={(f) => {
        setPhoto(f);
        setAdding(true);
      }}
    />
  ) : liveScan ? (
    <button
      className="btn scan-btn"
      onClick={() => {
        setLiveFirst(true);
        setAdding(true);
      }}
    >
      <Icon name="scan" />
      <span className="scan-word">{t.app.scan}</span>
    </button>
  ) : null;
  const [settings, setSettings] = useState(false);
  const [menu, setMenu] = useState(false);
  // The price check, opened by taking one that somebody shared.
  const [piling, setPiling] = useState(false);
  // Sign out asks once more, so a slip of the thumb doesn't sign anyone out.
  const [leaving, setLeaving] = useState(false);
  useDim(DIM.veil, leaving);
  // The welcome tour: once, for someone whose lists are still empty, when nothing else is open over the lists.
  const [tour, setTour] = useState(false);
  // An invite waiting for an answer comes first: the tour used to open on top of it for a new account.
  const [invited, setInvited] = useState(() => !!pendingJoin());
  // You: profile, people and account. Only where people sign in; the top bar then shows your picture.
  const [you, setYou] = useState(false);
  const [tab, setTab] = useState(() => saved<ListName>('tab', 'wish'));
  // The third tab: pretend pack opening. The two lists keep their own tab for when you come back.
  // Beside the two lists there are two more main screens: pretend packs, and other people.
  const [side, setSide] = useState<'' | 'packs' | 'people'>('');
  const packs = side === 'packs';
  const setPacks = (on: boolean) => setSide(on ? 'packs' : '');
  // Friend requests waiting, for the mark on the People tab.
  const [asking, setAsking] = useState(0);
  useEffect(() => void (canSeePeople && api.people().then((all) => setAsking(all.filter((p) => p.friend === 'asking').length), () => {})), [canSeePeople]);
  // For the site's admin: how many people are waiting to be let in, shown as the same dot on People, and the admin screen itself.
  const isAdmin = !!session.me?.admin && (session.github || !!session.google);
  const [waiting, setWaiting] = useState<number | null>(null);
  const [admin, setAdmin] = useState(false);
  const countWaiting = useCallback(() => void (isAdmin && api.adminPeople().then((a) => setWaiting(a.requests?.length ?? 0), () => {})), [isAdmin]);
  useEffect(countWaiting, [countWaiting]);
  const [view, setView] = useState(() => saved<'grid' | 'list'>('view', 'grid'));
  // The binder can also be shown as pages of pockets, arranged by hand.
  const [paged, setPaged] = useState(() => localStorage.getItem('paged') === '1');
  useEffect(() => localStorage.setItem('paged', paged ? '1' : '0'), [paged]);
  // Every visit starts on the newest cards (owner, 24 Dec); the choice lasts only while the page is open.
  const [sort, setSort] = useState<Sort>('added');
  const [filter, setFilter] = useState<Filter>('all');
  const [find, setFind] = useState('');
  // An artist, an expansion or a Pokémon's name tapped on a card's page opens the find screen on its cards (the find screen answers itself when it is already open).
  const [findFirst, setFindFirst] = useState<FindFrom | null>(null);
  const addingNow = useRef(false);
  addingNow.current = adding;
  useEffect(
    () =>
      onFindFrom((what) => {
        if (addingNow.current) return;
        setFindFirst(what);
        setAdding(true);
      }),
    [],
  );

  const load = useCallback(() => {
    api
      .cards()
      .then((c) => {
        setCards(c);
        setError('');
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);
  // While the price history is still coming in, look again every few seconds.
  useEffect(() => {
    let timer = 0;
    const tick = async () => {
      const s = await api.status().catch(() => null);
      setStatus(s);
      if (s?.working) load();
      timer = window.setTimeout(tick, s?.working ? 5000 : 60_000);
    };
    void tick();
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => localStorage.setItem('tab', tab), [tab]);
  // On a phone the Scan and Add bar slides away while scrolling down the list and comes back on the way up.
  const [dockAway, setDockAway] = useState(false);
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY;
      if (Math.abs(y - last) < 12) return;
      setDockAway(y > last && y > 160);
      last = y;
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => localStorage.setItem('view', view), [view]);
  useEffect(() => {
    document.body.style.overflow = open || adding || settings || you ? 'hidden' : '';
  }, [open, adding, settings, you]);

  const mine = useMemo(() => (cards ?? []).filter((c) => c.list === tab), [cards, tab]);
  const shown = useMemo(() => {
    const words = find.toLowerCase().trim();
    const list = mine.filter((c) => (!words || `${c.name} ${c.setName} ${c.number} ${c.artist}`.toLowerCase().includes(words)) && matches[filter](c));
    const price = (c: WishCard) => c.trend.now ?? -1;
    const moved = (c: WishCard) => c.trend.d30 ?? c.trend.d7;
    const by: Record<Sort, (a: WishCard, b: WishCard) => number> = {
      added: (a, b) => b.addedAt.localeCompare(a.addedAt),
      want: (a, b) => b.want - a.want || price(b) - price(a),
      drop: (a, b) => (moved(a) ?? 9) - (moved(b) ?? 9),
      rise: (a, b) => (moved(b) ?? -9) - (moved(a) ?? -9),
      high: (a, b) => price(b) - price(a),
      low: (a, b) => (a.trend.now ?? Infinity) - (b.trend.now ?? Infinity),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(by[sort]);
  }, [mine, filter, find, sort]);

  const openCard = (id: string, order?: string[]) => {
    setAround(order ?? shown.map((c) => c.id));
    setOpen(id);
  };
  const showPages = tab === 'binder' && paged;
  // The binder's pages are for looking at: the floating Scan and Add bar stays out of the way there.
  useEffect(() => {
    document.body.classList.toggle('is-paging', showPages && side === '');
    return () => document.body.classList.remove('is-paging');
  }, [showPages, side]);
  const count = (list: ListName) => (cards ?? []).filter((c) => c.list === list).length;
  const total = mine.reduce((sum, c) => sum + (c.trend.now ?? 0) * (tab === 'binder' ? c.qty : 1), 0);
  const pick = (list: ListName) => {
    setPacks(false);
    setTab(list);
    setFilter('all');
  };

  const fresh = cards != null && cards.length === 0 && !adding && !you && !settings && !open && side === '' && !packs;
  // Before the check below, which reads what this leaves on the device.
  useEffect(() => matchTour(session.me), [session.me]);
  useEffect(() => {
    if (!fresh || tourSeen() || invited) return;
    const timer = setTimeout(() => setTour(true), 600);
    return () => clearTimeout(timer);
  }, [fresh, invited]);
  // Settings can ask for it again.
  useEffect(() => {
    const again = () => (setSettings(false), setYou(false), setTour(true));
    addEventListener('show-tour', again);
    return () => removeEventListener('show-tour', again);
  }, []);

  return (
    <>
      <header className="top glass">
        <div className="tabs" role="tablist" aria-label={t.app.whichList}>
          <button role="tab" aria-selected={side === '' && tab === 'wish'} className={side === '' && tab === 'wish' ? 'on' : ''} onClick={() => pick('wish')}>
            {t.common.wishList} <span>{count('wish')}</span>
          </button>
          <button role="tab" aria-selected={side === '' && tab === 'binder'} className={side === '' && tab === 'binder' ? 'on' : ''} onClick={() => pick('binder')}>
            {t.common.binder} <span>{count('binder')}</span>
          </button>
          <button role="tab" aria-selected={packs} className={packs ? 'on' : ''} onClick={() => setPacks(true)}>
            {t.app.packs}
          </button>
          {canSeePeople && (
            <button role="tab" aria-selected={side === 'people'} className={side === 'people' ? 'on' : ''} onClick={() => setSide('people')} aria-label={asking ? t.app.peopleWaiting(asking) : t.app.people}>
              {t.app.people} {asking + (waiting ?? 0) > 0 && <i className="tab-dot" aria-hidden />}
            </button>
          )}
        </div>
        <div className="top-actions">
          {side === '' && (
            <>
              {scanButton}
              <button className="btn btn--primary" onClick={() => setAdding(true)}>
                <Icon name="search" /> {t.app.searchCards}
              </button>
            </>
          )}
          {canSeePeople && (
            <button className="btn btn--icon you-btn" onClick={() => setMenu(!menu)} aria-label={t.app.youLabel} aria-haspopup="menu" aria-expanded={menu} title={t.common.you}>
              <Avatar src={session.me?.avatar ?? null} size={28} />
            </button>
          )}
          {/* Your picture opens a short menu (owner, 25 Dec 2026): profile, settings, sign out. Where nobody signs in there is no picture, so the cog stays. */}
          {canSeePeople && menu && (
            <>
              <i className="you-pop-away" onClick={() => setMenu(false)} aria-hidden />
              <div className="you-pop" role="menu">
                <button role="menuitem" onClick={() => (setMenu(false), setYou(true))}>
                  <Avatar src={session.me?.avatar ?? null} size={22} /> {t.people.profile}
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), setSettings(true))}>
                  <Icon name="gear" /> {t.common.settings}
                </button>
                <button role="menuitem" onClick={() => (setMenu(false), setLeaving(true))}>
                  <Icon name="back" /> {t.you.signOut}
                </button>
              </div>
            </>
          )}
          {!canSeePeople && (
            <button className="btn btn--icon top-settings" onClick={() => setSettings(true)} aria-label={t.common.settings} title={t.common.settings}>
              <Icon name="gear" />
            </button>
          )}
        </div>
      </header>
      <SharedWithYou onTaken={() => setPiling(true)} />
      {side === 'people' ? (
        <PeopleTab onChanged={load} onYou={() => setYou(true)} onCount={setAsking} waiting={isAdmin ? waiting : undefined} onAdmin={isAdmin ? () => setAdmin(true) : undefined} />
      ) : packs ? (
        <Packs onChanged={load} />
      ) : (
        <>
      {/* Summary, layout switch, search, sort and filters. quiet.css arranges them: one line on a computer, three short rows on a phone. */}
      {/* With nothing on a list there is nothing to search, sort or filter: the list's own first step stands alone. */}
      {!(cards && mine.length === 0) && (
      <div className={`tools ${showPages ? 'tools--pages' : ''}`}>
        <p className="top-sum">
          {cards == null ? t.app.loading : tab === 'wish' ? t.app.wishSum(mine.length, money(total)) : t.app.binderSum(mine.reduce((n, c) => n + c.qty, 0))}
          {/* The longer explanation only where there's room for all of it. */}
          {!showPages && cards != null && mine.length > 0 && <span className="top-sum-more">{t.app.covers}</span>}
          {status?.working && <span className="top-sum-more">{t.app.updating}</span>}
        </p>
        <div className="seg tools-view" role="group" aria-label={t.app.layout}>
          <button className={!showPages && view === 'grid' ? 'on' : ''} aria-pressed={!showPages && view === 'grid'} onClick={() => (setView('grid'), setPaged(false))}>
            {t.app.viewCards}
          </button>
          <button className={!showPages && view === 'list' ? 'on' : ''} aria-pressed={!showPages && view === 'list'} onClick={() => (setView('list'), setPaged(false))}>
            {t.app.viewList}
          </button>
          {tab === 'binder' && (
            <button className={showPages ? 'on' : ''} aria-pressed={showPages} onClick={() => setPaged(true)}>
              {t.app.viewPages}
            </button>
          )}
        </div>
        {!showPages && (
          <>
            <SearchBox value={find} onChange={setFind} placeholder={tab === 'binder' ? t.app.searchBinder : t.app.searchWish} label={t.app.searchThis} />
            <Pick label={t.app.sortBy} value={sort} onChange={setSort} options={SORTS.filter((s) => s !== 'want' || tab === 'wish').map((s) => ({ value: s, label: t.app.sorts[s] }))} />
            <div className="filters" role="group" aria-label={t.app.show}>
              {FILTERS[tab].map((f) => (
                <button
                  key={f}
                  className={`pill ${filter === f ? 'on' : ''}`}
                  aria-pressed={filter === f}
                  onClick={(e) => {
                    setFilter(f);
                    e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
                  }}
                >
                  {t.app.filters[f]} <span>{mine.filter(matches[f]).length}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      )}
      {/* Under the controls, so they sit in the same place on the wish list, the binder and its pages (owner, 25 Dec 2026). */}
      {tab === 'binder' && mine.length > 0 && <BinderSummary cards={mine} compact={showPages} />}

      <main>
        {error && <p className="note note--bad">{t.app.cantReach(error)}</p>}
        {cards && mine.length === 0 && (
          <div className="empty empty--start">
            <span className="empty-cards" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <b>{tab === 'wish' ? t.app.emptyWish : t.app.emptyBinder}</b>
            <p>{tab === 'wish' ? t.app.emptyWishHint : t.app.emptyBinderHint}</p>
            {/* The same words and icon as the dock and the top bar, which lead to the same place; the gold stays on those. */}
            <button className="btn" onClick={() => setAdding(true)}>
              <Icon name="search" /> {t.app.searchCards}
            </button>
          </div>
        )}
        {mine.length > 0 && shown.length === 0 && !showPages && <p className="note">{t.common.noMatch}</p>}
        {cards == null && !showPages && <Placeholders kind="cards" />}
        {mine.length === 0 ? null : showPages ? <DisplayBinder cards={mine} onOpen={openCard} /> : view === 'grid' ? <Grid cards={shown} onOpen={openCard} /> : <List cards={shown} onOpen={openCard} />}
      </main>
        </>
      )}
      {/* The buttons you reach for most float at the bottom, in thumb's reach, with the way back to the top beside them. */}
      <div className={`dock ${dockAway ? 'is-away' : ''}`}>
        {side === '' && (
          <div className="dock-bar glass">
            {scanButton}
            <button className="btn btn--primary" onClick={() => setAdding(true)}>
              <Icon name="search" /> {t.app.searchCards}
            </button>
          </div>
        )}
        <ToTop />
      </div>
      {/* The price check's running total, once a card on a shelf has been tagged (the tag on each tile). */}
      {side === '' && <TallyBar onChanged={load} />}
      <footer className="foot">{t.app.foot}</footer>

      {piling && <TallySheet onClose={() => setPiling(false)} onChanged={load} />}
      {open && <Detail id={open} around={around} onGo={setOpen} onClose={() => setOpen(null)} onChanged={load} />}
      {adding && (
        <AddCard
          list={tab}
          first={findFirst}
          photo={photo}
          startLive={liveFirst}
          onClose={() => {
            setAdding(false);
            setFindFirst(null);
            setLiveFirst(false);
            setPhoto(null);
          }}
          onChanged={load}
        />
      )}
      {you && (
        <You
          onClose={() => setYou(false)}
          onChanged={load}
          onAdd={() => {
            history.back();
            setSide('');
            setTab('binder');
            setTimeout(() => setAdding(true), 80);
          }}
        />
      )}
      {admin && <AdminPage back={t.app.people} onClose={() => (setAdmin(false), countWaiting())} />}
      {/* Signing out asks once more, in the middle of the screen where it is easy to press (owner, 25 Dec 2026). */}
      {leaving && (
        <div className="veil" onClick={() => setLeaving(false)}>
          <div className="dialog dialog--ask" role="alertdialog" aria-modal="true" aria-label={t.you.signOutAsk} onClick={(e) => e.stopPropagation()}>
            <h2>{t.you.signOutAsk}</h2>
            <p>{t.you.signOutSays}</p>
            <div className="dialog-ask-acts">
              <button className="btn" onClick={() => setLeaving(false)}>
                {t.you.staySignedIn}
              </button>
              <button className="btn btn--primary" autoFocus onClick={() => void api.logout().then(() => location.reload())}>
                {t.you.signOut}
              </button>
            </div>
          </div>
        </div>
      )}
      <JoinOffered onJoined={() => location.reload()} onGone={() => setInvited(false)} />
      {tour && <Tour onDone={() => setTour(false)} />}
      {settings && <Settings onClose={() => setSettings(false)} />}
    </>
  );
}
