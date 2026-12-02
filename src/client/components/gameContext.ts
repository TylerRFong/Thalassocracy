import { createContext, useContext } from 'react';
import { paymentFor } from '../../engine/game.ts';
import type { Action, Colony, GameView, Good, Level, PlayerState, TokenCounts, TokenType } from '../../engine/types.ts';
import type { RoomSnapshot } from '../../net/protocol.ts';
import type { CardHighlight } from './Pieces.tsx';

export type Inspect =
  | { kind: 'colony'; colonyId: string }
  | { kind: 'deck'; level: Level }
  | { kind: 'player'; playerId: string };

export interface GameCtx {
  view: GameView;
  room: RoomSnapshot;
  me: PlayerState | null;
  myTurn: boolean;
  /** Goods selected in the supply, not yet taken. */
  selection: Good[];
  /** Tokens chosen to return if taking the selection goes over the limit. */
  discard: TokenType[];
  setSelection(selection: Good[]): void;
  setDiscard(discard: TokenType[]): void;
  inspect(target: Inspect | null): void;
  act(action: Action): void;
  flash(message: string): void;
  colorOf(playerId: string): string;
  nameOf(playerId: string): string;
  isBot(playerId: string): boolean;
  isConnected(playerId: string): boolean;
}

export const GameContext = createContext<GameCtx | null>(null);

export function useGame(): GameCtx {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used inside a game');
  return ctx;
}

/** The player's tokens after taking `selection` and returning `discard`. */
export function withSelection(
  me: PlayerState,
  selection: readonly Good[],
  discard: readonly TokenType[] = [],
): Pick<PlayerState, 'tokens' | 'colonies'> {
  const tokens: TokenCounts = { ...me.tokens };
  for (const g of selection) tokens[g]++;
  for (const t of discard) tokens[t] = Math.max(0, tokens[t] - 1);
  return { tokens, colonies: me.colonies };
}

/** Affordable now, or (dashed) affordable next turn if the selected goods are taken. */
export function highlightFor(ctx: GameCtx, colony: Colony): CardHighlight {
  const { me, view } = ctx;
  if (!me || view.status !== 'playing') return null;
  if (paymentFor(me, colony.cost)) return 'affordable';
  if (ctx.myTurn && ctx.selection.length > 0) {
    if (paymentFor(withSelection(me, ctx.selection, ctx.discard), colony.cost)) return 'reachable';
  }
  return null;
}
