/**
 * Error strings reach players, so they must be right.
 *
 * Three real regressions this covers:
 *  - canStart() returns prose ("Everyone must be ready"), which a code-only
 *    translator replaced with "Something went wrong." — destroying the single
 *    most useful message in the lobby.
 *  - joining a code nobody hosts said "the hosting tab was closed", which is
 *    alarming and usually simply untrue.
 *  - with no other tab open, a join cannot possibly succeed, so blaming the
 *    letters sends the player hunting for a typo that isn't there.
 *
 * The function is imported for real. It used to be scraped out of the source
 * with a regex, which tested a copy of the code rather than the shipped one.
 */
import { describe, expect, it } from 'vitest';
import { translateError } from '../src/lib/store';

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

  it('explains an impossible join instead of blaming the code', () => {
    const text = translateError('SOLO_TAB');
    // Must name the real constraint: same browser, other tab.
    expect(text).toMatch(/same browser/i);
    expect(text).toMatch(/different device/i);
    expect(text).toMatch(/game server/i);
    expect(text).not.toMatch(/double-check/i);
    // A friend's code is the usual way to hit this. The old text told the
    // player to open the lobby tab, which they were already looking at.
    expect(text).not.toMatch(/open the lobby tab/i);
    expect(text).toMatch(/game server/i);
  });

  it('never leaks an unknown raw token', () => {
    expect(translateError('SOME_INTERNAL_CODE')).toBe('Something went wrong. Try again.');
    expect(translateError('')).toBe('');
  });
});
