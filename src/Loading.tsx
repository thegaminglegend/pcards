import { columnsOf } from './columns.ts';
import { t } from './i18n/index.ts';

/**
 * What shows while something is on its way. `Loader` is the small mark for a single thing (a card's
 * page, a photo being read): the icon's card with its foil band sliding across. `Placeholders` are
 * faint shapes where cards, expansions or rows will be, so the page doesn't jump when they arrive.
 * Both wait a moment before appearing, so a quick answer never flashes them, and both only move
 * with transforms and opacity, which phones handle easily.
 */
export function Loader({ label = t.common.loading }: { label?: string }) {
  return (
    <div className="loader" role="status">
      <span className="loader-card" aria-hidden="true">
        <i />
      </span>
      <span className="loader-label">{label}</span>
    </div>
  );
}

export function Placeholders({ kind, count = 12 }: { kind: 'cards' | 'hits' | 'sets' | 'rows'; count?: number }) {
  // Placeholders for cards keep the number across that the person chose on a phone (useColumns in columns.ts).
  const across = kind === 'cards' ? columnsOf('gridCols') : kind === 'hits' ? columnsOf('hitCols') : 2;
  const list = kind === 'cards' ? `grid ${across > 2 ? `grid--${across}` : ''}` : kind === 'hits' ? `hits ${across > 2 ? `hits--${across}` : ''}` : kind === 'sets' ? 'sets' : 'ph-rows';
  return (
    <ul className={`${list} ph ph--${kind}`} role="status" aria-label={t.common.loading}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} style={{ animationDelay: `${Math.min(i, 11) * 70}ms` }}>
          <span className="ph-box" />
          {kind !== 'sets' && kind !== 'rows' && <span className="ph-line" />}
          {kind === 'cards' && <span className="ph-line ph-line--short" />}
        </li>
      ))}
    </ul>
  );
}
