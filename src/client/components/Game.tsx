import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Action, Good, TokenType } from '../../engine/types.ts';
import type { Session, SessionState } from '../../net/session.ts';
import { useFlash } from '../hooks.ts';
import { PLAYER_COLORS } from '../theme.ts';
import { Alliances, Board } from './Board.tsx';
import { ColonyDialog, DeckDialog, GameOverDialog, PlayerDialog } from './GameDialogs.tsx';
import { GameContext, type GameCtx, type Inspect } from './gameContext.ts';
import { LogPanel } from './GameLog.tsx';
import { CompassRose } from './Icons.tsx';
import { Modal } from './Modal.tsx';
import { Harbour, PlayerList } from './Players.tsx';
import { RulesDialog } from './Rules.tsx';
import { TurnPanel } from './TurnPanel.tsx';

export function GameScreen({
  session,
  hostSession,
  state,
  hosting,
  hotseat,
  onLeave,
}: {
  session: Session;
  /** A session in this tab that holds the host role, if any (pass-and-play). */
  hostSession?: Session;
  state: SessionState;
  hosting: boolean;
  hotseat: boolean;
  onLeave: () => void;
}) {
  const room = state.room!;
  const view = room.game!;
  const me = view.players.find((p) => p.id === state.you) ?? null;
  const current = view.players[view.current]!;
  const myTurn = view.status === 'playing' && me !== null && current.id === me.id;
  const isHost = (room.hostId !== null && room.hostId === state.you) || hostSession !== undefined;
  const hostControls = hostSession ?? session;

  const [selection, setSelectionState] = useState<Good[]>([]);
  const [discard, setDiscard] = useState<TokenType[]>([]);
  const [inspecting, setInspecting] = useState<Inspect | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showResults, setShowResults] = useState(view.status === 'finished');
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, flash] = useFlash();

  // Tokens to return depend on what is selected, so changing the selection resets them.
  const setSelection = useCallback((next: Good[]) => {
    setSelectionState(next);
    setDiscard([]);
  }, []);

  // Every turn starts with a clean selection.
  const turnKey = `${view.round}:${view.current}:${view.status}:${state.you}`;
  useEffect(() => setSelection([]), [turnKey, setSelection]);

  useEffect(() => {
    if (state.notice) flash(state.notice.message);
  }, [state.notice, flash]);

  useEffect(() => {
    if (view.status === 'finished') {
      setShowResults(true);
      setInspecting(null);
    }
  }, [view.status]);

  useEffect(() => {
    document.title = myTurn ? '⚓ Your turn · Thalassocracy' : 'Thalassocracy';
    return () => {
      document.title = 'Thalassocracy';
    };
  }, [myTurn]);

  const act = useCallback(
    (action: Action) => {
      setInspecting(null);
      session.act(action);
    },
    [session],
  );

  const ctx: GameCtx = useMemo(() => {
    const colorById = new Map(view.players.map((p, i) => [p.id, PLAYER_COLORS[i % PLAYER_COLORS.length]!]));
    const members = new Map(room.members.map((m) => [m.id, m]));
    return {
      view,
      room,
      me,
      myTurn,
      selection,
      discard,
      setSelection,
      setDiscard,
      inspect: setInspecting,
      act,
      flash,
      colorOf: (id) => colorById.get(id) ?? '#999',
      nameOf: (id) => view.players.find((p) => p.id === id)?.name ?? members.get(id)?.name ?? 'Someone',
      isBot: (id) => members.get(id)?.bot ?? false,
      isConnected: (id) => members.get(id)?.connected ?? false,
    };
  }, [view, room, me, myTurn, selection, discard, setSelection, act, flash]);

  const awayHumans = room.members.filter((m) => !m.bot && !m.connected && view.players.some((p) => p.id === m.id));
  const online = room.mode !== 'local';

  return (
    <GameContext.Provider value={ctx}>
      <div className={`game${myTurn ? ' is-my-turn' : ''}`}>
        <header className="topbar">
          <div className="topbar__brand">
            <CompassRose size={30} className="topbar__rose" />
            <span className="topbar__title">Thalassocracy</span>
          </div>
          <div className="topbar__status">
            <span className="topbar__round">
              Round <span className="num">{view.round}</span>
            </span>
            {view.finalRound && view.status === 'playing' ? <span className="topbar__final">Final round</span> : null}
            {view.status === 'finished' ? (
              <button type="button" className="topbar__final topbar__final--done" onClick={() => setShowResults(true)}>
                Game over: see results
              </button>
            ) : null}
            <span className="topbar__goal">First to {view.rules.targetVp} VP</span>
          </div>
          <div className="topbar__actions">
            {online ? (
              <span className="topbar__code" title={room.mode === 'p2p' ? 'Peer-to-peer game code' : 'Server game code'}>
                {room.mode === 'p2p' ? 'P2P' : 'Server'} · {room.code}
              </span>
            ) : null}
            {state.status === 'reconnecting' ? <span className="topbar__warn">Reconnecting…</span> : null}
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setShowRules(true)}>
              Rules
            </button>
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setConfirmLeave(true)}>
              Leave
            </button>
          </div>
        </header>

        {myTurn && !hotseat ? (
          <div className="yourturn" role="status">
            Your turn{view.finalRound ? ' (final round!)' : ''}
          </div>
        ) : null}

        {isHost && awayHumans.length > 0 && view.status === 'playing' ? (
          <div className="banner banner--warn">
            {awayHumans.map((m) => (
              <span key={m.id}>
                {m.name} is disconnected.{' '}
                <button type="button" className="link-btn" onClick={() => hostControls.send({ t: 'botTakeover', playerId: m.id })}>
                  Let a bot play for them
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <aside className="game__players">
          <PlayerList />
        </aside>
        <main className="game__main">
          <Alliances />
          <Board />
        </main>
        <aside className="game__side">
          <TurnPanel />
          <Harbour />
          <LogPanel onChat={online ? (text) => session.send({ t: 'chat', text }) : undefined} />
        </aside>

        {toast ? (
          <div className="toast" role="alert">
            {toast}
          </div>
        ) : null}

        {inspecting?.kind === 'colony' ? <ColonyDialog colonyId={inspecting.colonyId} onClose={() => setInspecting(null)} /> : null}
        {inspecting?.kind === 'deck' ? <DeckDialog level={inspecting.level} onClose={() => setInspecting(null)} /> : null}
        {inspecting?.kind === 'player' ? <PlayerDialog playerId={inspecting.playerId} onClose={() => setInspecting(null)} /> : null}
        {showRules ? <RulesDialog onClose={() => setShowRules(false)} /> : null}
        {showResults && view.status === 'finished' ? (
          <GameOverDialog
            isHost={isHost}
            onRematch={() => hostControls.send({ t: 'rematch' })}
            onLobby={online ? () => hostControls.send({ t: 'toLobby' }) : null}
            onLeave={onLeave}
            onClose={() => setShowResults(false)}
          />
        ) : null}
        {confirmLeave ? (
          <Modal title="Leave the game?" onClose={() => setConfirmLeave(false)}>
            <p>
              {hosting && room.mode !== 'local'
                ? 'You are hosting: leaving ends the game for everyone.'
                : view.status === 'playing' && online
                  ? 'A bot will take over your colonies so the others can finish.'
                  : 'This game will end.'}
            </p>
            <div className="dialog-actions">
              <button type="button" className="btn btn--primary" onClick={onLeave}>
                Leave
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setConfirmLeave(false)}>
                Stay
              </button>
            </div>
          </Modal>
        ) : null}
      </div>
    </GameContext.Provider>
  );
}
