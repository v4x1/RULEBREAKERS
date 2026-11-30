// @vitest-environment jsdom
/**
 * Watching somebody else choose.
 *
 * The table showed five face-down cards and a "+2" badge for the rest, so a
 * hand of seven looked like a hand of five, and nothing on the screen moved when
 * a player picked a card up. You could not tell that an opponent was thinking,
 * let alone which card they were reaching for.
 *
 * What is now visible: every card in their hand, held in a small arch like your
 * own fan; the card they commit rises and takes a lime ring. A card they are
 * merely *pointing at* does nothing at all — hover is silent on this table.
 * What is *not* visible, and must never be: the face.
 * The wire carries a position (`at`) and a posture (`hover` / `holding`) — no
 * defId, no colour, no number — and the receiving side draws it on its own fan
 * of plain backs.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ClientGameState } from '../shared/types';
import { StoreProvider, useStore } from '../src/lib/store';
import { GameScreen } from '../src/screens/GameScreen';
import { GameEngine, toClientState } from '../server/engine';
import { LocalHost } from '../src/lib/localHost';
import { GameHost, type Transport } from '../server/host';
import { mockGame, skipDealAnimation } from './helpers/game-harness';

const tableCss = readFileSync(path.resolve(__dirname, '../src/styles/table.css'), 'utf8');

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

/** Two players, the opponent holding `handCount` cards. */
function withOpponent(handCount: number, gesture?: { at: number; kind: 'hover' | 'holding' }): ClientGameState {
  const base = mockGame();
  const players = base.players.map((p) =>
    p.id === 'op' ? { ...p, handCount, gesture: gesture ? { of: handCount, ...gesture } : undefined } : p,
  );
  return { ...base, players } as never;
}

const backs = (container: HTMLElement) =>
  [...container.querySelectorAll('.opponent-hand .card-back')] as HTMLElement[];

// The deal blanks every hand while it runs; these suites assert full hands.
skipDealAnimation();

