// End-to-end over real WebSockets: an HTTP server with the game server attached.

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { attachGameServer, type GameServer } from '../server/gameServer.ts';
import type { ClientMessage, ServerMessage } from '../src/net/protocol.ts';

let http: Server;
let game: GameServer;
let url: string;

beforeEach(async () => {
  http = createServer();
  game = attachGameServer(http, { botDelayMs: 5 });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${(http.address() as AddressInfo).port}/ws`;
});

afterEach(async () => {
  game.close();
  http.closeAllConnections();
  await new Promise((resolve) => http.close(resolve));
});

async function connect() {
  const ws = new WebSocket(url);
  const inbox: ServerMessage[] = [];
  const waiters: { test: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];
  ws.on('message', (data) => {
    const msg = JSON.parse(String(data)) as ServerMessage;
    inbox.push(msg);
    for (const w of [...waiters]) {
      if (w.test(msg)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(msg);
      }
    }
  });
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  return {
    ws,
    inbox,
    send: (msg: ClientMessage) => ws.send(JSON.stringify(msg)),
    next: <T extends ServerMessage['t']>(t: T, test: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true) =>
      new Promise<Extract<ServerMessage, { t: T }>>((resolve, reject) => {
        const existing = inbox.find((m) => m.t === t && test(m as Extract<ServerMessage, { t: T }>));
        if (existing) return resolve(existing as Extract<ServerMessage, { t: T }>);
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${t}`)), 5000);
        waiters.push({
          test: (m) => m.t === t && test(m as Extract<ServerMessage, { t: T }>),
          resolve: (m) => {
            clearTimeout(timer);
            resolve(m as Extract<ServerMessage, { t: T }>);
          },
        });
      }),
  };
}

describe('WebSocket game server', () => {
  it('creates a room, lets a second player join by code and plays a turn', async () => {
    const host = await connect();
    host.send({ t: 'join', name: 'Host' });
    const { code, token } = await host.next('welcome');
    expect(code).toMatch(/^[A-Z2-9]{5}$/);
    expect(token).toBeTruthy();

    const guest = await connect();
    guest.send({ t: 'join', name: 'Guest', code: code.toLowerCase() });
    const welcome = await guest.next('welcome');
    expect(welcome.code).toBe(code);
    await host.next('room', (m) => m.room.members.length === 2);

    host.send({ t: 'start' });
    const started = await guest.next('room', (m) => m.room.game !== null);
    const game = started.room.game!;
    const firstId = game.players[game.current]!.id;
    const mover = firstId === welcome.you ? guest : host;
    mover.send({ t: 'action', action: { type: 'take', tokens: ['spices', 'tea', 'sugar'] } });
    const after = await host.next('room', (m) => m.room.game !== null && m.room.game.current !== game.current);
    expect(after.room.game!.players.find((p) => p.id === firstId)!.tokens).toMatchObject({ spices: 1, tea: 1, sugar: 1 });
    expect(game.rules.goodsPerType).toBe(4);
    expect(game.rules.boardSize).toBe(3);
  });

  it('reports unknown room codes as fatal', async () => {
    const c = await connect();
    c.send({ t: 'join', name: 'Lost', code: 'ZZZZZ' });
    const err = await c.next('error');
    expect(err).toMatchObject({ fatal: true });
    expect(err.message).toMatch(/No game found/);
  });

  it('lets a player reconnect to their seat after the socket drops', async () => {
    const host = await connect();
    host.send({ t: 'join', name: 'Host' });
    const { code, token, you } = await host.next('welcome');
    host.send({ t: 'addBot' });
    host.send({ t: 'start' });
    await host.next('room', (m) => m.room.game !== null);
    host.ws.close();
    await new Promise((r) => setTimeout(r, 50));

    const again = await connect();
    again.send({ t: 'join', name: 'Host', code, token: token! });
    const welcome = await again.next('welcome');
    expect(welcome.you).toBe(you);
    const snap = await again.next('room');
    expect(snap.room.game).not.toBeNull();
  });

  it('runs bots on the server until the game ends', async () => {
    const host = await connect();
    host.send({ t: 'join', name: 'Host' });
    await host.next('welcome');
    host.send({ t: 'addBot' });
    host.send({ t: 'addBot' });
    host.send({ t: 'start' });
    await host.next('room', (m) => m.room.game !== null);
    host.send({ t: 'leave' });
    await new Promise((r) => setTimeout(r, 50));
    const room = [...game.rooms.values()][0]!;
    for (let i = 0; i < 500 && room.gameState?.status === 'playing'; i++) await new Promise((r) => setTimeout(r, 10));
    expect(room.gameState?.status).toBe('finished');
  });

  it('leaves upgrade requests on other paths to other handlers', async () => {
    // e.g. Vite's HMR socket in dev; server/index.ts destroys anything else in production.
    const seen: string[] = [];
    http.on('upgrade', (req, socket) => {
      if (req.url !== '/ws') {
        seen.push(req.url ?? '');
        socket.destroy();
      }
    });
    const other = new WebSocket(url.replace('/ws', '/elsewhere'));
    const outcome = await new Promise<string>((resolve) => {
      other.once('open', () => resolve('open'));
      other.once('error', () => resolve('error'));
    });
    expect(outcome).toBe('error');
    expect(seen).toEqual(['/elsewhere']);
  });
});
