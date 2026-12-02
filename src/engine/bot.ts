// A greedy one-turn-lookahead AI. It only sees its own GameView (no peeking at
// decks or hidden reserves). For every possible action (each legal take, each
// affordable purchase, each reservation, or passing) it scores the resulting
// position and plays the best one.

import { bonusesOf, excessAfterGain, legalTakes, paymentFor, playerVp, reserveProblem, shortfall } from './game.ts';
import {
  GOODS,
  LEVELS,
  TOKEN_TYPES,
  emptyGoods,
  type Action,
  type Alliance,
  type Colony,
  type GameView,
  type Good,
  type GoodCounts,
  type PlayerState,
  type TokenCounts,
  type TokenType,
} from './types.ts';

export interface BotWeights {
  vp: number;
  bonus: number;
  token: number;
  gold: number;
  /** Weight of the best, second-best and third-best purchase targets. */
  targets: readonly number[];
  /** Board colonies may be taken by someone else; reserved ones may not. */
  boardSecurity: number;
  allianceProgress: number;
  allianceHelp: number;
  reservedSlot: number;
  /** Goods tokens beyond this many are worth only `tokenExcess` each (they clog the token limit). */
  tokenComfort: number;
  tokenExcess: number;
  /** Static evaluation can't see that a wasted turn is lost tempo, so charge for it. */
  pass: number;
  noise: number;
}

export const BOT_WEIGHTS: Readonly<BotWeights> = {
  vp: 100,
  bonus: 50,
  token: 4,
  gold: 5,
  targets: [0.55, 0.25, 0.12],
  boardSecurity: 0.7,
  allianceProgress: 0.5,
  allianceHelp: 0.15,
  reservedSlot: 100,
  tokenComfort: 6,
  tokenExcess: 1,
  pass: 60,
  noise: 3,
};

export interface BotOptions {
  /** Source of randomness for tie-breaking noise (defaults to Math.random). */
  random?: () => number;
  /** Override weights to give a bot a different personality. */
  weights?: Partial<BotWeights>;
}

interface Sim {
  tokens: TokenCounts;
  bonus: GoodCounts;
  vp: number;
  reserved: Colony[];
  blindReserves: number;
  colonies: number;
  alliances: Set<string>;
}

interface Ctx {
  w: BotWeights;
  board: Colony[];
  purchasable: Colony[];
  openAlliances: Alliance[];
  demand: GoodCounts;
  /** How much a permanent bonus is still worth (1 early, lower near the end). */
  engine: number;
  /** In the final round every remaining turn is that player's last. */
  lastTurn: boolean;
}

function goodsHeld(t: TokenCounts): number {
  return GOODS.reduce((n, g) => n + t[g], 0);
}

function tokenScore(w: BotWeights, t: TokenCounts): number {
  const goods = goodsHeld(t);
  return (
    Math.min(goods, w.tokenComfort) * w.token +
    Math.max(0, goods - w.tokenComfort) * w.tokenExcess +
    t.gold * w.gold
  );
}

function makeContext(view: GameView, me: PlayerState, w: BotWeights): Ctx {
  const board = LEVELS.flatMap((level) => view.board[level].filter((c): c is Colony => c !== null));
  const reserved = me.reserved.flatMap((r) => (r.colony ? [r.colony] : []));
  const openAlliances = view.alliances.filter((a) => a.ownerId === null);
  const demandRaw = emptyGoods();
  for (const c of [...board, ...reserved]) {
    for (const g of GOODS) demandRaw[g] += c.cost[g] * (1 + c.vp);
  }
  const bonus = bonusesOf(me);
  for (const a of openAlliances) {
    for (const g of GOODS) if (a.requires[g] > bonus[g]) demandRaw[g] += 6 * (1 + w.allianceProgress);
  }
  const peak = Math.max(1, ...GOODS.map((g) => demandRaw[g]));
  const demand = emptyGoods();
  for (const g of GOODS) demand[g] = demandRaw[g] / peak;
  const leaderVp = Math.max(...view.players.map((p) => playerVp(view, p)));
  const engine = Math.max(0.25, 1 - (0.75 * leaderVp) / view.rules.targetVp);
  return { w, board, purchasable: [...board, ...reserved], openAlliances, demand, engine, lastTurn: view.finalRound };
}

function simFrom(view: GameView, me: PlayerState): Sim {
  return {
    tokens: { ...me.tokens },
    bonus: bonusesOf(me),
    vp: playerVp(view, me),
    reserved: me.reserved.flatMap((r) => (r.colony ? [r.colony] : [])),
    blindReserves: 0,
    colonies: me.colonies.length,
    alliances: new Set(me.alliances),
  };
}

function cloneSim(s: Sim): Sim {
  return { ...s, tokens: { ...s.tokens }, bonus: { ...s.bonus }, reserved: [...s.reserved], alliances: new Set(s.alliances) };
}

function simTake(base: Sim, take: Good[]): Sim {
  const s = cloneSim(base);
  for (const g of take) s.tokens[g]++;
  return s;
}

function simBuy(ctx: Ctx, base: Sim, colony: Colony): Sim | null {
  const pay = paymentFor({ tokens: base.tokens, colonies: [] }, colony.cost, base.bonus);
  if (!pay) return null;
  const s = cloneSim(base);
  for (const t of Object.keys(pay) as (keyof TokenCounts)[]) s.tokens[t] -= pay[t];
  s.bonus[colony.good]++;
  s.vp += colony.vp;
  s.colonies++;
  s.reserved = s.reserved.filter((c) => c.id !== colony.id);
  for (const a of ctx.openAlliances) {
    if (!s.alliances.has(a.id) && GOODS.every((g) => s.bonus[g] >= a.requires[g])) {
      s.alliances.add(a.id);
      s.vp += a.vp;
    }
  }
  return s;
}

