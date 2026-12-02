// Procedural colonies and alliances, following the ranges in the design doc.
//
// Colony cost: pick a total in the level's range, then how many different goods
// (within the level's range), then spread the total randomly over those goods. At
// least one good always costs `minLargestCost` or more, so no price is a flat 1-1-1.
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

export type CostLimits = Pick<GameRules, 'maxCostPerGood' | 'minLargestCost'>;

/**
 * How many different goods a price with this total may use: within the level's range, few
 * enough goods that one of them can still cost `minLargestCost` (with every good costing at
 * least 1, that needs k <= total - minLargestCost + 1), and enough that none exceeds the cap.
 */
function goodsCountRange(total: number, spec: LevelSpec, limits: CostLimits): [number, number] | null {
  const lo = Math.max(spec.distinctGoods[0], Math.ceil(total / limits.maxCostPerGood), 1);
  const hi = Math.min(spec.distinctGoods[1], total - limits.minLargestCost + 1, GOODS.length);
  return lo <= hi ? [lo, hi] : null;
}

function possibleTotals(spec: LevelSpec, limits: CostLimits): number[] {
  const totals: number[] = [];
  for (let t = spec.totalCost[0]; t <= spec.totalCost[1]; t++) if (goodsCountRange(t, spec, limits)) totals.push(t);
  if (totals.length === 0) throw new Error('No colony price satisfies these cost rules.');
  return totals;
}

export function randomCost(rng: Rng, spec: LevelSpec, limits: CostLimits): GoodCounts {
  const total = rng.pick(possibleTotals(spec, limits));
  const [minK, maxK] = goodsCountRange(total, spec, limits) as [number, number];
  const k = rng.int(minK, maxK);
  const cap = Math.max(limits.maxCostPerGood, Math.ceil(total / k), limits.minLargestCost);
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
  // A minimum of 2 always holds already (k < total leaves a token to spread). Larger minimums
  // move tokens onto the priciest good until it gets there; k guarantees there are enough.
  const lead = amounts.indexOf(Math.max(...amounts));
  for (let i = 0; (amounts[lead] as number) < limits.minLargestCost; i = (i + 1) % k) {
    if (i !== lead && (amounts[i] as number) > 1) {
      amounts[i] = (amounts[i] as number) - 1;
      amounts[lead] = (amounts[lead] as number) + 1;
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

/** Smallest and largest difficulty any allowed price for this level can have. */
export function difficultyRange(spec: LevelSpec, limits: CostLimits): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const total of possibleTotals(spec, limits)) {
    const [minK, maxK] = goodsCountRange(total, spec, limits) as [number, number];
    for (let k = minK; k <= maxK; k++) {
      const cap = Math.max(limits.maxCostPerGood, Math.ceil(total / k), limits.minLargestCost);
      const smallestLargest = Math.max(Math.ceil(total / k), limits.minLargestCost);
      const biggestLargest = Math.min(cap, total - (k - 1));
      const even = evenShare(total, spec);
      lo = Math.min(lo, total + CONCENTRATION_WEIGHT * Math.max(0, smallestLargest - even));
      hi = Math.max(hi, total + CONCENTRATION_WEIGHT * Math.max(0, biggestLargest - even));
    }
  }
  return [lo, hi];
}

export function vpForCost(cost: GoodCounts, spec: LevelSpec, limits: CostLimits): number {
  const [vpMin, vpMax] = spec.vp;
  const bands = vpMax - vpMin + 1;
  const [lo, hi] = difficultyRange(spec, limits);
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
  const cost = randomCost(mint.rng, spec, mint.rules);
  return {
    id: mint.nextId(),
    name: colonyName(mint.rng, mint.names),
    level,
    good,
    cost,
    vp: vpForCost(cost, spec, mint.rules),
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
