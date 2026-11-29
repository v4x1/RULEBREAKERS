// @vitest-environment jsdom
/**
 * The steal picker and the deal.
 *
 * Two reported problems, both about the table lying to you:
 *
 *  - Steal One took a random card, so "I want to be able to choose the card I
 *    want to steal… I'm gonna guess a card and pick it up" was impossible.
 *  - The deal flew duplicate cards over hands that were already full, so it
 *    showed you nothing you had not already seen.
 *
 * These tests pin the fixes: the picker renders the victim's hand face down,
 * one target per card, and can only ever send an INDEX (it never sees a face);
 * and during a deal the hands start empty and grow one card at a time.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { StoreProvider } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame } from './helpers/game-harness';
import type { ClientGameState, Pending } from '../shared/types';

const act = vi.fn(async () => ({ ok: true }));
const seen: { state: ClientGameState | null } = { state: null };

vi.mock('../src/lib/store', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/store')>('../src/lib/store');
  const React2 = await import('react');
  return {
    ...actual,
    StoreProvider: ({ children }: { children: React.ReactNode }) =>
      React2.createElement(actual.StoreProvider, null, children),
    useStore: () => ({
      game: seen.state,
      act,
      gesture: () => {},
      leaveRoom: () => {},
      pushToast: () => {},
      settings: {
        sfx: false,
        animations: true,
        reducedMotion: false,
        masterVolume: 0,
        sfxVolume: 0,
        showTooltips: true,
        cardScale: 'normal',
        nickname: '',
      },
      fx: null,
      lastEvents: [],
      toasts: [],
      dismissToast: () => {},
    }),
  };
});

function withPending(pending: Pending): ClientGameState {
  const g = mockGame();
  return {
    ...g,
    pending: pending as unknown as ClientGameState['pending'],
    youId: 'p0',
    turnState: { playerId: 'p1', playsLeft: 1, drew: false } as ClientGameState['turnState'],
  };
}

beforeEach(() => {
  act.mockClear();
  vi.useRealTimers();
});

describe('choosing which card to steal', () => {
  it('lays out every card in the victim’s hand, face down', () => {
    seen.state = withPending({
      id: 'p1',
      type: 'choose-hand-card',
      playerId: 'p0',
      targetId: 'p1',
      count: 5,
      reason: 'Pick a card to take.',
      age: 0,
    } as Pending);

    const { container } = render(
      <StoreProvider>
        <GameScreen />
      </StoreProvider>,
    );

    const cards = container.querySelectorAll('.steal-card');
    expect(cards).toHaveLength(5);
    // Every one is a back: the choice is blind on both sides of the wire.
    cards.forEach((c) => expect(c.querySelector('.card-back')).toBeTruthy());
  });

  it('sends the card’s index and nothing else', async () => {
    seen.state = withPending({
      id: 'p1',
      type: 'choose-hand-card',
      playerId: 'p0',
      targetId: 'p1',
      count: 4,
      reason: 'Pick a card to take.',
      age: 0,
    } as Pending);

    render(
      <StoreProvider>
        <GameScreen />
      </StoreProvider>,
    );

    const third = document.querySelectorAll('.steal-card')[2] as HTMLElement;
    fireEvent.click(third);

    // A short beat for "you took that one", then the choice goes out.
    await waitFor(() => expect(act).toHaveBeenCalled(), { timeout: 2000 });
    expect(act).toHaveBeenCalledWith({ type: 'choose-hand-card', index: 2 });
    const payload = JSON.stringify(act.mock.calls[0][0]);
    // No defId ever leaves the client: it is a guess, not a reveal.
    expect(payload).not.toContain('defId');
    expect(payload).not.toContain('n:');
    expect(payload).not.toContain('a:');
  });

  it('lifts the card under the pointer so the owner sees the hover', () => {
    seen.state = withPending({
      id: 'p1',
      type: 'choose-hand-card',
      playerId: 'p0',
      targetId: 'p1',
      count: 3,
      reason: 'Pick a card to take.',
      age: 0,
    } as Pending);

    render(
      <StoreProvider>
        <GameScreen />
      </StoreProvider>,
    );

    const second = document.querySelectorAll('.steal-card')[1] as HTMLElement;
    // Hovering is CSS motion only — it must not change the DOM state, because
    // a state change would also drag in the pick style (ring + sound).
    fireEvent.mouseEnter(second);
    expect(second.className).not.toContain('is-hover');
    expect(second.className).not.toContain('is-picked');
    fireEvent.mouseLeave(second);
    expect(second.className).not.toContain('is-hover');
  });
});

describe('the opening deal', () => {
  it('starts from empty hands and fills them one card at a time', async () => {
    const g = mockGame();
    // Enough cards in the hand to see the difference between "dealt" and "not".
    seen.state = { ...g, youId: 'p0' };
    const before = seen.state.youHand.length;
    expect(before).toBeGreaterThan(2);

    const { container } = render(
      <StoreProvider>
        <GameScreen />
      </StoreProvider>,
    );

    // The very first frame: the deal is running and the hands are empty.
    expect(container.querySelector('.deal-layer')).toBeTruthy();
    expect(container.querySelectorAll('.hand-card')).toHaveLength(0);
    expect(container.querySelector('.hand-empty')).toBeTruthy();

    // Cards arrive while the deal is still running — that is the "each card
    // goes to the player's hand" the animation is supposed to show.
    await waitFor(
      () => expect(container.querySelectorAll('.hand-card').length).toBeGreaterThan(0),
      { timeout: 8000 },
    );
    expect(container.querySelector('.deal-layer')).toBeTruthy();

    // And it ends with the whole hand, no duplicates.
    await waitFor(
      () => expect(container.querySelectorAll('.hand-card')).toHaveLength(before),
      { timeout: 15000 },
    );
    await waitFor(() => expect(container.querySelector('.deal-layer')).toBeNull(), {
      timeout: 5000,
    });
  }, 30000);
});
