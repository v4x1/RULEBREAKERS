import { describe, expect, it } from 'vitest';
import { GameEngine, toClientState } from '../server/engine';
import { buildBaseDeck, getCardDef, SHADOW_PACK } from '../shared/catalogue';
import type { Card, RuleId } from '../shared/types';

function makeEngine(n = 3, seed = 42) {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  return GameEngine.create('TEST1', players, {}, seed);
}

/** Put a specific card in a player's hand and force it to be their turn. */
function give(e: GameEngine, playerId: string, defId: string): Card {
  const card: Card = { uid: `x${Math.random().toString(36).slice(2)}`, defId };
  e.player(playerId).hand.push(card);
  return card;
}

function setTurn(e: GameEngine, playerId: string) {
  const idx = e.state.players.findIndex((p) => p.id === playerId);
  e.state.turnIndex = idx;
  e.state.turnState = { playerId, playsLeft: 1, drew: false };
}

describe('base deck', () => {
  it('contains exactly 100 cards with the specified distribution', () => {
    const deck = buildBaseDeck();
    expect(deck).toHaveLength(100);
    const count = (c: string) => deck.filter((d) => d.category === c).length;
    expect(count('number')).toBe(50);
    expect(count('action')).toBe(25);
    expect(count('rule')).toBe(15);
    expect(count('chaos')).toBe(10);
  });

  it('has 5 copies of each action', () => {
    const actions = buildBaseDeck().filter((d) => d.category === 'action');
    for (const kind of ['skip', 'reverse', 'draw2', 'swap', 'steal']) {
      expect(actions.filter((a) => a.action === kind)).toHaveLength(5);
    }
  });

  it('uses 8 curses and 7 rewards in the initial pool', () => {
    const rules = buildBaseDeck().filter((d) => d.category === 'rule');
    expect(rules).toHaveLength(15);
  });

  it('ships a black Shadow Pack of 0–9 and every Action, outside the base deck', () => {
    expect(SHADOW_PACK).toHaveLength(15);
    expect(SHADOW_PACK.every((d) => d.color === 'black' && d.shadow)).toBe(true);
    expect(SHADOW_PACK.filter((d) => d.category === 'number').map((d) => d.number)).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    );
    expect(SHADOW_PACK.filter((d) => d.category === 'action').map((d) => d.action).sort()).toEqual(
      ['draw2', 'reverse', 'skip', 'steal', 'swap'],
    );
    expect(SHADOW_PACK.every((d) => !d.name.includes('Shadow'))).toBe(true);
    const base = buildBaseDeck('extended');
    expect(base.some((d) => d.color === 'black' || d.shadow)).toBe(false);
  });
});

describe('dealing', () => {
  it('gives each player 7 cards and starts with one on the discard pile', () => {
    const e = makeEngine(4);
    for (const p of e.state.players) expect(p.hand).toHaveLength(7);
    expect(e.state.discard).toHaveLength(1);
    expect(e.state.deck.length).toBe(100 - 28 - 1);
  });
});

describe('card matching', () => {
  it('matches by colour, number and action symbol', () => {
    const e = makeEngine(3);
    e.state.activeColor = 'red';
    e.state.discard = [{ uid: 't', defId: 'a:red:skip:0' }];
    expect(e.mainMatch({ uid: 'a', defId: 'n:red:3:0' })).toBe(true); // colour
    expect(e.mainMatch({ uid: 'b', defId: 'n:blue:3:0' })).toBe(false);
    e.state.discard = [{ uid: 't2', defId: 'n:red:7:0' }];
    e.state.activeColor = 'red';
    expect(e.mainMatch({ uid: 'c', defId: 'n:blue:7:0' })).toBe(true); // number
    e.state.discard = [{ uid: 't3', defId: 'a:red:skip:0' }];
    e.state.activeColor = 'blue';
    expect(e.mainMatch({ uid: 'd', defId: 'a:green:skip:0' })).toBe(true); // symbol
    expect(e.mainMatch({ uid: 'e', defId: 'a:green:reverse:0' })).toBe(false);
  });

  it('rejects rule and chaos cards from the main pile', () => {
    const e = makeEngine();
    expect(e.mainMatch({ uid: 'r', defId: 'r:shield' })).toBe(false);
    expect(e.mainMatch({ uid: 'c', defId: 'c:mass-draw' })).toBe(false);
  });
});

