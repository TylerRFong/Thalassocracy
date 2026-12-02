import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidCode, normalizeCode } from '../net/codes.ts';
import {
  connectToServer,
  hostPeerGame,
  joinPeerGame,
  startLocalGame,
  type ActiveGame,
  type LocalSeat,
} from './connect.ts';
import { CompassRose } from './components/Icons.tsx';
import { GameScreen } from './components/Game.tsx';
import { Lobby } from './components/Lobby.tsx';
import { Menu, type OnlineMode } from './components/Menu.tsx';
import { useBeforeUnload, useSessionStates } from './hooks.ts';
import { resume } from './storage.ts';

type Screen =
  | { kind: 'menu'; error?: string | null }
  | { kind: 'connecting'; label: string }
  | { kind: 'room'; active: ActiveGame };

function readInvite(): { code: string; via: OnlineMode } | null {
  const params = new URLSearchParams(location.search);
  const code = normalizeCode(params.get('join') ?? '');
  const via = params.get('via') === 'server' ? 'server' : 'p2p';
  return isValidCode(code) ? { code, via } : null;
}

function setUrl(code: string | null, via?: OnlineMode) {
  const url = new URL(location.href);
  url.search = '';
  if (code && via) {
    url.searchParams.set('join', code);
    url.searchParams.set('via', via);
  }
  history.replaceState(null, '', url);
}

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'menu' });
  const [invite] = useState(readInvite);
  const resumed = useRef(false);

  // Reconnect to an online game after a reload of this tab.
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const info = resume.get();
    if (!info) return;
    const active =
      info.mode === 'server'
        ? connectToServer({ name: info.name, code: info.code, serverUrl: info.serverUrl })
        : joinPeerGame({ name: info.name, code: info.code, signalingUrl: info.signalingUrl });
    setScreen({ kind: 'room', active });
  }, []);

  const launch = useCallback(async (label: string, start: () => Promise<ActiveGame> | ActiveGame) => {
    setScreen({ kind: 'connecting', label });
    try {
      setScreen({ kind: 'room', active: await start() });
    } catch (err) {
      setScreen({ kind: 'menu', error: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  const leave = useCallback((active: ActiveGame, error?: string | null) => {
    for (const session of active.sessions) session.leave();
    // Let the farewell reach the room before a hosting tab shuts it down.
    setTimeout(() => active.shutdown(), 150);
    resume.set(null);
    setUrl(null);
    setScreen({ kind: 'menu', error });
  }, []);

  if (screen.kind === 'connecting') return <Connecting label={screen.label} />;
  if (screen.kind === 'room') {
    return <RoomScreen key={screen.active.sessions[0]?.mode} active={screen.active} onLeave={(error) => leave(screen.active, error)} />;
  }
  return (
    <Menu
      error={screen.error}
      invite={invite}
      onLocal={(seats: LocalSeat[]) => launch('Readying the fleet…', () => startLocalGame(seats))}
      onCreate={(mode, name, address) =>
        mode === 'server'
          ? launch('Contacting the game server…', () => connectToServer({ name, serverUrl: address || undefined }))
          : launch('Registering your harbour with the signaling server…', () =>
              hostPeerGame({ name, signalingUrl: address || undefined }),
            )
      }
      onJoin={(mode, name, code, address) =>
        launch('Setting course…', () =>
          mode === 'server'
            ? connectToServer({ name, code, serverUrl: address || undefined })
            : joinPeerGame({ name, code, signalingUrl: address || undefined }),
        )
      }
    />
  );
}

function Connecting({ label, onCancel }: { label: string; onCancel?: () => void }) {
  return (
    <main className="connecting" aria-busy="true">
      <CompassRose size={96} className="connecting__rose" />
      <p>{label}</p>
      {onCancel ? (
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
      ) : null}
    </main>
  );
}

function RoomScreen({ active, onLeave }: { active: ActiveGame; onLeave: (error?: string | null) => void }) {
  const states = useSessionStates(active.sessions);
  const [activeIndex, setActiveIndex] = useState(0);
  const [curtainFor, setCurtainFor] = useState<string | null>(null);
  const room = states.find((s) => s.room)?.room ?? null;
  const game = room?.game ?? null;
  const hotseat = active.sessions.length > 1;

  // Pass-and-play: follow whichever local human's turn it is.
  const currentId = game && game.status === 'playing' ? game.players[game.current]?.id : undefined;
  const humanIndex = currentId ? states.findIndex((s) => s.you === currentId) : -1;
  useEffect(() => {
    if (humanIndex < 0 || humanIndex === activeIndex) return;
    setActiveIndex(humanIndex);
    if (hotseat) setCurtainFor(game?.players.find((p) => p.id === currentId)?.name ?? null);
  }, [humanIndex, activeIndex, hotseat, game, currentId]);

  const gameInProgress = game?.status === 'playing';
  useBeforeUnload(active.hosting && (active.mode === 'p2p' || gameInProgress), 'Leaving will end the game.');

  const roomCode = room?.code;
  useEffect(() => {
    if (roomCode && (active.mode === 'server' || active.mode === 'p2p')) setUrl(roomCode, active.mode);
  }, [roomCode, active.mode]);

  const fatal = states.find((s) => s.fatal)?.fatal;
  if (fatal) {
    return (
      <main className="connecting">
        <CompassRose size={80} className="connecting__rose connecting__rose--still" />
        <p className="banner banner--error" role="alert">
          {fatal}
        </p>
        <button type="button" className="btn btn--primary" onClick={() => onLeave()}>
          Back to the menu
        </button>
      </main>
    );
  }

  const state = states[activeIndex] ?? states[0]!;
  const session = active.sessions[activeIndex] ?? active.sessions[0]!;
  // In pass-and-play every local player may use the host's controls (rematch, etc.).
  const hostIndex = states.findIndex((s) => s.you !== null && s.you === room?.hostId);
  const hostSession = hostIndex >= 0 ? active.sessions[hostIndex] : undefined;
  if (!room || !state.room) {
    const label =
      state.status === 'reconnecting'
        ? 'Connection lost. Trying to reconnect…'
        : active.mode === 'p2p'
          ? 'Connecting to the host…'
          : 'Connecting to the game server…';
    return <Connecting label={label} onCancel={() => onLeave()} />;
  }
  if (!state.room.game) {
    return <Lobby session={session} state={state} hosting={active.hosting} onLeave={() => onLeave()} />;
  }
  return (
    <>
      <GameScreen
        session={session}
        hostSession={hostSession}
        state={state}
        hosting={active.hosting}
        hotseat={hotseat}
        onLeave={() => onLeave()}
      />
      {curtainFor ? (
        <div className="curtain" role="dialog" aria-modal="true" aria-label="Pass the device">
          <CompassRose size={110} className="curtain__rose" />
          <p className="curtain__lead">Pass the device to</p>
          <p className="curtain__name">{curtainFor}</p>
          <button type="button" className="btn btn--primary btn--large" autoFocus onClick={() => setCurtainFor(null)}>
            I&rsquo;m {curtainFor}: show my harbour
          </button>
        </div>
      ) : null}
    </>
  );
}
