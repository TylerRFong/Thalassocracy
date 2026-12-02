import { describe, expect, it } from 'vitest';
import {
  RuleError,
  applyAction,
  createGame,
  legalTakes,
  parseAction,
  paymentFor,
  playerVp,
  validateAction,
} from '../src/engine/game.ts';
import { costDifficulty, mintColony, vpForCost } from '../src/engine/generate.ts';
import { Rng } from '../src/engine/rng.ts';
import { DESIGN, resolveRules } from '../src/engine/rules.ts';
import { GOODS, LEVELS, type GameState } from '../src/engine/types.ts';
import { viewFor } from '../src/engine/view.ts';
import { colony, give, newGame, own, place } from './helpers.ts';

const act = (s: GameState, action: Parameters<typeof applyAction>[2]) => applyAction(s, s.players[s.current]!.id, action);

describe('setup', () => {
  it.each([2, 3, 4])('follows the design numbers for %i players', (n) => {
    const s = newGame(n);
    const perGood = { 2: 4, 3: 5, 4: 6 }[n]!;
    const board = { 2: 3, 3: 4, 4: 5 }[n]!;
    const alliances = { 2: 3, 3: 4, 4: 5 }[n]!;
    for (const g of GOODS) expect(s.supply[g]).toBe(perGood);
    expect(s.supply.gold).toBe(5);
    for (const level of LEVELS) expect(s.board[level].filter(Boolean)).toHaveLength(board);
    expect(s.alliances).toHaveLength(alliances);
    for (const a of s.alliances) {
      const needs = GOODS.map((g) => a.requires[g]).filter((x) => x > 0).sort();
      expect([[3, 3, 3], [4, 4]]).toContainEqual(needs);
      expect(a.vp).toBe(3);
    }
    expect(new Set(s.alliances.map((a) => JSON.stringify(a.requires))).size).toBe(alliances);
  });

  it('rejects unsupported player counts', () => {
    expect(() => newGame(1)).toThrow();
    expect(() => newGame(5)).toThrow();
  });

  it('randomises turn order, deterministically per seed', () => {
    const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id }));
    const orders = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const order = createGame({ players, seed }).players.map((p) => p.id).join('');
      expect(createGame({ players, seed }).players.map((p) => p.id).join('')).toBe(order);
      orders.add(order);
    }
    expect(orders.size).toBeGreaterThan(5);
  });
});

describe('colony generation', () => {
  it('respects the cost, variety and VP ranges of each level', () => {
    const rules = resolveRules(4);
    const rng = new Rng(7);
    let id = 0;
    const mint = { rng, rules, names: new Set<string>(), nextId: () => `c${++id}` };
    for (const level of LEVELS) {
      const spec = DESIGN.levels[level];
      const vps = new Set<number>();
      for (let i = 0; i < 1500; i++) {
        const c = mintColony(mint, level, GOODS[i % 5]!);
        const total = GOODS.reduce((n, g) => n + c.cost[g], 0);
        const kinds = GOODS.filter((g) => c.cost[g] > 0).length;
        expect(total).toBeGreaterThanOrEqual(spec.totalCost[0]);
        expect(total).toBeLessThanOrEqual(spec.totalCost[1]);
        expect(kinds).toBeGreaterThanOrEqual(spec.distinctGoods[0]);
        expect(kinds).toBeLessThanOrEqual(spec.distinctGoods[1]);
        expect(c.vp).toBeGreaterThanOrEqual(spec.vp[0]);
        expect(c.vp).toBeLessThanOrEqual(spec.vp[1]);
        expect(Math.max(...GOODS.map((g) => c.cost[g]))).toBeGreaterThanOrEqual(2);
        vps.add(c.vp);
      }
      // Every VP value in the range actually occurs.
      expect(vps.size).toBe(spec.vp[1] - spec.vp[0] + 1);
    }
  });

  it('never makes a flat price like 1-1-1, and honours a stricter minimum', () => {
    let id = 0;
    for (const minLargestCost of [2, 3]) {
      const rules = resolveRules(3, { minLargestCost });
      const mint = { rng: new Rng(11), rules, names: new Set<string>(), nextId: () => `c${++id}` };
      const shapes = new Set<string>();
      for (let i = 0; i < 2000; i++) {
        const c = mintColony(mint, 1, GOODS[i % 5]!);
        const amounts = GOODS.map((g) => c.cost[g]).filter((n) => n > 0).sort((a, b) => b - a);
        expect(amounts[0]).toBeGreaterThanOrEqual(minLargestCost);
        shapes.add(amounts.join('-'));
      }
      expect(shapes.has('1-1-1')).toBe(false);
      expect(shapes.has('1-1-1-1')).toBe(false);
      expect(shapes.has('2-1')).toBe(minLargestCost === 2);
    }
  });

  it('never gives a harder cost fewer points', () => {
    const rules = resolveRules(2);
    const rng = new Rng(99);
    let id = 0;
    const mint = { rng, rules, names: new Set<string>(), nextId: () => `c${++id}` };
    for (const level of LEVELS) {
      const spec = rules.levels[level];
      const sample = Array.from({ length: 400 }, () => mintColony(mint, level, 'tea'));
      sample.sort((a, b) => costDifficulty(a.cost, spec) - costDifficulty(b.cost, spec));
      for (let i = 1; i < sample.length; i++) expect(sample[i]!.vp).toBeGreaterThanOrEqual(sample[i - 1]!.vp);
      for (const c of sample) expect(vpForCost(c.cost, spec, rules)).toBe(c.vp);
    }
  });
});

