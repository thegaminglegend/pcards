/** Light, dark, or whatever the device is set to. Kept on this device. */
export type Theme = 'system' | 'light' | 'dark';

const dark = matchMedia('(prefers-color-scheme: dark)');
export const savedTheme = (): Theme => (localStorage.getItem('theme') as Theme | null) ?? 'system';

export function applyTheme(theme: Theme = savedTheme()) {
  const shown = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = shown;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', shown === 'dark' ? '#0b0e14' : '#f3f0e9');
}

export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme);
  applyTheme(theme);
}

dark.addEventListener('change', () => applyTheme());
