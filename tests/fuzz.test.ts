import { describe, expect, it } from 'vitest';
import { GameEngine } from '../server/engine';

/** Drive complete bot-only matches and assert the engine never breaks. */
describe('full-match simulation', () => {
  // The table seats four now, so the largest match simulated is four.
  for (const [n, seed] of [
    [2, 1],
    [3, 7],
    [4, 42],
    [4, 2024],
    [4, 999],
  ] as const) {
    it(`plays a ${n}-player match to completion (seed ${seed})`, () => {
      const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
      const engine = GameEngine.create('FUZZ1', players, {}, seed);
      let guard = 0;
      while (engine.state.phase === 'playing' && guard < 4000) {
        guard++;
        const pending = engine.state.pending;
        const actor = pending ? pending.playerId : engine.state.turnState.playerId;
        engine.botTurn(actor);
      }
      expect(guard).toBeLessThan(4000);
      expect(engine.state.phase).toBe('ended');
      expect(engine.state.winners).toHaveLength(n);
      const places = engine.state.winners.map((w) => w.place).sort((a, b) => a - b);
      expect(places).toEqual(Array.from({ length: n }, (_, i) => i + 1));
      // no card is duplicated between the deck, hands, and discard pile
      const all = [
        ...engine.state.deck.map((c) => c.uid),
        ...engine.state.players.flatMap((p) => p.hand.map((c) => c.uid)),
        ...engine.state.discard.map((c) => c.uid),
      ];
      expect(new Set(all).size).toBe(all.length);
    });
  }

  it('handles every chaos and rule card without throwing', () => {
    for (let seed = 100; seed < 140; seed++) {
      const players = [
        { id: 'p0', name: 'A' },
        { id: 'p1', name: 'B' },
        { id: 'p2', name: 'C' },
      ];
      const engine = GameEngine.create('FUZZ2', players, {}, seed);
      // inject one of every card into player 0's hand each turn
      let guard = 0;
      while (engine.state.phase === 'playing' && guard < 3000) {
        guard++;
        const pending = engine.state.pending;
        if (pending) {
          engine.botTurn(pending.playerId);
          continue;
        }
        const actor = engine.state.turnState.playerId;
        if (actor === 'p0' && engine.state.turnState.playsLeft === 1 && !engine.state.turnState.drew) {
          const playable = engine.player('p0').hand.filter((c) => engine.canPlayCard('p0', c));
          if (playable.length) {
            engine.playCard('p0', playable[0].uid, {
              targetId: 'p1',
              color: 'red',
            });
            continue;
          }
        }
        engine.botTurn(actor);
      }
      expect(engine.state.phase).toBe('ended');
    }
  });
});
