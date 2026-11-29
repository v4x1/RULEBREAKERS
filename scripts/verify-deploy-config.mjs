#!/usr/bin/env node
/**
 * Catch the Cloudflare Pages setup mistakes we actually hit, locally.
 *
 * 1. `pages_build_output_dir` is honoured from wrangler.toml, but the build
 *    command is NOT: Pages only takes it from the dashboard. With the command
 *    left blank the log reads "No build command specified. Skipping build
 *    step." and then "Output directory dist not found".
 * 2. Publishing the repository root instead of dist serves raw TypeScript.
 * 3. A [build] section makes Wrangler reject the whole file.
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const problems = [];
const notes = [];

const tomlPath = path.join(root, 'wrangler.toml');
if (!existsSync(tomlPath)) {
  problems.push('wrangler.toml is missing');
} else {
  const toml = readFileSync(tomlPath, 'utf8');
  const effective = toml
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n');

  if (/^\s*\[build/m.test(effective)) {
    problems.push(
      'wrangler.toml has a [build] section — Cloudflare Pages rejects the whole file ' +
        '("Configuration file for Pages projects does not support build")',
    );
  }
  const out = effective.match(/pages_build_output_dir\s*=\s*"([^"]+)"/);
  if (!out) problems.push('wrangler.toml does not set pages_build_output_dir');
  else if (out[1] !== 'dist') {
    problems.push(`pages_build_output_dir is "${out[1]}", expected "dist"`);
  }
  if (!/VITE_LOCAL_MODE\s*=\s*"1"/.test(effective)) {
    problems.push('wrangler.toml [vars] does not set VITE_LOCAL_MODE = "1"');
  }
}

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const buildScript = pkg.scripts?.['build:pages'];
if (!buildScript) problems.push('package.json has no "build:pages" script');
else if (!buildScript.includes('vite build')) {
  problems.push('"build:pages" does not run vite build');
}

if (!existsSync(path.join(root, '.npmrc'))) {
  notes.push('no .npmrc — a NODE_ENV=production environment would skip vite');
} else if (!/include\s*=\s*dev/.test(readFileSync(path.join(root, '.npmrc'), 'utf8'))) {
  notes.push('.npmrc does not force include=dev; NODE_ENV=production would omit vite');
}

if (problems.length) {
  console.error('Deploy configuration looks wrong:\n');
  for (const p of problems) console.error('  ✗ ' + p);
  console.error(
    '\nCloudflare Pages dashboard settings (these cannot come from any file):\n' +
      '  Build command         : npm run build:pages\n' +
      '  Build output directory: dist\n',
  );
  process.exit(1);
}

console.log('Deploy configuration OK.');
console.log('  output dir : dist (from wrangler.toml)');
console.log('  build cmd  : npm run build:pages  ← must also be set in the dashboard');
for (const n of notes) console.log('  note: ' + n);
