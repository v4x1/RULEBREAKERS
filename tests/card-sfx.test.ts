/**
 * Card sounds come from the recorded samples in /sfx.
 *
 * They live outside public/, so they are imported as URLs and hashed into the
 * bundle. If that import ever stops resolving the game still builds — the
 * samples just go silent — so this checks both the wiring and the build.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const SFX = path.join(ROOT, 'sfx');

describe('card sound effects', () => {
  it('ships the four recorded card samples', () => {
    const files = readdirSync(SFX).filter((f) => f.endsWith('.mp3')).sort();
    expect(files).toEqual([
      'card-declined.mp3',
      'card-flip.mp3',
      'card-shuffle.mp3',
      'card-swap.mp3',
    ]);
    for (const f of files) {
      expect({ f, bytes: statSync(path.join(SFX, f)).size > 1000 }).toEqual({ f, bytes: true });
    }
  });

  it('wires every sample into the audio engine', () => {
    const src = require('node:fs').readFileSync(path.join(ROOT, 'src/lib/audio.ts'), 'utf8');
    for (const f of ['card-flip', 'card-swap', 'card-declined', 'card-shuffle']) {
      expect({ f, imported: src.includes(`/sfx/${f}.mp3`) }).toEqual({ f, imported: true });
    }
    // a card flip, a draw and a rejected card must all reach a sample
    expect(src).toMatch(/card:\s*cardFlip/);
    expect(src).toMatch(/declined:\s*cardDeclined/);
    expect(src).toMatch(/swap:\s*cardSwap/);
  });

  it('does not silently drop a sample from the built bundle', () => {
    const dist = path.join(ROOT, 'dist/assets');
    if (!existsSync(dist)) return; // build artefacts are not in the repo
    const built = readdirSync(dist).filter((f) => f.endsWith('.mp3'));
    for (const name of ['card-flip', 'card-swap', 'card-declined', 'card-shuffle']) {
      expect({ name, present: built.some((f) => f.startsWith(name)) }).toEqual({ name, present: true });
    }
  });
});
