import { useEffect, useMemo, useRef } from 'react';
import { otherPicture } from '../shared/types.ts';
import './holocard.css';
import { t } from './i18n/index.ts';

/**
 * A real card you can hold: a solid with thickness, a printed front and the card back, a clear coat
 * and foil that slides as it turns. Drag to turn it (it springs back), tap to flip it, and it sways
 * a little by itself. Adapted from Pondlight's collectible card (apps/web/src/ui/cards/Card.tsx).
 * The script sets --rx, --ry (rotation), --x, --y (where the light falls) and --turn (0 square on).
 */
export function HoloCard({ id, image, name, foil, width }: { id: string; image: string; name: string; foil: 'none' | 'holo' | 'full'; width: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    let yaw = -200;
    let pitch = 0;
    let vy = 0;
    let vp = 0;
    let target = 0;
    let drag: { id: number; x: number; y: number; yaw: number; pitch: number; start: number; time: number; moved: boolean } | null = null;
    let last = performance.now();
    let raf = 0;
    const settle = (angle: number) => {
      target = 180 * Math.round(angle / 180);
    };
    const onDown = (e: PointerEvent) => {
      if (drag || e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch, start: e.timeStamp, time: e.timeStamp, moved: false };
      vy = vp = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      const next = drag.yaw + (dx * 190) / el.offsetWidth;
      const tilt = clamp(drag.pitch - (dy * 90) / el.offsetWidth, 55);
      const dt = Math.max(8, e.timeStamp - drag.time) / 1000;
      vy = 0.5 * vy + 0.5 * clamp((next - yaw) / dt, 900);
      vp = 0.5 * vp + 0.5 * clamp((tilt - pitch) / dt, 250);
      yaw = next;
      pitch = tilt;
      drag.time = e.timeStamp;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== drag?.id) return;
      const tap = !drag.moved && e.type === 'pointerup' && e.timeStamp - drag.start < 400;
      if (e.timeStamp - drag.time > 90) vy = vp = 0;
      drag = null;
      settle(tap ? target + 180 : yaw + vy * 0.13);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat && !drag) settle(target + 180);
    };
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) yaw = 0;
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, onUp);
    el.addEventListener('keydown', onKey);
    const frame = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      const secs = now * 0.001;
      last = now;
      if (!drag) {
        const sway = still ? 0 : 1;
        const spring = (v: number, d: number) => v + (170 * d - 19 * v) * dt;
        vy = spring(vy, target + 9 * sway * Math.sin(secs * 0.84) - yaw);
        vp = spring(vp, 5 * sway * Math.cos(secs * 0.7) - pitch);
        yaw += vy * dt;
        pitch += vp * dt;
      }
      const x = Math.sin((yaw * Math.PI) / 180);
      const y = Math.sin((pitch * Math.PI) / 180);
      el.style.setProperty('--rx', `${pitch.toFixed(2)}deg`);
      el.style.setProperty('--ry', `${yaw.toFixed(2)}deg`);
      el.style.setProperty('--x', `${(50 + clamp(x * 145, 50)).toFixed(1)}%`);
      el.style.setProperty('--y', `${(40 + clamp(y * 100, 60)).toFixed(1)}%`);
      el.style.setProperty('--turn', Math.min(1, Math.hypot(x, y)).toFixed(3));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.removeEventListener(type, onUp);
      el.removeEventListener('keydown', onKey);
    };
  }, []);

  const edges = useMemo(() => Array.from({ length: 9 }, (_, i) => <div key={i} className="hc-edge" style={{ ['--z' as string]: `${((i - 4) / 4) * 0.42}cqw` }} />), []);
  return (
    <div ref={ref} className={`hcard hcard--${foil}`} style={{ ['--cw' as string]: `${width}px` }} tabIndex={0} role="button" aria-label={t.detail.holoLabel(name)}>
      <div className="hc-solid">
        {edges}
        <div className="hc-face hc-front">
          <img src={image} onError={otherPicture(id)} alt={name} draggable={false} />
          {foil !== 'none' && <div className="hc-foil" />}
          {foil === 'full' && <div className="hc-glitter" />}
          <div className="hc-coat" />
        </div>
        <div className="hc-face hc-back">
          <img src="/card-back.jpg" alt="" draggable={false} />
          <div className="hc-coat" />
        </div>
      </div>
    </div>
  );
}
