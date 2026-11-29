/**
 * Cloudflare Pages configuration must be *valid*, not merely present.
 *
 * A [build] section here makes Wrangler reject the whole file:
 *
 *     Configuration file for Pages projects does not support "build"
 *
 * which fails the deploy before anything is built. The build command belongs
 * in the Pages dashboard; this file only names the project and the output.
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

describe('wrangler.toml for Cloudflare Pages', () => {
  it('does not declare a [build] section (Pages rejects the file if it does)', () => {
    expect(effective).not.toMatch(/^\s*\[build/m);
    expect(effective).not.toMatch(/^\s*command\s*=/m);
  });

  it('publishes dist', () => {
    expect(effective).toMatch(/pages_build_output_dir\s*=\s*"dist"/);
  });

  it('bakes in local mode, since static hosting has no game server', () => {
    // Cloudflare cannot be told to set build env vars from this file, so the
    // script itself must carry the flag.
    expect(pkg.scripts['build:pages']).toContain('VITE_LOCAL_MODE=1');
    expect(pkg.scripts['build:cloudflare']).toContain('VITE_LOCAL_MODE=1');
  });

  it('points the build script at a real build plus the output check', () => {
    expect(pkg.scripts['build:pages']).toContain('vite build');
    expect(pkg.scripts['build:pages']).toContain('check-dist');
  });
});
