import { createRoot } from 'react-dom/client';
import { Door } from './Door.tsx';
import './styles.css';
import './quiet.css';
import { keepFresh } from './install.ts';
import { applyTheme } from './theme.ts';

applyTheme();
if (import.meta.env.PROD) keepFresh();

// Scrollbars stay out of sight until something is scrolled (styles.css draws them when `is-scrolling` is set).
const fading = new WeakMap<Element, number>();
document.addEventListener(
  'scroll',
  (e) => {
    const el = e.target instanceof Element ? e.target : document.documentElement;
    el.classList.add('is-scrolling');
    clearTimeout(fading.get(el));
    fading.set(
      el,
      window.setTimeout(() => el.classList.remove('is-scrolling'), 900),
    );
  },
  { capture: true, passive: true },
);

createRoot(document.getElementById('root')!).render(
  <Door />,
);
