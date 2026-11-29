// @vitest-environment jsdom
/**
 * The screen must offer the way out the engine allows.
 *
 * When nothing in the hand can be played, the engine still lets you end the
 * turn — but the button only appeared after a draw, so the screen showed YOUR
 * TURN with no control that did anything. The player is left staring at a
 * frozen table with no way forward, which is exactly how it was reported.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame, skipDealAnimation } from './helpers/game-harness';
import type { ClientGameState } from '../shared/types';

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

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('the screen offers the way out', () => {
  it('shows End turn when your hand has nothing playable', () => {
    const { container } = renderGame(mockGame({ canPlay: {} }));
    expect(container.textContent).toMatch(/End turn/);
    // and says why, rather than making the player guess
    expect(container.textContent).toMatch(/nothing to play/i);
  });

  it('does not offer it before you have drawn while you still have a move', () => {
    const { container } = renderGame(mockGame()); // canPlay.h1 === true, drew === false
    expect(container.textContent).not.toMatch(/End turn/);
  });

  it('offers it once you have drawn, as it always did', () => {
    const game = mockGame();
    const { container } = renderGame({
      ...game,
      turnState: { ...game.turnState, drew: true },
    });
    expect(container.textContent).toMatch(/End turn/);
  });
});
