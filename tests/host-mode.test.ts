// @vitest-environment jsdom
/**
 * Static hosts must resolve to local (in-browser) mode on their own.
 *
 * A Cloudflare Pages build that does not receive VITE_LOCAL_MODE would
 * otherwise try to reach a Socket.IO server that does not exist and fail with
 * a timeout, instead of playing.
 */
import { describe, expect, it, afterEach, vi } from 'vitest';

const realLocation = window.location;

function setHost(hostname: string) {
  Object.defineProperty(window, 'location', {
    writable: true,
    configurable: true,
    value: { ...realLocation, hostname, origin: `https://${hostname}` },
  });
}

afterEach(() => {
  Object.defineProperty(window, 'location', {
    writable: true,
    configurable: true,
    value: realLocation,
  });
});

async function modeFor(hostname: string) {
  setHost(hostname);
  // Fresh module instance: the mode decision is cached per module.
  vi.resetModules();
  const mod = await import('../src/lib/socket');
  return mod.getMode();
}

describe('transport choice by host', () => {
  it('uses local mode on Cloudflare Pages', async () => {
    expect(await modeFor('rulebreakers.pages.dev')).toBe('local');
  });

  it('uses local mode on GitHub Pages', async () => {
    expect(await modeFor('v4x1.github.io')).toBe('local');
  });

  it('uses server mode on a real server host', async () => {
    expect(await modeFor('rulebreakers.example.com')).toBe('server');
  });
});
