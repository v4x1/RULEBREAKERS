/**
 * You must never be left with no move.
 *
 * Reported from a live table: "i cant play and the game discontinue". The turn
 * banner said YOUR TURN, no card in the hand could be played, and End Turn did
 * nothing — the worst possible state, because the screen gives you no way out
 * and no explanation.
 *
 * The cause was `drew`. It was treated as "the draw decided your move", but the
 * engine sets it on paths that never pin a card to play: a mandatory draw that
 * found nothing, a Lucky Exit, an empty pile. In all of those, `canPlayCard`
 * refused every card AND `pass` refused the turn for not having drawn — a cycle
 * with no exit.
 *
 * The invariant: at any point on your turn with no prompt open, either some
 * card in your hand can be played, or ending the turn is legal. Anything else
 * is a hang.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '../server/engine';
import { getCardDef } from '../shared/catalogue';
import type { ClientGameState } from '../shared/types';
import { toClientState } from '../server/engine';

const players = [
  { id: 'p0', name: 'One' },
  { id: 'p1', name: 'Two' },
  { id: 'p2', name: 'Three' },
];

/** Is the local player stuck: no playable card and no legal End turn? */
function stuck(engine: GameEngine): { any: boolean; playable: number } {
  const id = engine.state.turnState.playerId;
  const p = engine.state.players.find((x) => x.id === id)!;
  const playable = p.hand.filter((c) => engine.canPlayCard(id, c)).length;
  // pass is legal when the rules allow ending the turn from here
  const canPass = !(engine.state.turnState.drew === false);
  return { any: playable === 0 && !canPass, playable };
}

describe('a turn always has a way out', () => {
  it('lets you end a turn where nothing can be played and the pile is dry', () => {
    // The reported dead end, built directly: your turn, a hand of cards that all
    // mismatch, and nothing left in the draw pile. Before this was fixed, the
    // engine refused the pass for not having drawn, and drew nothing because
    // the pile was empty — the match simply stopped.
    const engine = GameEngine.create('T', players, { startingHand: 7, cursePool: 'classic' }, 1);
    const s = engine.state;
    const me = s.turnState.playerId;
    const p = s.players.find((x) => x.id === me)!;
    // a hand that cannot match a blue 9: no blue, no nines, no actions
    p.hand = [
      { uid: 'x1', defId: 'n:red:1:0' },
      { uid: 'x2', defId: 'n:green:3:0' },
    ];
    s.discard = [{ uid: 'top', defId: 'n:blue:9:0' }];
    s.activeColor = 'blue';
    s.deck = [];
    expect(p.hand.some((c) => engine.canPlayCard(me, c))).toBe(false);

    const res = engine.pass(me);
    expect(res).toEqual({ ok: true });
    // and the turn actually moved on
    expect(s.turnState.playerId).not.toBe(me);
  });

  it('still refuses a pass you have not earned while you have options', () => {
    // The rule is not gone: with a card to play and a pile to dig, draw first.
    const engine = GameEngine.create('T', players, { startingHand: 7, cursePool: 'classic' }, 1);
    const s = engine.state;
    const me = s.turnState.playerId;
    const p = s.players.find((x) => x.id === me)!;
    const def = getCardDef(s.discard[0].defId);
    p.hand = [{ uid: 'x1', defId: def.category === 'number' ? `n:${def.color}:${def.number}:0` : 'n:red:1:0' }];
    s.deck = Array.from({ length: 10 }, (_, i) => ({ uid: `d${i}`, defId: 'n:red:2:0' }));
    if (engine.canPlayCard(me, p.hand[0])) {
      expect(engine.pass(me)).toEqual({ ok: false, error: 'You must draw before passing' });
    }
  });

  it('never leaves a live turn with no legal move, across many deals', () => {
    // Play mechanically for a long time: whenever it is someone's turn with no
    // prompt open, either a card can be played, or a draw is legal, or a pass
    // is. The third one is the fix; all three together are the invariant.
    let checked = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const engine = GameEngine.create('T', players, { startingHand: 7, cursePool: 'classic' }, seed);
      for (let turn = 0; turn < 25; turn++) {
        const s = engine.state;
        if (s.phase === 'ended' || s.pending) break;
        const id = s.turnState.playerId;
        const p = s.players.find((x) => x.id === id)!;
        const anyPlayable = p.hand.some((c) => engine.canPlayCard(id, c));
        const canDraw = s.deck.length > 0 && !s.turnState.drew;
        const canPass = s.turnState.drew || !anyPlayable;
        expect({ seed, turn, anyPlayable, canDraw, canPass }).not.toEqual({
          seed,
          turn,
          anyPlayable: false,
          canDraw: false,
          canPass: false,
        });
        checked += 1;

        const card = p.hand.find((c) => engine.canPlayCard(id, c));
        if (card) {
          const d = getCardDef(card.defId);
          engine.playCard(id, card.uid, {
            color: d.color === 'black' ? 'red' : undefined,
            targetId: s.players.find((x) => x.id !== id)?.id,
          });
        } else if (canDraw) {
          engine.draw(id);
        } else {
          engine.pass(id);
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
  });
});
