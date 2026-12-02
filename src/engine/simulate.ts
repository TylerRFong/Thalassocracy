// Headless bot-vs-bot games, used by tests and by `npm run simulate` to check
// invariants and gather balance statistics for the design.

import { chooseBotAction, type BotWeights } from './bot.ts';
import { applyAction, createGame, playerVp, tokenTotal } from './game.ts';
import { Rng } from './rng.ts';
import { GOODS, LEVELS, TOKEN_TYPES, type GameRules, type GameState, type Level } from './types.ts';
import { viewFor } from './view.ts';

export interface SimulatedGame {
  final: GameState;
  actions: number;
  passes: number;
  reserves: number;
  blindReserves: number;
  purchases: Record<Level, number>;
  /** Turns that started with the player holding the maximum number of tokens. */
  turnsAtTokenCap: number;
  /** Turns in which tokens were returned to stay within the limit. */
  turnsWithReturns: number;
}

/** Throws if the state breaks a rule that must always hold. */
export function checkInvariants(s: GameState): void {
  const fail = (msg: string) => {
    throw new Error(`Invariant violated (seed ${s.seed}, round ${s.round}): ${msg}`);
  };
  for (const t of TOKEN_TYPES) {
    const expected = t === 'gold' ? s.rules.goldTokens : s.rules.goodsPerType;
    const held = s.players.reduce((n, p) => n + p.tokens[t], 0);
    if (s.supply[t] < 0) fail(`negative ${t} supply`);
    if (s.supply[t] + held !== expected) fail(`${t} tokens not conserved (${s.supply[t]} + ${held} != ${expected})`);
  }
  for (const p of s.players) {
    if (tokenTotal(p) > s.rules.maxTokens) fail(`${p.name} holds ${tokenTotal(p)} tokens`);
    if (p.reserved.length > s.rules.maxReserved) fail(`${p.name} holds ${p.reserved.length} reservations`);
    for (const t of TOKEN_TYPES) if (p.tokens[t] < 0) fail(`${p.name} has negative ${t}`);
    for (const r of p.reserved) if (!r.colony) fail('reserved colony missing from full state');
  }
  for (const level of LEVELS) {
    if (s.board[level].length !== s.rules.boardSize) fail(`level ${level} row has ${s.board[level].length} slots`);
    if (s.rules.deckSize === null && s.board[level].some((c) => c === null)) fail(`empty slot with endless deck`);
  }
  const ids = new Set<string>();
  const all = [
    ...LEVELS.flatMap((l) => s.board[l]),
    ...LEVELS.flatMap((l) => s.decks[l]),
    ...s.players.flatMap((p) => [...p.colonies, ...p.reserved.map((r) => r.colony)]),
  ];
  for (const c of all) {
    if (!c) continue;
    if (ids.has(c.id)) fail(`colony ${c.id} appears twice`);
    ids.add(c.id);
    const spec = s.rules.levels[c.level];
    const total = GOODS.reduce((n, g) => n + c.cost[g], 0);
    const kinds = GOODS.filter((g) => c.cost[g] > 0).length;
    if (total < spec.totalCost[0] || total > spec.totalCost[1]) fail(`${c.id} total cost ${total}`);
    if (kinds < spec.distinctGoods[0] || kinds > spec.distinctGoods[1]) fail(`${c.id} has ${kinds} goods`);
    if (Math.max(...GOODS.map((g) => c.cost[g])) < s.rules.minLargestCost) fail(`${c.id} has no good costing ${s.rules.minLargestCost}+`);
    if (c.vp < spec.vp[0] || c.vp > spec.vp[1]) fail(`${c.id} worth ${c.vp} VP`);
  }
  const owners = new Set<string>();
  for (const a of s.alliances) {
    if (a.ownerId) {
      if (owners.has(a.id)) fail(`alliance ${a.id} owned twice`);
      owners.add(a.id);
      const owner = s.players.find((p) => p.id === a.ownerId);
      if (!owner?.alliances.includes(a.id)) fail(`alliance ${a.id} owner mismatch`);
    }
  }
  if (s.status === 'finished') {
    const turns = new Set(s.players.map((p) => p.turns));
    if (s.result?.reason === 'victory' && turns.size !== 1) fail('game ended with unequal turns');
    if (s.result?.reason === 'victory' && !s.players.some((p) => playerVp(s, p) >= s.rules.targetVp)) {
      fail('victory without anyone reaching the target');
    }
  }
}

export function simulateGame(
  playerCount: number,
  seed: number,
  options: {
    rules?: Partial<GameRules>;
    maxActions?: number;
    check?: boolean;
    /** Per-player bot weight overrides, indexed by player id p1, p2, ... (before the turn order shuffle). */
    weights?: (Partial<BotWeights> | undefined)[];
  } = {},
): SimulatedGame {
  const players = Array.from({ length: playerCount }, (_, i) => ({ id: `p${i + 1}`, name: `Bot ${i + 1}` }));
  let state = createGame({ players, seed, rules: options.rules });
  const botRng = new Rng(seed ^ 0x9e3779b9);
  const random = () => botRng.next();
  const stats: SimulatedGame = {
    final: state,
    actions: 0,
    passes: 0,
    reserves: 0,
    blindReserves: 0,
    purchases: { 1: 0, 2: 0, 3: 0 },
    turnsAtTokenCap: 0,
    turnsWithReturns: 0,
  };
  const maxActions = options.maxActions ?? 5000;
  if (options.check) checkInvariants(state);
  while (state.status === 'playing') {
    if (stats.actions >= maxActions) throw new Error(`Game with seed ${seed} did not finish in ${maxActions} actions`);
    const actor = state.players[state.current]!;
    if (tokenTotal(actor) >= state.rules.maxTokens) stats.turnsAtTokenCap++;
    const weights = options.weights?.[Number(actor.id.slice(1)) - 1];
    const action = chooseBotAction(viewFor(state, actor.id), { random, weights });
    state = applyAction(state, actor.id, action);
    stats.actions++;
    if (action.type === 'buy') {
      const bought = state.players.find((p) => p.id === actor.id)!.colonies.at(-1)!;
      stats.purchases[bought.level]++;
    }
    if (action.type === 'reserve') stats.reserves++;
    if (action.type === 'reserveBlind') stats.blindReserves++;
    if (action.type === 'pass') stats.passes++;
    if ('discard' in action && action.discard?.length) stats.turnsWithReturns++;
    if (options.check) checkInvariants(state);
  }
  stats.final = state;
  return stats;
}
