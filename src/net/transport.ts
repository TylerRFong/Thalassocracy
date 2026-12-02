// Client-side transports. A Session talks to a Room through one of these:
//   LoopbackTransport  - the Room lives in this tab (local games, the P2P host's own seat)
//   WebSocketTransport - the Room lives on the Node server
//   PeerClientTransport (p2p.ts) - the Room lives in another player's tab, over WebRTC

import type { Room } from './room.ts';
import type { ClientMessage, ServerMessage } from './protocol.ts';

export type TransportStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface TransportHandlers {
  message(msg: ServerMessage): void;
  /** `detail` explains a 'closed' status. */
  status(status: TransportStatus, detail?: string): void;
}

export interface ClientTransport {
  start(handlers: TransportHandlers): void;
  send(msg: ClientMessage): void;
  close(): void;
}

let loopbackSeq = 0;

/**
 * Connects straight to a Room in the same tab. Messages are cloned and delivered
 * asynchronously so behaviour matches a real network.
 */
export class LoopbackTransport implements ClientTransport {
  private readonly room: Room;
  private readonly id = `local-${++loopbackSeq}`;
  private handlers: TransportHandlers | null = null;
  private closed = false;

  constructor(room: Room) {
    this.room = room;
  }

  start(handlers: TransportHandlers): void {
    this.handlers = handlers;
    this.room.connect({
      id: this.id,
      send: (msg) => {
        if (this.closed) return;
        const copy = structuredClone(msg);
        queueMicrotask(() => {
          if (!this.closed) handlers.message(copy);
        });
      },
      close: () => queueMicrotask(() => this.close()),
    });
    handlers.status('open');
  }

  send(msg: ClientMessage): void {
    if (this.closed) return;
    const copy = structuredClone(msg);
    queueMicrotask(() => this.room.receive(this.id, copy));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.room.disconnect(this.id);
    this.handlers?.status('closed', 'You left the game.');
  }
}

/** ws(s)://host/ws for the page's own origin. */
export function defaultServerUrl(): string {
  if (typeof location === 'undefined') return 'ws://localhost:8080/ws';
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

/** Accepts "host:port", "http(s)://host" or "ws(s)://host/path" and returns a WebSocket URL. */
export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return defaultServerUrl();
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `ws://${trimmed}`;
  const url = new URL(withScheme);
  if (url.protocol === 'http:') url.protocol = 'ws:';
  if (url.protocol === 'https:') url.protocol = 'wss:';
  if (url.pathname === '/' || url.pathname === '') url.pathname = '/ws';
  return url.toString();
}

const RECONNECT_DELAYS_MS = [500, 1000, 2000, 3000, 5000, 8000, 8000, 8000, 10000, 10000, 15000, 15000];
const PING_INTERVAL_MS = 20000;

export class WebSocketTransport implements ClientTransport {
  private readonly url: string;
  private handlers: TransportHandlers | null = null;
  private socket: WebSocket | null = null;
  private attempt = 0;
  private everOpened = false;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(url: string) {
    this.url = url;
  }

  start(handlers: TransportHandlers): void {
    this.handlers = handlers;
    this.open();
  }

  private open(): void {
    if (this.closed || !this.handlers) return;
    const handlers = this.handlers;
    handlers.status(this.everOpened ? 'reconnecting' : 'connecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      handlers.status('closed', `"${this.url}" is not a valid server address.`);
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.attempt = 0;
      this.everOpened = true;
      handlers.status('open');
      this.pingTimer = setInterval(() => this.send({ t: 'ping' }), PING_INTERVAL_MS);
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        handlers.message(JSON.parse(event.data) as ServerMessage);
      } catch {
        // Ignore malformed frames.
      }
    };
    socket.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      this.socket = null;
      if (this.closed) return;
      const delay = RECONNECT_DELAYS_MS[this.attempt++];
      if (delay === undefined || (!this.everOpened && this.attempt > 3)) {
        this.closed = true;
        handlers.status(
          'closed',
          this.everOpened ? 'Lost connection to the game server.' : `Could not reach the game server at ${this.url}.`,
        );
        return;
      }
      handlers.status(this.everOpened ? 'reconnecting' : 'connecting');
      this.retryTimer = setTimeout(() => this.open(), delay);
    };
  }

  send(msg: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(msg));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.socket?.close();
    this.handlers?.status('closed', 'You left the game.');
  }
}
