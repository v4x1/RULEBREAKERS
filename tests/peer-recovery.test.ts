// @vitest-environment jsdom
/**
 * A room must not die with the tab that created it.
 *
 * Reported: "LEADER_GONE" when joining a code that existed. Cause: every room
 * lived in the memory of the tab that made it, so closing or reloading that
 * tab destroyed the game. Peers now mirror the authority's tables and take
 * over when it disappears.
 */
import { describe, expect, it } from 'vitest';
import { PeerHost } from '../src/lib/peerHost';
import { LocalHost } from '../src/lib/localHost';

let seq = 0;
function makeTab(name: string) {
  const id = `${name}-${++seq}`;
  const local = new LocalHost(id);
  const peer = new PeerHost({
    tabId: id,
    leaderLike: {
      emit: (e: string, ...a: unknown[]) => local.emit(e, ...a),
      emitAs: (x: string, e: string, a: unknown[]) => local.emitAs(x, e, a),
      setRoute: (fn: ((c: string, e: string, p: unknown) => void) | null) => local.setRoute(fn),
      exportState: () => local.exportState(),
      importState: (s: unknown) => local.importState(s),
      on: (e: string, fn: unknown) => local.on(e, fn as never),
      off: (e: string, fn?: unknown) => local.off(e, fn as never),
    },
  });
  peer.connect();
  return peer;
}

const ack = (s: PeerHost, event: string, payload?: unknown) =>
  new Promise<Record<string, unknown>>((r) => s.emit(event, payload, (res: Record<string, unknown>) => r(res)));

const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

describe('room survives its creator leaving', () => {
  it('another tab takes over the room and keeps it playable', async () => {
    const host = makeTab('host');
    const guest = makeTab('guest');

    host.becomeLeader?.();
    const created = await ack(host, 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    const code = (created.room as { code: string }).code;
    await wait();
    const join = await ack(guest, 'room:join', { code, name: 'Guest', avatar: { kind: 'none' } });
    expect(join.ok).toBe(true);
    await wait(400); // mirror arrives while the host is still alive

    // The creator's tab goes away.
    host.disconnect();
    await wait(200);

    // The surviving tab recovers the game rather than reporting LEADER_GONE.
    const ready = await ack(guest, 'lobby:ready', true);
    expect(ready.ok).toBe(true);

    // And a third tab can now find that same room through the new authority.
    const late = makeTab('late');
    await wait(300);
    const lateJoin = await ack(late, 'room:join', { code, name: 'Late', avatar: { kind: 'none' } });
    expect(lateJoin.ok).toBe(true);
    // Three seats: host (gone, retained for reconnection), guest, late joiner.
    expect((lateJoin.room as { players: unknown[] }).players).toHaveLength(3);

    guest.disconnect();
    late.disconnect();
  }, 30000);
});
