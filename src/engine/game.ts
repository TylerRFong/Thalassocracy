// The rules of Thalassocracy as pure functions: applyAction(state, player, action)
// returns a new state and never mutates its input. Validation helpers accept any
// GameCore, so clients can run them against their own (filtered) view.

import { mintBatch, generateAlliances, type Mint } from './generate.ts';
import { roman } from './names.ts';
import { Rng, randomSeed } from './rng.ts';
import { resolveRules } from './rules.ts';
import {
  GOODS,
  LEVELS,
  TOKEN_TYPES,
  emptyGoods,
  emptyTokens,
  isGood,
  isLevel,
  isTokenType,
  type Action,
  type Alliance,
  type Colony,
  type GameCore,
  type GameResult,
  type GameRules,
  type GameState,
  type Good,
  type GoodCounts,
  type Level,
  type LogEntry,
  type PlayerState,
  type Standing,
  type TokenCounts,
  type TokenType,
} from './types.ts';

export class RuleError extends Error {
  override name = 'RuleError';
}

export interface PlayerSeat {
  id: string;
  name: string;
}

export interface CreateGameOptions {
  players: PlayerSeat[];
  seed?: number;
  rules?: Partial<GameRules>;
  /** The design calls for a random turn order; tests may turn it off. */
  randomOrder?: boolean;
}

const STATE_LOG_LIMIT = 400;

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function tokenTotal(p: PlayerState): number {
  let n = 0;
  for (const t of TOKEN_TYPES) n += p.tokens[t];
  return n;
}

/** Permanent discounts: one per owned colony of each good. */
export function bonusesOf(p: Pick<PlayerState, 'colonies'>): GoodCounts {
  const b = emptyGoods();
  for (const c of p.colonies) b[c.good]++;
  return b;
}

export function playerVp(g: Pick<GameCore, 'alliances'>, p: PlayerState): number {
  let vp = 0;
  for (const c of p.colonies) vp += c.vp;
  for (const a of g.alliances) if (a.ownerId === p.id) vp += a.vp;
  return vp;
}

export function currentPlayer(g: GameCore): PlayerState {
  const p = g.players[g.current];
  if (!p) throw new Error('No current player');
  return p;
}

/**
 * Tokens needed to buy something with this cost, using goods first and gold to
 * cover any shortfall. Null if the player cannot afford it.
 */
export function paymentFor(
  p: Pick<PlayerState, 'tokens' | 'colonies'>,
  cost: GoodCounts,
  bonuses: GoodCounts = bonusesOf(p),
): TokenCounts | null {
  const pay = emptyTokens();
  let gold = 0;
  for (const g of GOODS) {
    const need = Math.max(0, cost[g] - bonuses[g]);
    const fromGoods = Math.min(need, p.tokens[g]);
    pay[g] = fromGoods;
    gold += need - fromGoods;
  }
  if (gold > p.tokens.gold) return null;
  pay.gold = gold;
  return pay;
}

/** How many more tokens (of the right goods) the player would need. 0 = affordable. */
export function shortfall(
  tokens: TokenCounts,
  bonuses: GoodCounts,
  cost: GoodCounts,
): number {
  let missing = 0;
  for (const g of GOODS) missing += Math.max(0, cost[g] - bonuses[g] - tokens[g]);
  return Math.max(0, missing - tokens.gold);
}

export function meetsAlliance(bonuses: GoodCounts, alliance: Alliance): boolean {
  return GOODS.every((g) => bonuses[g] >= alliance.requires[g]);
}

export interface BoardLocation {
  level: Level;
  index: number;
  colony: Colony;
}

export function findOnBoard(g: Pick<GameCore, 'board'>, colonyId: string): BoardLocation | null {
  for (const level of LEVELS) {
    const index = g.board[level].findIndex((c) => c?.id === colonyId);
    const colony = g.board[level][index];
    if (index >= 0 && colony) return { level, index, colony };
  }
  return null;
}

