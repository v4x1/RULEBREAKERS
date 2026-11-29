// @vitest-environment jsdom
/**
 * Four seats, and a table that knows which size it is.
 *
 * The game shipped seating eight. Eight hands around one pile is not a match,
 * it is a queue: a player waits most of a round between turns, and the ring has
 * to be compressed until the seat names collide and the deck sits under a card.
 * The cap is now four — enforced at the lobby door, when a bot is added, and in
 * the engine itself — and the match screen arranges itself per table size
 * instead of squeezing one arc formula.
 *
 * These assertions are about the number and the arrangement, not the styling:
 * four seats must still be four distinct places on screen at 1v1, 3 and 4.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import type { ClientGameState } from '../shared/types';
import { MAX_PLAYERS, MIN_PLAYERS } from '../shared/config';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { GameEngine } from '../server/engine';
import { GameHost, type Transport } from '../server/host';
import { mockGame, skipDealAnimation } from './helpers/game-harness';

afterEach(cleanup);

function Harness({ game }: { game: ClientGameState }) {
  const store = useStore();
  if (!store.game) (store as unknown as { game: ClientGameState }).game = game;
  return <GameScreen />;
}
const renderGame = (game: ClientGameState) =>
  render(
    <StoreProvider>
      <Harness game={game} />
    </StoreProvider>,
  );

/** A match with `count` players, you at seat 0. */
function tableOf(count: number): ClientGameState {
  const players = Array.from({ length: count }, (_, i) => ({
    id: i === 0 ? 'me' : `p${i}`,
    name: i === 0 ? 'Me' : `P${i}`,
    avatar: { kind: 'none' as const },
    connected: true,
    isBot: i !== 0,
    isHost: i === 0,
    ready: true,
    seat: i,
    handCount: 4,
    finished: false,
    isTurn: i === 0,
    affectedBy: [],
  }));
  return mockGame({ players } as never);
}

/**
 * Every seat's centre, and the rectangle the card is actually drawn in. The
 * inline left/top is the centre because `.opponent` is translated -50%/-50%.
 */
function seatBoxes(container: HTMLElement) {
  const seats = [...container.querySelectorAll('.seats-ring .opponent')] as HTMLElement[];
  return seats.map((el) => {
    const x = parseFloat(el.style.left);
    const y = parseFloat(el.style.top);
    return { el, x, y, name: el.querySelector('.seat-name')?.textContent ?? '' };
  });
}

/** Width/height of a `.opponent` panel, as a percentage of the table. */
const CARD_W = (168 / 1320) * 100;
const CARD_H = 16;

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('the table seats four', () => {
  it('caps the room at four players', () => {
    expect(MAX_PLAYERS).toBe(4);
    expect(MIN_PLAYERS).toBe(2);

    const transport: Transport = {
      id: 'c1',
      emitTo: () => {},
      emitToRoom: () => {},
      now: () => Date.now(),
    };
    const host = new GameHost(transport);
    const created = host.roomCreate('c1', { name: 'Host', avatar: { kind: 'none' } });
    expect(created.ok).toBe(true);
    // The host plus three bots fills the table; the fourth bot is refused.
    expect(host.lobbyAddBot('c1').ok).toBe(true);
    expect(host.lobbyAddBot('c1').ok).toBe(true);
    expect(host.lobbyAddBot('c1').ok).toBe(true);
    const extra = host.lobbyAddBot('c1');
    expect(extra.ok).toBe(false);
    expect(extra.error).toMatch(/full \(4 players\)/);
  });

  it('refuses to deal a match larger than the table', () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
    expect(() => GameEngine.create('FIVE1', five, {}, 1)).toThrow(/at most 4 players/);
    // Four is fine.
    expect(() => GameEngine.create('FOUR1', five.slice(0, 4), {}, 1)).not.toThrow();
  });

  for (const count of [2, 3, 4]) {
    it(`gives every seat its own place at a ${count}-player table`, () => {
      const { container } = renderGame(tableOf(count));
      const seats = seatBoxes(container);
      expect(seats).toHaveLength(count - 1);

      // No two seats share a spot: the same centre would stack the panels.
      const spots = seats.map((s) => `${s.x}|${s.y}`);
      expect(new Set(spots).size).toBe(spots.length);

      // And no two panels overlap on screen, which a shared centre would hide.
      for (let i = 0; i < seats.length; i++) {
        for (let j = i + 1; j < seats.length; j++) {
          const a = seats[i];
          const b = seats[j];
          const apart = Math.abs(a.x - b.x) >= CARD_W || Math.abs(a.y - b.y) >= CARD_H;
          expect({ count, pair: `${a.name}/${b.name}`, apart }).toEqual({
            count,
            pair: `${a.name}/${b.name}`,
            apart: true,
          });
        }
      }

      // Every seat stays above the middle: the bottom of the screen is your
      // hand, and a card parked there would sit behind it.
      for (const s of seats) expect(s.y).toBeLessThan(50);
    });
  }

  it('puts the single opponent straight across the table', () => {
    const { container } = renderGame(tableOf(2));
    const [only] = seatBoxes(container);
    expect(only.x).toBeGreaterThan(42);
    expect(only.x).toBeLessThan(58);
    expect(only.y).toBeLessThan(30);
  });

  it('places two opponents on opposite sides, not in a column', () => {
    const { container } = renderGame(tableOf(3));
    const [left, right] = seatBoxes(container);
    // The first name after you is on your left, as turn order reads.
    expect(left.x).toBeLessThan(30);
    expect(right.x).toBeGreaterThan(70);
    // Level with each other: a two-seat side would read as a list again.
    expect(left.y).toBe(right.y);
  });

  it('places three opponents left, centre and right around the top', () => {
    const { container } = renderGame(tableOf(4));
    const [left, middle, right] = seatBoxes(container);
    expect(left.x).toBeLessThan(30);
    expect(middle.x).toBeGreaterThan(42);
    expect(middle.x).toBeLessThan(58);
    expect(right.x).toBeGreaterThan(70);
    // The centre seat is highest, so the two flanking panels frame it.
    expect(middle.y).toBeLessThan(left.y);
    expect(left.y).toBe(right.y);
  });

  it('still rings the table if an oversized old match is loaded', () => {
    // A room created before the table shrank, or a hand-built fixture: the
    // screen must render, not crash on a missing layout.
    const { container } = renderGame(tableOf(6));
    const seats = seatBoxes(container);
    expect(seats).toHaveLength(5);
    const spots = seats.map((s) => `${s.x}|${s.y}`);
    expect(new Set(spots).size).toBe(spots.length);
    for (const s of seats) expect(s.y).toBeLessThan(80);
  });
});
