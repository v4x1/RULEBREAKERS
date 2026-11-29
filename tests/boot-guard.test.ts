// @vitest-environment jsdom
/**
 * The boot guard in index.html protects against the failure mode React cannot:
 * the app module never executing at all (the white-screen bug).
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');

/** Run the inline guard script the way the browser would. */
function runGuard() {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(scripts.length).toBeGreaterThan(0);
  // eslint-disable-next-line no-new-func
  new Function(scripts[scripts.length - 1])();
}

function fireBundleError(src: string) {
  // A real failed <script> load dispatches 'error' on the element itself and it
  // bubbles to window; jsdom cannot fake a target, so dispatch on the element.
  const target = document.createElement('script');
  target.src = src;
  document.body.appendChild(target);
  target.dispatchEvent(new Event('error', { bubbles: true }));
}

describe('index.html boot guard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="root"></div>';
  });
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('.boot-fallback').forEach((n) => n.remove());
  });

  it('is styled inline so it works with no stylesheet', () => {
    expect(html).toContain('.boot-fallback {');
    expect(html).toContain('id="root"');
  });

  it('explains itself when the bundle fails to load', () => {
    runGuard();
    fireBundleError('/RULEBREAKERS/assets/index-abc.js');
    const fallback = document.querySelector('.boot-fallback');
    expect(fallback).toBeTruthy();
    expect(fallback?.textContent).toContain('Could not load the game');
  });

  it('names raw-source serving when /src/main.tsx is fetched', () => {
    // The exact failure seen on rulebreakers.pages.dev: the host published the
    // repository root, so the browser asked for the uncompiled entry point.
    runGuard();
    fireBundleError('https://rulebreakers.pages.dev/src/main.tsx');
    const text = document.querySelector('.boot-fallback')?.textContent ?? '';
    expect(text).toContain('raw source');
    expect(text).toContain('Cloudflare Pages');
    expect(text).toContain('dist');
    // Advice must mention where the project actually deploys.
    expect(text).toContain('npm run build:pages');
  });

  it('does not blame the wrong host for an ordinary missing bundle', () => {
    runGuard();
    fireBundleError('/assets/index-abc.js');
    const text = document.querySelector('.boot-fallback')?.textContent ?? '';
    expect(text).toContain('bundle could not be fetched');
    expect(text).not.toContain('raw source');
  });

  it('explains itself when nothing mounts', () => {
    runGuard();
    vi.advanceTimersByTime(4100);
    const fallback = document.querySelector('.boot-fallback');
    expect(fallback).toBeTruthy();
    expect(fallback?.textContent).toContain('did not start');
  });

  it('stays out of the way once the app has mounted', () => {
    document.getElementById('root')!.appendChild(document.createElement('div'));
    runGuard();
    vi.advanceTimersByTime(4100);
    fireBundleError('/whatever.js');
    expect(document.querySelector('.boot-fallback')).toBeNull();
  });
});
