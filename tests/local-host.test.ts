// @vitest-environment jsdom
/**
 * The static-hosting host must play a real match: same engine, same rules,
 * no server. This replays what the UI does through the socket-shaped API.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { LocalHost } from '../src/lib/localHost';
import type { ClientGameState } from '../shared/types';

function once(s: LocalHost, event: string): Promise<unknown> {
  return new Promise((resolve) => s.on(event, resolve as never));
}

function ack(s: LocalHost, event: string, payload?: unknown): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    s.emit(event, payload, (r: Record<string, unknown>) => resolve(r));
  });
}

describe('in-browser game host', () => {
  let host: LocalHost;

  beforeEach(() => {
    host = new LocalHost().connect();
  });

  it('creates a room and reports a five-character code', async () => {
    const res = await ack(host, 'room:create', { name: 'Vax', avatar: { kind: 'none' } });
    expect(res.ok).toBe(true);
    const room = res.room as { code: string; players: unknown[] };
    expect(room.code).toMatch(/^[A-Z0-9]{5}$/);
    expect(room.players).toHaveLength(1);
  });

  it('deals a real hand and advances the match through bot turns', async () => {
    await ack(host, 'room:create', { name: 'Vax', avatar: { kind: 'none' } });
    await ack(host, 'lobby:addBot');
    await ack(host, 'lobby:addBot');

    const states: ClientGameState[] = [];
    host.on('game:state', ((p: { state: ClientGameState }) => states.push(p.state)) as never);

    const start = await ack(host, 'lobby:start', { startingHand: 7, cursePool: 'classic' });
    expect(start.ok).toBe(true);

    // Bots move on ~1.1s timers, so give the match a few seconds of real time
    // and act whenever it is actually our turn.
    const deadline = Date.now() + 4_500;
    let lastWaiting: string | null = null;
    let waitingSince = Date.now();
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 60));
      const s = states[states.length - 1];
      if (!s) continue;
      if (s.phase === 'ended') break;
      // The table must never be sitting on a bot with nothing scheduled: if it
      // is a bot's turn (or a bot's pending) after a beat, the match is frozen.
      // Checking this every tick is the invariant; the state count below is not.
      // A bot's beat is ~0.9–1.6s, so it may genuinely be mid-think when the
      // tick lands: only a bot that is still holding the table well after its
      // beat is a freeze.
      const waitingId = s.pending?.playerId ?? s.turnPlayerId;
      const waiting = s.players.find((p) => p.id === waitingId);
      const stuckOn = waiting?.isBot ? waitingId : null;
      if (stuckOn !== lastWaiting) {
        lastWaiting = stuckOn;
        waitingSince = Date.now();
      } else if (stuckOn && Date.now() - waitingSince > 3_500) {
        throw new Error(`table frozen on bot ${waiting?.name} for over 3.5s`);
      }

      if (s.isYourTurn && !s.pending) {
        const card = s.youHand.find(
          (c) =>
            s.canPlay[c.uid] === true &&
            !c.defId.startsWith('rule_') &&
            !c.defId.startsWith('chaos_'),
        );
        if (card) {
          await ack(host, 'game:action', {
            type: 'play',
            cardUid: card.uid,
            color: 'red',
            targetId: s.players.find((p) => p.id !== s.youId)?.id,
          });
        } else if (!s.turnState?.drew) {
          await ack(host, 'game:action', { type: 'draw' });
        } else {
          await ack(host, 'game:action', { type: 'pass' });
        }
      }
      if (states.length > 40) break;
    }

    const first = states[0];
    const last = states[states.length - 1];

    // A real deal happened.
    expect(first.youHand).toHaveLength(7);
    expect(first.players).toHaveLength(3);
    expect(first.deckCount).toBeGreaterThan(60);

    // The match actually progressed: state kept flowing and cards were played.
    // Asserted on version growth, not on a count of broadcasts — the deal is
    // random, so how many transitions fit in 4.5s is luck, and a count-based
    // assertion here is what made this test flaky on CI instead of failing the
    // one time the table really did freeze (see tests/bot-chain.test.ts).
    expect(states.length).toBeGreaterThan(1);
    expect(last.version).toBeGreaterThan(first.version);
    expect(last.log.length).toBeGreaterThan(first.log.length);
  }, 20000);

  it('queues lobby broadcasts before the ack resolves', async () => {
    const seen: string[] = [];
    host.on('lobby:state', ((l: { phase: string }) => seen.push(l.phase)) as never);
    await ack(host, 'room:create', { name: 'Vax', avatar: { kind: 'none' } });
    expect(seen.length).toBeGreaterThan(0);
  });

  it('rejects playing a rule card onto the main pile', async () => {
    await ack(host, 'room:create', { name: 'Vax', avatar: { kind: 'none' } });
    await ack(host, 'lobby:addBot');
    let state: ClientGameState | undefined;
    host.on('game:state', ((p: { state: ClientGameState }) => (state = p.state)) as never);
    await ack(host, 'lobby:start', {});
    await new Promise((r) => setTimeout(r, 60));
    const rule = state?.youHand.find((c) => c.defId.startsWith('rule_'));
    if (rule) {
      const res = await ack(host, 'game:action', { type: 'play', cardUid: rule.uid });
      expect(res.ok).toBe(false);
    }
  }, 20000);
});