describe('taking goods', () => {
  it('takes up to three different goods, which ends the turn', () => {
    const s = act(newGame(), { type: 'take', tokens: ['spices', 'tea', 'sugar'] });
    expect(s.players[0]!.tokens).toMatchObject({ spices: 1, tea: 1, sugar: 1 });
    expect(s.supply.spices).toBe(3);
    expect(s.current).toBe(1);
    expect(s.log.at(-1)).toMatchObject({ kind: 'take', player: 'p1', tokens: ['spices', 'tea', 'sugar'], returned: [] });
  });

  it('allows fewer than three, but not none', () => {
    expect(act(newGame(), { type: 'take', tokens: ['ivory'] }).players[0]!.tokens.ivory).toBe(1);
    expect(validateAction(newGame(), 'p1', { type: 'take', tokens: [] })).toMatch(/at least one/);
  });

  it('rejects repeats, gold and more than three', () => {
    const s = newGame();
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['tea', 'tea', 'sugar'] })).toMatch(/different/);
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['spices', 'tea', 'sugar', 'ivory'] })).toMatch(/at most 3/);
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['gold' as never] })).toMatch(/gold/i);
    expect(() => act(s, { type: 'take', tokens: ['tea', 'tea', 'sugar'] })).toThrow(RuleError);
  });

  it('allows two of one good only while its supply is full', () => {
    const s = newGame();
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['cacao', 'cacao'] })).toBeNull();
    s.supply.cacao = 3;
    s.players[1]!.tokens.cacao = 1;
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['cacao', 'cacao'] })).toMatch(/all 4 are in the supply/);
  });

  it('makes a player going over ten tokens return exactly the excess', () => {
    const s = newGame(4);
    give(s, 0, { spices: 3, tea: 3, sugar: 2 }); // 8 held
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['ivory', 'cacao'] })).toBeNull();
    const take3 = { type: 'take' as const, tokens: ['ivory' as const, 'cacao' as const, 'spices' as const] };
    expect(validateAction(s, 'p1', take3)).toMatch(/Return 1 token/);
    expect(validateAction(s, 'p1', { ...take3, discard: ['tea', 'tea'] })).toMatch(/Return 1 token/);
    expect(validateAction(s, 'p1', { ...take3, discard: ['gold'] })).toMatch(/enough gold/);
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['ivory'], discard: ['tea'] })).toMatch(/only returned/);
    const after = act(s, { ...take3, discard: ['tea'] });
    expect(after.players[0]!.tokens).toMatchObject({ spices: 4, tea: 2, sugar: 2, ivory: 1, cacao: 1 });
    expect(after.supply.tea).toBe(4);
    expect(after.log.at(-1)).toMatchObject({ kind: 'take', returned: ['tea'] });
  });

  it('lets a full-handed player swap tokens, returning any of theirs (even ones just taken)', () => {
    const s = newGame(4);
    give(s, 0, { spices: 4, tea: 4, gold: 2 }); // 10 held
    expect(legalTakes(s, s.players[0]!).length).toBeGreaterThan(0);
    const swapped = act(s, { type: 'take', tokens: ['sugar', 'ivory'], discard: ['gold', 'sugar'] });
    expect(swapped.players[0]!.tokens).toMatchObject({ spices: 4, tea: 4, sugar: 0, ivory: 1, gold: 1 });
    expect(swapped.supply.gold).toBe(4);
    expect(swapped.passStreak).toBe(0);
  });

  it('counts taking and returning the very same tokens as a pass', () => {
    let s = newGame(2);
    give(s, 0, { spices: 4, tea: 4, gold: 2 });
    give(s, 1, { spices: 0, tea: 0, sugar: 4, ivory: 4, gold: 2 });
    s = act(s, { type: 'take', tokens: ['cacao'], discard: ['cacao'] });
    expect(s.passStreak).toBe(1);
    s = act(s, { type: 'pass' });
    expect(s.status).toBe('finished');
    expect(s.result?.reason).toBe('stalemate');
  });

  it('cannot act out of turn, and taking ends the turn', () => {
    const s = act(newGame(), { type: 'take', tokens: ['tea'] });
    expect(validateAction(s, 'p1', { type: 'take', tokens: ['sugar'] })).toMatch(/not your turn/);
    expect(validateAction(newGame(), 'p2', { type: 'take', tokens: ['sugar'] })).toMatch(/not your turn/);
  });
});

