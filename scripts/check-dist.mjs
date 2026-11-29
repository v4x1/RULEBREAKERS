#!/usr/bin/env node
/**
 * Guard against publishing the source tree instead of a build.
 *
 * Both failure modes we hit produced the same white screen: the host served the
 * raw repository, so the browser fetched /src/main.tsx and received TypeScript
 * it cannot run. This check fails the deploy rather than letting that ship.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.cwd(), 'dist');
const problems = [];

if (!existsSync(path.join(dist, 'index.html'))) {
  problems.push('dist/index.html is missing — the build did not run');
} else {
  const html = readFileSync(path.join(dist, 'index.html'), 'utf8');

  if (/src="\/src\/main\.tsx?"/.test(html) || html.includes('/src/main.tsx')) {
    problems.push('dist/index.html still points at /src/main.tsx (raw source, not a build)');
  }

  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  if (!scripts.some((s) => /assets\/.*\.js/.test(s))) {
    problems.push('dist/index.html references no hashed bundle under assets/');
  }

  const assetsDir = path.join(dist, 'assets');
  if (!existsSync(assetsDir)) {
    problems.push('dist/assets/ is missing');
  } else {
    const files = readdirSync(assetsDir);
    if (!files.some((f) => f.endsWith('.js'))) problems.push('dist/assets has no JavaScript');
    if (!files.some((f) => f.endsWith('.css'))) problems.push('dist/assets has no CSS');
  }

  for (const name of scripts) {
    const local = name.replace(/^(\.?\/)+/, '').replace(/^RULEBREAKERS\//, '');
    if (name.startsWith('http')) continue;
    const rel = local.startsWith('/') ? local.slice(1) : local;
    if (rel.startsWith('assets/') && !existsSync(path.join(dist, rel))) {
      problems.push(`referenced bundle is not in dist: ${name}`);
    }
  }
}

if (problems.length) {
  console.error('Deploy check FAILED:');
  for (const p of problems) console.error('  - ' + p);
  console.error('\nThis is the white-screen condition: the host would serve raw sources.');
  process.exit(1);
}

console.log('Deploy check passed: dist/ is a real build.');
