// @vitest-environment jsdom
/**
 * "No room with that code" must only be said when it can be true.
 *
 * A room code resolves between tabs of the same origin in the same browser.
 * With no other tab open there is nothing to find, so the honest message tells
 * the player to open the lobby tab or create a room — not to re-check letters.
 * This drives the real app path (socket.ts + emitAck), not the transport alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const realLocation = window.location;

beforeEach(() => {
  Object.defineProperty(window, 'location', {
    writable: true,
    configurable: true,
    value: { ...realLocation, hostname: 'rulebreakers.pages.dev', origin: 'https://rulebreakers.pages.dev' },
  });
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  Object.defineProperty(window, 'location', { writable: true, configurable: true, value: realLocation });
});

const none = { kind: 'none' } as const;

describe('join diagnosis on the real app path', () => {
  it('says the tab is alone when no other tab can hold the room', async () => {
    const app = await import('../src/lib/socket');
    (app.getSocket() as { connect(): void }).connect();
    await new Promise((r) => setTimeout(r, 100));

    const res = await app.emitAck('room:join', { code: 'LE9AY', name: 'X', avatar: none });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('SOLO_TAB');
  }, 20000);

  it('still blames the code when another tab is present but lacks it', async () => {
    const app = await import('../src/lib/socket');
    (app.getSocket() as { connect(): void }).connect();
    // A second tab of the same origin, connected, holding no such room.
    vi.resetModules();
    const other = await import('../src/lib/socket');
    (other.getSocket() as { connect(): void }).connect();
    await new Promise((r) => setTimeout(r, 200));

    const res = await app.emitAck('room:join', { code: 'LE9AY', name: 'X', avatar: none });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('ROOM_NOT_FOUND');
  }, 20000);
});