describe('reserving', () => {
  it('takes a gold, reserves a face-up colony, replaces it and ends the turn', () => {
    const s0 = newGame();
    const target = s0.board[2][1]!;
    const s = act(s0, { type: 'reserve', colonyId: target.id });
    const p = s.players[0]!;
    expect(p.tokens.gold).toBe(1);
    expect(s.supply.gold).toBe(4);
    expect(p.reserved).toEqual([{ level: 2, hidden: false, colony: target }]);
    expect(s.board[2][1]).not.toBeNull();
    expect(s.board[2][1]!.id).not.toBe(target.id);
    expect(s.current).toBe(1);
  });

  it('can reserve blind from a deck, hidden from opponents until the game ends', () => {
    const s = act(newGame(), { type: 'reserveBlind', level: 3 });
    const mine = viewFor(s, 'p1').players[0]!.reserved[0]!;
    const theirs = viewFor(s, 'p2').players[0]!.reserved[0]!;
    expect(mine.colony?.level).toBe(3);
    expect(theirs).toEqual({ level: 3, hidden: true, colony: null });
    expect(viewFor(s, null).players[0]!.reserved[0]!.colony).toBeNull();
    const ended = { ...s, status: 'finished' as const };
    expect(viewFor(ended, 'p2').players[0]!.reserved[0]!.colony).not.toBeNull();
  });

  it('is limited to three reservations and requires gold', () => {
    const s = newGame();
    const p = s.players[0]!;
    p.reserved = [1, 2, 3].map(() => ({ level: 1 as const, hidden: false, colony: colony(1, 'tea', { sugar: 3 }) }));
    expect(validateAction(s, 'p1', { type: 'reserveBlind', level: 1 })).toMatch(/3 reserved/);
    p.reserved = [];
    s.supply.gold = 0;
    s.players[1]!.tokens.gold = 5;
    expect(validateAction(s, 'p1', { type: 'reserveBlind', level: 1 })).toMatch(/no gold/);
  });

  it('makes a player with ten tokens return one to take the gold', () => {
    const s = newGame();
    give(s, 0, { spices: 4, tea: 4, sugar: 2 });
    const target = s.board[1][0]!;
    expect(validateAction(s, 'p1', { type: 'reserve', colonyId: target.id })).toMatch(/Return 1 token/);
    const after = act(s, { type: 'reserve', colonyId: target.id, discard: ['sugar'] });
    expect(after.players[0]!.tokens).toMatchObject({ sugar: 1, gold: 1 });
    expect(after.players[0]!.reserved).toHaveLength(1);
    expect(after.log.at(-1)).toMatchObject({ kind: 'reserve', returned: ['sugar'] });
  });
});

