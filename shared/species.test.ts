import { expect, test } from 'vitest';
import species from './species.json' with { type: 'json' };
import zhNames from './zh-names.json' with { type: 'json' };
import { holdsWhole, namePieces, spellings } from './species.ts';

const found = (card: string) => namePieces(card).filter((p) => p.pokemon).map((p) => p.text);

test("a Pokémon's own name is found in a card's name", () => {
  expect(found('Mega Darkrai ex')).toEqual(['Darkrai']);
  expect(found("Team Rocket's Mewtwo ex")).toEqual(['Mewtwo']);
  expect(found('Zygarde-EX')).toEqual(['Zygarde']);
  expect(found('Porygon2')).toEqual(['Porygon2']);
  expect(found('Porygon-Z GX')).toEqual(['Porygon-Z']);
  expect(found("Galarian Sirfetch'd V")).toEqual(["Sirfetch'd"]);
  expect(found('Farfetch’d')).toEqual(['Farfetch’d']);
  expect(found("Giovanni's Nidoran ♂")).toEqual(['Nidoran ♂']);
  expect(found('Team Rocket\'s Nidoran♀')).toEqual(['Nidoran♀']);
  expect(found('Flabébé')).toEqual(['Flabébé']);
  expect(found('Mime Jr.')).toEqual(['Mime Jr.']);
  expect(found('Mewtwo & Mew GX')).toEqual(['Mewtwo', 'Mew']);
  expect(found('Togepi & Cleffa & Igglybuff GX')).toEqual(['Togepi', 'Cleffa', 'Igglybuff']);
});

test('trainers and energy have none, and the pieces always make the name again', () => {
  for (const name of ['Potion', "Iris's Fighting Spirit", 'Double Turbo Energy']) expect(found(name)).toEqual([]);
  for (const name of ['Mewtwo & Mew GX', 'Potion', 'M Glalie EX', '']) expect(namePieces(name).map((p) => p.text).join('')).toBe(name);
});

test('every name in the list finds itself, and the list is the one searches use', () => {
  for (const name of species) expect(found(name)).toEqual([name]);
  expect(species).toEqual(zhNames.map((n) => n[0]));
});

test('a name inside a longer one is not that Pokémon', () => {
  expect(holdsWhole('Mew ex', 'Mew')).toBe(true);
  expect(holdsWhole('Mewtwo & Mew GX', 'mew')).toBe(true);
  expect(holdsWhole('Mewtwo ex', 'Mew')).toBe(false);
  expect(holdsWhole('Porygon2', 'Porygon')).toBe(false);
  expect(holdsWhole('Nidoran♀', 'Nidoran ♀')).toBe(true);
  expect(spellings("Farfetch’d")).toContain("Farfetch'd");
  expect(spellings('Nidoran♂')).toContain('Nidoran ♂');
  expect(spellings('Pikachu')).toEqual(['Pikachu']);
});
