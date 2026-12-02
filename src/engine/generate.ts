// Procedural colonies and alliances, following the ranges in the design doc.
//
// Colony cost: pick a total in the level's range, then how many different goods
// (within the level's range), then spread the total randomly over those goods.
// Victory points: the design gives only a range per level, so each colony gets a
// "difficulty" score (total cost, plus a penalty for concentrating the cost on one
// good, which is harder to collect) and the level's VP range is split into
// equal-width difficulty bands. Same cost always gives the same VP.

import { allianceName, colonyName } from './names.ts';
import type { Rng } from './rng.ts';
import {
  GOODS,
  emptyGoods,
  type Alliance,
  type Colony,
  type GameRules,
  type Good,
  type GoodCounts,
  type Level,
  type LevelSpec,
} from './types.ts';

/** How much each token of concentration (above an even spread) adds to difficulty. */
export const CONCENTRATION_WEIGHT = 0.5;

export function randomCost(rng: Rng, spec: LevelSpec, maxCostPerGood: number): GoodCounts {
  const total = rng.int(spec.totalCost[0], spec.totalCost[1]);
  const maxK = Math.min(spec.distinctGoods[1], total, GOODS.length);
  const minK = Math.min(maxK, Math.max(spec.distinctGoods[0], Math.ceil(total / maxCostPerGood), 1));
  const k = rng.int(minK, maxK);
  const cap = Math.max(maxCostPerGood, Math.ceil(total / k));
  const goods = rng.shuffle([...GOODS]).slice(0, k);
  const amounts = goods.map(() => 1);
  let remaining = total - k;
  while (remaining > 0) {
    const i = rng.int(0, k - 1);
    if ((amounts[i] as number) < cap) {
      amounts[i] = (amounts[i] as number) + 1;
      remaining--;
    }
  }
  const cost = emptyGoods();
  goods.forEach((good, i) => (cost[good] = amounts[i] as number));
  return cost;
}

function evenShare(total: number, spec: LevelSpec): number {
  return Math.ceil(total / Math.min(spec.distinctGoods[1], GOODS.length));
}

export function costDifficulty(cost: GoodCounts, spec: LevelSpec): number {
  const amounts = GOODS.map((g) => cost[g]).filter((n) => n > 0);
  const total = amounts.reduce((a, b) => a + b, 0);
  const largest = Math.max(0, ...amounts);
  return total + CONCENTRATION_WEIGHT * Math.max(0, largest - evenShare(total, spec));
}

/** Smallest and largest difficulty any cost for this level can have. */
export function difficultyRange(spec: LevelSpec, maxCostPerGood: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let total = spec.totalCost[0]; total <= spec.totalCost[1]; total++) {
    const maxK = Math.min(spec.distinctGoods[1], total, GOODS.length);
    const minK = Math.min(maxK, Math.max(spec.distinctGoods[0], Math.ceil(total / maxCostPerGood), 1));
    for (let k = minK; k <= maxK; k++) {
      const cap = Math.max(maxCostPerGood, Math.ceil(total / k));
      const smallestLargest = Math.ceil(total / k);
      const biggestLargest = Math.min(cap, total - (k - 1));
      const even = evenShare(total, spec);
      lo = Math.min(lo, total + CONCENTRATION_WEIGHT * Math.max(0, smallestLargest - even));
      hi = Math.max(hi, total + CONCENTRATION_WEIGHT * Math.max(0, biggestLargest - even));
    }
  }
  return [lo, hi];
}

export function vpForCost(cost: GoodCounts, spec: LevelSpec, maxCostPerGood: number): number {
  const [vpMin, vpMax] = spec.vp;
  const bands = vpMax - vpMin + 1;
  const [lo, hi] = difficultyRange(spec, maxCostPerGood);
  if (hi <= lo) return vpMax;
  const t = (costDifficulty(cost, spec) - lo) / (hi - lo);
  return Math.min(vpMax, vpMin + Math.floor(t * bands));
}

export interface Mint {
  rng: Rng;
  rules: GameRules;
  names: Set<string>;
  nextId: () => string;
}

export function mintColony(mint: Mint, level: Level, good: Good): Colony {
  const spec = mint.rules.levels[level];
  const cost = randomCost(mint.rng, spec, mint.rules.maxCostPerGood);
  return {
    id: mint.nextId(),
    name: colonyName(mint.rng, mint.names),
    level,
    good,
    cost,
    vp: vpForCost(cost, spec, mint.rules.maxCostPerGood),
  };
}

/** `count` colonies whose goods are spread as evenly as possible, shuffled. */
export function mintBatch(mint: Mint, level: Level, count: number): Colony[] {
  const goods = mint.rng.shuffle([...GOODS]);
  const batch: Colony[] = [];
  for (let i = 0; i < count; i++) batch.push(mintColony(mint, level, goods[i % GOODS.length] as Good));
  return mint.rng.shuffle(batch);
}

export function generateAlliances(mint: Mint): Alliance[] {
  const { rng, rules } = mint;
  const alliances: Alliance[] = [];
  const seen = new Set<string>();
  for (let guard = 0; alliances.length < rules.allianceCount && guard < 1000; guard++) {
    const shape = rng.pick(rules.allianceShapes);
    const goods = rng
      .shuffle([...GOODS])
      .slice(0, shape.goods)
      .sort((a, b) => GOODS.indexOf(a) - GOODS.indexOf(b));
    const key = `${shape.each}:${goods.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const requires = emptyGoods();
    for (const g of goods) requires[g] = shape.each;
    alliances.push({
      id: `a${alliances.length + 1}`,
      name: allianceName(rng, mint.names),
      requires,
      vp: rules.allianceVp,
      ownerId: null,
    });
  }
  return alliances;
}