describe('purchasing', () => {
  it('pays with goods after colony bonuses, then gold, and returns tokens to the supply', () => {
    const s = newGame();
    own(s, 0, { spices: 1 });
    give(s, 0, { spices: 1, tea: 1, gold: 1 });
    const target = place(s, colony(2, 'sugar', { spices: 2, tea: 2 }, 2));
    expect(paymentFor(s.players[0]!, target.cost)).toEqual({ spices: 1, tea: 1, sugar: 0, ivory: 0, cacao: 0, gold: 1 });
    const after = act(s, { type: 'buy', colonyId: target.id });
    const p = after.players[0]!;
    expect(p.colonies.at(-1)!.id).toBe(target.id);
    expect(p.tokens).toMatchObject({ spices: 0, tea: 0, gold: 0 });
    expect(after.supply).toMatchObject({ spices: 4, tea: 4, gold: 5 });
    expect(after.board[2][0]!.id).not.toBe(target.id);
    expect(playerVp(after, p)).toBe(2);
    expect(after.current).toBe(1);
  });

  it('is a whole turn: you either take goods or purchase, never both', () => {
    const s = newGame();
    give(s, 0, { tea: 2, sugar: 1 });
    const target = place(s, colony(1, 'ivory', { tea: 2, sugar: 1, cacao: 1 }));
    expect(validateAction(s, 'p1', { type: 'buy', colonyId: target.id })).toMatch(/cannot afford/);
    const afterTake = act(s, { type: 'take', tokens: ['cacao'] });
    expect(afterTake.current).toBe(1);
    expect(validateAction(afterTake, 'p1', { type: 'buy', colonyId: target.id })).toMatch(/not your turn/);
    give(s, 0, { cacao: 1 });
    const bought = act(s, { type: 'buy', colonyId: target.id });
    expect(bought.players[0]!.colonies).toHaveLength(1);
    expect(bought.current).toBe(1);
  });

  it('can buy your own reserved colonies but not anyone else\'s', () => {
    const s = newGame();
    const mine = colony(3, 'cacao', { tea: 1 }, 4);
    const theirs = colony(3, 'cacao', { tea: 1 }, 4);
    s.players[0]!.reserved.push({ level: 3, hidden: true, colony: mine });
    s.players[1]!.reserved.push({ level: 3, hidden: false, colony: theirs });
    give(s, 0, { tea: 1 });
    expect(validateAction(s, 'p1', { type: 'buy', colonyId: theirs.id })).toMatch(/not available/);
    const after = act(s, { type: 'buy', colonyId: mine.id });
    expect(after.players[0]!.reserved).toHaveLength(0);
    expect(playerVp(after, after.players[0]!)).toBe(4);
  });

  it('forms every alliance the purchase completes, which then cannot be formed again', () => {
    const s = newGame(3);
    s.alliances = [
      { id: 'a1', name: 'A', requires: { spices: 4, tea: 4, sugar: 0, ivory: 0, cacao: 0 }, vp: 3, ownerId: null },
      { id: 'a2', name: 'B', requires: { spices: 4, tea: 0, sugar: 4, ivory: 0, cacao: 0 }, vp: 3, ownerId: null },
      { id: 'a3', name: 'C', requires: { spices: 0, tea: 3, sugar: 3, ivory: 3, cacao: 0 }, vp: 3, ownerId: null },
    ];
    own(s, 0, { spices: 3, tea: 4, sugar: 4 });
    give(s, 0, { ivory: 1 });
    const key = place(s, colony(1, 'spices', { ivory: 1 }));
    const after = act(s, { type: 'buy', colonyId: key.id });
    expect(after.alliances.map((a) => a.ownerId)).toEqual(['p1', 'p1', null]);
    expect(after.players[0]!.alliances).toEqual(['a1', 'a2']);
    expect(playerVp(after, after.players[0]!)).toBe(6);
    expect(after.log.filter((e) => e.kind === 'alliance')).toHaveLength(2);
  });
});

