import { Loader, Placeholders } from './Loading.tsx';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '../shared/types.ts';
import { repoLink } from './site.ts';
import { api, onLocked } from './api.ts';
import { AboutDialog } from './About.tsx';
import { App } from './App.tsx';
import { HoloCard } from './HoloCard.tsx';
import { GithubMark, GoogleMark, Icon } from './Icon.tsx';
import { LangLink } from './i18n/LangPick.tsx';
import { t, useLang } from './i18n/index.ts';
import { JoinOffered } from './Join.tsx';
import { pendingJoin } from './join.ts';
import { SessionContext } from './me.ts';

/** The one card on the sign-in page, loaded from the card database like every other picture; nothing of it is kept in the code. */
const DEMO = { id: 'swsh12.5-GG20', name: 'Latias', image: 'https://assets.tcgdex.net/en/swsh/swsh12.5/GG20/high.webp' };

/** Why the door is showing again after a try with GitHub, read from the address and then taken out of it. */
function cameBack(): '' | 'denied' | 'failed' {
  const q = new URLSearchParams(location.search);
  const why = q.get('denied') === '1' ? 'denied' : q.get('signin') === 'failed' ? 'failed' : '';
  if (why) history.replaceState(history.state, '', location.pathname);
  return why;
}

const bold = (text: string) => <b>{text}</b>;

