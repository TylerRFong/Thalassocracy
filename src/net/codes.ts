// Room codes, secrets and PeerJS ids. Uses crypto.getRandomValues, which (unlike
// crypto.randomUUID) also works on plain-http LAN addresses.

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;
export const PEER_ID_PREFIX = 'thalassocracy-';

function randomBytes(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function makeRoomCode(): string {
  return Array.from(randomBytes(CODE_LENGTH), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/** Upper-cases and strips anything that cannot be part of a code (e.g. spaces or dashes). */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((ch) => CODE_ALPHABET.includes(ch));
}

export function randomToken(): string {
  return Array.from(randomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function peerIdForCode(code: string): string {
  return PEER_ID_PREFIX + code.toLowerCase();
}
