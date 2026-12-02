// A Session is one participant's connection to a Room, whichever transport it
// uses. It joins (or rejoins with a saved token), keeps the latest snapshot and
// notifies subscribers, which makes it easy to plug into React.

import type { Action } from '../engine/types.ts';
import { PROTOCOL_VERSION, type ClientMessage, type RoomMode, type RoomSnapshot, type ServerMessage } from './protocol.ts';
import type { ClientTransport, TransportStatus } from './transport.ts';

export interface SessionState {
  status: TransportStatus;
  room: RoomSnapshot | null;
  code: string | null;
  you: string | null;
  /** Last non-fatal error (e.g. an illegal move), with a timestamp so repeats re-show. */
  notice: { message: string; at: number } | null;
  /** Set when the session can no longer continue. */
  fatal: string | null;
}

export interface SessionOptions {
  mode: RoomMode;
  name: string;
  /** Room code to join (server mode). Omit to create a new room. */
  code?: string;
  /** Secret from an earlier welcome, to reclaim a seat after a reload or drop. */
  token?: string;
  onWelcome?: (info: { code: string; token: string | null; you: string | null }) => void;
}

export class Session {
  readonly mode: RoomMode;
  private readonly transport: ClientTransport;
  private readonly options: SessionOptions;
  private name: string;
  private code: string | undefined;
  private token: string | undefined;
  private state: SessionState;
  private listeners = new Set<() => void>();
  private welcomed: Promise<void>;
  private resolveWelcome!: () => void;

  constructor(transport: ClientTransport, options: SessionOptions) {
    this.transport = transport;
    this.options = options;
    this.mode = options.mode;
    this.name = options.name;
    this.code = options.code;
    this.token = options.token;
    this.state = { status: 'connecting', room: null, code: options.code ?? null, you: null, notice: null, fatal: null };
    this.welcomed = new Promise((resolve) => (this.resolveWelcome = resolve));
  }

  start(): this {
    this.transport.start({
      message: (msg) => this.onMessage(msg),
      status: (status, detail) => this.onStatus(status, detail),
    });
    return this;
  }

  /** Resolves once the room has accepted us. */
  ready(): Promise<void> {
    return this.welcomed;
  }

  getState = (): SessionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  send(msg: ClientMessage): void {
    this.transport.send(msg);
  }

  act(action: Action): void {
    this.send({ t: 'action', action });
  }

  leave(): void {
    this.transport.send({ t: 'leave' });
    setTimeout(() => this.transport.close(), 100);
  }

  /** Close without telling the room (e.g. the page is unloading). */
  close(): void {
    this.transport.close();
  }

  clearNotice(): void {
    this.set({ notice: null });
  }

  private onStatus(status: TransportStatus, detail?: string): void {
    if (status === 'open') {
      this.transport.send({ t: 'join', name: this.name, code: this.code, token: this.token, v: PROTOCOL_VERSION });
    }
    if (status === 'closed') {
      this.set({ status, fatal: this.state.fatal ?? detail ?? 'Disconnected.' });
      return;
    }
    this.set({ status });
  }

  private onMessage(msg: ServerMessage): void {
    switch (msg.t) {
      case 'welcome':
        this.code = msg.code;
        this.token = msg.token ?? undefined;
        this.options.onWelcome?.({ code: msg.code, token: msg.token, you: msg.you });
        this.set({ code: msg.code, you: msg.you });
        this.resolveWelcome();
        return;
      case 'room':
        this.name = msg.room.members.find((m) => m.id === msg.room.you)?.name ?? this.name;
        this.set({ room: msg.room, you: msg.room.you, code: msg.room.code });
        return;
      case 'error':
        if (msg.fatal) {
          this.set({ fatal: msg.message });
          this.transport.close();
        } else {
          this.set({ notice: { message: msg.message, at: Date.now() } });
        }
        return;
      case 'kicked':
        this.set({ fatal: msg.reason });
        this.transport.close();
        return;
      case 'pong':
        return;
    }
  }

  private set(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}
