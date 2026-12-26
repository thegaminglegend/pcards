import { useState } from 'react';
import { t } from './i18n/index.ts';

/**
 * A set's logo. Some sets have none in either card database, and a listed logo can fail to load;
 * both get the set's name set as a wordmark, with the set's small symbol above it when there is one.
 */
export function SetLogo({ name, logo, symbol }: { name: string; logo: string | null; symbol?: string | null }) {
  const [broken, setBroken] = useState(false);
  const [noSymbol, setNoSymbol] = useState(false);
  if (logo && !broken) {
    return (
      <span className="set-logo">
        <img src={logo} alt="" loading="lazy" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span className="set-logo set-logo--none">
      {symbol && !noSymbol ? <img className="set-symbol" src={symbol} alt="" loading="lazy" onError={() => setNoSymbol(true)} /> : null}
      <span className="set-word">{name}</span>
    </span>
  );
}

/**
 * Some sets share a logo with another (a trainer gallery with its main set, every McDonald's year
 * with the others). This is the few words that tell them apart, shown before the card count.
 */
export function setTag(name: string, hasLogo: boolean): string | null {
  if (!hasLogo) return null;
  const part = /(Trainer Gallery|Galarian Gallery|Shiny Vault|Classic Collection)$/.exec(name);
  if (part) return part[1] ?? null;
  const year = /^McDonald's Collection (\d{4})$/.exec(name);
  return year?.[1] ?? null;
}

/** "Trainer Gallery · 30 cards", or just the count. */
export const setCount = (name: string, total: number, hasLogo: boolean) => {
  const tag = setTag(name, hasLogo);
  return `${tag ? `${tag} · ` : ''}${t.common.setCards(total)}`;
};
