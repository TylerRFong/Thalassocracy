import { describe, expect, it } from 'vitest';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../src/net/protocol.ts';
import { Room } from '../src/net/room.ts';

/** A fake connection that records what the room sends it. */
function client(room: Room, id: string) {
  const inbox: ServerMessage[] = [];
  let open = true;
  room.connect({ id, send: (m) => inbox.push(structuredClone(m)), close: () => (open = false) });
  return {
    inbox,
    get open() {
      return open;
    },
    send: (msg: ClientMessage | Record<string, unknown>) => room.receive(id, msg),
    last: (): RoomSnapshot => {
      const msg = [...inbox].reverse().find((m) => m.t === 'room');
      if (!msg || msg.t !== 'room') throw new Error('no snapshot yet');
      return msg.room;
    },
    welcome: () => inbox.find((m) => m.t === 'welcome') as Extract<ServerMessage, { t: 'welcome' }>,
    errors: () => inbox.flatMap((m) => (m.t === 'error' ? [m.message] : [])),
  };
}

type Client = ReturnType<typeof client>;

function lobby(players = 2) {
  const room = new Room({ code: 'TEST1', mode: 'server', seed: 5, autoBots: false });
  const clients = Array.from({ length: players }, (_, i) => {
    const c = client(room, `c${i}`);
    c.send({ t: 'join', name: `Sailor ${i}` });
    return c;
  });
  return { room, clients: clients as [Client, ...Client[]] };
}

describe('Room lobby', () => {
  it('welcomes players, makes the first one host and keeps names unique', () => {
    const room = new Room({ code: 'ABCDE', mode: 'server', autoBots: false });
    const a = client(room, 'a');
    const b = client(room, 'b');
    a.send({ t: 'join', name: 'Ada' });
    b.send({ t: 'join', name: '  ada  ' });
    expect(a.welcome()).toMatchObject({ code: 'ABCDE', mode: 'server', you: 'm1' });
    expect(a.welcome().token).toMatch(/^[0-9a-f]{32}$/);
    const snap = b.last();
    expect(snap.hostId).toBe('m1');
    expect(snap.you).toBe('m2');
    expect(snap.members.map((m) => m.name)).toEqual(['Ada', 'ada 2']);
  });

  it('needs at least two players to start', () => {
    const { clients } = lobby(1);
    const [host] = clients;
    host.send({ t: 'start' });
    expect(host.errors().at(-1)).toMatch(/At least 2/);
    host.send({ t: 'addBot' });
    host.send({ t: 'start' });
    expect(host.last().game?.status).toBe('playing');
  });

  it('lets only the host add bots, remove players and start', () => {
    const { clients } = lobby(2);
    const [host, guest] = clients;
    guest!.send({ t: 'addBot' });
    guest!.send({ t: 'start' });
    expect(guest!.errors()).toEqual(['Only the host can do that.', 'Only the host can do that.']);
    host.send({ t: 'addBot' });
    host.send({ t: 'addBot' });
    host.send({ t: 'addBot' });
    expect(host.errors().at(-1)).toMatch(/at most 4/);
    const bot = host.last().members.find((m) => m.bot)!;
    host.send({ t: 'kick', playerId: bot.id });
    expect(host.last().members).toHaveLength(3);
    host.send({ t: 'kick', playerId: guest!.welcome().you! });
    expect(guest!.inbox.at(-1)).toEqual({ t: 'kicked', reason: 'The host removed you from the game.' });
    expect(guest!.open).toBe(false);
    expect(host.last().members.map((m) => m.name)).toEqual(['Sailor 0', 'Commodore Hale']);
  });

  it('passes the host role on when the host leaves the lobby', () => {
    const { clients } = lobby(2);
    const [host, guest] = clients;
    host.send({ t: 'leave' });
    expect(guest!.last().hostId).toBe(guest!.welcome().you);
    expect(guest!.last().members).toHaveLength(1);
  });

  it('makes a newcomer host if the host dropped out before anyone else arrived', () => {
    const { room } = lobby(1);
    room.disconnect('c0');
    const late = client(room, 'late');
    late.send({ t: 'join', name: 'Late' });
    expect(late.last().hostId).toBe(late.welcome().you);
    late.send({ t: 'addBot' });
    expect(late.errors()).toEqual([]);
  });

  it('rejects malformed messages without crashing', () => {
    const { clients } = lobby(1);
    clients[0].send({ t: 'action', action: { type: 'take', tokens: [1, 2] } });
    clients[0].send({ t: 'nonsense' });
    expect(clients[0].errors()).toEqual(['That message was not understood.', 'That message was not understood.']);
  });

  it('refuses clients speaking a different protocol version', () => {
    const room = new Room({ code: 'V', mode: 'p2p', autoBots: false });
    const c = client(room, 'x');
    c.send({ t: 'join', name: 'Old', v: 999 });
    expect(c.inbox.at(-1)).toMatchObject({ t: 'error', fatal: true });
  });
});

