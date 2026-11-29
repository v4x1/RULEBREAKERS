/**
 * Cloudflare reads wrangler.toml during a Pages build.
 *
 * The deploy failure was: "No build command specified. Skipping build step."
 * followed by "Output directory dist not found" — the build never ran, because
 * the command existed only as a TOML comment. These assertions keep the build
 * configuration real and wired to an actual npm script.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const toml = fs.readFileSync(path.join(root, 'wrangler.toml'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
};

/** Strip comments so assertions cannot be satisfied by a commented-out line. */
const effective = toml
  .split('\n')
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');

describe('wrangler.toml pages build', () => {
  it('declares a real [build] command, not a comment', () => {
    expect(effective).toMatch(/\[build\]/);
    const m = effective.match(/command\s*=\s*"([^"]+)"/);
    expect(m, 'no build command in wrangler.toml — Cloudflare will skip the build').toBeTruthy();
    expect(m![1]).toBe('npm run build:pages');
  });

  it('points the build command at a script that exists', () => {
    const script = 'build:pages';
    expect(pkg.scripts[script]).toBeTruthy();
    // The script must actually produce a build, and verify it.
    expect(pkg.scripts[script]).toContain('vite build');
    expect(pkg.scripts[script]).toContain('check-dist');
  });

  it('publishes dist and pins Node 22', () => {
    expect(effective).toMatch(/pages_build_output_dir\s*=\s*"dist"/);
    expect(effective).toMatch(/NODE_VERSION\s*=\s*"22"/);
  });

  it('bakes in local mode, since static hosting has no game server', () => {
    expect(effective).toMatch(/VITE_LOCAL_MODE\s*=\s*"1"/);
  });

  it('keeps .nvmrc in step with the pinned Node version', () => {
    const pinned = effective.match(/NODE_VERSION\s*=\s*"(\d+)"/)![1];
    const nvmrc = fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim();
    expect(nvmrc).toBe(pinned);
  });
});
