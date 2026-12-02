// @vitest-environment jsdom
/**
 * The table is now just cards.
 *
 * Players asked for: no drawn oval under the cards, larger opponent hands, and
 * break cards (curses, rewards, chaos) in their own pillar instead of mixed in
 * with the numbers and actions.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame, skipDealAnimation } from './helpers/game-harness';

afterEach(cleanup);

/** Renders the real screen with the store pre-seeded with a fake match. */
function Harness({ game }: { game: ClientGameState }) {
  const store = useStore();
  if (!store.game) (store as unknown as { game: ClientGameState }).game = game;
  return <GameScreen />;
}
const renderGame = (game = mockGame()) =>
  render(
    <StoreProvider>
      <Harness game={game} />
    </StoreProvider>,
  );

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('game table layout', () => {
  it('draws no tabletop art behind the cards', () => {
    const { container } = renderGame();
    expect(container.querySelector('.table-svg')).toBeNull();
    expect(container.querySelector('.seat-anchor')).toBeNull();
  });

  it('holds every card — numbers, actions and breaks — in one hand', () => {
    const { container } = renderGame();
    // the fixture hand is one number, one curse and one chaos
    const hand = [...container.querySelectorAll('.hand-card')];
    expect(hand.length).toBe(3);
    // one fan, not a fan plus a second rail
    expect(container.querySelectorAll('.hand-rail').length).toBe(1);
    expect(container.querySelector('.side-pillar')).toBeNull();
    expect(container.querySelector('.side-card')).toBeNull();
  });

  it('still marks which cards in the hand are breaks', () => {
    const { container } = renderGame();
    const breaks = [...container.querySelectorAll('.hand-card.is-break')];
    expect(breaks.length).toBe(2);
    // The kind stays readable without a separate pillar to name it: the card
    // face carries its own CURSE / REWARD / CHAOS ribbon.
    const ribbons = breaks.map((b) => b.querySelector('.kind-ribbon')?.textContent);
    expect(ribbons).toEqual(['CURSE', 'CHAOS']);
  });

  it('lays opponents out as a readable column, not a squeezed ring', () => {
    const { container } = renderGame();
    const opponents = container.querySelectorAll('.opponent');
    expect(opponents.length).toBe(1);
    // Their cards are the larger fan size, not tiny slivers.
    const fanCards = container.querySelectorAll('.opponent-hand .card.fan');
    expect(fanCards.length).toBeGreaterThan(0);
  });

  it('places every opponent around the table, not in a column', () => {
    const { container } = renderGame();
    const ring = container.querySelector('.seats-ring');
    expect(ring).toBeTruthy();

    const seats = [...container.querySelectorAll('.seats-ring .opponent')];
    expect(seats.length).toBeGreaterThan(0);
    // Each seat is positioned on the ring, and none shares a spot with another.
    const positions = seats.map((el) => {
      const style = (el as HTMLElement).style;
      expect(style.left).toMatch(/%$/);
      expect(style.top).toMatch(/%$/);
      return `${style.left},${style.top}`;
    });
    expect(new Set(positions).size).toBe(positions.length);

    // And they sit above the deck: the bottom edge belongs to your own hand.
    for (const el of seats) {
      expect(parseFloat((el as HTMLElement).style.top)).toBeLessThan(80);
    }

    const hud = container.querySelector('.game-hud')!;
    expect(hud.querySelector(':scope > .hand-row')).toBeTruthy();
  });

  it('seats turn order around the table, starting on your left', () => {
    const three = mockGame({
      players: [
        { id: 'me', name: 'Me', avatar: { kind: 'none' }, connected: true, isBot: false, isHost: true, ready: true, seat: 0, handCount: 5, finished: false, isTurn: false, affectedBy: [] },
        { id: 'a', name: 'A', avatar: { kind: 'none' }, connected: true, isBot: true, isHost: false, ready: true, seat: 1, handCount: 4, finished: false, isTurn: false, affectedBy: [] },
        { id: 'b', name: 'B', avatar: { kind: 'none' }, connected: true, isBot: true, isHost: false, ready: true, seat: 2, handCount: 4, finished: false, isTurn: false, affectedBy: [] },
      ],
    } as never);
    const { container } = renderGame(three);
    const seats = [...container.querySelectorAll('.seats-ring .opponent')] as HTMLElement[];
    expect(seats.length).toBe(2);

    const left = parseFloat(seats[0].style.left);
    const right = parseFloat(seats[1].style.left);
    // The player after you sits on YOUR LEFT, and the next one opposite.
    expect(seats[0].textContent).toContain('A');
    expect(left).toBeLessThan(50);
    expect(right).toBeGreaterThan(50);
  });

  it('puts three opponents at left, front and right \u2014 not in one row', () => {
    // "want it to be one on my left one on my right and one in front of me
    // when we play now all of them in front of me". The two side seats must be
    // near the edges and level with each other, and the third must sit on the
    // centre line, higher up, so the table reads as a table.
    const players = ['me', 'a', 'b', 'c'].map((id, i) => ({
      id,
      name: id.toUpperCase(),
      avatar: { kind: 'none' },
      connected: true,
      isBot: i !== 0,
      isHost: i === 0,
      ready: true,
      seat: i,
      handCount: 4,
      finished: false,
      isTurn: false,
      affectedBy: [],
    }));
    const { container } = renderGame(mockGame({ players } as never));
    const seats = [...container.querySelectorAll('.seats-ring .opponent')] as HTMLElement[];
    expect(seats.length).toBe(3);

    const at = (i: number) => ({
      x: parseFloat(seats[i].style.left),
      y: parseFloat(seats[i].style.top),
    });
    const [left, front, right] = [at(0), at(1), at(2)];

    // turn order runs from your left, so A is left, B is opposite, C is right
    expect(seats[0].textContent).toContain('A');
    expect(seats[1].textContent).toContain('B');
    expect(seats[2].textContent).toContain('C');

    expect(left.x).toBeLessThan(25);
    expect(right.x).toBeGreaterThan(75);
    expect(Math.abs(left.y - right.y)).toBeLessThan(2);
    // the opposite seat is centred and clearly higher than the two sides
    expect(front.x).toBeCloseTo(50, 0);
    expect(front.y).toBeLessThan(left.y - 10);
    expect(front.y).toBeLessThan(right.y - 10);
  });

  it('keeps the piles clear of the opposite seat', () => {
    // The centre block was pinned at 50% while the top seat's hand reached down
    // to 554px on an 800px stage: the discard pile's top edge was *behind* the
    // seat's cards. It now sits below the vertical middle.
    const css = readFileSync(path.join('src', 'styles', 'table.css'), 'utf8');
    const rule = css.slice(css.indexOf('.table-wrap > .table-center'));
    const top = Number(rule.match(/top:\s*([\d.]+)%/)?.[1]);
    expect(top).toBeGreaterThan(50);
  });

  it('never stacks two seats on top of each other as the table fills', () => {
    for (const count of [2, 3, 4, 6, 8]) {
      const players = Array.from({ length: count }, (_, i) => ({
        id: i === 0 ? 'me' : `p${i}`,
        name: i === 0 ? 'Me' : `P${i}`,
        avatar: { kind: 'none' },
        connected: true,
        isBot: i !== 0,
        isHost: i === 0,
        ready: true,
        seat: i,
        handCount: 4,
        finished: false,
        isTurn: false,
        affectedBy: [],
      }));
      const { container, unmount } = renderGame(mockGame({ players } as never));
      const seats = [...container.querySelectorAll('.seats-ring .opponent')] as HTMLElement[];
      const spots = seats.map((el) => `${el.style.left}|${el.style.top}`);
      expect({ count, unique: new Set(spots).size }).toEqual({ count, unique: seats.length });
      unmount();
    }
  });

  it('paints every card with its illustrated face', () => {
    const { container } = renderGame();
    const cards = [...container.querySelectorAll('.card')];
    expect(cards.length).toBeGreaterThan(0);
    // Each card either shows artwork or is a face-down back — never a blank face.
    for (const card of cards) {
      const isBack = card.classList.contains('card-back');
      const art = card.querySelector('img.card-art') as HTMLImageElement | null;
      expect(isBack || !!art).toBe(true);
      if (art) expect(art.getAttribute('src')).toMatch(/card-art|\/assets\/.*\.webp/);
    }
  });

  it('shows each active effect as its own card picture in the effect zone', () => {
    const game = mockGame({
      rules: [
        {
          uid: 'ru1',
          ruleId: 'color-prison',
          creatorId: 'op',
          creatorName: 'Op',
          targetIds: ['me'],
          data: {},
        },
      ] as never,
    });
    const { container } = renderGame(game);
    expect(container.querySelectorAll('.area-B .effect-art').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.area-B .effect-chip').length).toBe(1);
  });
});
