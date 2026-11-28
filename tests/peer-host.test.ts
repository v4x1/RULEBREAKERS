// @vitest-environment jsdom
/**
 * Two tabs, one game.
 *
 * jsdom gives us real BroadcastChannel, so these two PeerHost instances talk to
 * each other exactly as two browser windows would. This reproduces the reported
 * bug: a room created in tab A must be joinable from tab B.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { PeerHost } from '../src/lib/peerHost';
import { LocalHost } from '../src/lib/localHost';

let tabCounter = 0;

function makeTab(tabId: string) {
  // Unique per test: BroadcastChannels from a previous test must not linger.
  const id = `${tabId}-${++tabCounter}`;
  const local = new LocalHost(id);
  const peer = new PeerHost({
    tabId: id,
    leaderLike: {
      emit: (e: string, ...a: unknown[]) => local.emit(e, ...a),
      emitAs: (i: string, e: string, a: unknown[]) => local.emitAs(i, e, a),
      setRoute: (fn: ((c: string, e: string, p: unknown) => void) | null) => local.setRoute(fn),
      on: (e: string, fn: unknown) => local.on(e, fn as never),
      off: (e: string, fn?: unknown) => local.off(e, fn as never),
    },
  });
  peer.connect();
  return peer;
}

function ack(s: PeerHost, event: string, payload?: unknown) {
  return new Promise<Record<string, unknown>>((resolve) => {
    s.emit(event, payload, (r: Record<string, unknown>) => resolve(r));
  });
}

const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

describe('cross-tab play', () => {
  let a: PeerHost;
  let b: PeerHost;

  beforeEach(() => {
    a = makeTab('tab-a');
    b = makeTab('tab-b');
  });

  afterEach(() => {
    a.disconnect();
    b.disconnect();
  });

  it('finds a room created in another tab (the reported bug)', async () => {
    a.becomeLeader?.();
    const created = await ack(a, 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    expect(created.ok).toBe(true);
    const code = (created.room as { code: string }).code;

    await wait();
    const joined = await ack(b, 'room:join', {
      code,
      name: 'Guest',
      avatar: { kind: 'none' },
    });

    expect(joined.ok).toBe(true);
    expect((joined.room as { players: unknown[] }).players).toHaveLength(2);
  });

  it('gives each tab its own hand and shares the table state', async () => {
    a.becomeLeader?.();
    const created = await ack(a, 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    const code = (created.room as { code: string }).code;
    await wait();
    await ack(b, 'room:join', { code, name: 'Guest', avatar: { kind: 'none' } });

    let stateA: any = null;
    let stateB: any = null;
    a.on('game:state', ((p: any) => (stateA = p.state)) as never);
    b.on('game:state', ((p: any) => (stateB = p.state)) as never);

    // The guest readies up from their own tab, then the host starts.
    expect((await ack(b, 'lobby:ready', true)).ok).toBe(true);
    await wait(200);
    const started = await ack(a, 'lobby:start', { startingHand: 7 });
    expect(started.ok).toBe(true);
    await wait(300);

    expect(stateA).toBeTruthy();
    expect(stateB).toBeTruthy();

    // Same match...
    expect(stateA.code).toBe(code);
    expect(stateB.code).toBe(code);
    expect(stateA.players).toHaveLength(2);

    // ...but private hands, dealt to two different players.
    expect(stateA.youId).not.toBe(stateB.youId);
    expect(stateA.youHand).toHaveLength(7);
    expect(stateB.youHand).toHaveLength(7);
    const uidsA = stateA.youHand.map((c: any) => c.uid);
    const uidsB = stateB.youHand.map((c: any) => c.uid);
    expect(uidsA.some((u: string) => uidsB.includes(u))).toBe(false);
  }, 15000);

  it('still works with a single tab and no cross-tab channel', async () => {
    // The fallback path when BroadcastChannel is unavailable: LocalHost alone.
    const solo = new LocalHost('solo');
    solo.connect();
    const created = await new Promise<Record<string, unknown>>((r) =>
      solo.emit('room:create', { name: 'Solo', avatar: { kind: 'none' } }, r),
    );
    expect(created.ok).toBe(true);
    expect((created.room as { code: string }).code).toMatch(/^[A-Z0-9]{5}$/);
    solo.disconnect();
  });

  it('still rejects an unknown code', async () => {
    a.becomeLeader?.();
    await ack(a, 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    await wait();
    const res = await ack(b, 'room:join', { code: 'ZZZZZ', name: 'Guest', avatar: { kind: 'none' } });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('ROOM_NOT_FOUND');
  });
});
