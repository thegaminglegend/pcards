import { useEffect, useMemo, useRef, useState } from 'react';
import type { PricePoint } from '../shared/types.ts';
import { money, shortDate } from './format.ts';
import { t } from './i18n/index.ts';

const DAY = 86_400_000;
const time = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The small price line on a tile: about three months, with a dot on today. */
export function Spark({ points, width = 96, height = 30 }: { points: PricePoint[]; width?: number; height?: number }) {
  if (points.length < 2) return <svg className="spark" width={width} height={height} aria-hidden />;
  const t0 = time(points[0]!.d);
  const t1 = time(points[points.length - 1]!.d);
  const lo = Math.min(...points.map((p) => p.p));
  const hi = Math.max(...points.map((p) => p.p));
  // A price that barely moved should look flat, not like a mountain range.
  const pad = Math.max((hi - lo) * 0.15, ((hi + lo) / 2) * 0.04);
  const x = (d: string) => 3 + ((time(d) - t0) / (t1 - t0 || 1)) * (width - 7);
  const y = (p: number) => 3 + (1 - (p - (lo - pad)) / (hi - lo + 2 * pad)) * (height - 6);
  const last = points[points.length - 1]!;
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <polyline points={points.map((p) => `${x(p.d).toFixed(1)},${y(p.p).toFixed(1)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last.d)} cy={y(last.p)} r="2.5" fill="currentColor" />
    </svg>
  );
}

const RANGES = [
  { key: '1M', days: 31 },
  { key: '3M', days: 92 },
  { key: '6M', days: 183 },
  { key: '1Y', days: 366 },
] as const;

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const raw = (hi - lo) / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 0.001; v += step) out.push(v);
  return out;
}

/** The price over time, with a line at the buy-at price. Move a finger or the mouse along it to read a day. */
export function PriceChart({ history, target }: { history: PricePoint[]; target: number | null }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('3M');
  const [width, setWidth] = useState(520);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const points = useMemo(() => {
    const days = RANGES.find((r) => r.key === range)!.days;
    const last = history[history.length - 1];
    if (!last) return [];
    const from = time(last.d) - days * DAY;
    return history.filter((p) => time(p.d) >= from);
  }, [history, range]);

  const tabs = (
    <div className="seg" role="group" aria-label={t.charts.howFar}>
      {RANGES.map((r) => (
        <button key={r.key} className={r.key === range ? 'on' : ''} aria-pressed={r.key === range} onClick={() => setRange(r.key)}>
          {t.charts.ranges[r.key]}
        </button>
      ))}
    </div>
  );

  if (points.length < 2)
    return (
      <div className="chart">
        {tabs}
        <div ref={box} className="chart-empty">
          {t.charts.stillLoading}
        </div>
      </div>
    );

  const height = 210;
  const m = { l: 8, r: 52, t: 14, b: 24 };
  const t0 = time(points[0]!.d);
  const t1 = time(points[points.length - 1]!.d);
  const prices = points.map((p) => p.p);
  const lowPoint = points.reduce((a, b) => (b.p < a.p ? b : a));
  const highPoint = points.reduce((a, b) => (b.p > a.p ? b : a));
  let lo = Math.min(...prices);
  let hi = Math.max(...prices);
  // Bring the buy-at line into view when it's close enough to matter.
  if (target != null && target > lo * 0.6 && target < hi * 1.4) {
    lo = Math.min(lo, target);
    hi = Math.max(hi, target);
  }
  const pad = Math.max((hi - lo) * 0.12, ((hi + lo) / 2) * 0.03);
  lo = Math.max(0, lo - pad);
  hi += pad;
  const x = (at: number) => m.l + ((at - t0) / (t1 - t0 || 1)) * (width - m.l - m.r);
  const y = (p: number) => m.t + (1 - (p - lo) / (hi - lo)) * (height - m.t - m.b);
  const line = points.map((p) => `${x(time(p.d)).toFixed(1)},${y(p.p).toFixed(1)}`).join(' ');
  const ticks = niceTicks(lo, hi);
  const last = points[points.length - 1]!;
  const at = hover != null ? points[hover] : undefined;
  // The middle date label goes at the middle of the time shown, not the middle reading (old history is weekly).
  const mid = points.reduce((best, p) => (Math.abs(time(p.d) - (t0 + t1) / 2) < Math.abs(time(best.d) - (t0 + t1) / 2) ? p : best));
  const dateTicks = [points[0]!, mid, last];

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const when = t0 + ((e.clientX - rect.left - m.l) / (width - m.l - m.r)) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(time(points[i]!.d) - when) < Math.abs(time(points[best]!.d) - when)) best = i;
    setHover(best);
  };

  return (
    <div className="chart">
      <div className="chart-head">
        <div className="chart-read" aria-live="polite">
          {at ? (
            <>
              <b>{money(at.p)}</b> <span>{shortDate(at.d, true)}</span>
            </>
          ) : (
            <span>{t.charts.priceHistory}</span>
          )}
        </div>
        {tabs}
      </div>
      <div ref={box} className="chart-box">
        <svg width={width} height={height} role="img" aria-label={t.charts.label(shortDate(points[0]!.d, true), shortDate(last.d, true), money(points[0]!.p), money(last.p))} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y', display: 'block' }}>
          <defs>
            <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--line)" stopOpacity="0.22" />
              <stop offset="1" stopColor="var(--line)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={width - m.r} y1={y(v)} y2={y(v)} className="grid" />
              <text x={width - m.r + 8} y={y(v) + 4} className="tick">
                {ticks.every((tick) => Number.isInteger(tick)) ? `$${v.toLocaleString('en-US')}` : `$${v.toFixed(2)}`}
              </text>
            </g>
          ))}
          {dateTicks.map((p, i) => (
            <text key={p.d} x={x(time(p.d))} y={height - 6} className="tick" textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>
              {shortDate(p.d)}
            </text>
          ))}
          <polygon points={`${x(t0)},${height - m.b} ${line} ${x(t1)},${height - m.b}`} fill="url(#fill)" />
          <polyline points={line} fill="none" stroke="var(--line)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {target != null && target >= lo && target <= hi && (
            <g>
              <line x1={m.l} x2={width - m.r} y1={y(target)} y2={y(target)} className="target-line" />
              <text x={m.l + 4} y={y(target) - 5} className="target-text">
                {t.charts.buyAt(money(target))}
              </text>
            </g>
          )}
          {at ? (
            <g>
              <line x1={x(time(at.d))} x2={x(time(at.d))} y1={m.t} y2={height - m.b} className="cross" />
              <circle cx={x(time(at.d))} cy={y(at.p)} r="5" fill="var(--line)" stroke="var(--panel)" strokeWidth="2" />
            </g>
          ) : (
            <circle cx={x(t1)} cy={y(last.p)} r="4.5" fill="var(--line)" stroke="var(--panel)" strokeWidth="2" />
          )}
        </svg>
      </div>
      <dl className="range-stats">
        <div>
          <dt>{t.charts.lowIn}</dt>
          <dd>
            {money(lowPoint.p)} <span>{shortDate(lowPoint.d, true)}</span>
          </dd>
        </div>
        <div>
          <dt>{t.charts.highIn}</dt>
          <dd>
            {money(highPoint.p)} <span>{shortDate(highPoint.d, true)}</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}