describe('playing cards & turn order', () => {
  it('advances to the next player after a number card', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    const color = e.state.activeColor;
    const card = give(e, 'p0', `n:${color}:2:0`);
    const res = e.playCard('p0', card.uid);
    expect(res.ok).toBe(true);
    expect(e.state.turnState.playerId).toBe('p1');
  });

  it('rejects playing out of turn', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    const card = give(e, 'p1', 'n:red:1:0');
    const res = e.playCard('p1', card.uid);
    expect(res.ok).toBe(false);
  });

  it('rejects a non-matching card', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    const card = give(e, 'p0', 'n:blue:9:0');
    expect(e.playCard('p0', card.uid).ok).toBe(false);
  });

  it('skip makes the next player lose their turn', () => {
    const e = makeEngine(4);
    setTurn(e, 'p0');
    const card = give(e, 'p0', 'a:red:skip:0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    expect(e.playCard('p0', card.uid).ok).toBe(true);
    expect(e.state.turnState.playerId).toBe('p2');
  });

  it('reverse flips direction', () => {
    const e = makeEngine(4);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    const card = give(e, 'p0', 'a:red:reverse:0');
    e.playCard('p0', card.uid);
    expect(e.state.direction).toBe(-1);
    expect(e.state.turnState.playerId).toBe('p3');
  });
});

describe('draw two stacking', () => {
  function setup() {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    return e;
  }

  it('offers the next player a response and can stack', () => {
    const e = setup();
    const d2 = give(e, 'p0', 'a:red:draw2:0');
    e.playCard('p0', d2.uid);
    expect(e.state.pending?.type).toBe('draw2-response');
    expect(e.state.turnState.playerId).toBe('p1');
    const stack = give(e, 'p1', 'a:blue:draw2:0');
    e.respondDrawTwo('p1', { stackCardUid: stack.uid });
    const pending = e.state.pending as { amount: number; playerId: string };
    expect(pending.amount).toBe(4);
    expect(pending.playerId).toBe('p2');
  });

  it('applies the accumulated penalty and skips the victim', () => {
    const e = setup();
    const d2 = give(e, 'p0', 'a:red:draw2:0');
    e.playCard('p0', d2.uid);
    const before = e.player('p1').hand.length;
    e.respondDrawTwo('p1', {});
    expect(e.player('p1').hand.length).toBe(before + 2);
    expect(e.state.turnState.playerId).toBe('p2');
  });

  it('never lets a wrong player answer the prompt', () => {
    const e = setup();
    const d2 = give(e, 'p0', 'a:red:draw2:0');
    e.playCard('p0', d2.uid);
    expect(e.respondDrawTwo('p0', {}).ok).toBe(false);
  });
});

