// @vitest-environment jsdom
/**
 * Joining must say the right thing.
 *
 * "No tab answered" normally means the CODE IS WRONG, not that a host died.
 * Telling a player "the hosting tab was closed" for a mistyped code is both
 * alarming and untrue, and it was the reported symptom.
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
  new Promise<Record<string, unknown>>((r) => s.emit(event, payload, (v: Record<string, unknown>) => r(v)));
const wait = (ms = 150) => new Promise((r) => setTimeout(r, ms));

describe('join error reporting', () => {
  it('reports ROOM_NOT_FOUND for a code nobody hosts', async () => {
    const lone = makeTab('lone');
    const res = await ack(lone, 'room:join', { code: 'ZZZZZ', name: 'X', avatar: { kind: 'none' } });
    expect(res.ok).toBe(false);
    // Not LEADER_GONE: nothing was hosting, so the code is simply wrong.
    expect(res.error).toBe('ROOM_NOT_FOUND');
    lone.disconnect();
  }, 15000);

  it('joins normally when a live tab hosts the room', async () => {
    const host = makeTab('host');
    const guest = makeTab('guest');
    host.becomeLeader?.();
    const created = await ack(host, 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    const code = (created.room as { code: string }).code;
    await wait();
    const res = await ack(guest, 'room:join', { code, name: 'Guest', avatar: { kind: 'none' } });
    expect(res.ok).toBe(true);
    host.disconnect();
    guest.disconnect();
  }, 20000);

  it('recovers the room when the host tab has gone, rather than failing', async () => {
    const host = makeTab('host');
    const guest = makeTab('guest');
    host.becomeLeader?.();
    const created = await ack(host, 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    const code = (created.room as { code: string }).code;
    await wait();
    await ack(guest, 'room:join', { code, name: 'Guest', avatar: { kind: 'none' } });
    await wait(400); // mirror
    host.disconnect();
    await wait(150);
    // The surviving tab still holds the room, so a new joiner must succeed.
    const late = makeTab('late');
    const res = await ack(late, 'room:join', { code, name: 'Late', avatar: { kind: 'none' } });
    expect(res.ok).toBe(true);
    guest.disconnect();
    late.disconnect();
  }, 30000);
});