export type PurchaseSource =
  | ({ where: 'board' } & BoardLocation)
  | { where: 'reserve'; index: number; colony: Colony };

/** A colony the player could purchase: face-up on the board, or reserved by them. */
export function findPurchasable(g: GameCore, p: PlayerState, colonyId: string): PurchaseSource | null {
  const onBoard = findOnBoard(g, colonyId);
  if (onBoard) return { where: 'board', ...onBoard };
  const index = p.reserved.findIndex((r) => r.colony?.id === colonyId);
  const colony = p.reserved[index]?.colony;
  if (index >= 0 && colony) return { where: 'reserve', index, colony };
  return null;
}

// ---------------------------------------------------------------------------
// Validation (works on full states and on player views)
// ---------------------------------------------------------------------------

/** Which goods may be taken together. The token limit is handled by discards. */
export function validateTake(g: GameCore, _p: PlayerState, tokens: readonly Good[]): string | null {
  if (!tokens.every(isGood)) return 'Only goods can be taken; gold comes with a reservation.';
  if (tokens.length === 0) return 'Choose at least one good to take.';
  const { goodsPerType, maxTakeDifferent } = g.rules;
  if (tokens.length === 2 && tokens[0] === tokens[1]) {
    const good = tokens[0] as Good;
    if (g.supply[good] < goodsPerType || g.supply[good] < 2) {
      return `Two ${good} can only be taken while all ${goodsPerType} are in the supply.`;
    }
    return null;
  }
  if (tokens.length > maxTakeDifferent) return `Take at most ${maxTakeDifferent} different goods.`;
  if (new Set(tokens).size !== tokens.length) {
    return `Goods must all be different (or exactly two of one good with a full supply).`;
  }
  for (const good of tokens) if (g.supply[good] < 1) return `There is no ${good} left in the supply.`;
  return null;
}

/** Tokens the player would hold after gaining these, before returning any. */
export function tokensAfterGain(p: Pick<PlayerState, 'tokens'>, gained: readonly TokenType[]): TokenCounts {
  const after = { ...p.tokens };
  for (const t of gained) after[t]++;
  return after;
}

/** How many tokens must be returned after gaining these (0 if still within the limit). */
export function excessAfterGain(g: GameCore, p: PlayerState, gained: readonly TokenType[]): number {
  return Math.max(0, tokenTotal(p) + gained.length - g.rules.maxTokens);
}

/** Returned tokens must bring the player back to exactly the limit, from tokens they hold. */
export function validateDiscard(
  g: GameCore,
  p: PlayerState,
  gained: readonly TokenType[],
  discard: readonly TokenType[] = [],
): string | null {
  const excess = excessAfterGain(g, p, gained);
  if (discard.length !== excess) {
    if (excess === 0) return 'Tokens are only returned when you would go over the limit.';
    return `Return ${excess} token${excess === 1 ? '' : 's'} to the supply to stay at ${g.rules.maxTokens}.`;
  }
  const after = tokensAfterGain(p, gained);
  for (const t of discard) {
    if (!isTokenType(t)) return 'Unknown token.';
    if (after[t] <= 0) return `You don't have enough ${t} to return.`;
    after[t]--;
  }
  return null;
}

export function reserveProblem(g: GameCore, p: PlayerState): string | null {
  if (p.reserved.length >= g.rules.maxReserved) return `You already hold ${g.rules.maxReserved} reserved colonies.`;
  if (g.supply.gold < 1) return 'There is no gold left, so you cannot reserve.';
  return null;
}