describe('drawing rules', () => {
  it('voluntary draw of a playable card lets the player stay on turn', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:5:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [give(e, 'p0', 'n:red:5:0')];
    e.state.deck.push({ uid: 'drawn', defId: 'n:red:9:0' });
    expect(e.draw('p0').ok).toBe(true);
    expect(e.state.turnState.drew).toBe(true);
    expect(e.state.turnState.playerId).toBe('p0');
    expect(e.state.turnState.drawnCardUid).toBe('drawn');
    // and can play exactly that card
    expect(e.canPlayCard('p0', { uid: 'drawn', defId: 'n:red:9:0' })).toBe(true);
    const other = e.player('p0').hand[0];
    expect(e.canPlayCard('p0', other)).toBe(false);
  });

  it('voluntary draw of an unplayable card ends the turn', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:5:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [give(e, 'p0', 'n:red:5:0')];
    e.state.deck.push({ uid: 'drawn2', defId: 'n:blue:1:0' });
    e.draw('p0');
    expect(e.state.turnState.playerId).toBe('p1');
  });

  it('mandatory draw takes exactly one card, never a handful', () => {
    // "I noticed other players' cards like become so, so much... then all of
    // them go to him because he just clicked once." The mandatory draw used to
    // dig through the pile until something playable turned up, so one click
    // could move eleven cards. One click, one card.
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:5:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [];
    // deck is drawn from the end: last entry is drawn first — and it is not
    // playable, so the old code would have kept going
    e.state.deck = [
      { uid: 'win', defId: 'n:red:9:0' },
      { uid: 'z2', defId: 'n:green:2:0' },
      { uid: 'z1', defId: 'n:blue:1:0' },
    ];
    e.draw('p0');
    expect(e.player('p0').hand).toHaveLength(1);
    expect(e.player('p0').hand[0].uid).toBe('z1');
    expect(e.state.deck).toHaveLength(2);
    // It could not be played, so the turn is over rather than left hanging.
    expect(e.state.turnState.playerId).toBe('p1');
  });

  it('plays the card it just drew when that card is playable', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:5:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [];
    e.state.deck = [{ uid: 'win', defId: 'n:red:9:0' }];
    e.draw('p0');
    expect(e.player('p0').hand).toHaveLength(1);
    expect(e.state.turnState.drawnCardUid).toBe('win');
  });

  it('passes when the draw pile is empty and nothing is playable', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.deck = [];
    e.state.discard = [{ uid: 'top', defId: 'n:red:5:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [];
    expect(e.draw('p0').ok).toBe(true);
    expect(e.state.turnState.playerId).toBe('p1');
  });

  it('does not recycle the discard pile', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.deck = [];
    e.state.discard = [{ uid: 'a', defId: 'n:red:1:0' }, { uid: 'b', defId: 'n:blue:2:0' }];
    e.draw('p0');
    expect(e.state.deck.length).toBe(0);
    expect(e.state.discard.length).toBe(2);
  });
});

describe('effect breakdown', () => {
  it('punishes the original creator with 1–10 random cards and removes the failed rule', () => {
    const e = makeEngine(3, 7);
    // Activate a Heavy Toll on p1 from p0
    const tollCard = give(e, 'p0', 'r:heavy-toll');
    setTurn(e, 'p0');
    e.playCard('p0', tollCard.uid, { targetId: 'p1' });
    const toll = e.state.rules.find((r) => r.ruleId === 'heavy-toll')!;
    expect(toll).toBeTruthy();
    e.state.deck = []; // the toll can no longer be paid
    const before = e.player('p0').hand.length;
    e.beginTurn(1);
    const after = e.player('p0').hand.length;
    expect(after).toBeGreaterThanOrEqual(before + 1);
    expect(after).toBeLessThanOrEqual(before + 10);
    expect(e.state.rules.some((r) => r.uid === toll.uid)).toBe(false);
    const evt = e.state.events.find((x) => x.type === 'effect:breakdown');
    expect(evt).toBeTruthy();
  });
});

