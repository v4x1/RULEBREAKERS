// @vitest-environment jsdom
import { describe, expect, it, beforeAll, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React from 'react';

// Socket.IO needs a server; the UI tests only check rendering and local flow.
vi.mock('../src/lib/socket', () => ({
  getSocket: () => ({ on: () => {}, off: () => {}, emit: () => {}, connected: false }),
  emitAck: async () => ({ ok: false, error: 'OFFLINE' }),
  getMode: () => 'server',
  currentHost: () => 'test.local',
  serverUrl: () => undefined,
  TRANSPORT_EVENT: 'rb:transport',
}));

import { StoreProvider, useStore } from '../src/lib/store';
import App from '../src/App';
import { GameScreen } from '../src/screens/GameScreen';
import { HowToScreen } from '../src/screens/HowToScreen';
import { SettingsScreen } from '../src/screens/SettingsScreen';
import { ResultScreen } from '../src/screens/ResultScreen';
import { CardView } from '../src/components/Card';
import { TableArt } from '../src/components/TableArt';
import { mockGame, skipDealAnimation } from './helpers/game-harness';
import { AvatarView } from '../src/components/Avatar';
import { buildBaseDeck, SHADOW_PACK } from '../shared/catalogue';
import type { ClientGameState } from '../shared/types';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }),
  });
  window.HTMLElement.prototype.scrollIntoView = () => {};
});

