import { useEffect, useState } from 'react';

/** Chrome's offer to install the site as an app; it has to be caught when it fires and used on a tap. */
interface InstallOffer extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallOffer | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  offer = e as InstallOffer;
  tell();
});
window.addEventListener('appinstalled', () => {
  offer = null;
  tell();
});

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export type InstallState =
  | { how: 'installed' } // already running as an app
  | { how: 'button'; install: () => Promise<void> } // the browser will install it on a tap
  | { how: 'apple' } // iPhone and iPad: only through the Share menu
  | { how: 'menu' }; // no offer from the browser: point at its menu

/** What this device can do about installing the site as an app, kept up to date. */
export function useInstall(): InstallState {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  if (standalone()) return { how: 'installed' };
  if (offer) {
    const o = offer;
    return {
      how: 'button',
      install: async () => {
        await o.prompt();
        await o.userChoice;
        offer = null;
        tell();
      },
    };
  }
  return apple() ? { how: 'apple' } : { how: 'menu' };
}

/**
 * An installed app can sit open for days. When it comes back after a while, see whether the site
 * has been rebuilt since this copy loaded (the page then names different script files) and load the
 * new one. Only on coming back, so nothing changes under someone's hands.
 */
export function keepFresh() {
  const mine = [...document.querySelectorAll<HTMLScriptElement>('script[src]')].map((s) => new URL(s.src).pathname).join();
  let left = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      left = Date.now();
      return;
    }
    if (!mine || Date.now() - left < 5 * 60_000) return;
    fetch('/', { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((html) => {
        const theirs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]).join();
        if (theirs && theirs !== mine) location.reload();
      })
      .catch(() => {});
  });
}
