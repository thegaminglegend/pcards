import { namePieces } from '../shared/species.ts';
import { t } from './i18n/index.ts';

/**
 * A card's name with the Pokémon in it as a link to that Pokémon's cards: "Mega Darkrai ex" underlines
 * Darkrai. A tag team has a link for each. Trainers and energy, and the name already searched for
 * (`now`), stay plain words.
 */
export function CardName({ name, onFind, now = '' }: { name: string; onFind: (pokemon: string) => void; now?: string }) {
  return namePieces(name).map((p, i) =>
    p.pokemon && p.text.toLowerCase() !== now.trim().toLowerCase() ? (
      <button key={i} className="name-link" onClick={() => onFind(p.text)} title={t.find.nameMore(p.text)}>
        {p.text}
      </button>
    ) : (
      p.text
    ),
  );
}
