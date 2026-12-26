import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AdminPeople, BinderFor, Household, Profile } from '../shared/types.ts';
import { api } from './api.ts';
import { goBack, useBackLayer } from './back.ts';
import { Detail } from './Detail.tsx';
import { shortDate } from './format.ts';
import { t } from './i18n/index.ts';
import { Icon } from './Icon.tsx';
import { joinLink } from './join.ts';
import { Loader } from './Loading.tsx';
import { useSession } from './me.ts';
import { ProfileView } from './People.tsx';
import { Avatar } from './Settings.tsx';
import { PickFavourite, ShowcaseFromProfile } from './Showcase.tsx';

/**
 * "You" (owner, 24 Dec 2026: "a place specific for user management", and after using it: your own
 * favourite card "is just a small card there"). It opens on your own profile exactly as other
 * members see it, the favourite card large and the shown pages under it, and each part is changed
 * where it is: the name, the favourite card, the pages. Under the profile are rows, each its own
 * screen: who sees what, sharing these lists, the account; and for admins, who can sign in. (Other
 * people are the People tab.) Settings keeps only the device and the app.
 */

const WHO: BinderFor[] = ['nobody', 'friends', 'everyone'];



/** The admin's screen: who can sign in. Opened from You and, for admins, from the top of People. The server checks the admin on every call. */
export function AdminPage({ back, onClose }: { back: string; onClose: () => void }) {
  return (
    <SubPage title={t.you.whoCanSignIn} back={back} onClose={onClose}>
      <Invites />
    </SubPage>
  );
}

/** One of You's second-level screens. */
function SubPage({ title, back = t.common.you, onClose, children }: { title: string; back?: string; onClose: () => void; children: React.ReactNode }) {
  useBackLayer(onClose);
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {back}
        </button>
        <span className="where">{title}</span>
      </header>
      <div className="sheet-body you">{children}</div>
    </div>
  );
}

