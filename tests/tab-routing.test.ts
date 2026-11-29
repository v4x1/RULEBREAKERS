// @vitest-environment jsdom
/**
 * Which tab answers a join.
 *
 * Reported: "No room with that code. Double-check the letters!" while the room
 * was on screen in another tab. The transport had a single global "leader" per
 * browser, so any tab that had made a room answered every join from its own
 * table — and creating a second room silently froze the first one.
 *
 * These tests build tabs through `createPeerHost`, the same factory production
 * uses. They used to hand-build the transport, which is why a missing hook went
 * unnoticed while every test passed.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createPeerHost, type PeerHost } from '../src/lib/peerHost';

let seq = 0;
const open: PeerHost[] = [];
const tab = () => {
  const s = createPeerHost(`routing-${++seq}`).connect();
  open.push(s);
  return s;
};

// Tabs share one BroadcastChannel: a test that leaves a tab serving a room will
// happily answer the next test's queries. Close them all between cases.
afterEach(() => {
  for (const s of open.splice(0)) s.disconnect();
});
const ack = (s: PeerHost, event: string, payload?: unknown) =>
  new Promise<Record<string, unknown>>((r) => s.emit(event, payload, (v: Record<string, unknown>) => r(v)));
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const none = { kind: 'none' } as const;

async function hostRoom(name: string) {
  const s = tab();
  s.becomeLeader();
  const res = await ack(s, 'room:create', { name, avatar: none });
  const code = (res.room as { code: string }).code;
  return { s, code };
}

describe('cross-tab routing', () => {
  it('joins a room hosted by another tab', async () => {
    const host = await hostRoom('Host');
    await wait();
    const guest = tab();
    const res = await ack(guest, 'room:join', { code: host.code, name: 'Guest', avatar: none });
    expect(res.ok).toBe(true);
    expect((res.room as { code: string }).code).toBe(host.code);
  }, 20000);

  it('joins despite this tab having hosted a different room before', async () => {
    // The reported case: this tab made its own room earlier, so it still had
    // host state, and answered the join itself from an empty table.
    const host = await hostRoom('Host');
    await wait();
    const second = tab();
    second.becomeLeader();
    const old = await ack(second, 'room:create', { name: 'Old', avatar: none });
    await ack(second, 'game:leave');
    await wait();

    const res = await ack(second, 'room:join', { code: host.code, name: 'Guest', avatar: none });
    expect(res.ok).toBe(true);
  }, 20000);

  it('keeps two rooms playable at once in different tabs', async () => {
    const a = await hostRoom('A');
    const b = await hostRoom('B');
    await wait();
    const ga = tab();
    const gb = tab();
    const ja = await ack(ga, 'room:join', { code: a.code, name: 'GA', avatar: none });
    const jb = await ack(gb, 'room:join', { code: b.code, name: 'GB', avatar: none });
    expect(ja.ok).toBe(true);
    expect(jb.ok).toBe(true);
  }, 25000);

  it('lets a surviving tab take over when the hosting tab dies', async () => {
    const host = await hostRoom('Host');
    const guest = tab();
    await ack(guest, 'room:join', { code: host.code, name: 'Guest', avatar: none });
    await wait(600); // the mirror is published on a debounce
    host.s.disconnect();
    await wait();

    const late = tab();
    const res = await ack(late, 'room:join', { code: host.code, name: 'Late', avatar: none });
    expect(res.ok).toBe(true);
    const players = (res.room as { players: { name: string }[] }).players;
    expect(players.map((p) => p.name)).toContain('Guest');
  }, 25000);

  it('still reports a code that nobody hosts', async () => {
    const solo = tab();
    const res = await ack(solo, 'room:join', { code: 'ZZZZZ', name: 'X', avatar: none });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('ROOM_NOT_FOUND');
  }, 20000);
});
