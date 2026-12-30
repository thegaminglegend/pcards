import { useEffect, useState } from 'react';
import { AboutField, SupportField } from './About.tsx';
import { forgetTour } from './Tour.tsx';
import { Icon } from './Icon.tsx';
import { useSession } from './me.ts';
import { goBack, useBackLayer } from './back.ts';
import { useInstall } from './install.ts';
import { DIM, savedTheme, setTheme, useDim, type Theme } from './theme.ts';
import { t } from './i18n/index.ts';
import { LangPick } from './i18n/LangPick.tsx';

const THEMES: Theme[] = ['system', 'light', 'dark'];

/** Somebody's GitHub picture, or a drawn head when there is none (the shared password has no picture). */
export function Avatar({ src, size = 36 }: { src: string | null; size?: number }) {
  return src ? (
    <img className="avatar" src={src} width={size} height={size} alt="" loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    <span className="avatar avatar--none" style={{ width: size, height: size }} aria-hidden>
      <Icon name="person" size="58%" />
    </span>
  );
}

/** The device and the app: appearance, installing, the voluntary coffee line, the backup and the small print. Who you are and what you show is in You.tsx. */
export function Settings({ onClose }: { onClose: () => void }) {
  const { session } = useSession();
  const [theme, pick] = useState(savedTheme);
  useBackLayer(onClose);
  useDim(DIM.veil);
  const app = useInstall();
  return (
    <div className="veil" onClick={goBack}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={t.settings.title} onClick={(e) => e.stopPropagation()}>
        <header className="dialog-head">
          <h2>{t.settings.title}</h2>
          <button className="btn btn--icon" onClick={goBack} aria-label={t.settings.close}>
            <Icon name="close" />
          </button>
        </header>
        <div className="field">
          <span>{t.settings.appearance}</span>
          <div className="seg">
            {THEMES.map((name) => (
              <button
                key={name}
                className={theme === name ? 'on' : ''}
                aria-pressed={theme === name}
                onClick={() => {
                  pick(name);
                  setTheme(name);
                }}
              >
                {t.settings.themes[name]}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>{t.settings.language}</span>
          <LangPick />
        </div>
        <div className="field">
          <span>{t.settings.install}</span>
          {app.how === 'installed' ? (
            <small>{t.settings.installed}</small>
          ) : (
            <>
              <small>{t.settings.installWhy}</small>
              {app.how === 'button' && (
                <button className="btn btn--primary" style={{ justifySelf: 'start' }} onClick={() => void app.install()}>
                  <Icon name="download" /> {t.settings.installButton}
                </button>
              )}
              {app.how === 'apple' && (
                <ol className="steps">
                  <li>{t.settings.appleStep1}</li>
                  <li>{t.settings.appleStep2((text) => <b>{text}</b>)}</li>
                </ol>
              )}
              {app.how === 'menu' && (
                <ol className="steps">
                  <li>{t.settings.menuStep1}</li>
                  <li>{t.settings.menuStep2((text) => <b>{text}</b>)}</li>
                </ol>
              )}
            </>
          )}
        </div>
        <SupportField />
        <div className="field">
          <span>{t.settings.tour}</span>
          <small>{t.settings.tourWhat}</small>
          <button className="btn" style={{ justifySelf: 'start' }} onClick={() => (forgetTour(), goBack(), setTimeout(() => dispatchEvent(new Event('show-tour')), 350))}>
            {t.settings.tourAgain}
          </button>
        </div>
        <div className="field">
          <span>{t.settings.backup}</span>
          <small>{t.settings.backupWhat}</small>
          <a className="btn" href="/api/export" download style={{ justifySelf: 'start' }}>
            {t.settings.backupGet}
          </a>
        </div>
        <AboutField />
        {/* The close button is at the top; after a long read there is a way out at the bottom too. */}
        <button className="btn dialog-done" onClick={goBack}>
          {t.common.done}
        </button>
      </div>
    </div>
  );
}
