// Starts each kind of game and returns an ActiveGame: the Session(s) this tab
// plays through, plus whatever this tab hosts (a local Room or a P2P host).

import { makeRoomCode } from '../net/codes.ts';
import { P2PHost, PeerClientTransport, parseSignalingUrl } from '../net/p2p.ts';
import type { RoomMode } from '../net/protocol.ts';
import { Room } from '../net/room.ts';
import { Session } from '../net/session.ts';
import { LoopbackTransport, WebSocketTransport, defaultServerUrl, normalizeServerUrl } from '../net/transport.ts';
import { resume, seats } from './storage.ts';

export interface ActiveGame {
  mode: RoomMode;
  /** One per human playing in this tab (several for pass-and-play). */
  sessions: Session[];
  /** True when this tab runs the authoritative Room. */
  hosting: boolean;
  /** Tears down whatever this tab hosts. */
  shutdown(): void;
}

export interface LocalSeat {
  name: string;
  bot: boolean;
}

const BOT_DELAY_MS = 850;

export async function startLocalGame(seatsWanted: LocalSeat[]): Promise<ActiveGame> {
  const room = new Room({ code: makeRoomCode(), mode: 'local', botDelayMs: BOT_DELAY_MS });
  const sessions: Session[] = [];
  // Humans join in seat order (the first one is the host); bots are added directly.
  for (const seat of seatsWanted) {
    if (seat.bot) {
      room.addBot();
      continue;
    }
    const session = new Session(new LoopbackTransport(room), { mode: 'local', name: seat.name }).start();
    await session.ready();
    sessions.push(session);
  }
  const problem = room.startGame();
  if (problem) {
    room.close();
    throw new Error(problem);
  }
  return { mode: 'local', sessions, hosting: true, shutdown: () => room.close('The game was closed.') };
}

function remember(mode: 'server' | 'p2p', name: string, extra: { serverUrl?: string; signalingUrl?: string }) {
  return ({ code, token }: { code: string; token: string | null }) => {
    seats.setToken(mode, code, token);
    resume.set({ mode, code, name, ...extra });
  };
}

export function connectToServer(options: { name: string; code?: string; serverUrl?: string }): ActiveGame {
  const url = options.serverUrl ? normalizeServerUrl(options.serverUrl) : defaultServerUrl();
  const session = new Session(new WebSocketTransport(url), {
    mode: 'server',
    name: options.name,
    code: options.code,
    token: options.code ? seats.token('server', options.code) : undefined,
    onWelcome: remember('server', options.name, { serverUrl: options.serverUrl }),
  }).start();
  return { mode: 'server', sessions: [session], hosting: false, shutdown: () => {} };
}

export async function hostPeerGame(options: { name: string; signalingUrl?: string }): Promise<ActiveGame> {
  const host = await P2PHost.create({ signaling: parseSignalingUrl(options.signalingUrl ?? ''), botDelayMs: BOT_DELAY_MS });
  const session = new Session(new LoopbackTransport(host.room), { mode: 'p2p', name: options.name }).start();
  await session.ready();
  return { mode: 'p2p', sessions: [session], hosting: true, shutdown: () => host.destroy() };
}

export function joinPeerGame(options: { name: string; code: string; signalingUrl?: string }): ActiveGame {
  const transport = new PeerClientTransport(options.code, parseSignalingUrl(options.signalingUrl ?? ''));
  const session = new Session(transport, {
    mode: 'p2p',
    name: options.name,
    token: seats.token('p2p', options.code),
    onWelcome: remember('p2p', options.name, { signalingUrl: options.signalingUrl }),
  }).start();
  return { mode: 'p2p', sessions: [session], hosting: false, shutdown: () => {} };
}

export function inviteLink(mode: 'server' | 'p2p', code: string): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('join', code);
  url.searchParams.set('via', mode);
  return url.toString();
}
