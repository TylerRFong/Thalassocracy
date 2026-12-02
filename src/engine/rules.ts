// Every tunable number lives here. Values marked DESIGN come straight from
// Thalassocracy.md; values marked ASSUMPTION fill gaps the design leaves open.

import type { GameRules, Level, LevelSpec } from './types.ts';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

type ByPlayerCount = Readonly<Record<2 | 3 | 4, number>>;

export const DESIGN = {
  targetVp: 15,
  goodsPerType: { 2: 4, 3: 5, 4: 6 } as ByPlayerCount,
  goldTokens: 5,
  /** Face-up colonies per level. */
  boardSize: { 2: 3, 3: 4, 4: 5 } as ByPlayerCount,
  allianceCount: { 2: 3, 3: 4, 4: 5 } as ByPlayerCount,
  allianceVp: 3,
  /** 3 colonies each of 3 goods, or 4 colonies each of 2 goods. */
  allianceShapes: [
    { goods: 3, each: 3 },
    { goods: 2, each: 4 },
  ],
  maxTokens: 10,
  maxReserved: 3,
  maxTakeDifferent: 3,
  levels: {
    1: { distinctGoods: [2, 4], totalCost: [3, 5], vp: [0, 1] },
    2: { distinctGoods: [2, 4], totalCost: [5, 8], vp: [1, 3] },
    3: { distinctGoods: [1, 4], totalCost: [8, 13], vp: [3, 5] },
  } as Record<Level, LevelSpec>,
  /** Every colony costs at least 2 of one good, so none is a flat 1-1-1 (playtesting change). */
  minLargestCost: 2,
} as const;

export const ASSUMPTIONS = {
  /** No single good may cost more than this (keeps 1-good level III colonies at 8). */
  maxCostPerGood: 8,
  /** The design never says decks run out, so colonies are generated endlessly. */
  deckSize: null as number | null,
  /** Blind reservations are secret, like a face-down card. */
  hideBlindReserves: true,
  /** If every player passes in a row nothing can change, so the game is scored. */
  endOnStalemate: true,
} as const;

export function resolveRules(playerCount: number, overrides: Partial<GameRules> = {}): GameRules {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Thalassocracy needs ${MIN_PLAYERS}-${MAX_PLAYERS} players (got ${playerCount}).`);
  }
  const n = playerCount as 2 | 3 | 4;
  return {
    playerCount,
    targetVp: DESIGN.targetVp,
    goodsPerType: DESIGN.goodsPerType[n],
    goldTokens: DESIGN.goldTokens,
    boardSize: DESIGN.boardSize[n],
    allianceCount: DESIGN.allianceCount[n],
    allianceVp: DESIGN.allianceVp,
    allianceShapes: DESIGN.allianceShapes,
    maxTokens: DESIGN.maxTokens,
    maxReserved: DESIGN.maxReserved,
    maxTakeDifferent: DESIGN.maxTakeDifferent,
    levels: DESIGN.levels,
    maxCostPerGood: ASSUMPTIONS.maxCostPerGood,
    minLargestCost: DESIGN.minLargestCost,
    deckSize: ASSUMPTIONS.deckSize,
    hideBlindReserves: ASSUMPTIONS.hideBlindReserves,
    endOnStalemate: ASSUMPTIONS.endOnStalemate,
    ...overrides,
  };
}
