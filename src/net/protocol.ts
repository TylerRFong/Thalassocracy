// Wire protocol shared by every transport (in-memory, WebSocket and WebRTC).
// Messages are JSON. The side running the Room (server or P2P host) is
// authoritative: clients only send requests and receive filtered snapshots.

import { parseAction } from '../engine/game.ts';
import type { Action, GameView } from '../engine/types.ts';

export const PROTOCOL_VERSION = 1;

export type RoomMode = 'local' | 'server' | 'p2p';

export interface MemberInfo {
  id: string;
  name: string;
  bot: boolean;
  connected: boolean;
  host: boolean;
}

export interface ChatMessage {
  id: number;
  /** Member id, or null for system notices. */
  from: string | null;
  name: string;
  text: string;
  at: number;
}

export interface RoomSnapshot {
  code: string;
  mode: RoomMode;
  hostId: string | null;
  members: MemberInfo[];
  minPlayers: number;
  maxPlayers: number;
  spectators: number;
  /** The recipient's member id (null for spectators). */
  you: string | null;
  game: GameView | null;
  chat: ChatMessage[];
}

export type ClientMessage =
  /** First message on every connection. `code` selects a room on the server (absent = create one). */
  | { t: 'join'; name: string; token?: string; code?: string; v?: number }
  | { t: 'leave' }
  | { t: 'addBot' }
  | { t: 'kick'; playerId: string }
  | { t: 'start' }
  | { t: 'action'; action: Action }
  | { t: 'rematch' }
  | { t: 'toLobby' }
  | { t: 'botTakeover'; playerId: string }
  | { t: 'chat'; text: string }
  | { t: 'ping' };

export type ServerMessage =
  | { t: 'welcome'; code: string; mode: RoomMode; you: string | null; token: string | null }
  | { t: 'room'; room: RoomSnapshot }
  | { t: 'error'; message: string; fatal?: boolean }
  | { t: 'kicked'; reason: string }
  | { t: 'pong' };

export const MAX_NAME_LENGTH = 24;
export const MAX_CHAT_LENGTH = 280;

// C0/C1 control characters, zero-width and bidi-override characters, and line/paragraph separators.
const CONTROL_CHARS = new RegExp(
  '[' +
    [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2066, 0x2069]]
      .map(([a, b]) => `\\u${a!.toString(16).padStart(4, '0')}-\\u${b!.toString(16).padStart(4, '0')}`)
      .join('') +
    ']',
  'g',
);

export function cleanText(raw: string, max: number): string {
  return raw.replace(/\s+/g, ' ').replace(CONTROL_CHARS, '').replace(/ {2,}/g, ' ').trim().slice(0, max);
}

export function cleanName(raw: string): string {
  return cleanText(raw, MAX_NAME_LENGTH) || 'Captain';
}

const shortString = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length <= max;

/** Network input is untrusted: returns null unless the message is well formed. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case 'join': {
      if (!shortString(m.name, 200)) return null;
      if (m.token !== undefined && !shortString(m.token)) return null;
      if (m.code !== undefined && !shortString(m.code, 16)) return null;
      return {
        t: 'join',
        name: m.name,
        token: m.token as string | undefined,
        code: m.code as string | undefined,
        v: typeof m.v === 'number' ? m.v : undefined,
      };
    }
    case 'leave':
    case 'addBot':
    case 'start':
    case 'rematch':
    case 'toLobby':
    case 'ping':
      return { t: m.t };
    case 'kick':
    case 'botTakeover':
      return shortString(m.playerId) ? { t: m.t, playerId: m.playerId } : null;
    case 'action': {
      const action = parseAction(m.action);
      return action ? { t: 'action', action } : null;
    }
    case 'chat':
      return shortString(m.text, 2000) ? { t: 'chat', text: m.text } : null;
    default:
      return null;
  }
}
