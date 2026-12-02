// @vitest-environment jsdom
/**
 * The two failures that made cross-device play look broken.
 *
 * 1. A static build could not be pointed at a game server without a rebuild, so
 *    the site kept running in "This device" mode and refused a code that really
 *    existed on a friend's device — while telling the player to open a tab they
 *    were already looking at.
 * 2. A configured server that was down produced the same refusal, because a
 *    failed connection was reported as a missing room.
 *
 * Both are now distinguishable, and the messages name the real cause.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const realLocation = window.location;

function setHost(hostname: string) {
  Object.defineProperty(window, 'location', {
    writable: true,
    configurable: true,
    value: { ...realLocation, hostname, origin: `https://${hostname}`, href: `https://${hostname}/` },
  });
}

beforeEach(() => {
  delete (window as unknown as { __RB_SERVER_URL?: string }).__RB_SERVER_URL;
  vi.resetModules();
});

afterEach(() => {
  delete (window as unknown as { __RB_SERVER_URL?: string }).__RB_SERVER_URL;
  Object.defineProperty(window, 'location', { writable: true, configurable: true, value: realLocation });
});

describe('runtime server configuration', () => {
  it('loads config.js before the app, so no rebuild is needed to set a server', () => {
    const html = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../index.html'), 'utf8');
    const configAt = html.indexOf('config.js');
    const appAt = html.indexOf('/src/main.tsx');
    expect(configAt).toBeGreaterThan(-1);
    expect(configAt).toBeLessThan(appAt);
  });

  it('ships config.js in the build output directory', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    expect(fs.existsSync(path.resolve(__dirname, '../public/config.js'))).toBe(true);
  });

  it('uses server mode when a runtime URL is set, even on a static host', async () => {
    setHost('rulebreakers.pages.dev');
    (window as unknown as { __RB_SERVER_URL: string }).__RB_SERVER_URL = 'https://game.example.com/';
    const mod = await import('../src/lib/socket');
    expect(mod.getMode()).toBe('server');
    // Trailing slashes would build `https://game.example.com//socket.io`.
    expect(mod.serverUrl()).toBe('https://game.example.com');
  });

  it('falls back to P2P mode when the runtime URL is blank', async () => {
    setHost('rulebreakers.pages.dev');
    (window as unknown as { __RB_SERVER_URL: string }).__RB_SERVER_URL = '   ';
    const mod = await import('../src/lib/socket');
    expect(mod.getMode()).toBe('p2p');
    expect(mod.serverUrl()).toBeUndefined();
  });

  it('names the site it cannot reach other devices from', async () => {
    setHost('rulebreakers.pages.dev');
    const mod = await import('../src/lib/socket');
    expect(mod.currentHost()).toBe('rulebreakers.pages.dev');
  });
});

describe('an unreachable server is not a wrong code', () => {
  it('reports SERVER_OFFLINE without the eight-second stall', async () => {
    setHost('rulebreakers.example.com');
    // Reserved for documentation; nothing listens, so the socket never connects.
    (window as unknown as { __RB_SERVER_URL: string }).__RB_SERVER_URL = 'http://127.0.0.1:9';
    const mod = await import('../src/lib/socket');
    const started = Date.now();
    const res = await mod.emitAck('room:join', { code: 'ABCDE', name: 'X', avatar: { kind: 'none' } });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('SERVER_OFFLINE');
    // Bounded: it must not hang, and it must not wait the full ack budget.
    expect(Date.now() - started).toBeLessThan(7000);
  }, 15000);

  it('says it is a server problem, and does not blame the code', async () => {
    const { translateError } = await import('../src/lib/store');
    const text = translateError('SERVER_OFFLINE');
    expect(text).toMatch(/game server/i);
    expect(text).toMatch(/not a wrong room code/i);
    expect(text).not.toMatch(/double-check/i);
  });

  it('tells a player with a friend\u2019s code the truth: unreachable, not misspelled', async () => {
    const { translateError } = await import('../src/lib/store');
    const text = translateError('SOLO_TAB');
    expect(text).toMatch(/same browser/i);
    expect(text).toMatch(/different device/i);
    // The old text told them to "open the lobby tab here", which they had.
    expect(text).not.toMatch(/open the lobby tab/i);
    // And it points at the one thing that actually fixes it.
    expect(text).toMatch(/game server/i);
  });
});
