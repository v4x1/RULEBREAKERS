/**
 * Error strings reach players, so they must be right.
 *
 * Two real regressions this covers:
 *  - canStart() returns prose ("Everyone must be ready"), which a code-only
 *    translator replaced with "Something went wrong." — destroying the single
 *    most useful message in the lobby.
 *  - joining a code nobody hosts said "the hosting tab was closed", which is
 *    alarming and usually simply untrue.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const src = readFileSync(path.resolve(__dirname, '../src/lib/store.tsx'), 'utf8');

/**
 * The translator, extracted by line so the snippet is complete.
 * (A regex without line anchors truncated the const declaration.)
 */
function extract(): string {
  const lines = src.split('\n');
  const start = lines.findIndex((l) => l.startsWith('const ERROR_MESSAGES'));
  expect(start).toBeGreaterThan(-1);
  const end = lines.findIndex((l, i) => i > start && l.startsWith('function translateError'));
  expect(end).toBeGreaterThan(start);
  // through the closing brace of translateError
  let close = -1;
  for (let i = end; i < lines.length; i++) {
    if (lines[i] === '}') {
      close = i;
      break;
    }
  }
  // new Function() parses plain JS, so drop the TS type annotation.
  return lines
    .slice(start, close + 1)
    .join('\n')
    .replace(/^const ERROR_MESSAGES:\s*Record<[^>]+>\s*=/, 'const ERROR_MESSAGES =')
    .replace(/function translateError\(value: string\): string/, 'function translateError(value)');
}

// eslint-disable-next-line no-new-func
const translateError = new Function(`${extract()}; return translateError;`)() as (v: string) => string;

describe('error translation', () => {
  it('passes through the rule messages the engine produces', () => {
    // Exactly what canStart() returns when the host presses Start too early.
    expect(translateError('Everyone must be ready')).toBe('Everyone must be ready');
    expect(translateError('Need at least 2 players')).toBe('Need at least 2 players');
    expect(translateError('Match already started')).toBe('Match already started');
    expect(translateError('Room is full')).toBe('Room is full');
  });

  it('maps known codes to human sentences', () => {
    expect(translateError('ROOM_NOT_FOUND')).toMatch(/No room with that code/);
    expect(translateError('GAME_IN_PROGRESS')).toMatch(/already started/);
    expect(translateError('NOT_HOST')).toMatch(/Only the host/);
  });

  it('says something actionable after a host disappears', () => {
    const text = translateError('LEADER_GONE');
    expect(text).toMatch(/no longer available/i);
    expect(text).toMatch(/new code/i);
    // Must not claim a tab was closed: a reload or a wrong code look identical.
    expect(text.toLowerCase()).not.toContain('closed');
  });

  it('never leaks an unknown raw token', () => {
    expect(translateError('SOME_INTERNAL_CODE')).toBe('Something went wrong. Try again.');
    expect(translateError('')).toBe('');
  });
});