export function validateAction(g: GameCore, playerId: string, action: Action): string | null {
  if (g.status !== 'playing') return 'The game is over.';
  const p = g.players[g.current];
  if (!p || p.id !== playerId) return 'It is not your turn.';
  switch (action.type) {
    case 'take':
      return validateTake(g, p, action.tokens) ?? validateDiscard(g, p, action.tokens, action.discard);
    case 'reserve': {
      const problem = reserveProblem(g, p);
      if (problem) return problem;
      if (!findOnBoard(g, action.colonyId)) return 'That colony is not on the board.';
      return validateDiscard(g, p, ['gold'], action.discard);
    }
    case 'reserveBlind': {
      const problem = reserveProblem(g, p);
      if (problem) return problem;
      if (!isLevel(action.level)) return 'Unknown colony level.';
      if (g.deckCounts[action.level] === 0) return `The level ${roman(action.level)} deck is empty.`;
      return validateDiscard(g, p, ['gold'], action.discard);
    }
    case 'buy': {
      const source = findPurchasable(g, p, action.colonyId);
      if (!source) return 'That colony is not available to you.';
      return paymentFor(p, source.colony.cost) ? null : `You cannot afford ${source.colony.name}.`;
    }
    case 'pass':
      return null;
    default:
      return 'Unknown action.';
  }
}

/** Every combination of goods the current player may take (returning tokens if over the limit). */
export function legalTakes(g: GameCore, _p: PlayerState): Good[][] {
  if (g.status !== 'playing') return [];
  const available = GOODS.filter((good) => g.supply[good] > 0);
  const takes: Good[][] = [];
  const combine = (start: number, picked: Good[]) => {
    for (let i = start; i < available.length; i++) {
      const next = [...picked, available[i] as Good];
      takes.push(next);
      if (next.length < g.rules.maxTakeDifferent) combine(i + 1, next);
    }
  };
  combine(0, []);
  for (const good of GOODS) {
    if (g.supply[good] >= g.rules.goodsPerType && g.supply[good] >= 2) takes.push([good, good]);
  }
  return takes;
}

function parseDiscard(raw: unknown): TokenType[] | undefined | null {
  if (raw === undefined) return undefined;
  return Array.isArray(raw) && raw.length <= 3 && raw.every(isTokenType) ? [...raw] : null;
}

