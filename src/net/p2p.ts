// Peer-to-peer play over WebRTC data channels (via PeerJS).
//
// The host's tab runs the authoritative Room and registers a PeerJS id derived
// from the room code. Other players connect to that id directly; a signaling
// server is only used to set up the connection (the public PeerJS cloud by
// default, or your own `peerjs` server).

import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { isValidCode, makeRoomCode, normalizeCode, peerIdForCode } from './codes.ts';
import type { ClientMessage, ServerMessage } from './protocol.ts';
import { Room } from './room.ts';
import type { ClientTransport, TransportHandlers } from './transport.ts';

export interface SignalingConfig {
  host: string;
  port: number;
  path: string;
  secure: boolean;
  key?: string;
}

/** Undefined = the public PeerJS cloud server. */
export function peerOptions(signaling?: SignalingConfig): Partial<PeerOptions> {
  return signaling
    ? { host: signaling.host, port: signaling.port, path: signaling.path, secure: signaling.secure, key: signaling.key, debug: 1 }
    : { debug: 1 };
}

/** Parses e.g. "https://peers.example.com:9000/myapp" into PeerJS options. Empty = PeerJS cloud. */
export function parseSignalingUrl(input: string): SignalingConfig | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  const secure = url.protocol === 'https:' || url.protocol === 'wss:';
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : secure ? 443 : 80,
    path: url.pathname || '/',
    secure,
  };
}

function encode(msg: ServerMessage | ClientMessage): string {
  return JSON.stringify(msg);
}

function decode(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function describePeerError(type: string, fallback: string): string {
  switch (type) {
    case 'browser-incompatible':
      return 'This browser does not support WebRTC peer-to-peer connections.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Could not reach the peer-to-peer signaling server. Check your connection or the signaling address.';
    case 'ssl-unavailable':
      return 'The signaling server requires a secure (https) connection.';
    default:
      return fallback;
  }
}

/** Hosts a game: owns the Room and accepts WebRTC connections into it. */
export class P2PHost {
  readonly room: Room;
  readonly code: string;
  private readonly peer: Peer;
  private connSeq = 0;
  private destroyed = false;

  private constructor(peer: Peer, code: string, room: Room) {
    this.peer = peer;
    this.code = code;
    this.room = room;
    peer.on('connection', (dc) => this.accept(dc));
    peer.on('disconnected', () => {
      // Lost the signaling server: existing players stay connected, but nobody new
      // can join until we re-register.
      if (!this.destroyed) setTimeout(() => !this.destroyed && this.peer.reconnect(), 2000);
    });
  }

  static async create(options: { signaling?: SignalingConfig; botDelayMs?: number } = {}): Promise<P2PHost> {
    let lastError = 'Could not start hosting.';
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = makeRoomCode();
      const result = await new Promise<{ peer: Peer } | { error: string; retry: boolean }>((resolve) => {
        const peer = new Peer(peerIdForCode(code), peerOptions(options.signaling));
        const timer = setTimeout(() => {
          peer.destroy();
          resolve({ error: 'Timed out contacting the signaling server.', retry: false });
        }, 15000);
        peer.once('open', () => {
          clearTimeout(timer);
          resolve({ peer });
        });
        peer.once('error', (err) => {
          clearTimeout(timer);
          peer.destroy();
          resolve({ error: describePeerError(err.type, err.message), retry: err.type === 'unavailable-id' });
        });
      });
      if ('peer' in result) {
        const room = new Room({ code, mode: 'p2p', botDelayMs: options.botDelayMs });
        return new P2PHost(result.peer, code, room);
      }
      lastError = result.error;
      if (!result.retry) break;
    }
    throw new Error(lastError);
  }

  private accept(dc: DataConnection): void {
    const id = `rtc-${++this.connSeq}`;
    let registered = false;
    const register = () => {
      if (registered || this.destroyed) return;
      registered = true;
      this.room.connect({
        id,
        send: (msg) => {
          if (dc.open) void dc.send(encode(msg));
        },
        close: () => dc.close({ flush: true }),
      });
    };
    dc.on('open', register);
    dc.on('data', (data) => {
      register();
      this.room.receive(id, decode(data));
    });
    dc.on('close', () => this.room.disconnect(id));
    dc.on('error', () => this.room.disconnect(id));
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.room.close('The host closed the game.');
    // Give the farewell messages a moment to flush before tearing down WebRTC.
    setTimeout(() => this.peer.destroy(), 300);
  }
}

