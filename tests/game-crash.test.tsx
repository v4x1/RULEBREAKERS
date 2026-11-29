// @vitest-environment jsdom
/**
 * The match screen must survive its own first frame.
 *
 * Players saw "Something broke — fitting, really / Minified React error #300":
 * a hook was called after an early return, so the hook count changed between
 * renders and React tore the screen down. This renders GameScreen through the
 * transition a real match makes — no game yet, then a game — and then rerenders
 * it with different data, which is when an unstable hook order explodes.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame, skipDealAnimation } from './helpers/game-harness';

afterEach(cleanup);

function Harness({ game }: { game: ClientGameState | null }) {
  const store = useStore();
  const live = game as ClientGameState;
  // The store starts empty in a real session; the screen returns null for that
  // frame, and any hook below the return would then never run.
  (store as unknown as { game: ClientGameState | null }).game = live;
  return <GameScreen />;
}

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('match screen renders without crashing', () => {
  it('renders with no game, then with one, then with updated state', () => {
    const { rerender, container } = render(
      <StoreProvider>
        <Harness game={null} />
      </StoreProvider>,
    );
    // First frame: no match, nothing to draw.
    expect(container.querySelector('.game-screen')).toBeNull();

    // A match arrives.
    rerender(
      <StoreProvider>
        <Harness game={mockGame()} />
      </StoreProvider>,
    );
    expect(container.querySelector('.game-screen')).toBeTruthy();

    // State changes on the next turn — this is where a bad hook order throws.
    rerender(
      <StoreProvider>
        <Harness game={mockGame({ deckCount: 60 })} />
      </StoreProvider>,
    );
    expect(container.querySelector('.game-screen')).toBeTruthy();
  });

  it('renders a match whose effect zone is empty and then fills', () => {
    const empty = mockGame({ rules: [] });
    const { rerender, container } = render(
      <StoreProvider>
        <Harness game={empty} />
      </StoreProvider>,
    );
    expect(container.querySelectorAll('.area-B').length).toBe(1);
    rerender(
      <StoreProvider>
        <Harness
          game={mockGame({
            rules: [
              {
                uid: 'r1',
                ruleId: 'color-prison',
                creatorId: 'op',
                creatorName: 'Op',
                targetIds: ['me'],
                data: {},
              },
            ] as never,
          })}
        />
      </StoreProvider>,
    );
    expect(container.querySelectorAll('.area-B').length).toBe(1);
  });
});