/** Who sees what: the profile itself, the whole binder, and what it is worth. */
function Privacy({ onChanged }: { onChanged: () => void }) {
  const { session, refresh } = useSession();
  const [error, setError] = useState('');
  const c = session.me?.collection;
  if (!c) return null;
  const save = (patch: Parameters<typeof api.saveCollection>[0]) =>
    api.saveCollection(patch).then(
      () => (setError(''), refresh(), onChanged()),
      (e: Error) => setError(e.message),
    );
  return (
    <section className="field you-part" id="who-sees-what">
      <h3>{t.you.whoSeesWhat}</h3>
      <button type="button" className="switch-row" role="switch" aria-checked={c.profile} onClick={() => void save({ profile: !c.profile })}>
        <span>
          <b>{t.you.showProfile}</b>
          <small>{c.profile ? t.you.profileOn : t.you.profileOff}</small>
        </span>
        <i className="switch" aria-hidden />
      </button>
      <div className="sub">
        <b className="sub-title">{t.you.wholeBinder}</b>
        <div className="seg" role="group" aria-label={t.you.whoWholeBinder}>
          {WHO.map((w) => (
            <button type="button" key={w} className={c.binderFor === w ? 'on' : ''} aria-pressed={c.binderFor === w} onClick={() => void save({ binderFor: w })}>
              {t.you.binderFor[w]}
            </button>
          ))}
        </div>
        <small>{t.you.binderForSays[c.binderFor]}</small>
      </div>
      <button type="button" className="switch-row" role="switch" aria-checked={c.showValue} onClick={() => void save({ showValue: !c.showValue })}>
        <span>
          <b>{t.you.showWorth}</b>
          <small>{c.showValue ? t.you.worthOn : t.you.worthOff}</small>
        </span>
        <i className="switch" aria-hidden />
      </button>
      <small className="you-never">{t.you.never(!c.profile)}</small>
      {error && (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

type Part = '' | 'admin';

export function You({ onClose, onChanged, onAdd }: { onClose: () => void; onChanged: () => void; onAdd: () => void }) {
  useBackLayer(onClose);
  const { session, refresh } = useSession();
  const me = session.me;
  const c = me?.collection;
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [house, setHouse] = useState<Household | null>(null);
  const [part, setPart] = useState<Part>('');
  const [picking, setPicking] = useState<'' | 'favourite' | 'pages'>('');
  const [open, setOpen] = useState<string | null>(null);
  const [around, setAround] = useState<string[]>([]);
  const slug = c?.slug;
  const load = useCallback(() => {
    if (!slug) return;
    api.profile(slug).then(setP, (e: Error) => setError(e.message));
    api.household().then(setHouse, () => {});
  }, [slug]);
  useEffect(load, [load]);
  // The site's admin part is its own screen; here is only the way in, with how many are waiting.
  const isAdmin = !!me?.admin && (session.github || !!session.google);
  const [waiting, setWaiting] = useState<number | null>(null);
  const countWaiting = useCallback(() => void (isAdmin && api.adminPeople().then((a) => setWaiting(a.requests?.length ?? 0), () => {})), [isAdmin]);
  useEffect(countWaiting, [countWaiting]);
  if (!me || !c) return null;
  const save = (patch: Parameters<typeof api.saveCollection>[0]) => api.saveCollection(patch).then(() => (refresh(), load()));
  const sharers = house?.members ?? [];
  const rows: { part: Part; title: string; says: string; mark?: boolean }[] = [
    ...(isAdmin ? [{ part: 'admin' as Part, title: t.you.adminTitle, says: waiting == null ? t.you.adminWhat : waiting === 0 ? t.you.nobodyWaiting : t.you.waitingToJoin(waiting), mark: !!waiting }] : []),
  ];
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={t.you.label}>
      <header className="sheet-bar">
        <button className="btn" onClick={goBack}>
          <Icon name="back" /> {t.common.back}
        </button>
      </header>
      <div className="sheet-body profile you-profile">
        {error && <p className="note note--bad">{error}</p>}
        {!p && !error && <Loader label={t.you.openingProfile} />}
        {p && (
          <>
            {c.profile ? (
              <p className="you-state">
                <Icon name="check" size="1em" /> {t.you.visible}
              </p>
            ) : (
              <div className="you-state you-state--off">
                <span>
                  {t.you.off()}
                  <small>{t.you.whenOn(c.binderFor, c.showValue)}</small>
                </span>
                <button className="btn btn--primary" onClick={() => void save({ profile: true }).catch((e: Error) => setError(e.message))}>
                  {t.you.showProfile}
                </button>
              </div>
            )}
            <ProfileView
              p={p}
              own={{ off: !c.profile, onAdd, onFavourite: () => setPicking('favourite'), onPages: () => setPicking('pages'), onRename: (name) => save({ name }) }}
              onOpenCard={(id, order) => {
                setAround(order ?? [id]);
                setOpen(id);
              }}
            />
            {/* Everything about you is on this one screen (owner, 25 Dec 2026: rows that opened more screens "feel nested"). */}
            <div className="you-flat">
              <Privacy onChanged={load} />
              <Sharing onChanged={load} />
            </div>
            <ul className="you-rows you-menu">
              {rows.map((r) => (
                <li key={r.part}>
                  <button type="button" className="you-who" onClick={() => setPart(r.part)}>
                    <span className="who-name">
                      <b>{r.title}</b>
                      <small>{r.says}</small>
                    </span>
                    {r.mark && <i className="you-dot" aria-hidden />}
                    <Icon name="right" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="you-flat">
              <Account alone={sharers.length < 2} />
            </div>
          </>
        )}
      </div>
      {part === 'admin' && <AdminPage back={t.common.you} onClose={() => (setPart(''), countWaiting())} />}
      {picking === 'favourite' && createPortal(<PickFavourite now={c.favourite} onPick={(id) => void save({ favourite: id }).catch((e: Error) => setError(e.message))} onClose={() => setPicking('')} />, document.body)}
      {picking === 'pages' && createPortal(<ShowcaseFromProfile onClose={() => setPicking('')} onSaved={load} />, document.body)}
      {open && <Detail id={open} around={around} onGo={setOpen} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </div>
  );
}

/** Who shares these lists, the link that lets one more person in, and the way out. */
function Sharing({ onChanged }: { onChanged: () => void }) {
  const { session, refresh } = useSession();
  const [house, setHouse] = useState<Household | null>(null);
  const [token, setToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  // The one message this part writes itself, kept as a flag so it follows the language.
  const [cantCopy, setCantCopy] = useState(false);
  const took = (p: Promise<Household & { token?: string }>) =>
    p.then(
      (h) => {
        setHouse(h);
        setToken(h.token ?? '');
        setCopied(false);
        setError('');
        setCantCopy(false);
        onChanged();
      },
      (e: Error) => setError(e.message),
    );
  useEffect(() => void api.household().then(setHouse, (e: Error) => setError(e.message)), []);
  if (!house || !session.me || (!house.canInvite && house.members.length < 2)) return null;
  const link = token ? joinLink(token) : '';
  return (
    <section className="field you-part">
      <h3>{t.you.sharing}</h3>
      <small>{house.members.length > 1 ? t.you.sharingMany : t.you.sharingAlone}</small>
      {house.members.length > 1 && (
        <b className="sub-title">{t.you.members}</b>
      )}
      {house.members.length > 1 && (
        <ul className="people-list people-list--plain" aria-label={t.you.sharers}>
          {house.members.map((m) => (
            <li key={m.id}>
              <Avatar src={m.avatar} size={28} />
              <span className="who-name">
                <b>{m.name}</b>
              </span>
              {m.you && <small className="people-you">{t.common.you}</small>}
            </li>
          ))}
        </ul>
      )}
      {token ? (
        <>
          <div className="name-row">
            <input readOnly value={link} aria-label={t.you.inviteLink} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn--primary" onClick={() => void navigator.clipboard.writeText(link).then(() => (setCopied(true), setCantCopy(false)), () => setCantCopy(true))}>
              {copied ? t.you.copied : t.you.copy}
            </button>
          </div>
          <small>{t.you.linkOnce}</small>
        </>
      ) : house.link ? (
        <div className="sub">
          <b className="sub-title">{t.you.activeLink}</b>
          <small>{t.you.activeLinkSays(shortDate(house.link.expires.slice(0, 10)))}</small>
          <div className="pair">
            <button type="button" className="btn" onClick={() => void took(api.makeLink())}>
              {t.you.replaceLink}
            </button>
            <button type="button" className="btn btn--bad" onClick={() => void took(api.dropLink())}>
              {t.you.cancelLink}
            </button>
          </div>
        </div>
      ) : (
        house.canInvite && (
          <button type="button" className="btn" style={{ justifySelf: 'start' }} onClick={() => void took(api.makeLink())}>
            <Icon name="plus" /> {t.you.makeLink}
          </button>
        )
      )}
      {house.canLeave && <hr className="you-rule" />}
      {house.canLeave &&
        (leaving ? (
          <div className="pair">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() =>
                void api.leave().then(
                  () => (refresh(), location.reload()),
                  (e: Error) => setError(e.message),
                )
              }
            >
              {t.you.leaveConfirm}
            </button>
            <button type="button" className="btn" onClick={() => setLeaving(false)}>
              {t.you.stayInLists}
            </button>
          </div>
        ) : (
          <div className="who">
            <span className="who-name">
              <b>{t.you.leaveLists}</b>
              <small>{t.you.leaveSays}</small>
            </span>
            <button type="button" className="btn btn--bad" onClick={() => setLeaving(true)}>
              {t.you.leave}
            </button>
          </div>
        ))}
      {(error || cantCopy) && (
        <p className="note note--bad" role="alert">
          {error || t.you.copyFromBox}
        </p>
      )}
    </section>
  );
}

/** The danger zone, last on the screen: deleting the account for good (the username typed out, so it can't happen by a slip). Signing out is in the bar at the top. */
function Account({ alone }: { alone: boolean }) {
  const { session } = useSession();
  const me = session.me;
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  if (!me?.login) return null;
  return (
    <section className="field you-part you-danger">
      <h3>{t.you.danger}</h3>
      {!deleting && (
        <div className="who">
          <span className="who-name">
            <b>{t.you.deleteAccount}</b>
            <small>{t.you.signedInAs(me.login)}</small>
          </span>
          <button type="button" className="btn btn--bad" onClick={() => setDeleting(true)}>
            {t.you.delete}
          </button>
        </div>
      )}
      {me.login &&
        (deleting ? (
          <form
            className="sub"
            onSubmit={(e) => {
              e.preventDefault();
              api.deleteAccount(typed).then(
                () => location.reload(),
                (err: Error) => setError(err.message),
              );
            }}
          >
            <span>{alone ? t.you.deleteAlone : t.you.deleteShared}</span>
            <div className="name-row">
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={me.login} aria-label={t.you.typeUsername} autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
              <button className="btn btn--danger" disabled={typed.trim().toLowerCase() !== me.login.toLowerCase()}>
                {t.you.delete}
              </button>
            </div>
            <small>
              {t.you.typeToConfirm(me.login, (text) => (
                <button type="button" className="link-inline" onClick={() => (setDeleting(false), setError(''))}>
                  {text}
                </button>
              ))}
            </small>
          </form>
        ) : null)}
      {error && (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** For admins: invite people by GitHub username, answer those who asked to join, and see who can sign in. The server checks the admin on every one of these. */
function Invites() {
  const [people, setPeople] = useState<AdminPeople | null>(null);
  const [login, setLogin] = useState('');
  const [join, setJoin] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<number | null>(null);
  const took = (p: Promise<AdminPeople>) =>
    p.then(
      (all) => {
        setPeople(all);
        setError('');
        setAsking(null);
        return true;
      },
      (e: Error) => {
        setError(e.message);
        return false;
      },
    );
  useEffect(() => void took(api.adminPeople()), []);
  return (
    <form
      className="field you-part you-part--first"
      onSubmit={(e) => {
        e.preventDefault();
        void took(api.invite(login, join)).then((ok) => ok && setLogin(''));
      }}
    >
      {people?.signup && (
        <>
          <h3>{t.you.newPeople}</h3>
          {people.signup.capHit && (
            <p className="note" role="status">
              {t.you.capHit(people.signup.cap)}
            </p>
          )}
          <button
            type="button"
            className="switch-row"
            role="switch"
            aria-checked={people.signup.approval}
            disabled={people.signup.approval && people.signup.people >= people.signup.cap}
            onClick={() => void took(api.setApproval(!people.signup!.approval))}
          >
            <span>
              <b>{t.you.approveFirst}</b>
              <small>{t.you.approvalSays(people.signup.approval, people.signup.people, people.signup.cap)}</small>
            </span>
            <i className="switch" aria-hidden />
          </button>
          <hr className="you-rule" />
        </>
      )}
      <h3>{t.you.inviteSomeone}</h3>
      <small>{t.you.inviteOnly}</small>
      <div className="sub">
        <span>{t.you.whatTheyGet}</span>
        <div className="seg seg--fit" role="group" aria-label={t.you.whatTheyGet}>
          <button type="button" className={join ? '' : 'on'} aria-pressed={!join} onClick={() => setJoin(false)}>
            {t.you.ownLists}
          </button>
          <button type="button" className={join ? 'on' : ''} aria-pressed={join} onClick={() => setJoin(true)}>
            {t.you.shareMine}
          </button>
        </div>
        {join && <small>{t.you.shareMineSays}</small>}
      </div>
      <div className="name-row">
        <input value={login} onChange={(e) => setLogin(e.target.value)} placeholder={t.you.githubUsername} aria-label={t.you.githubToInvite} autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
        <button className="btn">{join ? t.you.inviteToMine : t.you.invite}</button>
      </div>
      {error && (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      )}
      {people && (people.requests?.length ?? 0) > 0 && (
        <div className="sub you-asked">
          <b className="sub-title">{t.you.askedToJoin}</b>
          <small>{t.you.approvingGives}</small>
        </div>
      )}
      {people && (people.requests?.length ?? 0) > 0 && (
        <ul className="people-list people-asked" aria-label={t.you.askedToJoin}>
          {people.requests!.map((r) => (
            <li key={r.id}>
              <Avatar src={r.avatar} size={28} />
              <span className="who-name">
                <b>{r.name}</b>
                <small>{t.you.asked(shortDate(r.askedAt.slice(0, 10)), r.via === 'google' ? 'Google' : 'GitHub')}</small>
                {r.note && <span className="who-note">{r.note}</span>}
              </span>
              <span className="people-acts">
                <button type="button" className="btn" onClick={() => void took(api.decide(r.id, 'approve'))}>
                  {t.you.approve}
                </button>
                <button type="button" className="btn" onClick={() => void took(api.decide(r.id, 'decline'))}>
                  {t.common.decline}
                </button>
                <button type="button" className="btn btn--quiet" onClick={() => void took(api.decide(r.id, 'block'))}>
                  {t.you.block}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {people && (people.blocked?.length ?? 0) > 0 && (
        <ul className="people-list" aria-label={t.you.blockedList}>
          {people.blocked!.map((r) => (
            <li key={r.id}>
              <Avatar src={null} size={28} />
              <span className="who-name">
                <b>{r.name}</b>
                <small>{t.you.blocked(r.via === 'google' ? 'Google' : 'GitHub')}</small>
              </span>
              <button type="button" className="btn btn--quiet" onClick={() => void took(api.unblock(r.id))}>
                {t.you.unblock}
              </button>
            </li>
          ))}
        </ul>
      )}
      {people && people.invites.length > 0 && (
        <ul className="people-list" aria-label={t.you.invitedList}>
          {people.invites.map((i) => (
            <li key={i.login}>
              <Avatar src={null} size={28} />
              <span className="who-name">
                <b>{i.login}</b>
                <small>{i.joins ? t.you.invitedToShare(i.joins) : t.you.invitedOwn}</small>
              </span>
              <button type="button" className="btn btn--quiet" aria-label={t.you.takeBackInvite(i.login)} onClick={() => void took(api.uninvite(i.login))}>
                {t.you.cancelInvite}
              </button>
            </li>
          ))}
        </ul>
      )}
      {people && people.users.length > 0 && (
        <ul className="people-list" aria-label={t.you.usersList}>
          {people.users.map((u) => (
            <li key={u.id}>
              <Avatar src={u.avatar} size={28} />
              <span className="who-name">
                <b>{u.login}</b>
                <small>{t.you.userLine(u.collection, u.cards, u.lastSeen ? shortDate(u.lastSeen.slice(0, 10)) : null)}</small>
              </span>
              {u.you ? (
                <small className="people-you">{t.common.you}</small>
              ) : asking === u.id ? (
                <>
                  <span className="people-acts">
                    <button type="button" className="btn btn--danger" onClick={() => void took(api.removeUser(u.id, true))}>
                      {t.you.removeWithLists}
                    </button>
                    <button type="button" className="btn" onClick={() => void took(api.removeUser(u.id))}>
                      {t.you.removeKeepLists}
                    </button>
                    <button type="button" className="btn" onClick={() => setAsking(null)}>
                      {t.you.keep}
                    </button>
                  </span>
                </>
              ) : (
                <button type="button" className="btn btn--quiet" aria-label={t.you.removeWho(u.login)} onClick={() => setAsking(u.id)}>
                  {t.you.remove}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

