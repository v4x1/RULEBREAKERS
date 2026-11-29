/**
 * Guards for the Cloudflare Pages setup mistakes that actually happened.
 *
 * Each case below produced a real failed deploy: a [build] section Pages
 * rejects, a missing output directory, and devDependencies skipped so the build
 * could not find vite.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

function runVerify(): { code: number; out: string } {
  try {
    const out = execFileSync('node', ['scripts/verify-deploy-config.mjs'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, out };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

describe('deploy configuration', () => {
  it('passes for the committed configuration', () => {
    const { code, out } = runVerify();
    expect(out).toContain('Deploy configuration OK');
    expect(code).toBe(0);
    // The build command can never come from a file; it must be in the dashboard.
    expect(out).toContain('dashboard');
  });

  it('installs devDependencies regardless of NODE_ENV', () => {
    // Without this the build dies with "vite: not found" whenever the build
    // environment exports NODE_ENV=production.
    const npmrc = fs.readFileSync(path.join(root, '.npmrc'), 'utf8');
    expect(npmrc).toMatch(/include\s*=\s*dev/);
  });

  it('keeps wrangler.toml free of [build], which Pages rejects', () => {
    const toml = fs
      .readFileSync(path.join(root, 'wrangler.toml'), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    expect(toml).not.toMatch(/^\s*\[build/m);
  });
});