describe('an opponent\u2019s hand on screen', () => {
  it('draws every card, never a "+2" stand-in for the rest', () => {
    for (const handCount of [3, 5, 7, 9, 12]) {
      const { container, unmount } = renderGame(withOpponent(handCount));
      expect({ handCount, drawn: backs(container).length }).toEqual({ handCount, drawn: handCount });
      expect(container.querySelector('.hand-more')).toBeNull();
      unmount();
    }
  });

  it('holds them in an arch: the middle of the fan rides higher than the ends', () => {
    const { container } = renderGame(withOpponent(7));
    const cards = backs(container);
    const lift = (el: HTMLElement) => parseFloat(el.style.getPropertyValue('--l'));
    const mid = lift(cards[3]);
    expect(mid).toBeLessThan(0); // raised
    expect(lift(cards[0])).toBe(0); // ends on the baseline
    expect(lift(cards[6])).toBe(0);
    // ...and they fan: the ends tilt away from each other.
    const rot = (el: HTMLElement) => parseFloat(el.style.getPropertyValue('--r'));
    expect(rot(cards[0])).toBeLessThan(0);
    expect(rot(cards[6])).toBeGreaterThan(0);
  });

  it('keeps every card of a big hand whole, by shrinking the fan', () => {
    // Every card is drawn now, so the fan must fit the hand instead of the
    // other way round: the slice each card leaves showing tightens as the hand
    // grows, and once the fan would overflow the seat the whole thing scales.
    const fan = (count: number) => {
      const { container, unmount } = renderGame(withOpponent(count));
      const cards = backs(container);
      const row = container.querySelector('.opponent-hand') as HTMLElement;
      const out = {
        // what stays visible of an 88px card after the next one overlaps it
        slice: 88 + parseFloat(cards[1].style.marginLeft),
        scale: parseFloat(row.style.getPropertyValue('--fan-scale')),
      };
      unmount();
      return out;
    };
    const five = fan(5);
    const nine = fan(9);
    const twelve = fan(12);
    // More cards means less of each one showing.
    expect(nine.slice).toBeLessThanOrEqual(five.slice);
    expect(twelve.slice).toBeLessThanOrEqual(nine.slice);
    expect(twelve.slice).toBeLessThan(five.slice);
    // A hand of five is drawn big; a brutal hand is packed tighter before it is
    // scaled down. The panel is wider than the fan now, so twelve cards fit by
    // overlap alone and only a genuinely huge hand shrinks.
    expect(five.scale).toBe(1);
    expect(nine.scale).toBe(1);
    expect(twelve.scale).toBeLessThanOrEqual(1);
    // A hand past what overlap can fit is scaled, never clipped.
    expect(fan(20).scale).toBeLessThan(twelve.scale);
    // Whatever the size, the fan never exceeds the seat it sits in.
    for (const count of [5, 9, 12, 20]) {
      const { scale, slice } = fan(count);
      const width = (88 + slice * (count - 1)) * scale;
      // (a hair of slack: the slice is a repeating fraction)
      expect({ count, fits: width <= 206.5 }).toEqual({ count, fits: true });
    }
  });

  it('draws nothing at all when someone points at a card', () => {
    // Pointing is silence, on your own hand and across the table: no ring, no
    // lift, no seat flare, no sound. The old hover gesture did all four, which
    // made a resting pointer look exactly like a play.
    const { container } = renderGame(withOpponent(6, { at: 2, kind: 'hover' }));
    const cards = backs(container);
    // Not even a class: a pointed card is drawn exactly like an idle one.
    expect(cards[2].className).not.toMatch(/is-hover|is-holding|is-pointed/);
    expect(cards[2].style.getPropertyValue('--hold')).toBe('0');
    // ...and it does not come forward in the stack either.
    expect(cards[2].style.zIndex).toBe('2');
    for (const back of cards) {
      expect(back.style.getPropertyValue('--hold')).toBe('0');
      expect(back.className).not.toMatch(/is-hover|is-holding|is-pointed/);
    }
    const seat = container.querySelector('.opponent') as HTMLElement;
    expect(seat.getAttribute('data-gesture')).toBe('hover');
    // ...and the seat itself does not react to a hover.
    expect(tableCss).not.toMatch(/data-gesture='hover'/);
  });

  it('raises and rings only the card they are holding up', () => {
    const { container } = renderGame(withOpponent(6, { at: 4, kind: 'holding' }));
    const cards = backs(container);
    expect(cards[4].className).toContain('is-holding');
    // Holding is the committed move, so this one does rise.
    expect(cards[4].style.getPropertyValue('--hold')).toBe('1');
    expect(cards[3].style.getPropertyValue('--hold')).toBe('0');
    // The held card sits on top of the fan, not buried behind the next one.
    expect(Number(cards[4].style.zIndex)).toBeGreaterThan(Number(cards[5].style.zIndex));
  });

  it('flips the cards that are already on the table for Open Book', () => {
    // "I want his main cards to be flipped. Like I can see them from there. No
    // need for an effect under his cards." The hand was drawn in full and then
    // a second strip of tiny faces was drawn underneath it, so the hand you
    // were looking at was still face down.
    const base = withOpponent(5);
    const target = base.players.find((p) => p.id === 'op')!;
    const revealed = ['n:red:7', 'a:blue:skip', 'n:green:0'].map((defId, i) => ({
      uid: `rv${i}`,
      defId,
    }));
    const game = {
      ...base,
      players: base.players.map((p) => (p.id === 'op' ? { ...p, revealed } : p)),
    } as never;
    const { container } = renderGame(game);

    // No second row: the hand itself is what opens.
    expect(container.querySelector('.revealed-row')).toBeNull();
    // (my own hand is in the HUD, so scope to the seat's fan)
    // `.reveal-face` is a `.card.card-back` too, so count the slots rather
    // than every card in the fan.
    const slots = [
      ...container.querySelectorAll('.seats-ring .opponent-hand .reveal-slot'),
    ] as HTMLElement[];
    expect(slots.length).toBe(5);
    // The first three are open, and each carries the face inside the card.
    expect(slots[0].className).toContain('is-open');
    expect(slots[2].className).toContain('is-open');
    expect(slots[3].className).not.toContain('is-open');
    expect(slots[0].querySelectorAll('.reveal-face').length).toBe(1);
    expect(slots[3].querySelector('.reveal-face')).toBeNull();
  });

  it('shows nothing while nobody is choosing', () => {
    const { container } = renderGame(withOpponent(6));
    expect(container.querySelector('.card-back.is-holding')).toBeNull();
    expect((container.querySelector('.opponent') as HTMLElement).getAttribute('data-gesture')).toBeNull();
  });

  it('still shows no faces at all', () => {
    const { container } = renderGame(withOpponent(6, { at: 1, kind: 'holding' }));
    for (const back of backs(container)) {
      expect(back.classList.contains('card-back')).toBe(true);
      // The painted back IS an image now, so "no face" means "the back's image
      // and nothing else": no face art, no printed number, no corner label.
      expect(back.querySelector('.card-art:not(.card-back-art)')).toBeNull();
      expect(back.querySelector('.big-number, .corner')).toBeNull();
      const img = back.querySelector('img');
      if (img) expect(img.className).toContain('card-back-art');
    }
  });
});