/** Renders a component with a store pre-populated with a fake game. */
function GameHarness({ game }: { game: ClientGameState }) {
  const store = useStore();
  // mutate through an effect-free render path
  if (!store.game) {
    (store as unknown as { game: ClientGameState }).game = game;
  }
  return <GameScreen />;
}

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('UI smoke tests', () => {
  it('renders the main menu with the supplied logo', () => {
    render(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    const logo = screen.getByAltText('RULEBREAKERS') as HTMLImageElement;
    // The logo is imported through the bundler, so the URL is hashed and
    // respects the deploy base path (e.g. GitHub Pages project sites).
    expect(logo.src).toContain('logo');
    expect(logo.getAttribute('alt')).toBe('RULEBREAKERS');
    // Main menu: logo + three labelled action buttons.
    expect(screen.getByRole('button', { name: /^Play/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /How to play/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Settings/ })).toBeTruthy();
    expect(document.querySelectorAll('.menu-action').length).toBe(3);
    // The old stat chips and tagline were removed on request.
    expect(screen.queryByText('2–8 players')).toBeNull();
    expect(screen.queryByText(/ruin your friends/i)).toBeNull();
    cleanup();
  });

  it('walks from the menu to the play screen', () => {
    render(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Play/ }));
    expect(screen.getByText('Create Room')).toBeTruthy();
    expect(screen.getByText('Join Room')).toBeTruthy();
    cleanup();
  });

  it('renders the play menu, identity form and go back', () => {
    render(
      <StoreProvider>
        <App />
      </StoreProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Play/ }));
    fireEvent.click(screen.getByText('Create Room'));
    expect(screen.getByText('Your identity')).toBeTruthy();
    expect(screen.getByLabelText('Nickname')).toBeTruthy();
    fireEvent.click(screen.getByText('✕'));
    expect(screen.getByText('Join Room')).toBeTruthy();
    cleanup();
  });

  it('renders the how-to-play sections with real card previews', () => {
    render(
      <StoreProvider>
        <HowToScreen />
      </StoreProvider>,
    );
    expect(screen.getAllByText('The basics').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dark Curse').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Breakdown').length).toBeGreaterThan(0);
    // every curse and reward in the printed deck is listed, with its rule and its card
    expect(screen.getByText('Color Prison')).toBeTruthy();
    expect(screen.getByText('Lucky Exit')).toBeTruthy();
    expect(document.querySelectorAll('#howto-curses .ht-thumb img').length).toBeGreaterThanOrEqual(8);
    cleanup();
  });

  it('renders settings with working toggles', () => {
    render(
      <StoreProvider>
        <SettingsScreen />
      </StoreProvider>,
    );
    const music = screen.getByRole('switch', { name: 'Music' });
    expect(music.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(music);
    expect(music.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('slider', { name: 'Music volume' })).toBeTruthy();
    const sfx = screen.getByRole('switch', { name: 'Sound effects' });
    expect(sfx.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sfx);
    expect(sfx.getAttribute('aria-checked')).toBe('false');
    cleanup();
  });

  it('renders every card in the catalogue without crashing', () => {
    const deck = [...buildBaseDeck('extended'), ...SHADOW_PACK];
    const { container } = render(
      <div>
        {deck.map((d) => (
          <CardView key={d.id} card={{ uid: d.id, defId: d.id }} size="small" showText />
        ))}
      </div>,
    );
    expect(container.querySelectorAll('.card').length).toBe(deck.length);
    // Every card has a face. The name and number are painted into the image now
    // rather than printed as DOM text, so "not blank" means "has its art".
    const empty = Array.from(container.querySelectorAll('.card')).filter(
      (c) => !c.querySelector('img.card-art'),
    );
    expect(empty.length).toBe(0);
    // ...and the card still names itself for screen readers and tooltips.
    const untitled = Array.from(container.querySelectorAll('.card')).filter(
      (c) => !(c.getAttribute('title') ?? '').trim(),
    );
    expect(untitled.length).toBe(0);
    cleanup();
  });

  it('shows an uploaded picture, and a silhouette when there is none', () => {
    const { container } = render(
      <div>
        <AvatarView avatar={{ kind: 'upload', data: 'data:image/png;base64,AAA' }} />
        <AvatarView avatar={{ kind: 'none' }} />
      </div>,
    );
    expect(container.querySelectorAll('img').length).toBe(1);
    expect(container.querySelectorAll('.avatar-placeholder').length).toBe(1);
    cleanup();
  });

  it('renders the illustrated table with painted seat anchors', () => {
    const { container } = render(
      <TableArt blackActive={false} seats={[{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 50, y: 92 }]} />,
    );
    expect(container.querySelector('svg.table-svg')).toBeTruthy();
    // three painted seat plates
    const anchors = container.querySelectorAll('.seat-anchor');
    expect(anchors.length).toBe(3);
    cleanup();
  });

  it('renders the game screen for a live match', () => {
    const { container } = render(
      <StoreProvider>
        <GameHarness game={mockGame()} />
      </StoreProvider>,
    );
    expect(container.querySelector('.game-screen')).toBeTruthy();
    // One hand: the number, the curse and the chaos all in the same fan.
    const hand = container.querySelectorAll('.hand-card');
    expect(hand.length).toBe(3);
    // The breaks are still marked as breaks, and are not in a second rail.
    expect(container.querySelectorAll('.hand-card.is-break').length).toBe(2);
    expect(container.querySelector('.side-pillar')).toBeNull();
    expect(container.querySelector('.area-A')).toBeTruthy();
    expect(container.querySelector('.area-B')).toBeTruthy();
    // the effect zone caption is painted by CSS, so assert on structure
    expect(container.querySelectorAll('.area-B .effect-list').length).toBe(1);
    // Opponents are a column with readable hands, not a squeezed horseshoe.
    expect(container.querySelectorAll('.opponent').length).toBeGreaterThan(0);
    expect(container.querySelector('.table-svg')).toBeNull();
    cleanup();
  });

  it('renders the result screen rankings', () => {
    const game = mockGame({
      phase: 'ended',
      winners: [
        { playerId: 'op', place: 1 },
        { playerId: 'me', place: 2 },
      ],
    });
    render(
      <StoreProvider>
        <GameHarness game={game} />
      </StoreProvider>,
    );
    expect(screen.getByText('Match over')).toBeTruthy();
    expect(screen.getByText('#1')).toBeTruthy();
    expect(screen.getByText('#2')).toBeTruthy();
    cleanup();
  });
});

describe('Result screen standalone', () => {
  it('renders without a game gracefully', () => {
    render(
      <StoreProvider>
        <ResultScreen />
      </StoreProvider>,
    );
    expect(document.body.textContent).toBe('');
    cleanup();
  });
});