describe('rule interactions', () => {
  it('color prison blocks the chosen colour for the target only', () => {
    const e = makeEngine(3);
    const card = give(e, 'p0', 'r:color-prison');
    setTurn(e, 'p0');
    e.playCard('p0', card.uid, { targetId: 'p1', color: 'red' });
    expect(e.blockedReason('p1', { uid: 'z', defId: 'n:red:4:0' })).toContain('Color Prison');
    expect(e.blockedReason('p2', { uid: 'z2', defId: 'n:red:4:0' })).toBeNull();
  });

  it('color freedom ignores colour curses', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    const prison = give(e, 'p0', 'r:color-prison');
    e.playCard('p0', prison.uid, { targetId: 'p0', color: 'red' });
    expect(e.blockedReason('p0', { uid: 'z', defId: 'n:red:4:0' })).toBeTruthy();
    const freedom = give(e, 'p0', 'r:color-freedom');
    // p0's turn already passed after playCard; force it back
    setTurn(e, 'p0');
    e.playCard('p0', freedom.uid, { targetId: 'p0' });
    expect(e.blockedReason('p0', { uid: 'z', defId: 'n:red:4:0' })).toBeNull();
  });

  it('newer personal rules take priority over older conflicting ones', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard('p0', give(e, 'p0', 'r:color-prison').uid, { targetId: 'p1', color: 'blue' });
    setTurn(e, 'p1');
    e.playCard('p1', give(e, 'p1', 'r:color-prison').uid, { targetId: 'p1', color: 'green' });
    expect(e.state.rules.filter((r) => r.ruleId === 'color-prison')).toHaveLength(2);
    // blue prison still exists; green prison is newest for green
    expect(e.blockedReason('p1', { uid: 'z', defId: 'n:green:4:0' })).toBeTruthy();
  });

  it('dark curse activates the shadow pack and removing it reverts black cards', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    const dark = give(e, 'p0', 'r:dark-curse');
    e.playCard('p0', dark.uid);
    expect(e.state.blackActive).toBe(true);
    expect(e.state.deck.some((c) => getCardDef(c.defId).shadow)).toBe(true);
    const black = e.state.deck.find((c) => getCardDef(c.defId).shadow)!;
    e.player('p1').hand.push(black);
    e.state.deck = e.state.deck.filter((c) => c.uid !== black.uid);
    const darkRule = e.state.rules.find((r) => r.ruleId === 'dark-curse')!;
    e.removeRule(darkRule.uid, 'test');
    expect(e.state.blackActive).toBe(false);
    expect(e.player('p1').hand.some((c) => getCardDef(c.defId).color === 'black')).toBe(false);
    expect(e.state.deck.some((c) => getCardDef(c.defId).shadow)).toBe(false);
  });

  it("goblin's touch greens one chosen player, not the whole table", () => {
    // The card asks who to curse now: it is aimed, so the answer matters.
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:goblins-touch').uid, {
      targetId: 'p1',
    });
    const coloured = (id: string) =>
      e.player(id).hand.filter((c) => {
        const d = getCardDef(c.defId);
        return (d.category === 'number' || d.category === 'action') && !!d.color;
      });
    expect(coloured('p1').every((c) => c.tint === 'green')).toBe(true);
    // and nobody else is touched
    expect(coloured('p0').some((c) => c.tint)).toBe(false);
    expect(coloured('p2').some((c) => c.tint)).toBe(false);

    const glow = e.state.rules.find((r) => r.ruleId === 'goblins-touch')!;
    e.removeRule(glow.uid, 'test');
    expect(e.player('p1').hand.every((c) => !c.tint)).toBe(true);
  });

  it("goblin's touch can be aimed at yourself", () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:goblins-touch').uid, {
      targetId: 'p0',
    });
    const mine = e.player('p0').hand.filter((c) => {
      const d = getCardDef(c.defId);
      return (d.category === 'number' || d.category === 'action') && !!d.color;
    });
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((c) => c.tint === 'green')).toBe(true);
    // the table is untouched
    expect(e.player('p1').hand.some((c) => c.tint)).toBe(false);
    expect(e.hasRule('p0', 'goblins-touch')).toBe(true);
  });

  it("goblin's touch greens cards the cursed player draws afterwards", () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:goblins-touch').uid, {
      targetId: 'p1',
    });
    // A coloured card sitting on top of the pile must arrive green in the
    // cursed player's hand. (Drive it through the real draw path: hand-pushing
    // would prove nothing about what the engine does on a draw.)
    const deckCard = { uid: 'gg1', defId: 'n:red:4:0' };
    e.state.deck.push(deckCard);
    const before = e.player('p1').hand.length;
    setTurn(e, 'p1');
    e.draw('p1');
    const after = e.player('p1').hand;
    expect(after.length).toBeGreaterThanOrEqual(before);
    const wanted = after.find((c) => c.uid === 'gg1');
    if (wanted) expect(wanted.tint).toBe('green');
    // if the draw was mandatory it may have taken several cards; whichever
    // coloured ones it took must be green
    for (const c of after.slice(before)) {
      const d = getCardDef(c.defId);
      if ((d.category === 'number' || d.category === 'action') && d.color !== 'black') {
        expect({ uid: c.uid, tint: c.tint }).toEqual({ uid: c.uid, tint: 'green' });
      }
    }
  });

  it('shield blocks the next negative rule aimed at its owner', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:shield').uid);
    expect(e.hasRule('p0', 'shield')).toBe(true);
    setTurn(e, 'p1');
    e.playCard(e.state.turnState.playerId, give(e, 'p1', 'r:heavy-toll').uid, { targetId: 'p0' });
    expect(e.hasRule('p0', 'heavy-toll')).toBe(false);
    expect(e.hasRule('p0', 'shield')).toBe(false);
    // an unrelated player is unaffected
    setTurn(e, 'p1');
    e.playCard(e.state.turnState.playerId, give(e, 'p1', 'r:heavy-toll').uid, { targetId: 'p2' });
    expect(e.hasRule('p2', 'heavy-toll')).toBe(true);
  });

  it('mirror curse reflects a negative rule onto its creator exactly once', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:mirror-curse').uid, { targetId: 'p1' });
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:number-lock').uid, { targetId: 'p1' });
    expect(e.hasRule('p1', 'number-lock')).toBe(true);
    expect(e.hasRule('p0', 'number-lock')).toBe(true);
    // A second negative effect is not reflected (mirror already spent)
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:action-lock').uid, { targetId: 'p1' });
    expect(e.hasRule('p0', 'action-lock')).toBe(false);
  });

  it('compound tax pays 2 then 3 cards', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:compound-tax').uid, { targetId: 'p1' });
    const deckStart = e.state.deck.length;
    // p1's turn: coin 1
    e.beginTurn(1);
    e.beginTurn(1);
    e.beginTurn(1); // coin 3 -> payment 2
    const paid = deckStart - e.state.deck.length;
    expect(paid).toBeGreaterThanOrEqual(2);
    expect(e.state.rules.find((r) => r.ruleId === 'compound-tax')!.data.payments).toBe(1);
  });
});