/** Shows the lists, or the sign-in page when the server says this device isn't signed in. */
export function Door() {
  // The whole app draws again when the language changes: everything inside reads `t` as it draws.
  useLang();
  const [session, setSession] = useState<Session | null>(null);
  const [locked, setLocked] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [why] = useState(cameBack);
  const [note, setNote] = useState('');
  const [asked, setAsked] = useState<NonNullable<Session['asking']>['status'] | null>(null);
  const [about, setAbout] = useState(false);
  // Every hook sits above the early returns below: one placed after them crashed the signed-out page (25 Dec 2026).
  const [other, setOther] = useState(false);
  // An invite link to share someone's lists was opened in this tab (see join.ts).
  const [invited, setInvited] = useState(() => !!pendingJoin());

  const read = useCallback(
    () =>
      api.session().then(
        (s) => {
          setSession(s);
          setLocked(s.locked);
        },
        // The server can't be reached: show the lists' own "couldn't reach the server" instead of a sign-in page.
        () => setLocked((was) => was ?? false),
      ),
    [],
  );
  useEffect(() => {
    onLocked.fn = () => setLocked(true);
    void read();
  }, [read]);

  if (locked === null) return <Loader label={t.door.opening} />;
  if (!locked) {
    const known: Session = session ?? { locked: false, hasPassword: false, github: false, me: null, careful: false };
    return (
      <SessionContext.Provider value={{ session: known, refresh: () => void read() }}>
        <App />
      </SessionContext.Provider>
    );
  }
  const github = !!session?.github;
  const google = !!session?.google;
  // Someone who signed in but isn't invited: they can ask to join, and see what became of asking.
  const asking = session?.asking ?? null;
  const standing = asked ?? asking?.status ?? null;
  // Before the first answer, and for a server from before accounts, the password form is what there is.
  // With GitHub sign-in on, the password is the owners' own way in and isn't shown to visitors:
  // it only appears at /#family (a bookmark for the household).
  const hasPassword = (session?.hasPassword ?? true) && ((!github && !google) || location.hash === '#family');
  // Waiting to be approved: the page says so plainly and keeps the sign-in buttons out of the way, so it doesn't look like signing in failed.
  const waits = !!asking && standing === 'pending' && !other && !invited;
  return (
    <div className="landing">
      {/* The page a stranger lands on (owner, 25 Dec 2026): what this is and a card to turn, with signing in kept plain and first on a phone. */}
      <header className="landing-head">
        <h1>P Cards</h1>
        <p>{t.door.tagline}</p>
      </header>
    <div className="door">
      <h2>{waits ? t.door.almostThere : t.door.signIn}</h2>
      {invited && !asking && (
        <p className="door-said" role="status">
          {t.door.invited(bold)}
        </p>
      )}
      {invited && asking && <JoinOffered bare onJoined={() => void read()} onGone={() => setInvited(false)} />}
      {why === 'denied' && !asking && !invited && (
        <p className="door-said" role="alert">
          {t.door.notOnList(bold)}
        </p>
      )}
      {asking && !invited && standing === 'new' && (
        <form
          className="door-form door-ask"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            api
              .join(note)
              .then((r) => {
                setError('');
                setAsked(r.status);
              })
              .catch((err: Error) => setError(err.message))
              .finally(() => setBusy(false));
          }}
        >
          <p className="door-said" role="status">
            {t.door.notOnListYet(bold, asking.name)}
          </p>
          <label className="field">
            <span>{t.door.noteLabel}</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t.door.notePlaceholder} autoComplete="off" />
          </label>
          {error && (
            <p className="note note--bad" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn--primary" disabled={busy}>
            {busy ? t.door.sending : t.door.askToJoin}
          </button>
        </form>
      )}
      {waits && (
        <div className="door-wait" role="status">
          <span className="door-wait-who">
            {asking.avatar ? <img src={asking.avatar} alt="" width={40} height={40} referrerPolicy="no-referrer" /> : null}
            <b>{t.door.onWaitingList(asking.name)}</b>
          </span>
          <p>{t.door.waitText}</p>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => (setBusy(true), void read().finally(() => setBusy(false)))}>
            {busy ? t.door.checking : t.door.checkAgain}
          </button>
          {repoLink && (
            <p>
              {t.door.hurry((text) => (
                <a href={`${repoLink}/issues/new?template=access.yml`} target="_blank" rel="noopener noreferrer">
                  {text}
                </a>
              ))}
            </p>
          )}
          <button type="button" className="door-about" onClick={() => setOther(true)}>
            {t.door.otherAccount}
          </button>
        </div>
      )}
      {asking && standing === 'approved' && (
        <p className="door-said" role="status">
          {t.door.approved(bold)}
        </p>
      )}
      {asking && standing === 'declined' && (
        <p className="door-said" role="status">
          {t.door.declined(bold)}
        </p>
      )}
      {why === 'failed' && (
        <p className="note note--bad" role="alert">
          {t.door.failed}
        </p>
      )}
      {github && !waits && (
        <a className={`btn door-github ${asking && (standing === 'new' || standing === 'pending' || standing === 'declined') ? '' : 'btn--primary'}`} href="/api/auth/github">
          <GithubMark /> {asking && (standing === 'new' || standing === 'pending') ? t.door.githubAgain : t.door.github}
        </a>
      )}
      {google && !waits && (
        <a className={`btn door-github ${github || (asking && standing !== 'approved') ? '' : 'btn--primary'}`} href="/api/auth/google">
          <GoogleMark /> {t.door.google}
        </a>
      )}
      {(github || google) && hasPassword && !waits && <p className="door-or">{t.door.orPassword}</p>}
      {hasPassword && !waits && (
        <form
          className="door-form"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            api
              .login(password)
              .then(() => {
                setError('');
                setPassword('');
                return read();
              })
              .catch((err: Error) => setError(err.message))
              .finally(() => setBusy(false));
          }}
        >
          <label className="field">
            <span>{t.door.password}</span>
            <input type="password" name="password" autoComplete="current-password" autoFocus={!github && !google} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && (
            <p className="note note--bad" role="alert">
              {error}
            </p>
          )}
          <button className={`btn ${github || google ? '' : 'btn--primary'}`} disabled={busy}>
            {busy ? t.door.checking : t.door.open}
          </button>
        </form>
      )}
      <footer className="door-foot">
        <p>{t.about.unofficial}</p>
        <button type="button" className="door-about" onClick={() => setAbout(true)}>
          {t.door.aboutLink}
        </button>
        <LangLink />
      </footer>
      {about && <AboutDialog onClose={() => setAbout(false)} />}
    </div>
      <section className="landing-more" aria-label={t.door.whatItDoes}>
        <div className="landing-demo">
          <HoloCard id={DEMO.id} image={DEMO.image} name={DEMO.name} foil="full" width={Math.round(Math.min(230, innerWidth * 0.5, innerWidth >= 900 ? Math.max(150, innerHeight * 0.3) : 230))} />
          <small>{t.door.demoHint}</small>
        </div>
        <ul className="landing-points">
          <li>
            <Icon name="search" />
            <span>{t.door.pointFind(bold)}</span>
          </li>
          <li>
            <Icon name="tag" />
            <span>{t.door.pointPrices(bold)}</span>
          </li>
          <li>
            <Icon name="scan" />
            <span>{t.door.pointScan(bold)}</span>
          </li>
          <li>
            <Icon name="pages" />
            <span>{t.door.pointPages(bold)}</span>
          </li>
        </ul>
        <p className="landing-by">
          {t.door.by((text) => (
            <a href="https://moseszhao.com" target="_blank" rel="noopener">
              {text}
            </a>
          ))}
        </p>
      </section>
    </div>
  );
}