function targetValue(ctx: Ctx, sim: Sim, c: Colony, security: number): number {
  const { w } = ctx;
  const missing = shortfall(sim.tokens, sim.bonus, c.cost);
  let worth = c.vp * w.vp + w.bonus * ctx.engine * (0.5 + ctx.demand[c.good]);
  for (const a of ctx.openAlliances) {
    if (!sim.alliances.has(a.id) && a.requires[c.good] > sim.bonus[c.good]) worth += a.vp * w.vp * w.allianceHelp;
  }
  return (security * worth) / Math.pow(1 + missing, 1.5);
}

function evaluate(ctx: Ctx, sim: Sim, removedId: string | null): number {
  const { w } = ctx;
  let score = sim.vp * w.vp;
  if (ctx.lastTurn) return score - sim.colonies * 0.5 + goodsHeld(sim.tokens) * 0.01;

  for (const g of GOODS) score += sim.bonus[g] * w.bonus * ctx.engine * (0.5 + ctx.demand[g]);
  score += tokenScore(w, sim.tokens);

  const values: number[] = [];
  for (const c of ctx.board) if (c.id !== removedId) values.push(targetValue(ctx, sim, c, w.boardSecurity));
  for (const c of sim.reserved) values.push(targetValue(ctx, sim, c, 1));
  values.sort((a, b) => b - a);
  w.targets.forEach((weight, i) => (score += (values[i] ?? 0) * weight));

  for (const a of ctx.openAlliances) {
    if (sim.alliances.has(a.id)) continue;
    let have = 0;
    let need = 0;
    for (const g of GOODS) {
      need += a.requires[g];
      have += Math.min(sim.bonus[g], a.requires[g]);
    }
    if (need > 0) score += (have / need) ** 2 * a.vp * w.vp * w.allianceProgress;
  }
  score -= (sim.reserved.length + sim.blindReserves) * w.reservedSlot;
  return score;
}

/** Picks tokens to return one at a time, each time keeping the best-scoring position. */
function chooseDiscards(ctx: Ctx, sim: Sim, excess: number, removedId: string | null): { sim: Sim; discard: TokenType[] } {
  let current = sim;
  const discard: TokenType[] = [];
  for (let i = 0; i < excess; i++) {
    let best: { sim: Sim; token: TokenType; score: number } | null = null;
    for (const token of TOKEN_TYPES) {
      if (current.tokens[token] <= 0) continue;
      const next = cloneSim(current);
      next.tokens[token]--;
      const score = evaluate(ctx, next, removedId);
      if (!best || score > best.score) best = { sim: next, token, score };
    }
    if (!best) break;
    discard.push(best.token);
    current = best.sim;
  }
  return { sim: current, discard };
}

function sameTokens(a: readonly TokenType[], b: readonly TokenType[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

export function chooseBotAction(view: GameView, options: BotOptions = {}): Action {
  const me = view.players[view.current];
  if (!me || me.id !== view.viewer || view.status !== 'playing') return { type: 'pass' };
  const random = options.random ?? Math.random;
  const w: BotWeights = { ...BOT_WEIGHTS, ...options.weights };
  const ctx = makeContext(view, me, w);
  const base = simFrom(view, me);

  let best: Action = { type: 'pass' };
  let bestScore = -Infinity;
  // Idle actions (passing, or returning exactly what was taken) waste a turn.
  const consider = (action: Action, sim: Sim, removedId: string | null, idle = false) => {
    const score = evaluate(ctx, sim, removedId) + random() * w.noise - (idle ? w.pass : 0);
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  };
  /** Applies a token gain, returning tokens first if it goes over the limit. */
  const gain = (sim: Sim, gained: TokenType[], removedId: string | null) => {
    const excess = excessAfterGain(view, me, gained);
    return excess > 0 ? chooseDiscards(ctx, sim, excess, removedId) : { sim, discard: undefined };
  };

  consider({ type: 'pass' }, base, null, true);
  for (const take of legalTakes(view, me)) {
    const { sim, discard } = gain(simTake(base, take), take, null);
    const idle = discard !== undefined && sameTokens(take, discard);
    consider({ type: 'take', tokens: take, ...(discard ? { discard } : {}) }, sim, null, idle);
  }
  for (const colony of ctx.purchasable) {
    const afterBuy = simBuy(ctx, base, colony);
    if (afterBuy) consider({ type: 'buy', colonyId: colony.id }, afterBuy, colony.id);
  }
  if (reserveProblem(view, me) === null) {
    for (const colony of ctx.board) {
      const reserved = cloneSim(base);
      reserved.tokens.gold++;
      reserved.reserved.push(colony);
      const { sim, discard } = gain(reserved, ['gold'], colony.id);
      consider({ type: 'reserve', colonyId: colony.id, ...(discard ? { discard } : {}) }, sim, colony.id);
    }
    for (const level of LEVELS) {
      if (view.deckCounts[level] === 0) continue;
      const reserved = cloneSim(base);
      reserved.tokens.gold++;
      reserved.blindReserves++;
      const { sim, discard } = gain(reserved, ['gold'], null);
      consider({ type: 'reserveBlind', level, ...(discard ? { discard } : {}) }, sim, null);
    }
  }
  return best;
}
