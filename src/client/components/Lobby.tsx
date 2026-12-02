import { useState } from 'react';
import type { Session, SessionState } from '../../net/session.ts';
import { inviteLink } from '../connect.ts';
import { PLAYER_COLORS } from '../theme.ts';
import { ChatBox } from './Chat.tsx';
import { CompassRose, CrownIcon, GearIcon } from './Icons.tsx';
import { RulesDialog } from './Rules.tsx';

export function Lobby({
  session,
  state,
  hosting,
  onLeave,
}: {
  session: Session;
  state: SessionState;
  hosting: boolean;
  onLeave: () => void;
}) {
  const room = state.room!;
  const isHost = room.hostId !== null && room.hostId === state.you;
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [showRules, setShowRules] = useState(false);
  const online = room.mode === 'server' || room.mode === 'p2p';
  const link = online ? inviteLink(room.mode as 'server' | 'p2p', room.code) : '';
  const canStart = room.members.length >= room.minPlayers;

  const copy = async (what: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(what === 'code' ? room.code : link);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };

  return (
    <main className="lobby">
      <header className="lobby__header">
        <CompassRose size={64} className="lobby__rose" />
        <div>
          <h1 className="lobby__title">Harbour</h1>
          <p className="lobby__subtitle">
            {room.mode === 'p2p'
              ? hosting
                ? 'You are hosting this game peer-to-peer. Keep this tab open while you play.'
                : 'Connected peer-to-peer to the host.'
              : 'Connected to the game server.'}
          </p>
        </div>
      </header>

      <div className="lobby__grid">
        <section className="panel lobby__invite">
          <h2 className="panel__title">Invite captains</h2>
          <p className="lobby__label">Game code</p>
          <button type="button" className="lobby__code" onClick={() => copy('code')} title="Copy code">
            {room.code}
          </button>
          <div className="lobby__copy">
            <button type="button" className="btn btn--small" onClick={() => copy('link')}>
              {copied === 'link' ? 'Link copied' : 'Copy invite link'}
            </button>
            {copied === 'code' ? <span className="lobby__copied">Code copied</span> : null}
          </div>
          <p className="menu__fineprint">
            Friends open the link, or choose {room.mode === 'p2p' ? 'Peer-to-peer' : 'Dedicated server'} → Join and
            enter the code.
          </p>
        </section>

        <section className="panel lobby__crew">
          <h2 className="panel__title">
            Captains <span className="panel__count">{room.members.length}/{room.maxPlayers}</span>
          </h2>
          <ul className="crew">
            {room.members.map((m, i) => (
              <li key={m.id} className={`crew__member${m.connected ? '' : ' is-away'}`}>
                <span className="crew__flag" style={{ background: PLAYER_COLORS[i % PLAYER_COLORS.length] }} />
                <span className="crew__name">
                  {m.name}
                  {m.id === state.you ? <span className="tag">you</span> : null}
                  {m.host ? (
                    <span className="tag tag--host">
                      <CrownIcon /> host
                    </span>
                  ) : null}
                  {m.bot ? (
                    <span className="tag tag--bot">
                      <GearIcon /> bot
                    </span>
                  ) : null}
                  {!m.connected ? <span className="tag tag--away">disconnected</span> : null}
                </span>
                {isHost && m.id !== state.you ? (
                  <button
                    type="button"
                    className="btn btn--icon"
                    aria-label={`Remove ${m.name}`}
                    onClick={() => session.send({ t: 'kick', playerId: m.id })}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            ))}
            {Array.from({ length: room.maxPlayers - room.members.length }, (_, i) => (
              <li key={`open-${i}`} className="crew__member crew__member--open">
                <span className="crew__flag" />
                <span className="crew__name">Open seat</span>
              </li>
            ))}
          </ul>
          {room.spectators > 0 ? <p className="menu__fineprint">{room.spectators} watching</p> : null}
          {isHost ? (
            <div className="lobby__actions">
              <button
                type="button"
                className="btn"
                disabled={room.members.length >= room.maxPlayers}
                onClick={() => session.send({ t: 'addBot' })}
              >
                + Add bot
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={!canStart}
                onClick={() => session.send({ t: 'start' })}
                title={canStart ? 'Start the game' : `Needs at least ${room.minPlayers} captains`}
              >
                Start game
              </button>
            </div>
          ) : (
            <p className="lobby__waiting">Waiting for the host to start the game…</p>
          )}
          {state.notice ? <p className="field-error">{state.notice.message}</p> : null}
        </section>

        <section className="panel lobby__chat">
          <h2 className="panel__title">Chat</h2>
          <ChatBox
            messages={room.chat}
            onSend={(text) => session.send({ t: 'chat', text })}
            colorOf={(id) => {
              const i = room.members.findIndex((m) => m.id === id);
              return i >= 0 ? PLAYER_COLORS[i % PLAYER_COLORS.length] : undefined;
            }}
          />
        </section>
      </div>

      <footer className="lobby__footer">
        <button type="button" className="btn btn--ghost" onClick={() => setShowRules(true)}>
          How to play
        </button>
        <button type="button" className="btn btn--ghost" onClick={onLeave}>
          {hosting && online ? 'Close game' : 'Leave'}
        </button>
      </footer>
      {showRules ? <RulesDialog onClose={() => setShowRules(false)} /> : null}
    </main>
  );
}
