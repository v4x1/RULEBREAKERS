// @vitest-environment jsdom
/**
 * Smoke-test the *built* bundle the way GitHub Pages serves it.
 *
 * Runs the real dist/ JS (not the sources) in jsdom so this catches build-time
 * breakage that unit tests miss — the exact class of failure that produced the
 * white screen.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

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


describe('built bundle', () => {
  it('mounts the app and reaches the menu without a server', async () => {
    const code = fs.readFileSync(path.join(dist, 'assets', bundleFile()), 'utf8');
    document.body.innerHTML = '<div id="root"></div>';
    // jsdom gaps the app touches at startup.
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (q: string) => ({
        matches: false, media: q, onchange: null,
        addEventListener() {}, removeEventListener() {},
        addListener() {}, removeListener() {}, dispatchEvent: () => false,
      }),
    });
    window.HTMLElement.prototype.scrollIntoView = () => {};

    // Execute the bundle as a classic script (the build is an ES module; strip
    // the module-only syntax jsdom cannot load from a string).
    const runnable = code
      .replace(/^import[^;]+;/gm, '')
      .replace(/^export[^{]*\{[^}]*\};?$/gm, '')
      // A classic script has no `import.meta`; asset URLs are absolute in the
      // built bundle, so the base can be replaced with the page origin.
      .replace(/import\.meta\.url/g, `'${window.location.origin}/'`);
    // eslint-disable-next-line no-new-func
    new Function(runnable)();

    await new Promise((r) => setTimeout(r, 400));
    const root = document.getElementById('root')!;
    expect(root.childElementCount).toBeGreaterThan(0);
    expect(root.textContent).not.toBe('');
  }, 20000);
});
