/**
 * Every sound is a file built by scripts/build-audio.py. They are imported
 * through the bundler, so a name with no file would simply be silent: this
 * checks that the list in the engine and the files on disk agree, and that the
 * recordings the card sounds are cut from are still in the repo.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { SFX_NAMES } from '../src/lib/audio';

const ROOT = path.resolve(__dirname, '..');
const AUDIO = path.join(ROOT, 'src/assets/audio');

describe('sound files', () => {
  it('has a file for every sound the engine can play', () => {
    const missing = SFX_NAMES.filter((n) => !existsSync(path.join(AUDIO, `sfx-${n}.mp3`)));
    expect(missing).toEqual([]);
    for (const n of SFX_NAMES) {
      expect(statSync(path.join(AUDIO, `sfx-${n}.mp3`)).size).toBeGreaterThan(500);
    }
  });

  it('has no sound file the engine never plays', () => {
    const known = new Set([...SFX_NAMES.map((n) => `sfx-${n}.mp3`), 'music-menu.mp3']);
    const stray = readdirSync(AUDIO).filter((f) => !known.has(f));
    expect(stray).toEqual([]);
  });

  it('ships the menu music as a real, full-length loop', () => {
    // 128 kbps for 38.4 s is about 600 KB
    expect(statSync(path.join(AUDIO, 'music-menu.mp3')).size).toBeGreaterThan(400_000);
  });

  it('keeps the recordings the card sounds are cut from', () => {
    for (const f of ['card-declined', 'card-flip', 'card-shuffle', 'card-swap']) {
      expect({ f, there: existsSync(path.join(ROOT, 'sfx', `${f}.mp3`)) }).toEqual({ f, there: true });
    }
  });
});
