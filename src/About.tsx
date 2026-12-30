import { GithubMark, Icon } from './Icon.tsx';
import { goBack, useBackLayer } from './back.ts';
import { t } from './i18n/index.ts';
import { DIM, useDim } from './theme.ts';
import { DONATE_URL, MIN_AGE, repoLink } from './site.ts';

/**
 * The small print, each part a plain heading over a sentence or two. PRIVACY.md and TERMS.md in the
 * repository say the same things at more length: change them together. The words are in i18n (welcome.tsx).
 */
function SmallPrint() {
  const w = t.about;
  return (
    <dl className="about">
      <dt>{w.pricesTitle}</dt>
      <dd>{w.prices}</dd>
      <dt>{w.packsTitle}</dt>
      <dd>{w.packs}</dd>
      <dt>{w.keptTitle}</dt>
      <dd>{w.kept}</dd>
      <dt>{w.othersTitle}</dt>
      <dd>{w.others}</dd>
      <dt>{w.leavingTitle}</dt>
      <dd>{w.leaving(!!repoLink)}</dd>
      <dt>{w.ageTitle}</dt>
      <dd>{w.age(MIN_AGE)}</dd>
      <dt>{w.namesTitle}</dt>
      <dd>{w.names}</dd>
    </dl>
  );
}

/** The coffee button: Buy Me a Coffee's yellow, with a cup drawn here. */
function Coffee() {
  return (
    <a className="btn btn--coffee" href={DONATE_URL} target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z" />
        <path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17" />
        <path d="M9 3v3M13 3v3" />
      </svg>
      {t.about.support}
    </a>
  );
}

/** The code on GitHub, once the repository is public. */
function Code() {
  if (!repoLink) return null;
  return (
    <a className="btn" href={repoLink} target="_blank" rel="noopener noreferrer">
      <GithubMark /> {t.about.viewOnGithub}
    </a>
  );
}

/** "Hosting costs a little", for the About dialog on the door: one quiet line, the voluntary page, and the code. */
function KeepAlive() {
  return (
    <p className="about-alive">
      {t.about.alive}
      <span className="about-alive-acts">
        <Coffee />
        <Code />
      </span>
    </p>
  );
}

/**
 * The same line as its own part of Settings, just under Install, where someone who opens Settings
 * sees it without scrolling far (the owner's choice, 25 Dec 2026). Never a pop-up.
 */
export function SupportField() {
  return (
    <div className="field">
      <span>{t.about.supportTitle}</span>
      <small>{t.about.alive}</small>
      <span className="about-alive-acts">
        <Coffee />
        <Code />
      </span>
    </div>
  );
}

/** The About section of Settings: what the site is in two lines, the rest folded away. */
export function AboutField() {
  return (
    <div className="field">
      <span>{t.about.title}</span>
      <small>{t.about.intro}</small>
      <details className="nick-all">
        <summary>{t.about.smallPrint}</summary>
        <SmallPrint />
      </details>
    </div>
  );
}

/** The same text for someone who hasn't signed in yet, opened from the door. */
export function AboutDialog({ onClose }: { onClose: () => void }) {
  useBackLayer(onClose);
  useDim(DIM.veil);
  return (
    <div className="veil" onClick={goBack}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={t.about.dialogLabel} onClick={(e) => e.stopPropagation()}>
        <header className="dialog-head">
          <h2>{t.about.title}</h2>
          <button className="btn btn--icon" onClick={goBack} aria-label={t.common.close}>
            <Icon name="close" />
          </button>
        </header>
        <div className="field">
          <small>{t.about.introDoor}</small>
          <SmallPrint />
          <KeepAlive />
        </div>
        <button className="btn dialog-done" onClick={goBack}>
          {t.common.done}
        </button>
      </div>
    </div>
  );
}