describe('the gesture on the wire', () => {
  /** A real engine, so the hand sizes and clipping are the real ones. */
  function engine() {
    return GameEngine.create('GEST1', [
      { id: 'p0', name: 'A' },
      { id: 'p1', name: 'B' },
    ], {}, 7);
  }

  it('records a position and a posture, and nothing else', () => {
    const e = engine();
    expect(e.setGesture('p0', { at: 3, kind: 'holding' })).toBe(true);
    const snap = toClientState(e, 'p1');
    const p0 = snap.players.find((p) => p.id === 'p0')!;
    expect(p0.gesture).toEqual({ at: 3, of: 7, kind: 'holding' });
    // The only keys on the wire are position, size, posture. No card identity.
    expect(Object.keys(p0.gesture!).sort()).toEqual(['at', 'kind', 'of']);
    expect(JSON.stringify(p0.gesture)).not.toMatch(/defId|n:|a:|r:|c:/);
    // And the viewer's own snapshot still refuses to carry the other hand.
    expect(p0.hand).toBeUndefined();
  });

  it('clamps an out-of-range index instead of pointing past the hand', () => {
    const e = engine();
    e.setGesture('p0', { at: 99, kind: 'hover' });
    expect(toClientState(e, 'p1').players.find((p) => p.id === 'p0')!.gesture!.at).toBe(6);
    e.setGesture('p0', { at: -4, kind: 'hover' });
    expect(toClientState(e, 'p1').players.find((p) => p.id === 'p0')!.gesture!.at).toBe(0);
  });

  it('clears, ignores unknown players, and never bumps the version', () => {
    const e = engine();
    const v = e.state.version;
    e.setGesture('p0', { at: 1, kind: 'hover' });
    e.setGesture('p0', { at: 2, kind: 'hover' });
    expect(e.state.version).toBe(v);
    // A repeat of the same posture is a no-op, not a broadcast storm.
    expect(e.setGesture('p0', { at: 2, kind: 'hover' })).toBe(false);
    expect(e.setGesture('ghost', { at: 0, kind: 'hover' })).toBe(false);
    expect(e.setGesture('p0', null)).toBe(true);
    expect(toClientState(e, 'p1').players.find((p) => p.id === 'p0')!.gesture).toBeUndefined();
  });

  it('never decides a move: the turn is exactly where it was', () => {
    const e = engine();
    const before = { turn: e.state.turnState.playerId, phase: e.state.phase, count: e.state.players[0].hand.length };
    e.setGesture('p0', { at: 2, kind: 'holding' });
    expect({ turn: e.state.turnState.playerId, phase: e.state.phase, count: e.state.players[0].hand.length }).toEqual(
      before,
    );
  });
});

