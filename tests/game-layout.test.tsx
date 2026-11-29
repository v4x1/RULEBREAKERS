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
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame } from './helpers/game-harness';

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

describe('game table layout', () => {
  it('draws no tabletop art behind the cards', () => {
    const { container } = renderGame();
    expect(container.querySelector('.table-svg')).toBeNull();
    expect(container.querySelector('.seat-anchor')).toBeNull();
  });

  it('keeps number and action cards in the hand rail', () => {
    const { container } = renderGame();
    const main = [...container.querySelectorAll('.hand-card')];
    expect(main.length).toBe(1);
  });

  it('puts breaks — curses, rewards and chaos — in a separate pillar', () => {
    const { container } = renderGame();
    const side = [...container.querySelectorAll('.side-card')];
    expect(side.length).toBe(2);
    // and they are not duplicated into the main fan
    expect(container.querySelectorAll('.hand-card').length).toBe(1);
    expect(container.querySelector('.side-pillar')).toBeTruthy();
  });

  it('lays opponents out as a readable column, not a squeezed ring', () => {
    const { container } = renderGame();
    const opponents = container.querySelectorAll('.opponent');
    expect(opponents.length).toBe(1);
    // Their cards are the larger fan size, not tiny slivers.
    const fanCards = container.querySelectorAll('.opponent-hand .card.fan');
    expect(fanCards.length).toBeGreaterThan(0);
  });

  it('keeps the table a 3-area grid with the hand row below it', () => {
    const { container } = renderGame();
    const wrap = container.querySelector('.table-wrap')!;
    // Exactly one child per grid area: a stray sibling would land in an
    // implicit track and push the layout around, as it did when the HUD grid
    // and the markup disagreed.
    for (const sel of ['.opponents', '.table-center', '.area-B']) {
      expect({ sel, n: wrap.querySelectorAll(`:scope > ${sel}`).length }).toEqual({ sel, n: 1 });
    }
    expect(wrap.querySelectorAll(':scope > *').length).toBe(3);

    // The HUD is one column: the hand row is a direct child and nothing else
    // is expected to sit beside it.
    const hud = container.querySelector('.game-hud')!;
    expect(hud.querySelector(':scope > .hand-row')).toBeTruthy();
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

  it('shows played breaks as a stack in the effect zone', () => {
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
    expect(container.querySelectorAll('.area-B .effect-pile').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.area-B .effect-chip').length).toBe(1);
  });
});
