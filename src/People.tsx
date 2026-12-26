import { Loader, Placeholders } from './Loading.tsx';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { otherPicture, pic, type FriendState, type Household, type Person, type PersonBinder, type Profile, type WishCard } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { Detail } from './Detail.tsx';
import { DisplayBinder } from './DisplayBinder.tsx';
import { foilFor, money } from './format.ts';
import { Grid, List } from './Gallery.tsx';
import { HoloCard } from './HoloCard.tsx';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';
import { useSession } from './me.ts';
import { SearchBox } from './SearchBox.tsx';
import { Avatar } from './Settings.tsx';

const num = (n: number) => n.toLocaleString('en-US');

export function Faces({ avatars, size = 32 }: { avatars: string[]; size?: number }) {
  return (
    <span className="faces">
      {avatars.length === 0 ? <Avatar src={null} size={size} /> : avatars.slice(0, 4).map((a) => <Avatar key={a} src={a} size={size} />)}
    </span>
  );
}

/**
 * Somebody else's whole binder, for those its owners opened it to: the same cards, list and pages
 * as your own binder, without their notes. Opening a card shows the usual card page, where the
 * buttons add it to your own lists.
 */
function TheirBinder({ slug, onClose, onChanged }: { slug: string; onClose: () => void; onChanged: () => void }) {
  useBackLayer(onClose);
  const [binder, setBinder] = useState<PersonBinder | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<'grid' | 'list' | 'pages'>('grid');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [around, setAround] = useState<string[]>([]);
  useEffect(() => {
    api.personBinder(slug).then(
      (b) => {
        setBinder(b);
        // Pages are how its owners chose to show it, so they come first when there are any.
        if (b.pages.some((p) => p.slots.some(Boolean))) setView('pages');
      },
      (e: Error) => setError(e.message),
    );
  }, [slug]);
  const shown = useMemo(() => {
    const words = find.toLowerCase().trim();
    const cards = (binder?.cards ?? []).filter((c) => !words || `${c.name} ${c.setName} ${c.number} ${c.artist}`.toLowerCase().includes(words));
    return cards.sort((a, b) => (b.trend.now ?? -1) - (a.trend.now ?? -1));
  }, [binder, find]);
  const hasPages = !!binder && binder.pages.length > 0;
  const total = (binder?.cards ?? []).reduce((sum, c) => sum + (c.trend.now ?? 0) * c.qty, 0);
  const cards = (binder?.cards ?? []).reduce((n, c) => n + c.qty, 0);
  const openCard = (id: string, order?: string[]) => {
    setAround(order ?? shown.map((c) => c.id));
    setOpen(id);
  };
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={binder ? t.people.wholeBinderOf(binder.name) : t.people.aBinder}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
        <span className="where">{t.people.wholeBinder}</span>
      </header>
      <div className={`sheet-body theirs ${view === 'pages' ? 'theirs--pages' : ''}`}>
        {error && <p className="note note--bad">{error}</p>}
        {!binder && !error && <Placeholders kind="cards" />}
        {binder && (
          <>
            <div className="theirs-head">
              <Faces avatars={binder.avatars} />
              <div>
                <h2>{binder.name}</h2>
                <p>
                  {t.people.nCards(cards, num(cards))}
                  {binder.showValue && (
                    <>
                      {' '}
                      · <b>{money(total)}</b>
                    </>
                  )}
                </p>
              </div>
            </div>
            {binder.cards.length === 0 ? (
              <p className="note">{t.people.binderEmpty}</p>
            ) : (
              <>
                <div className="theirs-tools">
                  <div className="seg" role="group" aria-label={t.app.layout}>
                    <button className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
                      {t.app.viewCards}
                    </button>
                    <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>
                      {t.app.viewList}
                    </button>
                    {hasPages && (
                      <button className={view === 'pages' ? 'on' : ''} aria-pressed={view === 'pages'} onClick={() => setView('pages')}>
                        {t.app.viewPages}
                      </button>
                    )}
                  </div>
                  {view !== 'pages' && <SearchBox value={find} onChange={setFind} placeholder={t.people.searchThisBinder} label={t.people.searchThisBinder} />}
                </div>
                {view !== 'pages' && shown.length === 0 && <p className="note">{t.common.noMatch}</p>}
                {view === 'pages' ? <DisplayBinder cards={binder.cards} shown={binder.pages} hideWorth={!binder.showValue} onOpen={openCard} /> : view === 'grid' ? <Grid cards={shown} onOpen={openCard} /> : <List cards={shown} onOpen={openCard} />}
              </>
            )}
          </>
        )}
      </div>
      {open && <Detail id={open} around={around} onGo={setOpen} onClose={() => setOpen(null)} onChanged={onChanged} from={binder?.name} />}
    </div>
  );
}

