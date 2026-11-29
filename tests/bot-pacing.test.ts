/**
 * Bots must look like they are thinking.
 *
 * A bot that answers instantly reads as a glitch, not an opponent: you cannot
 * tell whether it looked at its hand at all. The pause lives in the host, so it
 * is tested there rather than through timing the UI.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const src = readFileSync(path.resolve(__dirname, '../server/host.ts'), 'utf8');

describe('bot pacing', () => {
  it('pauses long enough to follow what a bot did', () => {
    const fn = src.slice(src.indexOf('private botThinkMs'), src.indexOf('private scheduleBot'));
    expect(fn).toBeTruthy();
    // The old beat was ~900-1600ms per step, which blurred a whole bot turn.
    expect(fn).toMatch(/BOT_THINK_MS/);
    expect(fn).toMatch(/Math\.random/);
    // ...and the numbers behind it are at least a readable beat, and varied so
    // the table does not tick like a metronome.
    const base = Number(src.match(/BOT_THINK_MS = (\d+)/)?.[1]);
    const jitter = Number(src.match(/BOT_THINK_JITTER_MS = (\d+)/)?.[1]);
    expect(base).toBeGreaterThanOrEqual(1500);
    expect(jitter).toBeGreaterThan(0);
  });

  it('gives a rule or chaos effect its own longer beat', () => {
    // A curse re-colours the whole hand; the next bot must not move straight away.
    expect(src).toMatch(/botEffectMs/);
    expect(src).toMatch(/lastPushWasBreak/);
    const effect = Number(src.match(/BOT_EFFECT_MS = (\d+)/)?.[1]);
    const think = Number(src.match(/BOT_THINK_MS = (\d+)/)?.[1]);
    expect(effect).toBeGreaterThan(think);
  });

  it('routes bot turns through the thinking pause', () => {
    // no call site may still pass a flat sub-second delay
    const calls = [...src.matchAll(/scheduleBot\(room,\s*(\d+)\)/g)].map((m) => Number(m[1]));
    const tooFast = calls.filter((ms) => ms < 600);
    expect(tooFast).toEqual([]);
  });
});