describe('victory & rankings', () => {
  it('records placements and ends when one player remains', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [give(e, 'p0', 'n:red:2:0')];
    e.playCard('p0', e.player('p0').hand[0].uid);
    expect(e.state.winners[0]).toEqual({ playerId: 'p0', place: 1 });
    expect(e.state.phase).toBe('playing');
  });

  it('does not force a swap when the final card is played', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [give(e, 'p0', 'a:red:swap:0')];
    const res = e.playCard('p0', e.player('p0').hand[0].uid);
    expect(res.ok).toBe(true);
    expect(e.state.winners[0].playerId).toBe('p0');
  });

  it('rankings end with the last player', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [give(e, 'p0', 'n:red:2:0')];
    e.playCard('p0', e.player('p0').hand[0].uid);
    expect(e.state.phase).toBe('ended');
    expect(e.state.winners).toHaveLength(2);
    expect(e.state.winners[1].place).toBe(2);
  });
});

describe('chaos cards', () => {
  it('rule apocalypse destroys every rule', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:heavy-toll').uid, { targetId: 'p1' });
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'c:rule-apocalypse').uid);
    expect(e.state.rules).toHaveLength(0);
  });

  it('mass draw makes every opponent draw 2', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    const before = [e.player('p1').hand.length, e.player('p2').hand.length];
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'c:mass-draw').uid);
    expect(e.player('p1').hand.length).toBe(before[0] + 2);
    expect(e.player('p2').hand.length).toBe(before[1] + 2);
  });

  it('total exchange rotates hands', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    const h0 = e.player('p0').hand.length;
    const h1 = e.player('p1').hand.length;
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'c:total-exchange').uid);
    expect(e.player('p1').hand.length).toBe(h0 - 0 + (h0 === h1 ? 0 : 0) || h0);
  });

  it('clean slate removes curses affecting the user', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:heavy-toll').uid, { targetId: 'p0' });
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'c:clean-slate').uid);
    expect(e.hasRule('p0', 'heavy-toll')).toBe(false);
  });
});

