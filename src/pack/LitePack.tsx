import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../i18n/index.ts';

/**
 * A pack you tear open, for phones. The full pack (Pack.tsx) curls its foil in 3D and brought an
 * iPhone to a crawl, so this one moves only two flat pieces: drag sideways and the
 * top strip peels away under the finger; past a third of the way, or on a plain tap, it flies off,
 * the pack drops, and `onOpen` runs. Only transforms and opacity change, which any phone can do.
 */
export function LitePack({ front, ready, onOpen }: { front: ReactNode; ready: boolean; onOpen: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const state = useRef({ ready, onOpen, done: false });
  state.current.ready = ready;
  state.current.onOpen = onOpen;

  useEffect(() => {
    const el = root.current!;
    const top = strip.current!;
    let start: { x: number; id: number } | null = null;
    let dx = 0;
    const open = () => {
      if (state.current.done || !state.current.ready) return;
      state.current.done = true;
      const side = dx < 0 ? -1 : 1;
      top.style.transition = 'transform 0.38s ease-in, opacity 0.38s ease-in';
      top.style.transform = `translate(${side * 130}%, -60%) rotate(${side * 24}deg)`;
      top.style.opacity = '0';
      el.classList.add('is-open');
      setTimeout(() => state.current.onOpen(), 520);
    };
    const down = (e: PointerEvent) => {
      if (state.current.done) return;
      start = { x: e.clientX, id: e.pointerId };
      dx = 0;
      el.setPointerCapture(e.pointerId);
      top.style.transition = 'none';
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id || state.current.done) return;
      dx = e.clientX - start.x;
      const part = Math.min(1, Math.abs(dx) / el.offsetWidth);
      top.style.transform = `translate(${dx * 0.55}px, ${-part * 26}px) rotate(${dx * 0.07}deg)`;
      if (part > 0.34) open();
    };
    const up = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const moved = Math.abs(dx);
      start = null;
      if (state.current.done) return;
      // A plain tap opens it too; a short drag lets the strip settle back.
      if (moved < 8) return open();
      top.style.transition = 'transform 0.25s ease-out';
      top.style.transform = '';
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, []);

  return (
    <div className="lp" ref={root} role="button" tabIndex={0} aria-label={t.packs.litePackLabel} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (root.current?.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99 })), root.current?.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99 })))}>
      <div className="lp-body">
        <i className="lp-cards" />
        <div className="lp-skin">
          {front}
          <i className="lp-shine" />
        </div>
      </div>
      <div className="lp-strip" ref={strip}>
        <span>{t.packs.tearHere}</span>
      </div>
    </div>
  );
}
