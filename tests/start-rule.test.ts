/**
 * Pressing Start too early must explain the rule, not shrug.
 * Walks the real host so the exact string the UI translates is pinned.
 */
import { describe, expect, it } from 'vitest';
import { LocalHost } from '../src/lib/localHost';

/** Same host, two seats: each client id is its own player. */
function ask(h: LocalHost, clientId: string, event: string, payload?: unknown) {
  return new Promise<Record<string, unknown>>((r) => h.emitAs(clientId, event, [payload, r]));
}

describe('start match rules', () => {
  it('refuses with a real reason when the players are not ready', async () => {
    const h = new LocalHost('seat-host');
    const created = await ask(h, 'seat-host', 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    const code = (created.room as { code: string }).code;
    // A real second human who has not pressed Ready.
    await ask(h, 'seat-guest', 'room:join', { code, name: 'Guest', avatar: { kind: 'none' } });

    const res = await ask(h, 'seat-host', 'lobby:start', { startingHand: 7, cursePool: 'classic' });
    expect(res.ok).toBe(false);
    expect(String(res.error)).toBe('Everyone must be ready');
    h.disconnect?.();
  }, 15000);

  it('names the player count when the host is alone', async () => {
    const h = new LocalHost('solo-host');
    await ask(h, 'solo-host', 'room:create', { name: 'Host', avatar: { kind: 'none' } });
    const res = await ask(h, 'solo-host', 'lobby:start', { startingHand: 7, cursePool: 'classic' });
    expect(res.ok).toBe(false);
    expect(String(res.error)).toBe('Need at least 2 players');
    h.disconnect?.();
  });
});
