// @vitest-environment jsdom
/**
 * A table must never stop to wait for nobody.
 *
 * CI caught this as a flaky count in `local-host.test.ts` — "expected 2 to be
 * greater than 2" — and it reads like a slow runner. It is not timing. The host
 * re-armed the bot timer only when a bot *played a turn*, but one bot action can
 * hand the table straight to another bot: a bot playing a Draw Two makes the
 * next bot answer a pending, and answering it passes the turn on. That second
 * answer happened with nothing scheduled afterwards, so the match froze on a
 * bot's turn with no prompt and nothing to click until a human moved.
 *
 * It also froze permanently after a bot threw, and while a bot was sitting on a
 * pending that the engine would not resolve — both now retry.
 *
 * The rule this file pins: after any beat, if the table is waiting on a bot,
 * something is scheduled. If it is waiting on a human, nothing is.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameHost, type Transport } from '../server/host';
import type { ClientGameState } from '../shared/types';

afterEach(() => vi.useRealTimers());

/** A host wired to a transport that records every state it pushes. */
function makeHost() {
  const pushes: ClientGameState[] = [];
  const transport: Transport = {
    id: 'client-1',
    emitTo: (_clientId, event, payload) => {
      if (event === 'game:state') pushes.push((payload as { state: ClientGameState }).state);
    },
    emitToRoom: () => {},
    now: () => Date.now(),
  };
  const host = new GameHost(transport);
  const created = host.roomCreate('client-1', { name: 'Human', avatar: { kind: 'none' } });
  const code = (created.room as { code: string }).code;
  host.lobbyAddBot('client-1');
  host.lobbyAddBot('client-1');
  return { host, code, pushes };
}

const latest = (pushes: ClientGameState[]) => pushes[pushes.length - 1];

/** Who the table is currently waiting on: a pending's owner, or the turn holder. */
function waitingOn(state: ClientGameState) {
  const id = state.pending?.playerId ?? state.turnPlayerId;
  return state.players.find((p) => p.id === id);
}

describe('the bot chain never stalls', () => {
  it('hands the table to the human and stops there, not mid-bot', () => {
    vi.useFakeTimers();
    const { host, pushes } = makeHost();
    expect(host.lobbyStart('client-1', { startingHand: 7, cursePool: 'classic' }).ok).toBe(true);

    // The human opens (the deck's first turn is theirs), then never acts again:
    // from here every move until the human's next turn belongs to a bot.
    host.gameAction('client-1', { type: 'draw' });
    host.gameAction('client-1', { type: 'pass' });

    // Twenty seconds of table time with nobody touching anything.
    for (let i = 0; i < 20; i++) vi.advanceTimersByTime(1000);

    const end = latest(pushes);
    const who = waitingOn(end);
    // The table came to rest on the human, which is the only correct stop.
    // (A stall lands on a bot instead — and then this is the failure message
    // that tells you which bot the match froze on.)
    expect({ name: who?.name, isBot: who?.isBot }).toEqual({ name: 'Human', isBot: false });
    // The bots genuinely moved the match on: at least one of them got to act
    // after the human's pass. How far they got depends on the deal, so this is
    // not pinned to a version — the frozen state IS version 3.
    expect(end.version).toBeGreaterThan(4);
  });

  it('re-arms itself after every bot beat, whatever the bot did', () => {
    // The bug was a return path that skipped scheduleBot. Source-level check,
    // because the branch it lived on depends on cards the random deal supplies.
    const src = require('node:fs').readFileSync(
      require('node:path').resolve(__dirname, '../server/host.ts'),
      'utf8',
    ) as string;
    const body = src.slice(src.indexOf('private stepBots'), src.indexOf('// ------------------------------------------------------------- lifecycle'));

    // every call to botTurn must be followed by a re-arm before the path ends
    const botTurnCalls = [...body.matchAll(/engine\.botTurn\(/g)].length;
    const reArms = [...body.matchAll(/return this\.scheduleBot\(/g)].length;
    expect(botTurnCalls).toBe(2);
    expect(reArms).toBe(2);

    // the "waiting on a human" path returns without scheduling
    expect(body).toMatch(/if \(!isBot\) \{[\s\S]{0,200}?return;/);
    // and a thrown bot is retried instead of freezing the table
    expect(body).toMatch(/catch[\s\S]{0,400}?this\.scheduleBot\(room,/);
  });

  it('does not tick while it is the human\'s move', () => {
    vi.useFakeTimers();
    const { host, pushes } = makeHost();
    host.lobbyStart('client-1', { startingHand: 7, cursePool: 'classic' }).ok;

    // Fresh match, human to move. Nothing should be pushed by a timer.
    const before = pushes.length;
    for (let i = 0; i < 6; i++) vi.advanceTimersByTime(1000);
    expect(pushes.length).toBe(before);
  });
});