describe('Room game flow', () => {
  it('starts a game and sends each player a view that hides opponents\' secrets', () => {
    const { clients } = lobby(2);
    const [host, guest] = clients;
    host.send({ t: 'start' });
    const snap = host.last();
    expect(snap.game?.status).toBe('playing');
    const first = snap.game!.players[snap.game!.current]!.id;
    const mover = host.welcome().you === first ? host : guest!;
    const other = mover === host ? guest! : host;
    other.send({ t: 'action', action: { type: 'take', tokens: ['tea'] } });
    expect(other.errors().at(-1)).toMatch(/not your turn/);
    mover.send({ t: 'action', action: { type: 'reserveBlind', level: 3 } });
    const mine = mover.last().game!.players.find((p) => p.id === first)!.reserved[0]!;
    const theirs = other.last().game!.players.find((p) => p.id === first)!.reserved[0]!;
    expect(mine.colony).not.toBeNull();
    expect(theirs.colony).toBeNull();
    expect(JSON.stringify(other.last())).not.toMatch(/"decks"|"rngState"/);
  });

  it('lets bots play whole games', () => {
    const { room, clients } = lobby(1);
    const [host] = clients;
    host.send({ t: 'addBot' });
    host.send({ t: 'addBot' });
    host.send({ t: 'start' });
    host.send({ t: 'leave' }); // a bot takes over the departed seat
    room.runBots();
    expect(room.gameState?.status).toBe('finished');
    expect(room.gameState?.result?.winners.length).toBeGreaterThan(0);
  });

  it('runs bot turns on a timer when autoBots is on', async () => {
    const room = new Room({ code: 'AUTO', mode: 'local', botDelayMs: 1 });
    room.addBot();
    room.addBot();
    expect(room.startGame()).toBeNull();
    for (let i = 0; i < 400 && room.gameState?.status === 'playing'; i++) await new Promise((r) => setTimeout(r, 2));
    expect(room.gameState?.status).toBe('finished');
  });

  it('lets a player reclaim their seat with their token, and makes newcomers spectators', () => {
    const { room, clients } = lobby(2);
    const [host, guest] = clients;
    host.send({ t: 'start' });
    const token = guest!.welcome().token!;
    room.disconnect('c1');
    expect(host.last().members.find((m) => m.id === guest!.welcome().you)?.connected).toBe(false);

    const back = client(room, 'c1b');
    back.send({ t: 'join', name: 'whoever', token });
    expect(back.welcome().you).toBe(guest!.welcome().you);
    expect(back.last().members.every((m) => m.connected)).toBe(true);

    const stranger = client(room, 'c2');
    stranger.send({ t: 'join', name: 'Stranger' });
    expect(stranger.welcome().you).toBeNull();
    expect(stranger.last().spectators).toBe(1);
    expect(stranger.last().game?.viewer).toBeNull();
    stranger.send({ t: 'action', action: { type: 'pass' } });
    expect(stranger.errors().at(-1)).toMatch(/Spectators/);
  });

  it('kicks the older window when the same player joins twice', () => {
    const { room, clients } = lobby(2);
    const [, guest] = clients;
    const second = client(room, 'c1-again');
    second.send({ t: 'join', name: 'x', token: guest!.welcome().token! });
    expect(guest!.inbox.at(-1)).toMatchObject({ t: 'kicked' });
    expect(second.welcome().you).toBe(guest!.welcome().you);
  });

  it('hands a departed player\'s seat to a bot so the game continues', () => {
    const { clients } = lobby(2);
    const [host, guest] = clients;
    host.send({ t: 'start' });
    guest!.send({ t: 'leave' });
    const seat = host.last().members.find((m) => m.id === guest!.welcome().you)!;
    expect(seat.bot).toBe(true);
    expect(host.last().chat.at(-1)?.text).toMatch(/left the game/);
    host.send({ t: 'botTakeover', playerId: host.welcome().you! });
    expect(host.errors().at(-1)).toMatch(/still connected/);
  });

  it('lets the host give a disconnected player\'s seat to a bot, which they can reclaim', () => {
    const { room, clients } = lobby(2);
    const [host, guest] = clients;
    host.send({ t: 'start' });
    room.disconnect('c1');
    host.send({ t: 'botTakeover', playerId: guest!.welcome().you! });
    expect(host.last().members.find((m) => m.id === guest!.welcome().you)?.bot).toBe(true);
    const back = client(room, 'c1b');
    back.send({ t: 'join', name: 'x', token: guest!.welcome().token! });
    expect(back.last().members.find((m) => m.id === guest!.welcome().you)?.bot).toBe(false);
  });

  it('supports rematches with the same seats', () => {
    const { room, clients } = lobby(1);
    const [host] = clients;
    host.send({ t: 'addBot' });
    host.send({ t: 'start' });
    host.send({ t: 'rematch' });
    expect(host.errors().at(-1)).toMatch(/in progress/);
    // Let a bot finish the game for the host, then reclaim the seat.
    room.disconnect('c0');
    expect(room.botTakeover(host.welcome().you!)).toBeNull();
    room.runBots();
    expect(room.gameState?.status).toBe('finished');
    const back = client(room, 'c0b');
    back.send({ t: 'join', name: 'x', token: host.welcome().token! });
    expect(back.last().game?.status).toBe('finished');
    back.send({ t: 'rematch' });
    expect(back.last().game?.status).toBe('playing');
    expect(back.last().members.map((m) => m.bot)).toEqual([false, true]);
  });

  it('relays chat and caps message length', () => {
    const { clients } = lobby(2);
    clients[0].send({ t: 'chat', text: `  hello\u0007   world ${'x'.repeat(400)}` });
    const line = clients[1]!.last().chat.at(-1)!;
    expect(line.name).toBe('Sailor 0');
    expect(line.text.startsWith('hello world')).toBe(true);
    expect(line.text.length).toBe(280);
  });

  it('closes every connection when the room is closed', () => {
    const { room, clients } = lobby(2);
    room.close('bye');
    for (const c of clients) {
      expect(c.inbox.at(-1)).toEqual({ t: 'error', message: 'bye', fatal: true });
      expect(c.open).toBe(false);
    }
  });
});
