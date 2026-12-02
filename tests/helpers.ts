import { createGame } from '../src/engine/game.ts';
import { GOODS, emptyGoods, type Colony, type GameState, type Good, type GoodCounts, type Level } from '../src/engine/types.ts';

export function newGame(players = 2, seed = 42): GameState {
  return createGame({
    players: Array.from({ length: players }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` })),
    seed,
    randomOrder: false,
  });
}

export function cost(partial: Partial<GoodCounts>): GoodCounts {
  return { ...emptyGoods(), ...partial };
}

let fakeSeq = 0;
export function colony(level: Level, good: Good, price: Partial<GoodCounts>, vp = 0): Colony {
  return { id: `test-${++fakeSeq}`, name: `Test Colony ${fakeSeq}`, level, good, cost: cost(price), vp };
}

/** Puts a specific colony face-up at board[level][index]. */
export function place(s: GameState, c: Colony, index = 0): Colony {
  s.board[c.level][index] = c;
  return c;
}

/** Gives a player tokens by moving them out of the supply. */
export function give(s: GameState, playerIndex: number, tokens: Partial<Record<Good | 'gold', number>>): void {
  const p = s.players[playerIndex]!;
  for (const [t, n] of Object.entries(tokens) as [Good | 'gold', number][]) {
    s.supply[t] -= n;
    p.tokens[t] += n;
  }
}

/** Gives a player owned colonies (bonuses) of the given goods. */
export function own(s: GameState, playerIndex: number, goods: Partial<Record<Good, number>>, vpEach = 0): void {
  const p = s.players[playerIndex]!;
  for (const [g, n] of Object.entries(goods) as [Good, number][]) {
    for (let i = 0; i < n; i++) p.colonies.push(colony(1, g, { [GOODS[(GOODS.indexOf(g) + 1) % 5]!]: 3 }, vpEach));
  }
}
