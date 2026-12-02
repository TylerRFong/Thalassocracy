import { useEffect, useRef, useState } from 'react';
import type { LogEntry, TokenType } from '../../engine/types.ts';
import { LEVEL_NUMERAL } from '../theme.ts';
import { ChatBox } from './Chat.tsx';
import { useGame } from './gameContext.ts';
import { TokenChip } from './Pieces.tsx';

function Name({ id }: { id: string }) {
  const ctx = useGame();
  return (
    <strong className="log__name" style={{ color: ctx.colorOf(id) }}>
      {ctx.nameOf(id)}
    </strong>
  );
}

function Returned({ tokens }: { tokens: TokenType[] }) {
  if (tokens.length === 0) return null;
  return (
    <>
      , returned{' '}
      <span className="log__chips">
        {tokens.map((t, i) => (
          <TokenChip key={i} type={t} size="xs" />
        ))}
      </span>
    </>
  );
}

function LogLine({ entry }: { entry: LogEntry }) {
  switch (entry.kind) {
    case 'start':
      return (
        <>
          The voyage begins. Turn order:{' '}
          {entry.order.map((id, i) => (
            <span key={id}>
              {i > 0 ? ', ' : ''}
              <Name id={id} />
            </span>
          ))}
          .
        </>
      );
    case 'take':
      return (
        <>
          <Name id={entry.player} /> took{' '}
          <span className="log__chips">
            {entry.tokens.map((g, i) => (
              <TokenChip key={i} type={g} size="xs" />
            ))}
          </span>
          <Returned tokens={entry.returned} />
        </>
      );
    case 'reserve':
      return (
        <>
          <Name id={entry.player} /> reserved{' '}
          {entry.colony ? <em>{entry.colony.name}</em> : `a hidden level ${LEVEL_NUMERAL[entry.level]} colony`} and took{' '}
          <TokenChip type="gold" size="xs" />
          <Returned tokens={entry.returned} />
        </>
      );
    case 'buy':
      return (
        <>
          <Name id={entry.player} /> chartered <em>{entry.colony.name}</em>
          {entry.colony.vp > 0 ? <span className="log__vp"> +{entry.colony.vp} VP</span> : null}
          {entry.fromReserve ? ' from reserve' : ''}
        </>
      );
    case 'alliance':
      return (
        <>
          <Name id={entry.player} /> formed <em>{entry.name}</em>
          <span className="log__vp"> +{entry.vp} VP</span>
        </>
      );
    case 'pass':
      return (
        <>
          <Name id={entry.player} /> passed.
        </>
      );
    case 'finalRound':
      return (
        <span className="log__alert">
          <Name id={entry.player} /> reached {entry.vp} VP. This is the final round!
        </span>
      );
    case 'end':
      return (
        <span className="log__alert">
          {entry.reason === 'stalemate' ? 'Every captain passed: the game is scored. ' : 'The game is over. '}
          {entry.winners.length > 1 ? 'Shared victory: ' : 'Victory: '}
          {entry.winners.map((id, i) => (
            <span key={id}>
              {i > 0 ? ' & ' : ''}
              <Name id={id} />
            </span>
          ))}
        </span>
      );
    default:
      return null;
  }
}

function Log() {
  const { view } = useGame();
  const listRef = useRef<HTMLOListElement>(null);
  const last = view.log.at(-1)?.seq;
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [last]);
  return (
    <ol className="log" ref={listRef} aria-live="polite" aria-label="Game log">
      {view.log.map((entry, i) => {
        const newRound = i > 0 && entry.round !== view.log[i - 1]!.round && entry.kind !== 'end';
        return (
          <li key={entry.seq} className={`log__entry log__entry--${entry.kind}`}>
            {newRound ? (
              <span className="log__round">
                Round <span className="num">{entry.round}</span>
              </span>
            ) : null}
            <span className="log__text">
              <LogLine entry={entry} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function LogPanel({ onChat }: { onChat?: (text: string) => void }) {
  const ctx = useGame();
  const [tab, setTab] = useState<'log' | 'chat'>('log');
  const chat = ctx.room.chat;
  const [seenChat, setSeenChat] = useState(chat.at(-1)?.id ?? 0);
  const latestChat = chat.at(-1)?.id ?? 0;
  useEffect(() => {
    if (tab === 'chat') setSeenChat(latestChat);
  }, [tab, latestChat]);
  const unread = onChat ? chat.filter((m) => m.id > seenChat).length : 0;

  return (
    <section className="panel logpanel">
      {onChat ? (
        <div className="segmented segmented--small" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'log'} className={`segmented__option${tab === 'log' ? ' is-active' : ''}`} onClick={() => setTab('log')}>
            Ship's log
          </button>
          <button type="button" role="tab" aria-selected={tab === 'chat'} className={`segmented__option${tab === 'chat' ? ' is-active' : ''}`} onClick={() => setTab('chat')}>
            Chat{unread > 0 ? <span className="badge">{unread}</span> : null}
          </button>
        </div>
      ) : (
        <h2 className="panel__title">Ship&rsquo;s log</h2>
      )}
      {tab === 'chat' && onChat ? <ChatBox messages={chat} onSend={onChat} colorOf={ctx.colorOf} /> : <Log />}
    </section>
  );
}
