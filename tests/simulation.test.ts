import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/engine/bot.ts';
import { validateAction } from '../src/engine/game.ts';
import { checkInvariants, simulateGame } from '../src/engine/simulate.ts';
import { viewFor } from '../src/engine/view.ts';
import { newGame } from './helpers.ts';

describe('bot-vs-bot games', () => {
  it.each([2, 3, 4])('%i-player games always finish with every invariant intact', (n) => {
    for (let i = 0; i < 40; i++) {
      const { final } = simulateGame(n, 500 + i * 101, { check: true });
      expect(final.status).toBe('finished');
      expect(final.result?.winners.length).toBeGreaterThan(0);
    }
  });

  it('only ever chooses legal actions', () => {
    let s = newGame(4, 77);
    checkInvariants(s);
    for (let step = 0; step < 60 && s.status === 'playing'; step++) {
      const id = s.players[s.current]!.id;
      const action = chooseBotAction(viewFor(s, id), { random: () => 0.5 });
      expect(validateAction(s, id, action)).toBeNull();
      s = simulateStep(s, id, action);
    }
  });

  it('works with a finite deck that runs dry', () => {
    for (let i = 0; i < 10; i++) {
      const { final } = simulateGame(4, 900 + i, { check: true, rules: { deckSize: 8 } });
      expect(final.status).toBe('finished');
    }
  });
});

import { applyAction } from '../src/engine/game.ts';
import type { Action, GameState } from '../src/engine/types.ts';
function simulateStep(s: GameState, id: string, action: Action): GameState {
  const next = applyAction(s, id, action);
  checkInvariants(next);
  return next;
}
