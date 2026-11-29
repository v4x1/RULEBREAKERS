// @vitest-environment jsdom
/**
 * The deal must happen once, at the start of a match, and never again.
 *
 * It is presentation only — the engine has already dealt — so the risk is not
 * a wrong game, it is a table that freezes behind an animation or a deal that
 * replays every time state updates.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import React from 'react';
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame } from './helpers/game-harness';

afterEach(cleanup);
vi.useRealTimers();

function Harness({ game }: { game: ClientGameState }) {
  const store = useStore();
  if (!store.game) (store as unknown as { game: ClientGameState }).game = game;
  return <GameScreen />;
}

const withGame = (game: ClientGameState) =>
  render(
    <StoreProvider>
      <Harness game={game} />
    </StoreProvider>,
  );

describe('the deal', () => {
  it('shows the deal on the first frame of a match', () => {
    const { container } = withGame(mockGame({ settings: undefined } as never));
    expect(container.querySelector('.deal-layer')).toBeTruthy();
    expect(container.querySelector('.deal-deck')).toBeTruthy();
  });

  it('clears itself and hands control back to the table', async () => {
    vi.useFakeTimers();
    const { container } = withGame(mockGame());
    expect(container.querySelector('.deal-layer')).toBeTruthy();

    // Step in slices: each dealt card triggers a state update that schedules
    // the next, so one big jump would not run the chain.
    for (let i = 0; i < 12; i++) {
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
    }

    expect(container.querySelector('.deal-layer')).toBeNull();
    expect(container.querySelector('.game-screen')).toBeTruthy();
    vi.useRealTimers();
  });

  it('does not deal again when the same match updates', async () => {
    vi.useFakeTimers();
    const { container, rerender } = withGame(mockGame());
    for (let i = 0; i < 12; i++) {
      await act(async () => {
        vi.advanceTimersByTime(500);
      });
    }
    expect(container.querySelector('.deal-layer')).toBeNull();

    // Another turn arrives in the same room: no second deal.
    rerender(
      <StoreProvider>
        <Harness game={mockGame({ deckCount: 40 })} />
      </StoreProvider>,
    );
    expect(container.querySelector('.deal-layer')).toBeNull();
    vi.useRealTimers();
  });
});