/** Network input is untrusted: accept only well-formed actions. */
export function parseAction(raw: unknown): Action | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const discard = parseDiscard(a.discard);
  if (discard === null) return null;
  const withDiscard = discard ? { discard } : {};
  const isId = (v: unknown): v is string => typeof v === 'string' && v.length <= 32;
  switch (a.type) {
    case 'take':
      return Array.isArray(a.tokens) && a.tokens.length <= 3 && a.tokens.every(isGood)
        ? { type: 'take', tokens: [...a.tokens], ...withDiscard }
        : null;
    case 'reserve':
      return isId(a.colonyId) ? { type: 'reserve', colonyId: a.colonyId, ...withDiscard } : null;
    case 'buy':
      return isId(a.colonyId) ? { type: 'buy', colonyId: a.colonyId } : null;
    case 'reserveBlind':
      return isLevel(a.level) ? { type: 'reserveBlind', level: a.level, ...withDiscard } : null;
    case 'pass':
      return { type: 'pass' };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

function makeMint(s: GameState, rng: Rng, names: Set<string>): Mint {
  return { rng, rules: s.rules, names, nextId: () => `c${s.nextId++}` };
}

function drawColony(s: GameState, mint: Mint, level: Level): Colony | null {
  if (s.rules.deckSize === null && s.decks[level].length === 0) {
    s.decks[level] = mintBatch(mint, level, GOODS.length);
  }
  return s.decks[level].shift() ?? null;
}

function refreshDeckCounts(s: GameState): void {
  for (const level of LEVELS) s.deckCounts[level] = s.rules.deckSize === null ? null : s.decks[level].length;
}

type LogInput = LogEntry extends infer E ? (E extends unknown ? Omit<E, 'seq' | 'round'> : never) : never;

function addLog(s: GameCore, entry: LogInput): void {
  const last = s.log[s.log.length - 1];
  s.log.push({ ...entry, seq: (last?.seq ?? 0) + 1, round: s.round } as LogEntry);
  if (s.log.length > STATE_LOG_LIMIT) s.log.splice(0, s.log.length - STATE_LOG_LIMIT);
}

export function createGame(options: CreateGameOptions): GameState {
  const seats = options.players;
  const rules = resolveRules(seats.length, options.rules);
  if (new Set(seats.map((p) => p.id)).size !== seats.length) throw new Error('Player ids must be unique.');
  const seed = (options.seed ?? randomSeed()) >>> 0;
  const rng = new Rng(seed);
  const order = options.randomOrder === false ? [...seats] : rng.shuffle([...seats]);
  const supply = emptyTokens();
  for (const g of GOODS) supply[g] = rules.goodsPerType;
  supply.gold = rules.goldTokens;

  const s: GameState = {
    rules,
    seed,
    rngState: 0,
    decks: { 1: [], 2: [], 3: [] },
    nextId: 1,
    usedNames: [],
    players: order.map((seat) => ({
      id: seat.id,
      name: seat.name,
      tokens: emptyTokens(),
      colonies: [],
      reserved: [],
      alliances: [],
      turns: 0,
    })),
    current: 0,
    supply,
    board: { 1: [], 2: [], 3: [] },
    deckCounts: { 1: null, 2: null, 3: null },
    alliances: [],
    round: 1,
    finalRound: false,
    passStreak: 0,
    status: 'playing',
    result: null,
    log: [],
  };

  const names = new Set<string>();
  const mint = makeMint(s, rng, names);
  if (rules.deckSize !== null) {
    for (const level of LEVELS) s.decks[level] = mintBatch(mint, level, rules.deckSize);
  }
  for (const level of LEVELS) {
    s.board[level] = Array.from({ length: rules.boardSize }, () => drawColony(s, mint, level));
  }
  s.alliances = generateAlliances(mint);
  s.usedNames = [...names];
  s.rngState = rng.state;
  refreshDeckCounts(s);
  addLog(s, { kind: 'start', order: s.players.map((p) => p.id) });
  return s;
}

// ---------------------------------------------------------------------------
// Applying actions
// ---------------------------------------------------------------------------

export function applyAction(prev: GameState, playerId: string, action: Action): GameState {
  const problem = validateAction(prev, playerId, action);
  if (problem) throw new RuleError(problem);

  const s = structuredClone(prev);
  const rng = new Rng(s.rngState);
  const names = new Set(s.usedNames);
  const mint = makeMint(s, rng, names);
  const p = currentPlayer(s);

  switch (action.type) {
    case 'take': {
      const returned = exchangeTokens(s, p, action.tokens, action.discard);
      addLog(s, { kind: 'take', player: p.id, tokens: [...action.tokens], returned });
      // Taking and returning the very same tokens changes nothing: treat it as a pass.
      finishTurn(s, sameTokens(action.tokens, returned));
      break;
    }
    case 'reserve': {
      const at = findOnBoard(s, action.colonyId) as BoardLocation;
      s.board[at.level][at.index] = drawColony(s, mint, at.level);
      const returned = exchangeTokens(s, p, ['gold'], action.discard);
      p.reserved.push({ level: at.level, hidden: false, colony: at.colony });
      addLog(s, { kind: 'reserve', player: p.id, level: at.level, colony: at.colony, returned });
      finishTurn(s, false);
      break;
    }
    case 'reserveBlind': {
      const colony = drawColony(s, mint, action.level) as Colony;
      const returned = exchangeTokens(s, p, ['gold'], action.discard);
      p.reserved.push({ level: action.level, hidden: true, colony });
      addLog(s, { kind: 'reserve', player: p.id, level: action.level, colony: null, returned });
      finishTurn(s, false);
      break;
    }
    case 'buy': {
      const source = findPurchasable(s, p, action.colonyId) as PurchaseSource;
      const paid = paymentFor(p, source.colony.cost) as TokenCounts;
      for (const t of TOKEN_TYPES) {
        p.tokens[t] -= paid[t];
        s.supply[t] += paid[t];
      }
      if (source.where === 'board') s.board[source.level][source.index] = drawColony(s, mint, source.level);
      else p.reserved.splice(source.index, 1);
      p.colonies.push(source.colony);
      addLog(s, { kind: 'buy', player: p.id, colony: source.colony, paid, fromReserve: source.where === 'reserve' });
      const bonuses = bonusesOf(p);
      for (const alliance of s.alliances) {
        if (alliance.ownerId === null && meetsAlliance(bonuses, alliance)) {
          alliance.ownerId = p.id;
          p.alliances.push(alliance.id);
          addLog(s, { kind: 'alliance', player: p.id, allianceId: alliance.id, name: alliance.name, vp: alliance.vp });
        }
      }
      finishTurn(s, false);
      break;
    }
    case 'pass': {
      addLog(s, { kind: 'pass', player: p.id });
      finishTurn(s, true);
      break;
    }
  }

  s.rngState = rng.state;
  s.usedNames = [...names];
  refreshDeckCounts(s);
  return s;
}

/** Moves gained tokens from the supply to the player, then returns the discards. */
function exchangeTokens(
  s: GameState,
  p: PlayerState,
  gained: readonly TokenType[],
  discard: readonly TokenType[] = [],
): TokenType[] {
  for (const t of gained) {
    s.supply[t]--;
    p.tokens[t]++;
  }
  for (const t of discard) {
    p.tokens[t]--;
    s.supply[t]++;
  }
  return [...discard];
}

function sameTokens(a: readonly TokenType[], b: readonly TokenType[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

/** `idle` turns (passes, or a take that returned exactly what it took) count toward a stalemate. */
function finishTurn(s: GameState, idle: boolean): void {
  const p = currentPlayer(s);
  p.turns++;
  s.passStreak = idle ? s.passStreak + 1 : 0;
  const vp = playerVp(s, p);
  if (!s.finalRound && vp >= s.rules.targetVp) {
    s.finalRound = true;
    addLog(s, { kind: 'finalRound', player: p.id, vp });
  }
  const next = (s.current + 1) % s.players.length;
  // The round is complete when play returns to the first player, so everyone
  // has had the same number of turns.
  if (s.finalRound && next === 0) return finishGame(s, 'victory');
  if (s.rules.endOnStalemate && s.passStreak >= s.players.length) return finishGame(s, 'stalemate');
  s.current = next;
  if (next === 0) s.round++;
}

export function computeResult(g: GameCore, reason: GameResult['reason']): GameResult {
  const rows = g.players.map((p) => {
    const allianceVp = g.alliances.filter((a) => a.ownerId === p.id).reduce((n, a) => n + a.vp, 0);
    const vp = playerVp(g, p);
    return { playerId: p.id, name: p.name, vp, allianceVp, colonyVp: vp - allianceVp, colonies: p.colonies.length };
  });
  // Most VP wins; ties go to the fewest colonies; a remaining tie is shared.
  const beats = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    a.vp > b.vp || (a.vp === b.vp && a.colonies < b.colonies);
  const standings: Standing[] = rows
    .map((row) => ({ ...row, rank: 1 + rows.filter((other) => beats(other, row)).length }))
    .sort((a, b) => a.rank - b.rank || g.players.findIndex((p) => p.id === a.playerId) - g.players.findIndex((p) => p.id === b.playerId));
  return { reason, winners: standings.filter((r) => r.rank === 1).map((r) => r.playerId), standings };
}

function finishGame(s: GameState, reason: GameResult['reason']): void {
  s.status = 'finished';
  s.result = computeResult(s, reason);
  addLog(s, { kind: 'end', reason, winners: s.result.winners });
}