describe('the gesture through a real host', () => {
  function ack(h: LocalHost, event: string, payload?: unknown): Promise<Record<string, unknown>> {
    return new Promise((resolve) => h.emit(event, payload, (r: Record<string, unknown>) => resolve(r)));
  }

  it('relays one player\u2019s hover to the other, with no card in it', async () => {
    const pushes: ClientGameState[] = [];
    const host = new LocalHost();
    host.on('game:state', ((p: { state: ClientGameState }) => pushes.push(p.state)) as never);
    host.connect();
    await ack(host, 'room:create', { name: 'A', avatar: { kind: 'none' } });
    await ack(host, 'lobby:addBot');
    await ack(host, 'lobby:start', { startingHand: 7, cursePool: 'classic' });

    const mine = pushes[pushes.length - 1];
    const card = mine.youHand[2];
    // What the screen sends on mouseenter: the uid is resolved to a position
    // host-side, so the uid itself never reaches another client.
    await ack(host, 'game:action', { type: 'gesture', cardUid: card.uid, kind: 'hover' });
    const after = pushes[pushes.length - 1];
    const me = after.players.find((p) => p.id === after.youId)!;
    expect(me.gesture).toEqual({ at: 2, of: 7, kind: 'hover' });

    await ack(host, 'game:action', { type: 'gesture', cardUid: card.uid, kind: 'holding' });
    const held = pushes[pushes.length - 1].players.find((p) => p.id === after.youId)!;
    expect(held.gesture!.kind).toBe('holding');

    // Clearing it leaves nothing behind.
    await ack(host, 'game:action', { type: 'gesture', kind: 'clear' });
    expect(pushes[pushes.length - 1].players.find((p) => p.id === after.youId)!.gesture).toBeUndefined();
  });

  it('does not turn a gesture into a move', async () => {
    const pushes: ClientGameState[] = [];
    const host = new LocalHost();
    host.on('game:state', ((p: { state: ClientGameState }) => pushes.push(p.state)) as never);
    host.connect();
    await ack(host, 'room:create', { name: 'A', avatar: { kind: 'none' } });
    await ack(host, 'lobby:addBot');
    await ack(host, 'lobby:start', { startingHand: 7, cursePool: 'classic' });
    const before = pushes[pushes.length - 1];
    await ack(host, 'game:action', { type: 'gesture', cardUid: before.youHand[0].uid, kind: 'holding' });
    const after = pushes[pushes.length - 1];
    // Same hand, same turn, same version: a finger moved, nothing was played.
    expect(after.youHand.map((c) => c.uid)).toEqual(before.youHand.map((c) => c.uid));
    expect(after.turnState).toEqual(before.turnState);
    expect(after.version).toBe(before.version);
  });
});

describe('bots are watchable', () => {
  const host = readFileSync(path.resolve(__dirname, '../server/host.ts'), 'utf8');

  it('holds a card up during its think pause, without hovering', () => {
    const fn = host.slice(host.indexOf('private animateBotChoice'), host.indexOf('private clearBotGestures'));
    // A held card is the committed choice. The old left-to-right hover sweep
    // is gone: nothing on the table animates just because a pointer moved.
    expect(fn).toMatch(/kind: 'holding'/);
    expect(fn).not.toMatch(/kind: 'hover'/);
    // a bot's gesture is a gesture: position, never a card
    expect(fn).not.toMatch(/defId|cardUid/);
  });

  it('clears the gesture when the move lands, so nothing points at a stale hand', () => {
    expect(host).toMatch(/engine\.botTurn\(pid\);\s*\n\s*engine\.setGesture\(pid, null\);/);
  });

  it('does not animate for an empty audience', () => {
    const fn = host.slice(host.indexOf('private animateBotChoice'), host.indexOf('private clearBotGestures'));
    expect(fn).toMatch(/!p\.isBot && p\.connected/);
  });
});
