/**
 * The one-click deploy must stay one-click.
 *
 * A blueprint that builds the wrong thing, forgets devDependencies or points
 * the health check at a page that needs the app to boot is how a deploy fails
 * ten minutes after someone trusted it.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const yaml = fs.readFileSync(path.join(root, 'render.yaml'), 'utf8');
const line = (key: string) => yaml.match(new RegExp(`^\\s*${key}:\\s*(.+)$`, 'm'))?.[1]?.trim() ?? '';

describe('render.yaml', () => {
  it('builds the client and type-checks the server', () => {
    expect(line('buildCommand')).toBe('npm ci && npm run build');
  });

  it('starts the production server, which also serves the built client', () => {
    expect(line('startCommand')).toBe('npm start');
  });

  it('health-checks an endpoint that exists without a browser', () => {
    expect(line('healthCheckPath')).toBe('/api/health');
    expect(fs.readFileSync(path.join(root, 'server/app.ts'), 'utf8')).toMatch(/app\.get\('\/api\/health'/);
  });

  it('pins the Node version the engines field requires', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(pkg.engines.node).toMatch(/>=\s*22/);
    expect(yaml).toMatch(/key:\s*NODE_VERSION\s*\n\s*value:\s*["']22["']/);
  });
});

describe('the health endpoint on a real server', () => {
  it('answers 200 with mode "server", which is what proves cross-device play is live', async () => {
    const fsx = fs;
    const dist = path.join(root, 'dist', 'index.html');
    if (!fsx.existsSync(dist)) return; // build:pages/`npm run build` not run here
    const port = 3987;
    const child = spawn('npx', ['tsx', 'server/prod.ts'], {
      cwd: root,
      env: { ...process.env, PORT: String(port) },
      stdio: 'ignore',
    });
    try {
      let body = '';
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 250));
        try {
          const res = await fetch(`http://127.0.0.1:${port}/api/health`);
          if (res.ok) {
            body = await res.text();
            break;
          }
        } catch {
          /* not up yet */
        }
      }
      expect(body).toContain('"mode":"server"');
    } finally {
      child.kill('SIGKILL');
    }
  }, 30000);
});
