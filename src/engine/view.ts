// Turns the authoritative GameState into what one participant may see: no
// decks, no RNG state, and no peeking at opponents' blind reservations.

import type { GameState, GameView, PlayerState } from './types.ts';

/** Only the most recent log entries are sent to clients. */
export const VIEW_LOG_LIMIT = 80;

export function viewFor(s: GameState, viewer: string | null): GameView {
  const reveal = s.status === 'finished' || !s.rules.hideBlindReserves;
  const players: PlayerState[] = s.players.map((p) => ({
    ...p,
    reserved: p.reserved.map((r) =>
      r.hidden && !reveal && p.id !== viewer ? { level: r.level, hidden: true, colony: null } : r,
    ),
  }));
  return {
    rules: s.rules,
    players,
    current: s.current,
    supply: s.supply,
    board: s.board,
    deckCounts: s.deckCounts,
    alliances: s.alliances,
    round: s.round,
    finalRound: s.finalRound,
    passStreak: s.passStreak,
    status: s.status,
    result: s.result,
    log: s.log.slice(-VIEW_LOG_LIMIT),
    viewer,
    seed: s.status === 'finished' ? s.seed : null,
  };
}
