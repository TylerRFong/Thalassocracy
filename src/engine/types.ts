// Core data types for Thalassocracy. Everything here is plain, JSON-serialisable
// data so game states can be cloned, sent over the network and replayed.

export const GOODS = ['spices', 'tea', 'sugar', 'ivory', 'cacao'] as const;
export type Good = (typeof GOODS)[number];

export const TOKEN_TYPES = [...GOODS, 'gold'] as const;
export type TokenType = (typeof TOKEN_TYPES)[number];

export type GoodCounts = Record<Good, number>;
export type TokenCounts = Record<TokenType, number>;

export const LEVELS = [1, 2, 3] as const;
export type Level = (typeof LEVELS)[number];

export interface LevelSpec {
  /** Inclusive range for how many different goods appear in a colony's cost. */
  distinctGoods: readonly [number, number];
  /** Inclusive range for the total number of tokens in a colony's cost. */
  totalCost: readonly [number, number];
  /** Inclusive range for the victory points a colony is worth. */
  vp: readonly [number, number];
}

/** An alliance requires `each` colonies of each of `goods` different goods. */
export interface AllianceShape {
  goods: number;
  each: number;
}

/** Rules resolved for a specific player count (see rules.ts). */
export interface GameRules {
  playerCount: number;
  targetVp: number;
  goodsPerType: number;
  goldTokens: number;
  boardSize: number;
  allianceCount: number;
  allianceVp: number;
  allianceShapes: readonly AllianceShape[];
  maxTokens: number;
  maxReserved: number;
  maxTakeDifferent: number;
  levels: Readonly<Record<Level, LevelSpec>>;
  /** Highest amount of a single good any colony may cost (assumption). */
  maxCostPerGood: number;
  /** Every colony costs at least this many of one of its goods. */
  minLargestCost: number;
  /** Colonies per level deck; null = endless, generated as needed (assumption). */
  deckSize: number | null;
  /** Whether colonies reserved blind from a deck are hidden from opponents (assumption). */
  hideBlindReserves: boolean;
  /** End the game if every player passes in a row (prototype safeguard). */
  endOnStalemate: boolean;
}

export interface Colony {
  id: string;
  name: string;
  level: Level;
  /** The good this colony permanently supplies once owned (+1 of that good when buying). */
  good: Good;
  cost: GoodCounts;
  vp: number;
}

export interface Alliance {
  id: string;
  name: string;
  /** Number of owned colonies required per good (0 = not required). */
  requires: GoodCounts;
  vp: number;
  ownerId: string | null;
}

export interface ReservedColony {
  level: Level;
  /** True when it was drawn blind from a deck rather than taken from the board. */
  hidden: boolean;
  /** Null only in an opponent's view of a hidden reservation. */
  colony: Colony | null;
}

export interface PlayerState {
  id: string;
  name: string;
  tokens: TokenCounts;
  colonies: Colony[];
  reserved: ReservedColony[];
  /** Ids of alliances this player has formed. */
  alliances: string[];
  /** Completed turns. */
  turns: number;
}

export type GameStatus = 'playing' | 'finished';

export interface Standing {
  playerId: string;
  name: string;
  vp: number;
  colonyVp: number;
  allianceVp: number;
  colonies: number;
  rank: number;
}

export interface GameResult {
  reason: 'victory' | 'stalemate';
  winners: string[];
  standings: Standing[];
}

export type LogEntry = { seq: number; round: number } & (
  | { kind: 'start'; order: string[] }
  | { kind: 'take'; player: string; tokens: Good[]; returned: TokenType[] }
  | { kind: 'reserve'; player: string; level: Level; colony: Colony | null; returned: TokenType[] }
  | { kind: 'buy'; player: string; colony: Colony; paid: TokenCounts; fromReserve: boolean }
  | { kind: 'alliance'; player: string; allianceId: string; name: string; vp: number }
  | { kind: 'pass'; player: string }
  | { kind: 'finalRound'; player: string; vp: number }
  | { kind: 'end'; reason: GameResult['reason']; winners: string[] }
);

/** State that every player is allowed to see (with reservations filtered in views). */
export interface GameCore {
  rules: GameRules;
  /** Players in turn order. */
  players: PlayerState[];
  /** Index into `players` of the player whose turn it is. */
  current: number;
  supply: TokenCounts;
  /** Face-up colonies per level. A slot is null if that level's deck ran dry. */
  board: Record<Level, (Colony | null)[]>;
  /** Colonies left in each level's deck; null = endless. */
  deckCounts: Record<Level, number | null>;
  alliances: Alliance[];
  round: number;
  /** Set once a player reaches the target; the game ends when the round completes. */
  finalRound: boolean;
  /** Consecutive turns that changed nothing (passes). */
  passStreak: number;
  status: GameStatus;
  result: GameResult | null;
  log: LogEntry[];
}

/** Full authoritative state, including hidden information. Never sent to clients. */
export interface GameState extends GameCore {
  seed: number;
  rngState: number;
  decks: Record<Level, Colony[]>;
  nextId: number;
  usedNames: string[];
}

/** What one participant (or a spectator, viewer = null) is allowed to see. */
export interface GameView extends GameCore {
  viewer: string | null;
  /** Revealed once the game is over, so a game can be reproduced. */
  seed: number | null;
}

/**
 * A turn is exactly one of these actions, and every action ends the turn.
 * `discard` lists tokens returned to the supply when gaining tokens would put the
 * player over the limit (exactly enough to get back down to it).
 */
export type Action =
  /** Take 1-3 different goods, or 2 of one good whose supply is full. */
  | { type: 'take'; tokens: Good[]; discard?: TokenType[] }
  /** Take 1 gold and reserve a face-up colony. */
  | { type: 'reserve'; colonyId: string; discard?: TokenType[] }
  /** Take 1 gold and reserve the top colony of a level's deck. */
  | { type: 'reserveBlind'; level: Level; discard?: TokenType[] }
  /** Purchase a face-up colony or one of your reserved colonies. */
  | { type: 'buy'; colonyId: string }
  /** Do nothing (for when no other action is possible or wanted). */
  | { type: 'pass' };

export function emptyGoods(): GoodCounts {
  return { spices: 0, tea: 0, sugar: 0, ivory: 0, cacao: 0 };
}

export function emptyTokens(): TokenCounts {
  return { spices: 0, tea: 0, sugar: 0, ivory: 0, cacao: 0, gold: 0 };
}

export function isGood(value: unknown): value is Good {
  return typeof value === 'string' && (GOODS as readonly string[]).includes(value);
}

export function isTokenType(value: unknown): value is TokenType {
  return typeof value === 'string' && (TOKEN_TYPES as readonly string[]).includes(value);
}

export function isLevel(value: unknown): value is Level {
  return value === 1 || value === 2 || value === 3;
}
