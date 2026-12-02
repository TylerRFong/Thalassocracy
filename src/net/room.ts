// The authoritative game session: lobby, seats, bots, chat and the game itself.
// It knows nothing about transports. The Node server, a P2P host's browser tab
// and a local game all run this same class and plug connections into it.

import { chooseBotAction } from '../engine/bot.ts';
import { RuleError, applyAction, createGame } from '../engine/game.ts';
import { BOT_NAMES } from '../engine/names.ts';
import { MAX_PLAYERS, MIN_PLAYERS } from '../engine/rules.ts';
import type { Action, GameRules, GameState } from '../engine/types.ts';
import { viewFor } from '../engine/view.ts';
import { randomToken } from './codes.ts';
import {
  MAX_CHAT_LENGTH,
  PROTOCOL_VERSION,
  cleanName,
  cleanText,
  parseClientMessage,
  type ChatMessage,
  type ClientMessage,
  type RoomMode,
  type RoomSnapshot,
  type ServerMessage,
} from './protocol.ts';

export interface RoomConnection {
  id: string;
  send(msg: ServerMessage): void;
  close(): void;
}

export interface RoomOptions {
  code: string;
  mode: RoomMode;
  /** Pause before each bot move so humans can follow along. */
  botDelayMs?: number;
  /** Set false to drive bots manually with runBots() (tests). */
  autoBots?: boolean;
  rules?: Partial<GameRules>;
  /** Seed for the next game (tests); random otherwise. */
  seed?: number;
  random?: () => number;
  now?: () => number;
  /** Called whenever no human is connected any more. */
  onEmpty?: () => void;
}

interface Member {
  id: string;
  token: string;
  name: string;
  bot: boolean;
  /** A human seat temporarily played by a bot; the human can reclaim it by rejoining. */
  standIn: boolean;
  connId: string | null;
}

interface Conn {
  conn: RoomConnection;
  memberId: string | null;
  joined: boolean;
}

const CHAT_LIMIT = 60;

export class Room {
  readonly code: string;
  readonly mode: RoomMode;
  lastActivity: number;

  private readonly options: RoomOptions;
  private readonly now: () => number;
  private members: Member[] = [];
  private hostId: string | null = null;
  private game: GameState | null = null;
  private chat: ChatMessage[] = [];
  private chatSeq = 0;
  private memberSeq = 0;
  private conns = new Map<string, Conn>();
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  constructor(options: RoomOptions) {
    this.options = options;
    this.code = options.code;
    this.mode = options.mode;
    this.now = options.now ?? Date.now;
    this.lastActivity = this.now();
  }

  // -------------------------------------------------------------------------
  // Transport hooks
  // -------------------------------------------------------------------------

  connect(conn: RoomConnection): void {
    if (this.closed) {
      conn.send({ t: 'error', message: 'This game has closed.', fatal: true });
      conn.close();
      return;
    }
    this.conns.set(conn.id, { conn, memberId: null, joined: false });
  }

  disconnect(connId: string): void {
    const entry = this.conns.get(connId);
    if (!entry) return;
    this.conns.delete(connId);
    const member = entry.memberId ? this.member(entry.memberId) : null;
    if (member && member.connId === connId) {
      member.connId = null;
      this.reassignHost();
    }
    this.broadcast();
    if (!this.hasConnectedHumans()) this.options.onEmpty?.();
  }

  receive(connId: string, raw: unknown): void {
    const entry = this.conns.get(connId);
    if (!entry || this.closed) return;
    const msg = parseClientMessage(raw);
    if (!msg) return this.fail(entry, 'That message was not understood.');
    this.lastActivity = this.now();
    if (msg.t === 'ping') return entry.conn.send({ t: 'pong' });
    if (msg.t === 'join') return this.join(entry, msg);
    if (!entry.joined) return this.fail(entry, 'Join the game first.');
    const member = entry.memberId ? this.member(entry.memberId) : null;
    const isHost = member !== null && member.id === this.hostId;

    switch (msg.t) {
      case 'leave':
        return this.leave(entry, member);
      case 'chat':
        this.say(member, member?.name ?? 'Spectator', msg.text);
        return this.broadcast();
      case 'action':
        if (!member) return this.fail(entry, 'Spectators cannot play.');
        return this.act(entry, member, msg.action);
    }

    if (!isHost) return this.fail(entry, 'Only the host can do that.');
    switch (msg.t) {
      case 'addBot':
        return this.report(entry, this.addBot());
      case 'kick':
        return this.report(entry, this.kick(msg.playerId));
      case 'start':
      case 'rematch':
        return this.report(entry, this.startGame());
      case 'toLobby':
        return this.report(entry, this.returnToLobby());
      case 'botTakeover':
        return this.report(entry, this.botTakeover(msg.playerId));
    }
  }

