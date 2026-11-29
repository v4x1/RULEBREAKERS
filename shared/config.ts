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
