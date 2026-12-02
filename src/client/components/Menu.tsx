import { useId, useState, type FormEvent } from 'react';
import { MAX_PLAYERS } from '../../engine/rules.ts';
import { isValidCode, normalizeCode } from '../../net/codes.ts';
import { MAX_NAME_LENGTH } from '../../net/protocol.ts';
import type { LocalSeat } from '../connect.ts';
import { prefs } from '../storage.ts';
import { CompassRose, GearIcon } from './Icons.tsx';
import { RulesDialog } from './Rules.tsx';

export type OnlineMode = 'server' | 'p2p';

export interface MenuProps {
  error?: string | null;
  invite?: { code: string; via: OnlineMode } | null;
  onLocal(seats: LocalSeat[]): void;
  onCreate(mode: OnlineMode, name: string, address: string): void;
  onJoin(mode: OnlineMode, name: string, code: string, address: string): void;
}

interface SeatDraft {
  key: number;
  kind: 'bot' | 'human';
  name: string;
}

let seatKey = 0;

export function Menu({ error, invite, onLocal, onCreate, onJoin }: MenuProps) {
  const ids = useId();
  const [name, setName] = useState(prefs.name());
  const [mode, setMode] = useState<OnlineMode>(invite?.via ?? 'p2p');
  const [code, setCode] = useState(invite?.code ?? '');
  const [serverUrl, setServerUrl] = useState(prefs.serverUrl());
  const [signalingUrl, setSignalingUrl] = useState(prefs.signalingUrl());
  const [others, setOthers] = useState<SeatDraft[]>([
    { key: ++seatKey, kind: 'bot', name: '' },
    { key: ++seatKey, kind: 'bot', name: '' },
  ]);
  const [showRules, setShowRules] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const playerName = () => {
    const trimmed = name.trim().slice(0, MAX_NAME_LENGTH);
    prefs.setName(trimmed);
    return trimmed || 'Captain';
  };
  const address = mode === 'server' ? serverUrl : signalingUrl;
  const saveAddress = () => (mode === 'server' ? prefs.setServerUrl(serverUrl.trim()) : prefs.setSignalingUrl(signalingUrl.trim()));

  const startLocal = (event: FormEvent) => {
    event.preventDefault();
    const me = playerName();
    onLocal([
      { name: me, bot: false },
      ...others.map((seat, i) => ({ bot: seat.kind === 'bot', name: seat.name.trim() || `Player ${i + 2}` })),
    ]);
  };

  const join = (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeCode(code);
    if (!isValidCode(normalized)) {
      setCodeError('Game codes are 5 letters and digits, like K7MPX.');
      return;
    }
    setCodeError(null);
    saveAddress();
    onJoin(mode, playerName(), normalized, address.trim());
  };

  return (
    <main className="menu">
      <header className="menu__hero">
        <CompassRose className="menu__rose" size={132} />
        <h1 className="menu__title">Thalassocracy</h1>
        <p className="menu__tagline">A game of colonies, commerce &amp; alliances on the high seas</p>
      </header>

      {error ? (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="menu__name">
        <label htmlFor={`${ids}-name`}>Your name</label>
        <input
          id={`${ids}-name`}
          value={name}
          maxLength={MAX_NAME_LENGTH}
          placeholder="Captain"
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="menu__cards">
        <form className="panel menu__card" onSubmit={startLocal}>
          <h2 className="panel__title">Play on this device</h2>
          <p className="menu__desc">Against bots, or pass-and-play with friends around one screen.</p>
          <ol className="seats">
            <li className="seat">
              <span className="seat__n">1</span>
              <span className="seat__you">{name.trim() || 'Captain'} (you)</span>
            </li>
            {others.map((seat, i) => (
              <li className="seat" key={seat.key}>
                <span className="seat__n">{i + 2}</span>
                <select
                  aria-label={`Seat ${i + 2}`}
                  value={seat.kind}
                  onChange={(e) =>
                    setOthers((list) => list.map((s) => (s.key === seat.key ? { ...s, kind: e.target.value as SeatDraft['kind'] } : s)))
                  }
                >
                  <option value="bot">Bot</option>
                  <option value="human">Pass-and-play player</option>
                </select>
                {seat.kind === 'human' ? (
                  <input
                    aria-label={`Seat ${i + 2} name`}
                    placeholder={`Player ${i + 2}`}
                    maxLength={MAX_NAME_LENGTH}
                    value={seat.name}
                    onChange={(e) =>
                      setOthers((list) => list.map((s) => (s.key === seat.key ? { ...s, name: e.target.value } : s)))
                    }
                  />
                ) : (
                  <span className="seat__bot">
                    <GearIcon /> computer captain
                  </span>
                )}
                {others.length > 1 ? (
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={`Remove seat ${i + 2}`}
                    onClick={() => setOthers((list) => list.filter((s) => s.key !== seat.key))}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            ))}
          </ol>
          {others.length < MAX_PLAYERS - 1 ? (
            <button
              type="button"
              className="btn btn--ghost btn--small"
              onClick={() => setOthers((list) => [...list, { key: ++seatKey, kind: 'bot', name: '' }])}
            >
              + Add a seat
            </button>
          ) : null}
          <div className="menu__actions">
            <button type="submit" className="btn btn--primary btn--large">
              Set sail
            </button>
          </div>
        </form>

        <section className="panel menu__card">
          <h2 className="panel__title">Play online</h2>
          <div className="segmented" role="tablist" aria-label="Connection type">
            {(['p2p', 'server'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={`segmented__option${mode === m ? ' is-active' : ''}`}
                onClick={() => setMode(m)}
              >
                {m === 'p2p' ? 'Peer-to-peer' : 'Dedicated server'}
              </button>
            ))}
          </div>
          <p className="menu__desc">
            {mode === 'p2p'
              ? 'Your browser hosts the game and friends connect straight to you over WebRTC. No game server needed; keep your tab open while you play.'
              : 'The game runs on the Thalassocracy server this page came from. Anyone can drop out and rejoin, and the game carries on.'}
          </p>
          <button
            type="button"
            className="btn btn--primary btn--large"
            onClick={() => {
              saveAddress();
              onCreate(mode, playerName(), address.trim());
            }}
          >
            {mode === 'p2p' ? 'Host a game' : 'Create a game'}
          </button>
          <div className="menu__or">
            <span>or join one</span>
          </div>
          <form className="menu__join" onSubmit={join}>
            <input
              aria-label="Game code"
              className="code-input"
              placeholder="CODE"
              value={code}
              maxLength={7}
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button type="submit" className="btn">
              Join
            </button>
          </form>
          {codeError ? <p className="field-error">{codeError}</p> : null}
          <details className="menu__advanced">
            <summary>Advanced</summary>
            {mode === 'server' ? (
              <label>
                Game server address
                <input
                  value={serverUrl}
                  placeholder="this site (e.g. ws://192.168.1.20:8080)"
                  onChange={(e) => setServerUrl(e.target.value)}
                />
              </label>
            ) : (
              <label>
                Signaling server (PeerJS)
                <input
                  value={signalingUrl}
                  placeholder="public PeerJS cloud (e.g. https://peers.example.com:9000/)"
                  onChange={(e) => setSignalingUrl(e.target.value)}
                />
              </label>
            )}
            <p className="menu__fineprint">
              {mode === 'server'
                ? 'Leave blank to use the server that served this page.'
                : 'Signaling only introduces the players; the game itself flows directly between browsers. Run your own with `npx peerjs --port 9000`.'}
            </p>
          </details>
        </section>
      </div>

      <footer className="menu__footer">
        <button type="button" className="btn btn--ghost" onClick={() => setShowRules(true)}>
          How to play
        </button>
      </footer>
      {showRules ? <RulesDialog onClose={() => setShowRules(false)} /> : null}
    </main>
  );
}