  /** Stop bots and drop every connection. */
  close(reason = 'The host closed the game.'): void {
    if (this.closed) return;
    this.closed = true;
    if (this.botTimer) clearTimeout(this.botTimer);
    this.botTimer = null;
    for (const { conn } of [...this.conns.values()]) {
      conn.send({ t: 'error', message: reason, fatal: true });
      conn.close();
    }
    this.conns.clear();
  }

  // -------------------------------------------------------------------------
  // Host operations (also called directly when this tab owns the room)
  // -------------------------------------------------------------------------

  addBot(): string | null {
    if (this.game && this.game.status === 'playing') return 'Bots can only be added in the lobby.';
    if (this.members.length >= MAX_PLAYERS) return `A game holds at most ${MAX_PLAYERS} players.`;
    const used = new Set(this.members.map((m) => m.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.members.length + 1}`;
    this.members.push({ id: this.newMemberId(), token: randomToken(), name, bot: true, standIn: false, connId: null });
    this.game = null;
    this.broadcast();
    return null;
  }

  kick(playerId: string): string | null {
    if (this.game && this.game.status === 'playing') return 'Players can only be removed in the lobby.';
    const member = this.member(playerId);
    if (!member) return 'No such player.';
    if (member.id === this.hostId) return 'The host cannot remove themselves.';
    this.members = this.members.filter((m) => m !== member);
    this.game = null;
    const conn = member.connId ? this.conns.get(member.connId) : undefined;
    if (conn) {
      conn.memberId = null;
      conn.joined = false;
      this.conns.delete(conn.conn.id);
      conn.conn.send({ t: 'kicked', reason: 'The host removed you from the game.' });
      conn.conn.close();
    }
    this.broadcast();
    return null;
  }

  startGame(): string | null {
    if (this.game && this.game.status === 'playing') return 'A game is already in progress.';
    this.dropDepartedSeats();
    if (this.members.length < MIN_PLAYERS) return `At least ${MIN_PLAYERS} players are needed (add a bot?).`;
    this.game = createGame({
      players: this.members.map((m) => ({ id: m.id, name: m.name })),
      seed: this.options.seed,
      rules: this.options.rules,
    });
    this.broadcast();
    this.scheduleBot();
    return null;
  }

  returnToLobby(): string | null {
    if (this.game && this.game.status === 'playing') return 'Finish the current game first.';
    this.game = null;
    this.dropDepartedSeats();
    this.broadcast();
    return null;
  }

  /** Seats whose humans left mid-game (a bot finished for them) are freed after the game. */
  private dropDepartedSeats(): void {
    this.members = this.members.filter((m) => !(m.standIn && m.token === ''));
  }

  botTakeover(playerId: string): string | null {
    const member = this.member(playerId);
    if (!member || member.bot) return 'That seat is already played by a bot.';
    if (member.connId) return `${member.name} is still connected.`;
    member.bot = true;
    member.standIn = true;
    this.say(null, 'Harbourmaster', `A bot is now playing for ${member.name}.`);
    this.broadcast();
    this.scheduleBot();
    return null;
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  hasConnectedHumans(): boolean {
    return this.members.some((m) => !m.bot && m.connId !== null);
  }

  get connectionCount(): number {
    return this.conns.size;
  }

  get gameState(): GameState | null {
    return this.game;
  }

  snapshotFor(viewer: string | null): RoomSnapshot {
    return {
      code: this.code,
      mode: this.mode,
      hostId: this.hostId,
      members: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        bot: m.bot,
        connected: m.bot || m.connId !== null,
        host: m.id === this.hostId,
      })),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      spectators: [...this.conns.values()].filter((c) => c.joined && c.memberId === null).length,
      you: viewer,
      game: this.game ? viewFor(this.game, viewer) : null,
      chat: this.chat.slice(-CHAT_LIMIT),
    };
  }

  /** Play bot turns immediately instead of on a timer (tests and simulations). */
  runBots(maxSteps = 10_000): void {
    for (let i = 0; i < maxSteps && this.botStep(); i++);
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private join(entry: Conn, msg: Extract<ClientMessage, { t: 'join' }>): void {
    if (entry.joined) return;
    if (msg.v !== undefined && msg.v !== PROTOCOL_VERSION) {
      return this.fail(entry, 'This game was started with a different version of Thalassocracy. Reload the page.', true);
    }
    const name = cleanName(msg.name);
    let member = msg.token ? this.members.find((m) => m.token === msg.token && (!m.bot || m.standIn)) : undefined;
    if (member) {
      if (member.connId && member.connId !== entry.conn.id) {
        const old = this.conns.get(member.connId);
        if (old) {
          this.conns.delete(member.connId);
          old.conn.send({ t: 'kicked', reason: 'You joined this game from another window.' });
          old.conn.close();
        }
      }
      if (member.standIn) {
        member.bot = false;
        member.standIn = false;
        this.say(null, 'Harbourmaster', `${member.name} is back at the helm.`);
      }
      member.connId = entry.conn.id;
      if (!this.game) member.name = this.uniqueName(name, member.id);
    } else if (!this.game && this.members.length < MAX_PLAYERS) {
      member = {
        id: this.newMemberId(),
        token: randomToken(),
        name: this.uniqueName(name),
        bot: false,
        standIn: false,
        connId: entry.conn.id,
      };
      this.members.push(member);
    }
    entry.joined = true;
    entry.memberId = member?.id ?? null;
    if (member && (this.hostId === null || !this.member(this.hostId))) this.hostId = member.id;
    else this.reassignHost(); // e.g. the host dropped out before anyone else arrived
    entry.conn.send({ t: 'welcome', code: this.code, mode: this.mode, you: member?.id ?? null, token: member?.token ?? null });
    this.broadcast();
    this.scheduleBot();
  }

  private leave(entry: Conn, member: Member | null): void {
    this.conns.delete(entry.conn.id);
    entry.conn.close();
    if (member) {
      member.connId = null;
      if (!this.game || this.game.status === 'finished') {
        // A finished game stays on screen for everyone else until the host moves on.
        this.members = this.members.filter((m) => m !== member);
        if (!this.members.some((m) => !m.bot)) this.members = [];
      } else {
        // Keep the game going: a bot plays the seat, and the token is revoked.
        member.bot = true;
        member.standIn = true;
        member.token = '';
        this.say(null, 'Harbourmaster', `${member.name} left the game; a bot will play their colonies.`);
      }
      this.reassignHost();
    }
    this.broadcast();
    this.scheduleBot();
    if (!this.hasConnectedHumans()) this.options.onEmpty?.();
  }

  private act(entry: Conn, member: Member, action: Action): void {
    if (!this.game) return this.fail(entry, 'The game has not started.');
    try {
      this.game = applyAction(this.game, member.id, action);
    } catch (err) {
      if (err instanceof RuleError) return this.fail(entry, err.message);
      throw err;
    }
    this.broadcast();
    this.scheduleBot();
  }

  /** Adds a chat line; callers broadcast. */
  private say(member: Member | null, name: string, text: string): void {
    const clean = cleanText(text, MAX_CHAT_LENGTH);
    if (!clean) return;
    this.chat.push({ id: ++this.chatSeq, from: member?.id ?? null, name, text: clean, at: this.now() });
    if (this.chat.length > CHAT_LIMIT) this.chat.splice(0, this.chat.length - CHAT_LIMIT);
  }

  private scheduleBot(): void {
    if (this.botTimer || this.closed || this.options.autoBots === false || !this.currentBot()) return;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      if (this.botStep()) this.scheduleBot();
    }, this.options.botDelayMs ?? 1100);
  }

  private currentBot(): Member | null {
    const g = this.game;
    if (!g || g.status !== 'playing') return null;
    const member = this.member(g.players[g.current]?.id ?? '');
    return member?.bot ? member : null;
  }

  /** Plays one step for the current bot. Returns false if it is not a bot's turn. */
  private botStep(): boolean {
    const bot = this.currentBot();
    const g = this.game;
    if (!bot || !g) return false;
    const action = chooseBotAction(viewFor(g, bot.id), { random: this.options.random });
    try {
      this.game = applyAction(g, bot.id, action);
    } catch {
      this.game = applyAction(g, bot.id, { type: 'pass' });
    }
    this.broadcast();
    return true;
  }

  private broadcast(): void {
    if (this.closed) return;
    for (const entry of this.conns.values()) {
      if (entry.joined) entry.conn.send({ t: 'room', room: this.snapshotFor(entry.memberId) });
    }
  }

  private report(entry: Conn, problem: string | null): void {
    if (problem) this.fail(entry, problem);
  }

  private fail(entry: Conn, message: string, fatal = false): void {
    entry.conn.send({ t: 'error', message, fatal });
  }

  private reassignHost(): void {
    const host = this.hostId ? this.member(this.hostId) : null;
    if (host && !host.bot && host.connId !== null) return;
    const next = this.members.find((m) => !m.bot && m.connId !== null);
    if (next) this.hostId = next.id;
    else if (!host) this.hostId = null;
  }

  private member(id: string): Member | null {
    return this.members.find((m) => m.id === id) ?? null;
  }

  private newMemberId(): string {
    return `m${++this.memberSeq}`;
  }

  private uniqueName(name: string, selfId?: string): string {
    const taken = new Set(this.members.filter((m) => m.id !== selfId).map((m) => m.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 20)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }
}