/** Where two collections stand, and the one thing to do about it. */
function Friend({ slug, name, state, onChange }: { slug: string; name: string; state: FriendState; onChange: (now: FriendState) => void }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  // Friends see each other's profiles, so asking needs yours on. Said here, with the switch, not as an error to go and solve.
  const { session, refresh } = useSession();
  const off = session.me?.collection.profile === false;
  const [needs, setNeeds] = useState(false);
  const act = (what: Promise<{ friend: FriendState }>) => {
    setBusy(true);
    what
      .then(
        (r) => (onChange(r.friend), setError(''), setAsking(false)),
        (e: Error) => setError(e.message),
      )
      .finally(() => setBusy(false));
  };
  return (
    <div className="friend">
      {state === 'none' && !needs && (
        <button className="btn" disabled={busy} onClick={() => (off ? setNeeds(true) : act(api.befriend(slug)))}>
          <Icon name="plus" /> {t.people.addFriend}
        </button>
      )}
      {needs && (
        <div className="friend-needs">
          <span>{t.people.profileOffToAsk(name)}</span>
          <button
            className="btn btn--primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              api.saveCollection({ profile: true }).then(
                () => (refresh(), setNeeds(false), act(api.befriend(slug))),
                (e: Error) => (setError(e.message), setBusy(false)),
              );
            }}
          >
            {t.people.switchOnAnd(state === 'asking')}
          </button>
          <button className="btn" onClick={() => setNeeds(false)}>
            {t.common.notNow}
          </button>
        </div>
      )}
      {state === 'asked' && (
        <button className="btn" disabled={busy} onClick={() => act(api.unfriend(slug))} aria-label={t.people.takeBackRequest(name)}>
          {t.people.requestedCancel}
        </button>
      )}
      {state === 'asking' && !needs && (
        <>
          <button className="btn btn--primary" disabled={busy} onClick={() => (off ? setNeeds(true) : act(api.befriend(slug)))}>
            {t.people.acceptFriend}
          </button>
          <button className="btn" disabled={busy} onClick={() => act(api.unfriend(slug))}>
            {t.common.notNow}
          </button>
        </>
      )}
      {state === 'friends' &&
        (asking ? (
          <>
            <button className="btn btn--danger" disabled={busy} onClick={() => act(api.unfriend(slug))}>
              {t.people.removeFriend}
            </button>
            <button className="btn" onClick={() => setAsking(false)}>
              {t.people.keep}
            </button>
          </>
        ) : (
          <button className="btn btn--quiet friend-are" onClick={() => setAsking(true)} aria-label={t.people.friendsWith(name)}>
            <Icon name="check" /> {t.common.friends}
          </button>
        ))}
      {error && (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const cardWidth = () => Math.round(Math.min(250, innerWidth * 0.58));

/** What the collection itself may do on its own profile: every part is changed where it is shown. */
export interface OwnProfile {
  /** The profile is switched off: this is what others would see, and nobody does. */
  off: boolean;
  /** With an empty binder there is nothing to choose from: the way to add cards instead. */
  onAdd: () => void;
  onFavourite: () => void;
  onPages: () => void;
  onRename: (name: string) => Promise<void>;
}

/**
 * A profile as it is seen: who they are and their figures beside the favourite card to pick up and
 * turn, then the binder pages they chose to show. Given `own` it is your own, looking exactly as
 * others get it, with the way to change each part beside that part.
 */
export function ProfileView({ p, own, onOpenCard, children }: { p: Profile; own?: OwnProfile; onOpenCard: (id: string, order?: string[]) => void; children?: React.ReactNode }) {
  const [width, setWidth] = useState(cardWidth);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(p.name);
  const [error, setError] = useState('');
  useEffect(() => {
    const onSize = () => setWidth(cardWidth());
    addEventListener('resize', onSize);
    return () => removeEventListener('resize', onSize);
  }, []);
  const fav = p.favourite;
  const cards = useMemo<WishCard[]>(() => [...p.shown, ...(p.favourite && !p.shown.some((c) => c.id === p.favourite!.id) ? [p.favourite] : [])], [p]);
  return (
    <>
      <div className={`profile-top ${fav || (own && p.cards > 0) ? '' : 'profile-top--plain'}`}>
        <div className="profile-who">
          <div className="profile-name">
            <Faces avatars={p.avatars} size={44} />
            {naming && own ? (
              <form
                className="profile-rename"
                onSubmit={(e) => {
                  e.preventDefault();
                  own.onRename(name).then(
                    () => (setNaming(false), setError('')),
                    (err: Error) => setError(err.message),
                  );
                }}
              >
                <input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={40} required autoFocus aria-label={t.people.nameLabel} />
                <button className="btn btn--primary">{t.common.save}</button>
                <button type="button" className="btn" onClick={() => (setNaming(false), setName(p.name), setError(''))}>
                  {t.common.cancel}
                </button>
              </form>
            ) : (
              <h2>
                {p.name}
                {own && (
                  <button className="btn btn--icon btn--quiet profile-edit" onClick={() => (setName(p.name), setNaming(true))} aria-label={t.people.changeName}>
                    <Icon name="edit" />
                  </button>
                )}
              </h2>
            )}
          </div>
          {error && (
            <p className="note note--bad" role="alert">
              {error}
            </p>
          )}
          <dl className="figures">
            <div>
              <dt>{t.people.figCards}</dt>
              <dd>{p.cards.toLocaleString('en-US')}</dd>
            </div>
            <div>
              <dt>{t.people.figSets}</dt>
              <dd>{p.sets.toLocaleString('en-US')}</dd>
            </div>
            {p.value != null && (
              <div>
                <dt>{t.people.figValue}</dt>
                <dd>{money(p.value)}</dd>
              </div>
            )}
          </dl>
          {children}
        </div>
        {own && p.cards === 0 ? null : fav ? (
          <figure className="profile-fav">
            {fav.image ? <HoloCard id={fav.id} image={pic(fav.image, 'high')} name={fav.name} foil={foilFor(fav.rarity, fav.variant)} width={width} /> : <div className="face-blank">{fav.name}</div>}
            <figcaption>
              <small>{t.people.favourite}</small>
              <button className="profile-fav-name" onClick={() => onOpenCard(fav.id)}>
                {fav.name}
              </button>
              <span>
                {fav.setName} · {fav.number}
              </span>
              {own && (
                <button className="btn profile-change" onClick={own.onFavourite}>
                  <Icon name="edit" /> {t.people.change}
                </button>
              )}
            </figcaption>
          </figure>
        ) : (
          own && (
            <button className="profile-fav profile-fav--none" style={{ width }} onClick={own.onFavourite}>
              <Icon name="plus" size={28} />
              <b>{t.people.chooseFavourite}</b>
              <span>{t.people.chooseFavouriteHint}</span>
            </button>
          )
        )}
      </div>
      {own && p.cards === 0 ? (
        <div className="profile-start">
          <b>{t.people.emptyBinder}</b>
          <span>{t.people.emptyBinderHint}</span>
          <button className="btn btn--primary" onClick={own.onAdd}>
            <Icon name="plus" /> {t.people.addToBinder}
          </button>
        </div>
      ) : p.pages.length > 0 ? (
        <section className="profile-pages" aria-label={own ? t.people.pagesYouShow : t.people.pagesTheyShow}>
          <div className="profile-pages-head">
            <h3>{t.people.fromBinder}</h3>
            {own && (
              <button className="btn" onClick={own.onPages}>
                <Icon name="edit" /> {t.people.choosePages}
              </button>
            )}
          </div>
          <DisplayBinder cards={cards} shown={p.pages} hideWorth={p.value == null} onOpen={onOpenCard} />
        </section>
      ) : own ? (
        <button className="profile-pages-none" onClick={own.onPages}>
          <Icon name="pages" size={26} />
          <b>{t.people.choosePagesToShow}</b>
          <span>{t.people.choosePagesHint}</span>
        </button>
      ) : (
        <p className="note profile-none">{t.people.nothingShown(p.name, !!fav)}</p>
      )}
    </>
  );
}

/** Somebody's profile, opened from People: the profile, the friend button, and the whole binder when it is open to you. */
export function ProfilePage({ slug, onClose, onChanged }: { slug: string; onClose: () => void; onChanged: () => void }) {
  useBackLayer(onClose);
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [around, setAround] = useState<string[]>([]);
  const [whole, setWhole] = useState(false);
  const load = useCallback(() => api.profile(slug).then(setP, (e: Error) => setError(e.message)), [slug]);
  useEffect(() => void load(), [load]);
  const openCard = (id: string, order?: string[]) => {
    setAround(order ?? [id]);
    setOpen(id);
  };
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={p ? t.people.profileOf(p.name) : t.people.aProfile}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.app.people}
        </button>
        <span className="where">{t.people.profile}</span>
      </header>
      <div className="sheet-body profile">
        {error && <p className="note note--bad">{error}</p>}
        {!p && !error && <Loader label={t.people.openingProfile} />}
        {p && (
          <ProfileView p={p} onOpenCard={openCard}>
            {!p.you && (
              <div className="profile-acts">
                {p.binder && (
                  <button className="btn btn--primary" onClick={() => setWhole(true)}>
                    <Icon name="pages" /> {t.people.seeWholeBinder}
                  </button>
                )}
                <Friend slug={p.slug} name={p.name} state={p.friend} onChange={() => void load()} />
              </div>
            )}
          </ProfileView>
        )}
      </div>
      {whole && p && <TheirBinder slug={p.slug} onClose={() => setWhole(false)} onChanged={onChanged} />}
      {open && <Detail id={open} around={around} onGo={setOpen} onClose={() => setOpen(null)} onChanged={onChanged} from={p && !p.you ? p.name : undefined} />}
    </div>
  );
}

