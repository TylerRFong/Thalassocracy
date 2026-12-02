// Dedicated-server mode: authoritative Rooms reached over WebSockets.
// attachGameServer() hooks into any Node HTTP server, so the same code serves
// `npm start` (server/index.ts) and the Vite dev server (vite.config.ts).

import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { makeRoomCode, normalizeCode } from '../src/net/codes.ts';
import { parseClientMessage, type ServerMessage } from '../src/net/protocol.ts';
import { Room, type RoomConnection } from '../src/net/room.ts';

export interface GameServerOptions {
  /** URL path for WebSocket upgrades. */
  path?: string;
  botDelayMs?: number;
  /** Rooms with no connected humans are removed after this long. */
  roomIdleMs?: number;
  maxRooms?: number;
  log?: (message: string) => void;
}

export interface GameServer {
  rooms: Map<string, Room>;
  close(): void;
}

const HEARTBEAT_MS = 30_000;
/** Sustained messages per second per socket, with a small burst allowance. */
const RATE_PER_SECOND = 15;
const RATE_BURST = 40;

export function attachGameServer(http: Server, options: GameServerOptions = {}): GameServer {
  const path = options.path ?? '/ws';
  const roomIdleMs = options.roomIdleMs ?? 15 * 60_000;
  const maxRooms = options.maxRooms ?? 1000;
  const log = options.log ?? (() => {});
  const rooms = new Map<string, Room>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const alive = new WeakMap<WebSocket, boolean>();
  let connSeq = 0;

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname !== path) return; // leave other upgrades (e.g. Vite HMR) alone
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  http.on('upgrade', onUpgrade);

  const createRoom = (): Room => {
    let code = makeRoomCode();
    while (rooms.has(code)) code = makeRoomCode();
    const room = new Room({ code, mode: 'server', botDelayMs: options.botDelayMs });
    rooms.set(code, room);
    log(`room ${code} created (${rooms.size} open)`);
    return room;
  };

  wss.on('connection', (ws: WebSocket) => {
    const connId = `ws-${++connSeq}`;
    let room: Room | null = null;
    let allowance = RATE_BURST;
    let lastCheck = Date.now();
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));

    const conn: RoomConnection = {
      id: connId,
      send: (msg: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
      },
      close: () => ws.close(),
    };

    ws.on('message', (data, isBinary) => {
      const now = Date.now();
      allowance = Math.min(RATE_BURST, allowance + ((now - lastCheck) / 1000) * RATE_PER_SECOND);
      lastCheck = now;
      if (allowance < 1) {
        conn.send({ t: 'error', message: 'Slow down: too many messages.' });
        return;
      }
      allowance -= 1;
      if (isBinary) return;

      let raw: unknown;
      try {
        raw = JSON.parse(data.toString());
      } catch {
        conn.send({ t: 'error', message: 'That message was not understood.' });
        return;
      }

      if (!room) {
        const msg = parseClientMessage(raw);
        if (msg?.t === 'ping') return conn.send({ t: 'pong' });
        if (msg?.t !== 'join') return conn.send({ t: 'error', message: 'Join or create a game first.' });
        if (msg.code) {
          const code = normalizeCode(msg.code);
          room = rooms.get(code) ?? null;
          if (!room) {
            conn.send({ t: 'error', message: `No game found with code ${code}. It may have ended.`, fatal: true });
            return;
          }
        } else {
          if (rooms.size >= maxRooms) {
            conn.send({ t: 'error', message: 'The server is full. Try again later.', fatal: true });
            return;
          }
          room = createRoom();
        }
        room.connect(conn);
      }
      room.receive(connId, raw);
    });

    ws.on('close', () => room?.disconnect(connId));
    ws.on('error', () => ws.terminate());
  });

  const sweep = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (!room.hasConnectedHumans() && now - room.lastActivity > roomIdleMs) {
        room.close('This game was closed after being idle.');
        rooms.delete(code);
        log(`room ${code} closed (idle; ${rooms.size} open)`);
      }
    }
  }, HEARTBEAT_MS);
  sweep.unref?.();

  return {
    rooms,
    close() {
      clearInterval(sweep);
      http.off('upgrade', onUpgrade);
      for (const room of rooms.values()) room.close('The server is shutting down.');
      rooms.clear();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