describe('ending the game', () => {
  function scoreFor(s: GameState, playerIndex: number, vp: number, colonies = 1) {
    s.players[playerIndex]!.colonies = Array.from({ length: colonies }, (_, i) =>
      colony(3, 'tea', { sugar: 8 }, i === 0 ? vp : 0),
    );
  }

  it('finishes the round once someone reaches the target, so turns are equal', () => {
    let s = newGame(3);
    scoreFor(s, 1, 14);
    give(s, 1, { cacao: 1 });
    const winner = place(s, colony(1, 'tea', { cacao: 1 }, 1));
    s = act(s, { type: 'take', tokens: ['spices'] });
    s = act(s, { type: 'buy', colonyId: winner.id }); // p2 reaches 15
    expect(s.finalRound).toBe(true);
    expect(s.status).toBe('playing');
    expect(s.current).toBe(2);
    s = act(s, { type: 'take', tokens: ['tea'] });
    expect(s.status).toBe('finished');
    expect(s.players.map((p) => p.turns)).toEqual([1, 1, 1]);
    expect(s.result?.winners).toEqual(['p2']);
    expect(s.result?.reason).toBe('victory');
  });

  it('ends immediately if the last player in turn order triggers it', () => {
    let s = newGame(2);
    scoreFor(s, 1, 15);
    s = act(s, { type: 'take', tokens: ['tea'] });
    expect(s.status).toBe('playing');
    s = act(s, { type: 'take', tokens: ['tea'] });
    expect(s.status).toBe('finished');
  });

  it('breaks ties by fewest colonies, and shares a remaining tie', () => {
    let s = newGame(3);
    scoreFor(s, 0, 16, 5);
    scoreFor(s, 1, 16, 4);
    scoreFor(s, 2, 12, 2);
    s.finalRound = true;
    s.current = 2;
    s = act(s, { type: 'pass' });
    expect(s.result?.winners).toEqual(['p2']);
    expect(s.result?.standings.map((r) => [r.playerId, r.rank])).toEqual([['p2', 1], ['p1', 2], ['p3', 3]]);

    let t = newGame(2);
    scoreFor(t, 0, 15, 3);
    scoreFor(t, 1, 15, 3);
    t.finalRound = true;
    t.current = 1;
    t = act(t, { type: 'pass' });
    expect(t.result?.winners.sort()).toEqual(['p1', 'p2']);
  });

  it('scores the game if every player passes in a row', () => {
    let s = newGame(2);
    s = act(s, { type: 'pass' });
    expect(s.status).toBe('playing');
    s = act(s, { type: 'pass' });
    expect(s.status).toBe('finished');
    expect(s.result?.reason).toBe('stalemate');
    expect(s.log.filter((e) => e.kind === 'pass')).toHaveLength(2);
  });
});

describe('purity and safety', () => {
  it('never mutates the previous state', () => {
    const s = newGame();
    const before = JSON.stringify(s);
    act(s, { type: 'take', tokens: ['tea', 'sugar'] });
    act(s, { type: 'reserveBlind', level: 2 });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('replays identically from the same seed and actions', () => {
    const run = () => {
      let s = newGame(3, 1234);
      s = act(s, { type: 'reserveBlind', level: 1 });
      s = act(s, { type: 'take', tokens: ['tea', 'sugar', 'ivory'] });
      s = act(s, { type: 'pass' });
      s = act(s, { type: 'reserve', colonyId: s.board[3][0]!.id });
      return JSON.stringify(s);
    };
    expect(run()).toBe(run());
  });

  it('keeps hidden information out of views', () => {
    const view = viewFor(newGame(), 'p1') as unknown as Record<string, unknown>;
    for (const secret of ['decks', 'rngState', 'usedNames', 'nextId']) expect(view).not.toHaveProperty(secret);
    expect(view.seed).toBeNull();
  });

  it('rejects malformed actions from the network', () => {
    expect(parseAction({ type: 'take', tokens: ['tea', 'gold'] })).toBeNull();
    expect(parseAction({ type: 'take', tokens: 'tea' })).toBeNull();
    expect(parseAction({ type: 'reserveBlind', level: 4 })).toBeNull();
    expect(parseAction({ type: 'buy' })).toBeNull();
    expect(parseAction({ type: 'hack' })).toBeNull();
    expect(parseAction(null)).toBeNull();
    expect(parseAction({ type: 'buy', colonyId: 'c3', extra: 1 })).toEqual({ type: 'buy', colonyId: 'c3' });
    expect(parseAction({ type: 'endTurn' })).toBeNull();
    expect(parseAction({ type: 'pass' })).toEqual({ type: 'pass' });
    expect(parseAction({ type: 'take', tokens: ['tea'], discard: ['gold'] })).toEqual({ type: 'take', tokens: ['tea'], discard: ['gold'] });
    expect(parseAction({ type: 'take', tokens: ['tea'], discard: ['rum'] })).toBeNull();
    expect(parseAction({ type: 'reserveBlind', level: 2, discard: ['tea', 'tea', 'tea', 'tea'] })).toBeNull();
  });
});
