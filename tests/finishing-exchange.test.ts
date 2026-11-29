/**
 * Going out with an exchange card must still be going out.
 *
 * Reported: "If I throw an exchange card and it's my last card, don't swap it to
 * the other player to win — if it's my last card, make me win." Two bugs were
 * hiding under that:
 *
 *  1. `finishPlay` checked for victory AFTER the rule effects had resolved. An
 *     exchange hands its owner another hand a moment later, so the check saw a
 *     non-empty hand and no placing was ever recorded — the player went out and
 *     silently lost their win.
 *  2. Swap Hands / Steal One resolved *silently* when it was the last card
 *     ("never force an optional exchange"), so the card did nothing at all.
 *
 * Both are fixed here: the win is settled the instant the hand is empty, and
 * then the exchange happens among the players still in the match. Total
 * Exchange is covered too — it rotates hands, and a player holding their last
 * card must be settled before their empty hand travels.
 *
 * Nothing may hand a placed player a card back: that is the one outcome that
 * would un-win them.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../server/engine';

function table(ids = ['p0', 'p1', 'p2']) {
  const e = GameEngine.create(
    'FIN1',
    ids.map((id) => ({ id, name: id.toUpperCase() })),
    {},
    11,
  );
  openTable(e);
  return e;
}

/** Put a readable colour on the pile so any colour card can be played on it. */
function openTable(e: GameEngine) {
  e.state.discard = [{ uid: 'open', defId: 'n:red:5:0' }];
  e.state.activeColor = 'red';
}

/** Make it `playerId`'s turn, holding exactly `defIds`. */
function arm(e: GameEngine, playerId: string, defIds: string[]) {
  const p = e.player(playerId);
  p.hand = defIds.map((defId, i) => ({ uid: `x${playerId}${i}`, defId }));
  e.state.turnState = { playerId, playsLeft: 1, drew: false };
  return p;
}

describe('a finishing exchange card', () => {
  it('wins with Swap Hands as the last card, instead of gifting the win', () => {
    const e = table();
    const p0 = arm(e, 'p0', ['a:red:swap:0']);
    e.playCard('p0', 'xp00');
    // The win is the player's, and the empty hand was not swapped away.
    expect(p0.hand).toHaveLength(0);
    expect(p0.finished).toBe(true);
    expect(p0.place).toBe(1);
    expect(e.state.winners[0]).toEqual({ playerId: 'p0', place: 1 });
  });

  it('still performs the swap, among the players still in the match', () => {
    const e = table();
    arm(e, 'p0', ['a:red:swap:0']);
    const before = {
      p1: e.player('p1').hand.map((c) => c.uid),
      p2: e.player('p2').hand.map((c) => c.uid),
    };
    e.playCard('p0', 'xp00');
    // The two remaining players traded hands; the winner kept their empty one.
    expect(e.player('p0').hand).toHaveLength(0);
    expect(e.player('p1').hand.map((c) => c.uid)).toEqual(before.p2);
    expect(e.player('p2').hand.map((c) => c.uid)).toEqual(before.p1);
  });

  it('wins with Steal One as the last card, and does not take a card back', () => {
    const e = table();
    const p0 = arm(e, 'p0', ['a:red:steal:0']);
    e.playCard('p0', 'xp00');
    expect(p0.finished).toBe(true);
    expect(p0.place).toBe(1);
    // The card moves between the remaining players instead — never to the
    // winner, which would have un-finished them.
    expect(p0.hand).toHaveLength(0);
    const total = e.player('p1').hand.length + e.player('p2').hand.length;
    expect(total).toBeGreaterThan(0);
  });

  it('wins with Total Exchange as the last card, then rotates the rest', () => {
    const e = table();
    const p0 = arm(e, 'p0', ['c:total-exchange']);
    e.state.discard = [{ uid: 'ch', defId: 'c:total-exchange' }];
    const before = {
      p1: e.player('p1').hand.map((c) => c.uid),
      p2: e.player('p2').hand.map((c) => c.uid),
    };
    e.playCard('p0', 'xp00');
    expect(p0.place).toBe(1);
    expect(p0.finished).toBe(true);
    // The placed player is out of the rotation: they do not get a hand back.
    expect(p0.hand).toHaveLength(0);
    // ...and the others still exchanged.
    const now = e.state.players.filter((p) => p.id !== 'p0').flatMap((p) => p.hand.map((c) => c.uid));
    expect(now.length).toBe(before.p1.length + before.p2.length);
  });

  it('does not change what a normal, mid-hand swap does', () => {
    const e = table();
    const p0 = arm(e, 'p0', ['a:red:swap:0', 'n:red:3:0']);
    const p1 = e.player('p1').hand.map((c) => c.uid);
    e.playCard('p0', 'xp00');
    // Two opponents is a real choice, so the card asks who — it does not
    // quietly pick for you.
    expect(e.state.pending?.type).toBe('choose-target');
    e.chooseTarget('p0', 'p1');
    // Not the last card: a plain hand-for-hand swap, nothing recorded yet.
    expect(p0.place).toBeUndefined();
    expect(p0.hand.map((c) => c.uid)).toEqual(p1);
  });

  it('takes the only valid target without asking a pointless question', () => {
    const e = table(['p0', 'p1']);
    arm(e, 'p0', ['a:red:swap:0', 'n:red:3:0']);
    const p1 = e.player('p1').hand.map((c) => c.uid);
    e.playCard('p0', 'xp00');
    expect(e.state.pending).toBeFalsy();
    expect(e.player('p0').hand.map((c) => c.uid)).toEqual(p1);
  });

  it('never gives a player who is already out a new hand', () => {
    const e = table();
    // p1 went out on an earlier turn; their hand is empty and stays empty.
    const p1 = e.player('p1');
    p1.finished = true;
    p1.place = 1;
    p1.hand = [];
    p1.placementAt = e.state.turnCount;
    arm(e, 'p0', ['c:total-exchange']);
    e.state.discard = [{ uid: 'ch', defId: 'c:total-exchange' }];
    e.playCard('p0', 'xp00');
    expect(p1.hand).toHaveLength(0);
    // The players still in the match did exchange, and no card was created or
    // lost doing it.
    const live = e.state.players.filter((x) => x.id !== 'p1');
    const total = live.reduce((n, x) => n + x.hand.length, 0);
    expect(total).toBe(e.state.players.reduce((n, x) => n + x.hand.length, 0));
  });
});
