import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { t } from '../i18n/index.ts';
import './pack.css';

/**
 * Copied from Pondlight (apps/web/src/ui/cards/Pack.tsx) for the wish list's pack opening; only the
 * foil's colours (now --pk-a, --pk-b, --pk-c) and the spoken label were changed.
 *
 * A card pack you tear open (pack.css says how it's drawn). Drag sideways across it and it tears
 * along a jagged line near the top, from whichever side you pull: the part torn so far is cut out of
 * both faces, a thin silver edge shows along the tear, and the strip curls toward you, showing the
 * foil's silver inside. Let go past halfway and it rips the rest of the way; let go sooner and the
 * strip relaxes, half torn. A press without a drag tears it for you. Once it's open the strip is
 * flung off, the pack kicks and drops away, lantern light spills out, and the cards inside shoot up:
 * `onOpen` gets where they are on screen when they clear the top. Written for the garden's mystery box
 * (GiftPrizeReveal.tsx), from scratch.
 */

class Spring {
  x: number;
  v = 0;
  to: number;
  constructor(
    x: number,
    public k = 160,
    public c = 22,
  ) {
    this.x = x;
    this.to = x;
  }
  step(dt: number) {
    const a = this.k * (this.to - this.x) - this.c * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Points along the tear: [x, y, metal showing], in % of the pouch. */
type Jag = [number, number, number];
const N = 30;
const K = 24;

/** Each pack's tear is its own: where it runs, how it wanders and snags. */
function tearLine(): Jag[] {
  const y0 = rand(11, 12.5);
  const slope = rand(-2.2, 2.2);
  const bow = rand(-1.2, 1.2);
  const freq = rand(1.2, 3);
  const ph = rand(0, 6.28);
  let walk = 0;
  return Array.from({ length: N + 1 }, (_, i) => {
    const x = (i / N) * 100;
    const s = x / 50 - 1;
    walk = clamp(walk + rand(-0.22, 0.22) + (Math.random() < 0.06 ? rand(-1, 1) : 0), -1.6, 1.6);
    const tooth = rand(-0.35, 0.35) + (Math.random() < 0.12 ? rand(-0.9, 0.9) : 0);
    const y = y0 + slope * s + bow * (1 - s * s) + 0.45 * Math.sin(s * freq * Math.PI + ph) + walk + tooth;
    return [i && i < N ? x + rand(-0.3, 0.3) : x, clamp(y, 8.5, 15.5), Math.random() < 0.12 ? rand(1.1, 1.9) : rand(0.35, 0.95)];
  });
}

const poly = (a: number[][]) => `polygon(${a.map(([x, y]) => `${x!.toFixed(2)}% ${y!.toFixed(2)}%`).join(',')})`;
const mirror = (a: number[][]) => a.map(([x, y]) => [100 - x!, y!]);

/** Soft creases in the foil, drawn once: sharper by the seals, gentle folds across the middle. */
function crinkle(): string {
  const c = document.createElement('canvas');
  c.width = 300;
  c.height = 435;
  const g = c.getContext('2d');
  if (!g) return '';
  g.filter = 'blur(1.4px)';
  const crease = (x: number, y: number, len: number, ang: number, w: number, a: number) => {
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    g.lineWidth = w;
    g.strokeStyle = `rgba(0,0,0,${a})`;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + dx / 2 + rand(-6, 6), y + dy / 2 + rand(-6, 6), x + dx, y + dy);
    g.stroke();
    g.strokeStyle = `rgba(255,248,225,${a * 1.1})`;
    g.beginPath();
    g.moveTo(x + 1.6, y - 1.2);
    g.quadraticCurveTo(x + dx / 2 + 1.6, y + dy / 2 - 1.2, x + dx + 1.6, y + dy - 1.2);
    g.stroke();
  };
  // Short upright creases where the foil gathers at the seals.
  for (let i = 0; i < 46; i++) {
    const top = i % 2 === 0;
    crease(rand(6, 294), top ? rand(30, 62) : rand(372, 402), rand(10, 32), (top ? 1 : -1) * rand(1.2, 1.9), rand(1, 2.4), rand(0.05, 0.12));
  }
  // Creases fanning in from the crimped corners.
  for (const [cx, cy, a0] of [[8, 40, 0.6], [292, 40, 2.5], [8, 395, -0.6], [292, 395, -2.5]] as const) {
    for (let i = 0; i < 4; i++) crease(cx, cy, rand(40, 90), a0 + rand(-0.35, 0.35), rand(1.5, 3.5), rand(0.05, 0.09));
  }
  // Long soft folds across the body.
  for (let i = 0; i < 9; i++) crease(rand(-20, 140), rand(80, 360), rand(160, 300), rand(-0.5, 0.5), rand(6, 14), rand(0.025, 0.05));
  // A crumple of shade above the bottom seal.
  const grd = g.createLinearGradient(0, 330, 0, 400);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(1, 'rgba(0,0,0,0.14)');
  g.filter = 'none';
  g.fillStyle = grd;
  g.fillRect(0, 330, 300, 70);
  return c.toDataURL('image/png');
}

/** `ready` false: it can be torn right across, but the strip hangs on until the cards inside can be seen. */
export function Pack({ front, back, deckTop, onOpen, onTear, ready = true }: { front: ReactNode; back: ReactNode; deckTop?: (width: number) => ReactNode; onOpen: (deck: DOMRect) => void; onTear?: () => void; ready?: boolean }) {
  const H = Math.round(Math.min(440, window.innerHeight * 0.58));
  const W = Math.round(H * 0.69);
  const art = useMemo(crinkle, []);
  const refs = {
    pack: useRef<HTMLDivElement>(null),
    shadow: useRef<HTMLElement>(null),
    front: useRef<HTMLDivElement>(null),
    back: useRef<HTMLDivElement>(null),
    lip: useRef<HTMLElement>(null),
    flap: useRef<HTMLDivElement>(null),
    glow: useRef<HTMLDivElement>(null),
    deck: useRef<HTMLDivElement>(null),
    rims: useRef<(HTMLElement | null)[]>([]),
    plies: useRef<(HTMLDivElement | null)[]>([]),
  };
  const cb = useRef({ onOpen, onTear, ready });
  cb.current = { onOpen, onTear, ready };

  useEffect(() => {
    const pack = refs.pack.current!;
    const jag = tearLine();
    const roll = rand(0.8, 1.3);
    const yAt = (x: number) => {
      const f = (clamp(x, 0, 100) / 100) * N;
      const i = Math.min(N - 1, f | 0);
      return jag[i]![1] + (jag[i + 1]![1] - jag[i]![1]) * (f - i);
    };
    const band = (a: number[][], sign: number) => [...a.map(([x, y]) => [x!, y!]), ...a.slice().reverse().map((q) => [q[0]!, q[1]! + sign * (q[2] ?? 0.8)])];
    const S = {
      rx: new Spring(0, 120, 16),
      ry: new Spring(0, 120, 16),
      y: new Spring(0, 140, 14),
      p: new Spring(0, 90, 18),
      lift: new Spring(0, 110, 15),
      rz: new Spring(0, 120, 14),
    };
    let dir = 1;
    let state: 'idle' | 'open' | 'gone' = 'idle';
    // A drag is a tear when it starts on the top strip (the grip), else it only turns the pack round.
    let drag: { id: number; x0: number; y0: number; p0: number; moved: boolean; tear: boolean; ry0: number; rx0: number; at: number } | null = null;
    let nudgeTimer = 0;
    /** Show where to tear: the strip glows and a word says so (from a press or a long drag on the body). */
    const nudge = () => {
      pack.classList.remove('pk--nudge');
      void pack.offsetWidth;
      pack.classList.add('pk--nudge');
      window.clearTimeout(nudgeTimer);
      nudgeTimer = window.setTimeout(() => pack.classList.remove('pk--nudge'), 2600);
    };
    let started = false;
    let hover: { x: number; y: number } | null = null;
    let openedAt = 0;
    let fly = { x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0 };
    let drop = { y: 0, vy: 0, r: 0 };
    let deckUp = 0;
    let handed = false;
    let lastRip = 0;
    const plyDone = new Array<boolean>(K).fill(false);

    const clips = (p: number) => {
      const xt = dir > 0 ? p * 100 : 100 - p * 100;
      const yt = yAt(xt);
      const torn = jag.filter(([x]) => (dir > 0 ? x < xt : x > xt));
      const rest = dir > 0 ? [[xt, 0], [100, 0], [100, 100], [0, 100], ...torn, [xt, yt]] : [[0, 0], [xt, 0], [xt, yt], ...torn, [100, 100], [0, 100]];
      refs.front.current!.style.clipPath = poly(rest);
      refs.back.current!.style.clipPath = poly(mirror(rest));
      refs.lip.current!.style.clipPath = poly(band(dir > 0 ? [...torn, [xt, yt, 0]] : [[xt, yt, 0], ...torn], 1));
      // The rounded side goes with the strip once the tear has passed it.
      refs.rims.current.forEach((r, j) => {
        if (!r) return;
        const side = j === 0 ? 0 : 100;
        const passed = dir > 0 ? side <= xt : side >= xt;
        r.style.top = `${passed ? Math.max(6.6, yAt(side) + 1.2) : 6.6}%`;
      });
      refs.flap.current!.style.transformOrigin = `${xt}% ${yt}%`;
      // The light comes out where the opening is: behind the torn part, centred on it.
      // (The glow is 180% of the pack's width, starting 40% out to its left.)
      const mid = dir > 0 ? xt / 2 : (xt + 100) / 2;
      refs.glow.current!.style.setProperty('--tip', `${((40 + mid) / 1.8).toFixed(1)}%`);
      const w = 100 / K;
      refs.plies.current.forEach((el, k) => {
        if (!el) return;
        const lo = dir > 0 ? k * w : Math.max(k * w, xt);
        const hi = dir > 0 ? Math.min((k + 1) * w, xt) : (k + 1) * w;
        if (hi <= lo) {
          el.style.display = 'none';
          return;
        }
        el.style.display = '';
        if (plyDone[k]) return;
        const L = dir < 0 && lo === xt ? lo : Math.max(0, lo - 0.7);
        const R = dir > 0 && hi === xt ? hi : Math.min(100, hi + 0.7);
        const span = [[L, yAt(L), 0.7], ...jag.filter((q) => q[0] > L && q[0] < R), [R, yAt(R), 0.7]];
        const piece = [[L, 0], [R, 0], ...span.slice().reverse()];
        const [skin, foil] = el.children as unknown as HTMLElement[];
        skin!.style.clipPath = poly(piece);
        foil!.style.clipPath = poly(mirror(piece));
        (skin!.querySelector('.pk-lip') as HTMLElement).style.clipPath = poly(band(span, -1));
        plyDone[k] = dir > 0 ? hi < xt || xt >= 100 : lo > xt || xt <= 0;
      });
      // From the tip of the tear outward each hinge bends further, so the loose end curls toward you.
      const k0 = clamp(Math.floor((dir > 0 ? xt - 1e-6 : xt) / w), 0, K - 1);
      const bend = (4.6 + 5.2 * p) * roll;
      let m = `translateZ(${7}px)`;
      let sum = 0;
      for (let n = 0, k = k0; k >= 0 && k < K; n++, k -= dir) {
        const x = (((n ? (dir > 0 ? k + 1 : k) * w : xt) / 100) * W).toFixed(2);
        const a = dir * bend * (0.2 + 0.075 * n);
        sum += a;
        m += ` translateX(${x}px) rotateY(${a.toFixed(2)}deg) rotateZ(${((dir * 0.8 * n) / 4).toFixed(2)}deg) translateX(-${x}px)`;
        const el = refs.plies.current[k];
        if (!el) continue;
        el.style.transform = m;
        const tones = el.querySelectorAll<HTMLElement>('.pk-tone');
        tones[0]!.style.opacity = Math.min(0.5, Math.abs(sum) / 220).toFixed(2);
        tones[1]!.style.opacity = Math.max(0, 0.32 - Math.abs(sum) / 420).toFixed(2);
      }
    };

    const open = () => {
      state = 'open';
      openedAt = performance.now();
      S.p.x = S.p.to = 1;
      clips(1);
      fly = { x: 0, y: 0, vx: dir * 520, vy: -2300, r: 0, vr: dir * 520 };
      S.y.v += 260;
      S.rx.to = S.ry.to = 0;
      cb.current.onTear?.();
    };

    /** Tear it all the way by itself: a press on the strip, or Enter on the pack. */
    const pressTear = () => {
      if (state !== 'idle') return;
      if (!started) {
        dir = Math.random() < 0.5 ? -1 : 1;
        started = true;
        refs.flap.current!.classList.add('on');
        cb.current.onTear?.();
      }
      S.p.k = 55;
      S.p.to = 1;
      S.lift.to = 24;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      pressTear();
    };
    const onDown = (e: PointerEvent) => {
      if (state !== 'idle' || e.button) return;
      pack.setPointerCapture(e.pointerId);
      const tear = !!(e.target as HTMLElement | null)?.closest?.('.pk-grip');
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, p0: S.p.to, moved: false, tear, ry0: S.ry.x, rx0: S.rx.x, at: performance.now() };
      if (tear) pack.classList.add('pk--grabbing');
    };
    const onMove = (e: PointerEvent) => {
      const r = pack.getBoundingClientRect();
      hover = { x: (e.clientX - (r.left + r.width / 2)) / r.width, y: (e.clientY - (r.top + r.height / 2)) / r.height };
      if (!drag || e.pointerId !== drag.id || state !== 'idle') return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 6) return;
        drag.moved = true;
      }
      if (!drag.tear) {
        // Held by the body: it turns round in the hand, and never tears.
        S.ry.to = clamp(drag.ry0 + dx * 0.35, -55, 55);
        S.rx.to = clamp(drag.rx0 - dy * 0.25, -30, 30);
        S.rz.to = clamp(dx * 0.02, -4, 4);
        if (performance.now() - drag.at > 1300 && !pack.classList.contains('pk--nudge')) nudge();
        return;
      }
      if (!started) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 0.5) return;
        dir = dx < 0 ? -1 : 1;
        drag.x0 = e.clientX;
        started = true;
        refs.flap.current!.classList.add('on');
        cb.current.onTear?.();
      }
      S.p.to = clamp(drag.p0 + Math.abs(e.clientX - drag.x0) / (W * 0.85), S.p.to, 1);
      // The pack leans against the pull.
      S.rz.to = -dir * (2 + S.p.to * 4);
      S.ry.to = dir * (4 + S.p.to * 6);
      S.lift.to = 12 + S.p.to * 26 + clamp(-dy * 0.15, -6, 20);
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      const tear = drag.tear;
      drag = null;
      pack.classList.remove('pk--grabbing');
      if (state !== 'idle') return;
      if (!tear) {
        // A press on the body doesn't open it: show where to tear.
        if (!moved) nudge();
        S.rz.to = 0;
        return;
      }
      if (!moved) {
        // A press on the strip tears it for you.
        pressTear();
        return;
      }
      if (S.p.to > 0.55) {
        S.p.k = 240;
        S.p.to = 1;
      } else S.lift.to = 4 + S.p.to * 10;
    };
    pack.addEventListener('pointerdown', onDown);
    pack.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const secs = now / 1000;
      // Tilt toward the pointer; bob when left alone.
      if (state === 'idle' && !drag?.moved) {
        S.rz.to = 0;
        S.ry.to = hover ? clamp(hover.x * 26, -14, 14) : Math.sin(secs * 0.7) * 5;
        S.rx.to = hover ? clamp(-hover.y * 16, -10, 10) : 4 + Math.sin(secs * 0.9) * 2;
        S.y.to = Math.sin(secs * 1.6) * 5;
      }
      for (let i = 0; i < 2; i++) for (const s of Object.values(S)) s.step(dt / 2);
      if (state === 'idle') {
        if (S.p.x > 0.002) clips(clamp(S.p.x, 0, 1));
        if (S.p.to >= 1 && S.p.x > 0.985 && cb.current.ready) open();
        // A crackle of foil as it goes.
        if (Math.abs(S.p.v) > 0.3 && now - lastRip > 70) lastRip = now;
      }
      const glow = refs.glow.current!;
      if (state === 'open') {
        const k = (now - openedAt) / 1000;
        fly.vy += 2600 * dt;
        fly.x += fly.vx * dt;
        fly.y += fly.vy * dt;
        fly.r += fly.vr * dt;
        refs.flap.current!.style.transform = `translate3d(${fly.x}px, ${fly.y}px, 30px) rotateZ(${fly.r}deg) rotateX(${-S.lift.x - k * 200}deg)`;
        refs.flap.current!.style.opacity = String(clamp(1 - k * 2.4, 0, 1));
        // The cards shoot up out of the pack, then the pack drops away.
        deckUp = clamp(deckUp + dt / 0.14, 0, 1);
        const e = 1 - Math.pow(1 - deckUp, 3);
        refs.deck.current!.style.transform = `translateZ(0) translateY(${-e * H * 0.6}px)`;
        if (deckUp >= 1 && !handed) {
          handed = true;
          cb.current.onOpen(refs.deck.current!.getBoundingClientRect());
          refs.deck.current!.style.visibility = 'hidden';
        }
        if (k > 0.12) {
          drop.vy += 2400 * dt;
          drop.y += drop.vy * dt;
          drop.r += dir * 10 * dt;
        }
        glow.style.opacity = String(clamp(1.2 - k * 1.1, 0, 1));
        if (k > 1.6) state = 'gone';
      } else if (state === 'idle') {
        refs.flap.current!.style.transform = `rotateX(${-S.lift.x}deg) rotateZ(${-dir * S.lift.x * 0.25}deg)`;
        glow.style.opacity = String(clamp(S.p.x * 1.2, 0, 0.9));
      }
      pack.style.transform = `translate3d(0, ${S.y.x + drop.y}px, 0) rotateX(${S.rx.x}deg) rotateY(${S.ry.x}deg) rotateZ(${S.rz.x + drop.r}deg)`;
      pack.style.setProperty('--gx', (-S.ry.x * 1.6).toFixed(2));
      pack.style.setProperty('--gm', (50 + S.ry.x * 2.4).toFixed(1));
      pack.style.setProperty('--gt', clamp(0.55 + S.rx.x * 0.05, 0.25, 1).toFixed(2));
      pack.style.setProperty('--gl', clamp(0.55 + Math.abs(S.ry.x) * 0.03, 0.3, 1).toFixed(2));
      const sh = refs.shadow.current!;
      sh.style.opacity = String(clamp(1 - drop.y / 300, 0, 1) * (1 - S.y.x / 40));
      if (state !== 'gone') raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      pack.removeEventListener('pointerdown', onDown);
      pack.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.clearTimeout(nudgeTimer);
    };
    // The pack is built once; its size is fixed for its life.
  }, []);

  const vars = { ['--pw' as string]: `${W}px`, ['--ph' as string]: `${H}px`, ['--crinkle' as string]: art ? `url(${art})` : 'none' } as CSSProperties;
  const rimBg = (s: number) => `linear-gradient(${s > 0 ? 90 : 270}deg, var(--pk-a, #2a6a5a), var(--pk-b, #173f37) 45%, var(--pk-c, #0e2a24))`;
  return (
    <div className="pk-stage">
      <i className="pk-shadow" ref={refs.shadow} style={vars} />
      <div
        className="pk"
        ref={refs.pack}
        style={{ ...vars, touchAction: 'none' }}
        role="button"
        tabIndex={0}
        aria-label={t.packs.packLabel}
      >
        <div className="pk-glow" ref={refs.glow} />
        {/* Where to tear: the strip lights along the tear line on hover, and when nudged. */}
        <i className="pk-aim" aria-hidden />
        <span className="pk-hint" aria-hidden>
          Tear it from the top ⟶
        </span>
        <div className="pk-deck" ref={refs.deck}>
          {[4, 3, 2, 1].map((i) => (
            <i key={i} style={{ transform: `translateZ(${-i * 1.2}px)` }} />
          ))}
          {/* The top card, as the cards really look from the back. */}
          {deckTop && <div style={{ position: 'absolute', inset: 0, transform: 'translateZ(0.5px)' }}>{deckTop(Math.round(W * 0.84))}</div>}
        </div>
        <div className="pk-skin pk-front" ref={refs.front}>
          <span className="pk-tag">{t.packs.tearHere}</span>
          <i className="pk-lip" ref={refs.lip} />
          {front}
        </div>
        <div className="pk-skin pk-back" ref={refs.back}>
          {back}
        </div>
        {[-1, 1].map((s, j) => (
          <i
            key={s}
            className="pk-rim"
            ref={(el) => {
              refs.rims.current[j] = el;
            }}
            style={{ top: '6.6%', bottom: '6.6%', left: s < 0 ? 0 : '100%', marginLeft: 'calc(var(--d) / -2)', transform: `rotateY(${s * 90}deg)`, background: rimBg(s), borderRadius: 'calc(var(--d) / 2)' }}
          />
        ))}
        {/* The top strip, and a little above and below it: the only place a tear starts (at least 44 px tall on a phone). */}
        <i className="pk-grip" aria-hidden />
        <div className="pk-flap" ref={refs.flap}>
          {Array.from({ length: K }, (_, k) => (
            <div
              key={k}
              className="pk-ply"
              style={{ display: 'none' }}
              ref={(el) => {
                refs.plies.current[k] = el;
              }}
            >
              <div className="pk-skin">
                <span className="pk-tag">{t.packs.tearHere}</span>
                <i className="pk-lip" />
                <i className="pk-tone" />
              </div>
              <div className="pk-skin pk-foil">
                <i className="pk-tone" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
