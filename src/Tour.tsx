import { useEffect, useLayoutEffect, useState } from 'react';
import { Icon } from './Icon.tsx';
import { t } from './i18n/index.ts';
import { useInstall } from './install.ts';
import { api } from './api.ts';
import type { Session } from '../shared/types.ts';
import { DIM, useDim } from './theme.ts';

/**
 * The welcome tour (owner, 25 Dec 2026): a few steps for someone new, each pointing at the real
 * control, so they know where things are and that the site installs on a phone. It shows once to a
 * person, not once per device (the account remembers it), if their lists are still empty; it can be skipped at any step, and Settings can show it again.
 * Drawn here, with no library: one ring of light around the control and a small card of words.
 */
const SEEN = 'tourSeen';
export const tourSeen = () => localStorage.getItem(SEEN) === '1';
export const forgetTour = () => localStorage.removeItem(SEEN);

/** Seen: kept on this device, and with the account, so the installed app or another phone doesn't start it again. */
function sawTour() {
  localStorage.setItem(SEEN, '1');
  api.sawTour().catch(() => {}); // the next visit tells it again (matchTour)
}

/** On arriving: what the account knows reaches this device, and what this device knows reaches the account. */
export function matchTour(me: Session['me']) {
  if (!me?.login) return; // the shared password has no account to remember it
  if (me.toured) localStorage.setItem(SEEN, '1');
  else if (tourSeen()) api.sawTour().catch(() => {});
}

interface Step {
  /** Which words this step says: `t.tour.steps[key]`, looked up as it is drawn. */
  key: 'welcome' | 'lists' | 'search' | 'scan' | 'you' | 'install';
  /** The control this step is about: the first of these that is on the screen. None: the card sits in the middle. */
  at?: string[];
  install?: boolean;
}

const STEPS: Step[] = [
  { key: 'welcome' },
  { key: 'lists', at: ['.top .tabs'] },
  { key: 'search', at: ['.dock .btn--primary', '.top-actions .btn--primary'] },
  { key: 'scan', at: ['.dock .scan-btn', '.top-actions .scan-btn'] },
  { key: 'you', at: ['.you-btn'] },
  { key: 'install', at: ['.you-btn', '.top-actions .btn--icon:last-child'], install: true },
];

const bold = (text: string) => <b>{text}</b>;

const visible = (selectors: string[] = []) => {
  for (const s of selectors) for (const el of document.querySelectorAll<HTMLElement>(s)) if (el.getClientRects().length) return el;
  return null;
};

export function Tour({ onDone }: { onDone: () => void }) {
  const app = useInstall();
  // Steps whose control isn't on this screen (no scanner here, no sign-in) are left out; so is installing once it is installed.
  const [steps] = useState(() => STEPS.filter((s) => (!s.at || visible(s.at)) && !(s.install && app.how === 'installed')));
  const [n, setN] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = steps[n]!;
  const last = n === steps.length - 1;
  const end = () => {
    if (!last) sawTour();
    onDone();
  };
  // Reaching the last step counts: it offers to install, and the new app would open before Done was pressed.
  useEffect(() => {
    if (last) sawTour();
  }, [last]);
  useDim(DIM.tour);
  useLayoutEffect(() => {
    const place = () => setBox(visible(step.at)?.getBoundingClientRect() ?? null);
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [step]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && end();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  const pad = 6;
  // The card of words goes under a control in the top half of the screen and over one in the bottom half.
  const under = !box || box.top + box.height / 2 < innerHeight / 2;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={t.tour.label(n + 1, steps.length)}>
      {box ? <i className="tour-light" style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 }} /> : <i className="tour-dim" />}
      <div className={`tour-card ${box ? (under ? 'tour-card--under' : 'tour-card--over') : 'tour-card--middle'}`} style={box ? (under ? { top: box.bottom + pad + 14 } : { bottom: innerHeight - box.top + pad + 14 }) : undefined}>
        <b>{t.tour.steps[step.key].title}</b>
        <p>{t.tour.steps[step.key].says}</p>
        {step.install && app.how === 'button' && (
          <button className="btn" onClick={() => void app.install()}>
            <Icon name="download" /> {t.tour.installApp}
          </button>
        )}
        {step.install && app.how === 'apple' && (
          <p className="tour-how">{t.tour.apple(bold)}</p>
        )}
        {step.install && app.how === 'menu' && (
          <p className="tour-how">{t.tour.menu(bold)}</p>
        )}
        {step.install && <p className="tour-how">{t.tour.findAgain}</p>}
        <div className="tour-foot">
          <span className="tour-dots" aria-hidden>
            {steps.map((_, i) => (
              <i key={i} className={i === n ? 'on' : ''} />
            ))}
          </span>
          {!last && (
            <button className="btn btn--quiet" onClick={end}>
              {t.tour.skip}
            </button>
          )}
          <button className="btn btn--primary" onClick={() => (last ? end() : setN(n + 1))} autoFocus>
            {last ? t.common.done : n === 0 ? t.tour.showMe : t.tour.next}
          </button>
        </div>
      </div>
    </div>
  );
}