function Row({ p, onOpen }: { p: Person; onOpen: () => void }) {
  const about = t.people.about(p.cards, num(p.cards), p.sets, num(p.sets));
  const cards = [...(p.favourite ? [p.favourite] : []), ...p.preview].slice(0, 4);
  return (
    <li>
      <button className="person" onClick={onOpen} aria-label={t.people.rowLabel(p.name, about, p.value != null ? money(p.value) : null)}>
        <Faces avatars={p.avatars} />
        <span className="person-name">
          <b>{p.name}</b>
          <small>{about}</small>
        </span>
        <span className="person-cards" aria-hidden>
          {cards.map((c) => (
            <img key={c.id} src={pic(c.image, 'low')} onError={otherPicture(c.id)} alt="" loading="lazy" draggable={false} />
          ))}
        </span>
        <b className="person-value">{p.value != null ? money(p.value) : ''}</b>
        <Icon name="right" />
      </button>
    </li>
  );
}

/**
 * People, one of the main screens (owner, 24 Dec: other people's binders were "too hidden"): you
 * at the top, then requests to answer, your friends, and everyone else who shows a profile. A tap
 * on anyone opens their profile with the pages they show; their whole binder is one more.
 * `onCount` tells the tab how many requests are waiting.
 */
export function PeopleTab({ onChanged, onYou, onCount, waiting, onAdmin }: { onChanged: () => void; onYou: () => void; onCount: (asking: number) => void; waiting?: number | null; onAdmin?: () => void }) {
  const { session } = useSession();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  // The people who build these same lists with you: not friends (friends are other collections), so they get their own mark.
  const [house, setHouse] = useState<Household | null>(null);
  useEffect(() => void api.household().then(setHouse, () => {}), []);
  const [find, setFind] = useState('');
  const load = useCallback(
    () =>
      api.people().then(
        (all) => {
          setPeople(all);
          onCount(all.filter((p) => p.friend === 'asking').length);
        },
        (e: Error) => setError(e.message),
      ),
    [onCount],
  );
  useEffect(() => void load(), [load]);
  const me = session.me;
  const mine = me?.collection;
  const words = find.toLowerCase().trim();
  const named = people?.filter((p) => !words || p.name.toLowerCase().includes(words)) ?? [];
  const asking = people?.filter((p) => p.friend === 'asking') ?? [];
  const friends = named.filter((p) => p.friend === 'friends');
  const rest = named.filter((p) => p.friend !== 'friends' && p.friend !== 'asking');
  const sharers = (house?.members ?? []).filter((m) => !m.you);
  const answer = (slug: string, yes: boolean) => void (yes ? api.befriend(slug) : api.unfriend(slug)).then(load, (e: Error) => setError(e.message));
  return (
    <main className="people">
      {mine && (
        <button className="people-you-row" onClick={onYou}>
          <Avatar src={me.avatar} size={44} />
          <span className="people-you-name">
            <b>{mine.name}</b>
            <small>{mine.profile ? t.people.yourProfileShown : t.people.yourProfileNotShown}</small>
          </span>
          <span className="people-you-go">{mine.profile ? t.people.view : t.people.setUp}</span>
          <Icon name="right" />
        </button>
      )}
      {/* Only the site's admin gets this: the way to who can sign in, with how many are waiting (owner, 25 Dec 2026: it was too far inside You). */}
      {onAdmin && (
        <button className="people-you-row people-admin" onClick={onAdmin}>
          <span className="people-you-name">
            <b>{t.people.adminRow}</b>
            <small>{waiting ? t.people.waitingApproval(waiting) : t.people.nobodyWaiting}</small>
          </span>
          {!!waiting && <i className="you-dot" aria-hidden />}
          <span className="people-you-go">{t.people.open}</span>
          <Icon name="right" />
        </button>
      )}
      {error && <p className="note note--bad">{error}</p>}
      {!people && !error && <Placeholders kind="rows" count={3} />}
      {sharers.length > 0 && (
        <section className="people-part">
          <h3>{t.people.sharingYourLists}</h3>
          <ul className="people-sharers">
            {sharers.map((m) => (
              <li key={m.id}>
                <Avatar src={m.avatar} size={32} />
                <b>{m.name}</b>
                <small>
                  <Icon name="pages" size="1em" /> {t.people.sameLists}
                </small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(people?.length ?? 0) > 7 && <SearchBox value={find} onChange={setFind} placeholder={t.people.findByName} label={t.people.findByName} />}
      {asking.length > 0 && (
        <section className="people-part">
          <h3>{t.people.wantsFriends}</h3>
          <ul className="people-asks">
            {asking.map((p) => (
              <li key={p.slug}>
                <button className="people-ask-who" onClick={() => setOpen(p.slug)}>
                  <Faces avatars={p.avatars} />
                  <b>{p.name}</b>
                </button>
                <button className="btn btn--primary" onClick={() => answer(p.slug, true)}>
                  {t.people.accept}
                </button>
                <button className="btn" onClick={() => answer(p.slug, false)}>
                  {t.common.decline}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {friends.length > 0 && (
        <section className="people-part">
          <h3>{t.common.friends}</h3>
          <ul className="people-rows">
            {friends.map((p) => (
              <Row key={p.slug} p={p} onOpen={() => setOpen(p.slug)} />
            ))}
          </ul>
        </section>
      )}
      {rest.length > 0 && (
        <section className="people-part">
          <h3>{friends.length > 0 || asking.length > 0 ? t.people.everyoneElse : t.people.everyoneHere}</h3>
          <ul className="people-rows">
            {rest.map((p) => (
              <Row key={p.slug} p={p} onOpen={() => setOpen(p.slug)} />
            ))}
          </ul>
        </section>
      )}
      {words && friends.length + rest.length === 0 && <p className="note">{t.people.nobodyByName}</p>}
      {people?.length === 0 && (
        <div className="empty empty--start">
          <span className="empty-cards" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <b>{t.people.nobodyYet}</b>
          <p>{t.people.nobodyYetHint}</p>
        </div>
      )}
      {open && (
        <ProfilePage
          slug={open}
          onClose={() => {
            setOpen(null);
            void load();
          }}
          onChanged={onChanged}
        />
      )}
    </main>
  );
}
