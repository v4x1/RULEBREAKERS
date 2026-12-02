// @vitest-environment jsdom
/**
 * Break cards come to the middle before they are played.
 *
 * Curses, rewards and chaos used to fire on a single click of a small card:
 * too easy to fire by accident, and too small to read the rule you were about
 * to unleash. Picking one up — now out of the same hand as everything else —
 * brings it to the centre of the screen, large, with what it does, and nothing
 * reaches the server until the player confirms.
 *
 * The tests assert the two halves that matter: the card really is shown before
 * any action is sent, and cancelling sends nothing at all.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { mockGame, skipDealAnimation } from './helpers/game-harness';

const here = path.resolve(__dirname, '..');
const tableCss = readFileSync(path.join(here, 'src/styles/viewer.css'), 'utf8');

function rulesFor(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'g');
  return [...tableCss.matchAll(re)].map((m) => m[1]);
}

/**
 * The harness store is a fake, so `act` is replaced on the live context: this
 * records what the screen would have sent.
 */
function Harness({ game, onAct }: { game: ClientGameState; onAct: (p: unknown) => void }) {
  const store = useStore();
  if (!store.game) (store as unknown as { game: ClientGameState }).game = game;
  (store as unknown as { act: (p: unknown) => Promise<{ ok: boolean }> }).act = async (p) => {
    onAct(p);
    return { ok: true };
  };
  return <GameScreen />;
}

/** The break cards in the hand, in the order they are dealt. */
const breaksInHand = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('.hand-card.is-break')];

const renderWithSpy = (over: Partial<ClientGameState> = {}) => {
  const sent: unknown[] = [];
  const game = mockGame(over);
  const utils = render(
    <StoreProvider>
      <Harness game={game} onAct={(p) => sent.push(p)} />
    </StoreProvider>,
  );
  return { ...utils, sent };
};

afterEach(cleanup);

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('break cards are held up before they are played', () => {
  it('brings a chaos card to the middle of the screen, not to the table', () => {
    const { sent, container } = renderWithSpy();
    // the fixture's second break is Mass Draw, a chaos card
    fireEvent.click(breaksInHand(container)[1]);

    // shown, large, with no box around it, in the centre layer — and nothing sent yet
    expect(container.querySelector('.card-viewer')).toBeTruthy();
    expect(container.querySelector('.card-viewer .card.huge')).toBeTruthy();
    expect(container.querySelector('.break-name')?.textContent).toBe('Mass Draw');
    expect(container.querySelector('.break-text')?.textContent).toMatch(/every opponent draws 2 cards/i);
    expect(sent).toEqual([]);
  });

  it('sends the play only when the player confirms', () => {
    const { sent, container, getByText } = renderWithSpy({
      canPlay: { h1: true, h2: true, h3: true },
    });
    fireEvent.click(breaksInHand(container)[1]);
    expect(sent).toEqual([]);

    fireEvent.click(getByText('Play it'));
    expect(sent).toEqual([{ type: 'play', cardUid: 'h3' }]);
    expect(container.querySelector('.card-viewer')).toBeNull();
  });

  it('sends nothing at all when the card is put back', () => {
    const { sent, container, getByText } = renderWithSpy({
      canPlay: { h1: true, h2: true, h3: true },
    });
    fireEvent.click(breaksInHand(container)[1]);
    fireEvent.click(getByText('Put it back'));
    expect(sent).toEqual([]);
    expect(container.querySelector('.card-viewer')).toBeNull();
  });

  it('stops a break card that cannot be played yet at the card itself', () => {
    const { sent, container } = renderWithSpy({ isYourTurn: false, canPlay: {} });
    fireEvent.click(breaksInHand(container)[0]);
    expect(sent).toEqual([]);
    expect(container.querySelector('.card-viewer')).toBeNull();
  });

  it('hands a targeted curse on to the target chooser', () => {
    const { sent, container, getByText } = renderWithSpy({
      canPlay: { h1: true, h2: true, h3: true },
    });
    // the fixture's first break is Color Prison: a curse needing a target
    fireEvent.click(breaksInHand(container)[0]);
    fireEvent.click(getByText('Play it'));
    // the confirm closes and the target chooser takes over
    expect(container.querySelector('.break-view')).toBeNull();
    // a curse asks who to curse, and offers you as one of the answers
    expect(screen.getByText('Choose who to curse')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('places the layer over the table, centred, not in a corner', () => {
    const [layer] = rulesFor('.card-viewer');
    expect(layer).toMatch(/position:\s*fixed/);
    expect(layer).toMatch(/inset:\s*0/);
    expect(layer).toMatch(/place-items:\s*center/);
    // the card stands on its own, with the choices stacked underneath it
    const [stage] = rulesFor('.card-viewer-stage');
    expect(stage).toMatch(/display:\s*flex/);
    expect(stage).toMatch(/flex-direction:\s*column/);
  });
});
