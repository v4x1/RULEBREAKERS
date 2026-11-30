// @vitest-environment jsdom
/**
 * The hand is held, not dealt into a row.
 *
 * Players asked for three things at once: cards that sit together instead of
 * separated tiles, an arch like a fan in the hand, and a hovered card that
 * lifts and grows so a small fan is still readable one card at a time. The
 * arch and the hover both act on `transform`, so they must compose — the old
 * hover rule replaced the inline transform outright and the fan collapsed on
 * the way up.
 *
 * The size is asserted too: cards were hard to read, so the base card is
 * bigger and no media query is allowed to quietly shrink it back.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { audio } from '../src/lib/audio';
import { mockGame, skipDealAnimation } from './helpers/game-harness';

const here = path.resolve(__dirname, '..');
const cardsCss = readFileSync(path.join(here, 'src/styles/cards.css'), 'utf8');
const tableCss = readFileSync(path.join(here, 'src/styles/table.css'), 'utf8');
const gameScreen = readFileSync(path.join(here, 'src/screens/GameScreen.tsx'), 'utf8');
const tokensCss = readFileSync(path.join(here, 'src/styles/tokens.css'), 'utf8');

/** Every declaration block for a selector, in source order. */
function rulesFor(css: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'g');
  return [...css.matchAll(re)].map((m) => m[1]);
}

const FIVE = ['n:red:2:0', 'n:blue:5:0', 'n:green:7:0', 'n:yellow:9:0', 'n:red:4:0'];

function fiveCardGame(): ClientGameState {
  return mockGame({
    youHand: FIVE.map((defId, i) => ({ uid: `f${i}`, defId })),
    canPlay: Object.fromEntries(FIVE.map((_, i) => [`f${i}`, true])),
  });
}

function Harness({ game }: { game: ClientGameState }) {
  const store = useStore();
  if (!store.game) (store as unknown as { game: ClientGameState }).game = game;
  return <GameScreen />;
}

const renderGame = (game = fiveCardGame()) =>
  render(
    <StoreProvider>
      <Harness game={game} />
    </StoreProvider>,
  );

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (q: string) => ({
      matches: q.includes('hover'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }),
  });
});

