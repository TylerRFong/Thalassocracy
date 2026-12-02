import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_CHAT_LENGTH, type ChatMessage } from '../../net/protocol.ts';

export function ChatBox({
  messages,
  onSend,
  colorOf,
  disabled,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  colorOf?: (id: string) => string | undefined;
  disabled?: boolean;
}) {
  const [text, setText] = useState('');
  const listRef = useRef<HTMLOListElement>(null);
  const lastId = messages.at(-1)?.id;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setText('');
  };

  return (
    <div className="chat">
      <ol className="chat__list" ref={listRef} aria-live="polite">
        {messages.length === 0 ? <li className="chat__empty">No messages yet.</li> : null}
        {messages.map((m) => (
          <li key={m.id} className={`chat__line${m.from ? '' : ' chat__line--system'}`}>
            {m.from ? (
              <span className="chat__name" style={{ color: colorOf?.(m.from) }}>
                {m.name}:
              </span>
            ) : null}{' '}
            <span className="chat__text">{m.text}</span>
          </li>
        ))}
      </ol>
      <form className="chat__form" onSubmit={submit}>
        <input
          aria-label="Chat message"
          placeholder="Send a message"
          value={text}
          maxLength={MAX_CHAT_LENGTH}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn btn--small" disabled={disabled || !text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
