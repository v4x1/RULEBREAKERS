// @vitest-environment jsdom
/**
 * Targeted curses ask who to curse, and you can aim one at yourself. The
 * chooser offers every player still in the match, yourself included, marked
 * clearly so it is never picked by mistake.
 *
 * Goblin's Touch hits every player, so it asks nothing. Rewards are not aimed
 * (they attach to the player who plays them) and chaos points at other people,
 * so neither should offer you as a target.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame, skipDealAnimation } from './helpers/game-harness';
import type { ClientGameState } from '../shared/types';
import { RULE_DEFS } from '../shared/catalogue';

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

/** A hand holding one targeted curse, playable. */
const curseGame = (over: Partial<ClientGameState> = {}) =>
  mockGame({
    youHand: [{ uid: 'g1', defId: 'r:heavy-toll' }],
    canPlay: { g1: true },
    ...over,
  });

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe("Goblin's Touch", () => {
  it('affects the whole table and asks for no target', () => {
    const def = RULE_DEFS['goblins-touch'];
    expect(def.scope).toBe('global');
    expect(def.needs).toBe('none');
    expect(def.text).toMatch(/every player/i);
  });
});

describe('a targeted curse asks who to curse', () => {
  it('opens a chooser that includes you', () => {
    const { container } = renderGame(curseGame());
    // pick the card up, then confirm it like any break card
    fireEvent.click(container.querySelector('.hand-card')!);
    fireEvent.click(screen.getByText('Play it'));

    expect(screen.getByText('Choose who to curse')).toBeTruthy();
    // you are one of the answers, and you are labelled as such
    const you = screen.getByText('Me (you)');
    expect(you).toBeTruthy();
    // the opponent is still there too
    expect(screen.getAllByText('Opponent').some((el) => el.closest('.target-panel'))).toBe(true);
  });

  it('marks yourself so it cannot be picked by accident', () => {
    const { container } = renderGame(curseGame());
    fireEvent.click(container.querySelector('.hand-card')!);
    fireEvent.click(screen.getByText('Play it'));
    const you = screen.getByText('Me (you)').closest('button') as HTMLElement;
    expect(you.title).toMatch(/yourself/i);
    // a visible outline, not just a title
    expect(you.classList.contains('self')).toBe(true);
  });

  it('puts yourself last, after the other players', () => {
    const { container } = renderGame(curseGame());
    fireEvent.click(container.querySelector('.hand-card')!);
    fireEvent.click(screen.getByText('Play it'));
    const names = [...document.querySelectorAll('.target-panel button')]
      .map((b) => b.textContent?.trim() ?? '')
      .filter((t) => t === 'Me (you)' || t === 'Opponent');
    expect(names[names.length - 1]).toBe('Me (you)');
  });
});

describe('only curses offer you as a target', () => {
  it('a reward does not ask at all, and never lists you', () => {
    // Shield is a reward: it attaches to the player who plays it.
    const { container } = renderGame(
      mockGame({
        youHand: [{ uid: 's1', defId: 'r:shield' }],
        canPlay: { s1: true },
      }),
    );
    fireEvent.click(container.querySelector('.hand-card')!);
    fireEvent.click(screen.getByText('Play it'));
    // no chooser: the reward is simply taken
    expect(screen.queryByText('Choose who to curse')).toBeNull();
    expect(screen.queryByText('Me (you)')).toBeNull();
  });
});
