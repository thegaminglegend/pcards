import { useLayoutEffect } from 'react';

/** Light, dark, or whatever the device is set to. Kept on this device. */
export type Theme = 'system' | 'light' | 'dark';

const dark = matchMedia('(prefers-color-scheme: dark)');
export const savedTheme = (): Theme => (localStorage.getItem('theme') as Theme | null) ?? 'system';

export function applyTheme(theme: Theme = savedTheme()) {
  const shown = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = shown;
  paintBar();
}

/**
 * The phone's status bar (the clock and battery) is drawn by the phone, in the page's `theme-color`:
 * nothing on the page can cover it. So whatever dims the page tells the bar to dim by as much, or it
 * stays a bright strip above a dark screen (a user on Android, 30 Dec 2026).
 */
const dims: number[] = [];
const SHADE = [8, 10, 16];
function paintBar() {
  let colour = document.documentElement.dataset.theme === 'light' ? [247, 246, 243] : [13, 16, 22]; // --bg in quiet.css
  for (const d of dims) colour = colour.map((c, i) => c * (1 - d) + SHADE[i]! * d);
  const hex = '#' + colour.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', hex);
}

/** How dark each kind of dimming is; the same figures as `.veil` and `.tour-dim` in quiet.css. */
export const DIM = { veil: 0.5, tour: 0.62 };

/** Dims the status bar while the screen that calls it is up (and `on`). */
export function useDim(by: number, on = true) {
  useLayoutEffect(() => {
    if (!on) return;
    dims.push(by);
    paintBar();
    return () => {
      dims.splice(dims.indexOf(by), 1);
      paintBar();
    };
  }, [by, on]);
}

export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme);
  applyTheme(theme);
}

dark.addEventListener('change', () => applyTheme());
