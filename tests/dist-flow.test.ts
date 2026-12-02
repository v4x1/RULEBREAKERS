// @vitest-environment jsdom
/**
 * Drives the BUILT bundle through the static-hosting flow: identity → create
 * room → add bots → start → game screen. This is what a visitor on Pages does.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = path.resolve(__dirname, '..', 'dist');

// Build explicitly so this test can never inspect a stale or missing bundle.
beforeAll(() => {
  execFileSync('npx', ['vite', 'build'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'pipe',
    env: { ...process.env, VITE_LOCAL_MODE: '1', BASE_PATH: '/RULEBREAKERS/' },
  });
}, 180_000);
function bundleFile(): string {
  const assets = path.join(dist, 'assets');
  const found = fs.existsSync(assets)
    ? fs.readdirSync(assets).find((f) => f.startsWith('index-') && f.endsWith('.js'))
    : undefined;
  if (!found) throw new Error('no built bundle — run `npm run build` first');
  return found;
}

describe('built bundle on a static host', () => {
  it('creates a room with bots and starts a real match', async () => {
    const code = fs.readFileSync(path.join(dist, 'assets', bundleFile()), 'utf8');
    document.body.innerHTML = '<div id="root"></div>';
    // A visitor on Pages now defaults to P2P, which needs real network access
    // to the signalling service — unavailable in jsdom. Forcing the documented
    // same-device override keeps this test deterministic; the P2P protocol
    // itself is covered end-to-end in tests/p2p-transport.test.ts.
    window.localStorage.setItem('rulebreakers.transport.v1', 'local');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (q: string) => ({
        matches: false, media: q, onchange: null,
        addEventListener() {}, removeEventListener() {},
        addListener() {}, removeListener() {}, dispatchEvent: () => false,
      }),
    });
    window.HTMLElement.prototype.scrollIntoView = () => {};
    await import(pathToFileURL(path.join(dist, 'assets', bundleFile())).href);

    const root = document.getElementById('root')!;
    const waitFor = async (fn: () => boolean, ms = 5000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (fn()) return true;
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    };
    const clickText = (re: RegExp) => {
      const el = [...root.querySelectorAll('button, a, [role="button"]')].find(
        (b) => re.test(b.textContent ?? '') || re.test(b.getAttribute('aria-label') ?? ''),
      );
      if (!el) throw new Error(`no button matching ${re} — have: ${[...root.querySelectorAll('button')].map((b) => b.textContent).join(' | ')}`);
      (el as HTMLElement).click();
    };

    // Menu → Play
    expect(await waitFor(() => root.textContent!.length > 0)).toBe(true);
    clickText(/Play/i);
    // Play opens a create/join choice first.
    expect(await waitFor(() => /Create Room/i.test(root.textContent ?? ''))).toBe(true);
    clickText(/Create Room/i);
    expect(await waitFor(() => root.querySelector('input') !== null)).toBe(true);

    // Name + create. React tracks the previous value, so set it through the
    // native setter or the synthetic onChange never fires.
    const nick = root.querySelector('input.input') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value',
    )!.set!;
    setValue.call(nick, 'Vax');
    nick.dispatchEvent(new Event('input', { bubbles: true }));
    clickText(/Create Room/i);

    expect(await waitFor(() => /Waiting lobby|room code/i.test(root.textContent ?? ''))).toBe(true);

    // Add two bots and start
    clickText(/Add bot/i);
    await waitFor(() => root.querySelectorAll('.lobby-player').length >= 2, 3000);
    clickText(/Add bot/i);
    await waitFor(() => root.querySelectorAll('.lobby-player').length >= 3, 3000);
    clickText(/Start match/i);

    expect(await waitFor(() => root.querySelector('.game-screen') !== null, 12000)).toBe(true);
    expect(root.querySelector('.area-A')).toBeTruthy();
    expect(root.querySelector('.area-B')).toBeTruthy();

    // The deal runs first, and it deals the hands for real: they start empty,
    // and the cards arrive one at a time. So the assertion is that the hand
    // *fills*, not that it is already full on the first frame.
    expect(await waitFor(() => root.querySelector('.deal-layer') !== null, 4000)).toBe(true);
    expect(
      await waitFor(() => root.querySelectorAll('.hand-card').length > 0, 15000),
    ).toBe(true);
    // ...and the deal clears itself once the last card has landed.
    expect(await waitFor(() => root.querySelector('.deal-layer') === null, 20000)).toBe(true);
  }, 40000);
});
