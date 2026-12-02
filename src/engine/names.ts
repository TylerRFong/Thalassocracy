// Fictional place and alliance names, combined from parts with the seeded RNG.

import type { Rng } from './rng.ts';

const PREFIXES = ['Port', 'Fort', 'Cape', 'New', 'Saint', 'Point', 'Isle', 'Mount', 'Bay of', 'Villa'];

const ROOTS = [
  'Meridian', 'Halcyon', 'Corvina', 'Aurelia', 'Calder', 'Verdance', 'Saltmarsh', 'Tidewater',
  'Brightwater', 'Coralline', 'Ambergris', 'Maresol', 'Galevent', 'Seabright', 'Westmere', 'Lumen',
  'Sorrel', 'Larkspur', 'Hollowmere', 'Kestrel', 'Fairwind', 'Stillwater', 'Mistral', 'Solace',
  'Providence', 'Esperanza', 'Valora', 'Ardent', 'Cinderly', 'Gullhaven', 'Driftwood', 'Pelican',
  'Albatross', 'Marlin', 'Cormorant', 'Heron', 'Osprey', 'Petrel', 'Gannet', 'Ibis', 'Sargasso',
  'Ondine', 'Belcourt', 'Rosmarin', 'Caldera', 'Amaranth', 'Lazuli', 'Tamarind', 'Juniper', 'Wren',
];

const SUFFIXES = [
  'Landing', 'Reach', 'Harbour', 'Point', 'Bay', 'Sound', 'Cove', 'Shoals', 'Keys', 'Station',
  'Haven', 'Strand', 'Rock', 'Bluff', 'Narrows',
];

const ALLIANCE_ADJECTIVES = [
  'Azure', 'Coral', 'Amber', 'Saffron', 'Tidal', 'Southern', 'Windward', 'Leeward', 'Gilded',
  'Crimson', 'Emerald', 'Silver', 'Northern', 'Sable', 'Verdant', 'Cerulean', 'Brass', 'Pearl',
];

const ALLIANCE_NOUNS = [
  'Compact', 'Accord', 'League', 'Concord', 'Covenant', 'Pact', 'Charter', 'Syndicate',
  'Concordat', 'Entente', 'Treaty', 'Assembly', 'Union', 'Consortium',
];

export const BOT_NAMES = [
  'Admiral Vane', 'Commodore Hale', 'Captain Mireille', 'Governor Ashby', 'Navigator Ilse',
  'Factor Quill', 'Envoy Tamsin', 'Purser Odell',
];

function uniqueName(used: Set<string>, make: () => string): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    const name = make();
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  // The name space is large, but never loop forever.
  let n = 2;
  const base = make();
  while (used.has(`${base} ${roman(n)}`)) n++;
  const name = `${base} ${roman(n)}`;
  used.add(name);
  return name;
}

export function colonyName(rng: Rng, used: Set<string>): string {
  return uniqueName(used, () =>
    rng.next() < 0.6 ? `${rng.pick(PREFIXES)} ${rng.pick(ROOTS)}` : `${rng.pick(ROOTS)} ${rng.pick(SUFFIXES)}`,
  );
}

export function allianceName(rng: Rng, used: Set<string>): string {
  return uniqueName(used, () => `The ${rng.pick(ALLIANCE_ADJECTIVES)} ${rng.pick(ALLIANCE_NOUNS)}`);
}

export function roman(n: number): string {
  const table: [number, string][] = [
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [value, glyph] of table) {
    while (n >= value) {
      out += glyph;
      n -= value;
    }
  }
  return out;
}
