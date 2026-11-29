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
  it('pauses before acting, with a human-scaled delay', () => {
    const fn = src.slice(src.indexOf('private botThinkMs'), src.indexOf('private scheduleBot'));
    expect(fn).toBeTruthy();
    // at least most of a second, and varied so it is not metronomic
    expect(fn).toMatch(/900/);
    expect(fn).toMatch(/Math\.random/);
  });

  it('routes bot turns through the thinking pause', () => {
    // no call site may still pass a flat sub-second delay
    const calls = [...src.matchAll(/scheduleBot\(room,\s*(\d+)\)/g)].map((m) => Number(m[1]));
    const tooFast = calls.filter((ms) => ms < 600);
    expect(tooFast).toEqual([]);
  });
});