const OPEN_TIMEOUT_MS = 15000;
const REDIAL_DELAYS_MS = [1000, 2000, 4000, 6000, 8000];

/** Joins a game hosted in another browser. */
export class PeerClientTransport implements ClientTransport {
  private readonly code: string;
  private readonly signaling?: SignalingConfig;
  private handlers: TransportHandlers | null = null;
  private peer: Peer | null = null;
  private dc: DataConnection | null = null;
  private everOpened = false;
  private redials = 0;
  private closed = false;
  private openTimer: ReturnType<typeof setTimeout> | null = null;
  private redialTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(code: string, signaling?: SignalingConfig) {
    this.code = normalizeCode(code);
    this.signaling = signaling;
  }

  start(handlers: TransportHandlers): void {
    this.handlers = handlers;
    if (!isValidCode(this.code)) {
      this.fail(`"${this.code}" is not a valid game code.`);
      return;
    }
    handlers.status('connecting');
    const peer = new Peer(peerOptions(this.signaling));
    this.peer = peer;
    // 'open' fires again after re-registering with the signaling server.
    peer.on('open', () => {
      if (!this.dc && !this.redialTimer) this.dial();
    });
    peer.on('error', (err) => {
      if (this.closed) return;
      if (err.type === 'peer-unavailable') {
        if (this.everOpened) this.scheduleRedial();
        else this.fail(`No game is being hosted with code ${this.code}. Check the code, or ask the host to keep their tab open.`);
        return;
      }
      if (!this.everOpened) this.fail(describePeerError(err.type, err.message));
    });
    peer.on('disconnected', () => {
      if (!this.closed) setTimeout(() => !this.closed && peer.reconnect(), 2000);
    });
  }

  private dial(): void {
    if (this.closed || !this.peer || !this.handlers || this.dc) return;
    const handlers = this.handlers;
    const dc = this.peer.connect(peerIdForCode(this.code), { reliable: true });
    this.dc = dc;
    this.openTimer = setTimeout(() => {
      if (this.dc === dc && !dc.open) {
        dc.close();
        if (this.everOpened) this.scheduleRedial();
        else this.fail('Could not open a direct connection to the host (a firewall may be blocking WebRTC).');
      }
    }, OPEN_TIMEOUT_MS);
    dc.on('open', () => {
      if (this.dc !== dc) {
        dc.close();
        return;
      }
      if (this.openTimer) clearTimeout(this.openTimer);
      this.everOpened = true;
      this.redials = 0;
      handlers.status('open');
    });
    dc.on('data', (data) => {
      if (this.dc !== dc) return;
      const msg = decode(data);
      if (msg && typeof msg === 'object') handlers.message(msg as ServerMessage);
    });
    dc.on('close', () => {
      if (this.dc !== dc || this.closed) return;
      this.dc = null;
      if (this.everOpened) this.scheduleRedial();
    });
  }

  private scheduleRedial(): void {
    if (this.closed || this.redialTimer) return;
    const delay = REDIAL_DELAYS_MS[this.redials++];
    if (delay === undefined) {
      this.fail('Lost connection to the host. They may have closed their tab.');
      return;
    }
    this.dc = null;
    this.handlers?.status('reconnecting');
    if (this.openTimer) clearTimeout(this.openTimer);
    this.redialTimer = setTimeout(() => {
      this.redialTimer = null;
      this.dial();
    }, delay);
  }

  private clearTimers(): void {
    if (this.openTimer) clearTimeout(this.openTimer);
    if (this.redialTimer) clearTimeout(this.redialTimer);
    this.openTimer = this.redialTimer = null;
  }

  private fail(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    this.dc?.close();
    this.peer?.destroy();
    this.handlers?.status('closed', reason);
  }

  send(msg: ClientMessage): void {
    if (this.dc?.open) void this.dc.send(encode(msg));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    this.dc?.close({ flush: true });
    setTimeout(() => this.peer?.destroy(), 200);
    this.handlers?.status('closed', 'You left the game.');
  }
}