afterEach(cleanup);

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('the fan in your hand', () => {
  it('overlaps the cards into one hand, not a spaced-out row', () => {
    const [rail] = rulesFor(tableCss, '.hand-rail');
    expect(rail).toMatch(/--hand-shift:\s*-\d+px/);
    const [card] = rulesFor(tableCss, '.hand-rail .hand-card');
    expect(card).toMatch(/margin-left:\s*var\(--hand-shift\)/);
    // A scrolling rail clips on both axes: a lifted card loses its head.
    expect(rail).toMatch(/overflow:\s*visible/);
    expect(rail).not.toMatch(/overflow-x:\s*auto/);
  });

  it('arches the middle up and lets the ends drop and tilt away', () => {
    const { container } = renderGame();
    const hand = [...container.querySelectorAll<HTMLElement>('.hand-card')];
    expect(hand.length).toBe(5);

    const lift = hand.map((el) => parseFloat(el.style.getPropertyValue('--lift')));
    const rot = hand.map((el) => parseFloat(el.style.getPropertyValue('--rot')));

    // the middle of the hand is the peak, lifted off the baseline …
    expect(lift[2]).toBeLessThan(-20);
    // … and the ends step down to it, symmetrically.
    // (Up, never down: a card cannot dip off the bottom edge of the screen.)
    expect(lift[0]).toBe(0);
    expect(lift[1]).toBeGreaterThan(lift[2]);
    expect(lift[1]).toBeLessThan(lift[0]);
    expect(lift[4]).toBeCloseTo(lift[0], 1);

    // a held fan: the ends tilt away from the centre, in opposite directions
    expect(rot[0]).toBeLessThan(0);
    expect(rot[4]).toBeGreaterThan(0);
    expect(rot[2]).toBe(0);
  });

  it('lifts on hover with motion only — no sound, no ring', () => {
    // "bring back the animation when i hover over the cards". The complaint was
    // never about motion: it was the flip SOUND and a ring appearing under a
    // resting pointer, which made a hover look like a play. Motion is back;
    // those two stay gone.
    const hover = rulesFor(cardsCss, '.hand-card:hover');
    expect(hover.length).toBeGreaterThan(0);
    const rule = hover.join(' ');
    expect(rule).toMatch(/translateY\(calc\(var\(--lift/);
    expect(rule).toMatch(/rotate\(var\(--rot/);
    expect(rule).toMatch(/scale\(1\.0/);
    // A hover must never ring the card: the ring means "you can play this".
    expect(rule).not.toMatch(/box-shadow/);
    expect(rule).not.toMatch(/outline/);
    // The base card interpolates, and carries the arch, so the lift eases from
    // a real starting transform instead of snapping.
    const [base] = rulesFor(cardsCss, '.hand-card');
    expect(base).toMatch(/transform:\s*translateY\(var\(--lift/);
    expect(base).toMatch(/rotate\(var\(--rot/);

    // Nothing emits a gesture or a sound for a pointer that is merely resting.
    expect(gameScreen).not.toMatch(/onMouseEnter/);
    expect(gameScreen).not.toMatch(/onPointerEnter/);
    const hoverHandlers = gameScreen.match(/onMouseEnter|onPointerEnter/g) ?? [];
    expect(hoverHandlers).toHaveLength(0);

    // The same rule for the pieces around the table: motion, never a ring.
    const steal = rulesFor(tableCss, '.steal-card:hover').join(' ');
    expect(steal).toMatch(/translateY\(calc/);
    expect(steal).not.toMatch(/box-shadow/);
    const back = rulesFor(tableCss, '.opponent-hand .card-back:hover').join(' ');
    expect(back).toMatch(/translateY\(calc/);
    expect(back).not.toMatch(/box-shadow/);
    // Holding still rings, because holding IS a committed choice.
    const holding = rulesFor(tableCss, '.opponent-hand .card-back.is-holding').join(' ');
    expect(holding).toMatch(/box-shadow/);
    // And the seat never flares for a pointer.
    expect(tableCss).not.toMatch(/data-gesture='hover'/);

    // Specificity trap: the hand you play from is styled by
    // `.hand-rail .hand-card` in table.css, which outranks a plain
    // `.hand-card:hover`. The hover rule living only in cards.css was silently
    // dead — the card never moved. It must exist with matching specificity.
    const railHover = rulesFor(tableCss, '.hand-rail .hand-card:hover').join(' ');
    expect(railHover).toMatch(/translateY\(calc\(var\(--lift/);
    expect(railHover).not.toMatch(/box-shadow/);
    // ...and the arch's stacking order must be overridable, i.e. a CSS variable
    // rather than an inline z-index that the hover rule can never beat.
    expect(tableCss).toMatch(/\.hand-rail \.hand-card \{[^}]*z-index:\s*var\(--stack/);
    // The hand's own stack index is a variable now, not an inline z-index.
    expect(gameScreen).toMatch(/\['--stack' as string\]:/);
    expect(gameScreen).not.toMatch(/zIndex: isSelected/);
  });

  it('animates the zoom instead of snapping to it', () => {
    // "when i hover over a card make it zoom smoothly like an animation not
    // immediatly become bigger". The base card had no transition on transform,
    // so the hover rule applied on the next frame.
    const [base] = rulesFor(cardsCss, '.hand-card');
    expect(base).toMatch(/transition:/);
    const transition = base.slice(base.indexOf('transition:'));
    expect(transition).toMatch(/transform\s+\d/);
    // a picked-up card settles rather than snapping: the bounce easing
    expect(transition).toMatch(/var\(--ease-bounce\)/);
    // and it eases back down too, rather than teleporting on mouse-out
    expect(base).toMatch(/transform-origin/);
  });

  it('is big enough to read, and no query shrinks it back', () => {
    const base = tokensCss.match(/--card-w:\s*(\d+)px/);
    expect(Number(base?.[1])).toBeGreaterThanOrEqual(100);
    // every override in the match screen is at least the old hand size
    for (const m of tableCss.matchAll(/--card-w:\s*(\d+)px/g)) {
      expect({ value: m[1], ok: Number(m[1]) >= 88 }).toEqual({ value: m[1], ok: true });
    }
  });

  it('shrinks the overlap as the hand grows, whatever the cards are', () => {
    // Breaks are in the hand now, so a hand can be twelve cards of anything.
    // The overlap has to be driven by the count alone, or a hand of breaks
    // spills off the screen while the numbers look fine.
    const breakHand = [
      'r:color-prison',
      'r:action-lock',
      'r:heavy-toll',
      'c:mass-draw',
      'c:random-fate',
      'c:curse-storm',
      'n:red:2:0',
      'n:blue:5:0',
      'n:green:7:0',
    ];
    const { container } = renderGame(
      mockGame({
        youHand: breakHand.map((defId, i) => ({ uid: `b${i}`, defId })),
        canPlay: {},
      }),
    );
    const rail = container.querySelector('.hand-rail');
    // nine cards: past the seven-card threshold, so the tighter overlap applies
    expect(rail?.className).toContain('tight');
    expect(container.querySelectorAll('.hand-card').length).toBe(9);
    // and every one of them is a card in the same fan, not a second rail
    expect(container.querySelectorAll('.hand-card.is-break').length).toBe(6);
  });

  it('makes no sound when the pointer lands on a card', () => {
    // "when I hover over my cards only, the animation of putting a card works
    // with the sound effects" — hovering is not playing. Nothing plays, and the
    // card barely moves.
    const spy = vi.spyOn(audio, 'play').mockImplementation(() => {});
    const { container } = renderGame();
    const hand = [...container.querySelectorAll('.hand-card')];
    for (const el of hand.slice(0, 4)) fireEvent.mouseEnter(el);
    expect(spy.mock.calls.filter(([name]) => name === 'card')).toHaveLength(0);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
