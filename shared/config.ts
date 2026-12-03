/**
 * Table size.
 *
 * The game shipped with an 8-seat table, but eight hands around one pile is not
 * a card game, it is a queue: turns come back so rarely that nobody can follow
 * whose curse is whose, and the seat ring has to be squeezed so thin the names
 * overlap. Four is the most a real table of this game holds, and it is the cap
 * everywhere: room joins, bot adds, the lobby, and the seat layout.
 *
 * Kept in `shared/` so the server, the in-browser host and the UI all read the
 * same number instead of each hard-coding their own.
 */
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

/**
 * Room-code alphabet.
 *
 * No I, O, 0 or 1: a code read aloud over a call should not turn into a
 * different room. Shared by the server's RoomManager and the P2P transport so
 * a code generated in one place is valid in the other.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

export function normalizeRoomCode(value: unknown): string {
  return String(value ?? '')
    .toUpperCase()
    .trim();
}

export function isRoomCode(value: unknown): boolean {
  const code = normalizeRoomCode(value);
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}