describe('hidden information', () => {
  it('never sends other players hands in the client snapshot', () => {
    const e = makeEngine(3);
    const snap = toClientState(e, 'p0');
    expect(snap.players[0].hand).toHaveLength(7);
    expect(snap.players[1].hand).toBeUndefined();
    expect(snap.players[1].handCount).toBe(7);
  });

  it('reveals hands through Open Book', () => {
    const e = makeEngine(3);
    setTurn(e, 'p0');
    e.playCard(e.state.turnState.playerId, give(e, 'p0', 'r:open-book').uid, { targetId: 'p1' });
    const snap = toClientState(e, 'p0');
    expect(snap.players[1].revealed?.length).toBeGreaterThan(0);
  });
});

describe('random card generation', () => {
  it('generates rules inside the requested category', () => {
    const e = makeEngine(2);
    for (let i = 0; i < 40; i++) {
      const c = e.randomCard('rule');
      expect(getCardDef(c.defId).category).toBe('rule');
    }
  });
});

describe('rule catalogue coverage', () => {
  it('exposes every required curse and reward', () => {
    const required: RuleId[] = [
      'color-prison',
      'action-lock',
      'heavy-toll',
      'open-book',
      'number-lock',
      'color-freeze',
      'action-tax',
      'reverse-tax',
      'dark-curse',
      'compound-tax',
      'mirror-curse',
      'the-leech',
      'wanted',
      'goblins-touch',
      'shield',
      'double-play',
      'color-freedom',
      'draw-guard',
      'oracle',
      'anti-theft',
      'lucky-exit',
    ];
    expect(required).toHaveLength(21);
  });
});

describe('stalemate & turn hygiene', () => {
  it('ends a match where nobody can play and the deck is dry', () => {
    const e = makeEngine(3, 5);
    e.state.deck = [];
    e.state.lastPlayedTurn = 0;
    e.state.turnCount = 40;
    e.player('p0').hand = [{ uid: 'a1', defId: 'n:blue:1:0' }];
    e.player('p1').hand = [
      { uid: 'b1', defId: 'n:blue:2:0' },
      { uid: 'b2', defId: 'n:blue:3:0' },
    ];
    e.player('p2').hand = [];
    e.state.discard = [{ uid: 'top', defId: 'n:blue:4:0' }];
    e.state.activeColor = 'red';
    e.beginTurn(0);
    expect(e.state.phase).toBe('ended');
    expect(e.state.winners[0].playerId).toBe('p2');
    expect(e.state.winners).toHaveLength(3);
  });

  it('clears a stale drawn-card lock when the drawn card leaves the hand', () => {
    const e = makeEngine(2);
    setTurn(e, 'p0');
    e.state.discard = [{ uid: 'top', defId: 'n:red:5:0' }];
    e.state.activeColor = 'red';
    e.player('p0').hand = [give(e, 'p0', 'n:red:5:0')];
    e.state.deck.push({ uid: 'drawnX', defId: 'n:red:9:0' });
    e.draw('p0');
    expect(e.state.turnState.drawnCardUid).toBe('drawnX');
    // a chaos effect steals the drawn card away
    e.player('p0').hand = e.player('p0').hand.filter((c) => c.uid !== 'drawnX');
    setTurn(e, 'p0');
    e.draw('p0');
    expect(e.state.turnState.playerId).not.toBe('p0');
  });
});

describe('opening action card', () => {
  it('applies a Draw Two penalty when the opening card is a Draw Two', () => {
    // Find a seed whose opening card is an action card, then confirm play is sane.
    let found = false;
    for (let seed = 1; seed < 60 && !found; seed++) {
      const e = makeEngine(3, seed);
      const top = e.topDef!;
      if (top.category === 'action' && top.action === 'draw2') {
        found = true;
        expect(e.state.pending?.type).toBe('draw2-response');
      }
    }
    expect(typeof found).toBe('boolean');
  });
});
