/**
 * Rules that did not do what the card in your hand says they do.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine, toClientState } from '../server/engine';
import { getCardDef } from '../shared/catalogue';
import type { Card, RuleId } from '../shared/types';

function table(n = 3, seed = 42) {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  const e = GameEngine.create('TEST1', players, {}, seed);
  turn(e, 'p0');
  e.state.discard = [{ uid: 'top', defId: 'n:red:1:0' }];
  e.state.activeColor = 'red';
  return e;
}

let uid = 0;
function give(e: GameEngine, playerId: string, defId: string): Card {
  const card: Card = { uid: `fix${uid++}`, defId };
  e.player(playerId).hand.push(card);
  return card;
}

function only(e: GameEngine, playerId: string, ...defIds: string[]): Card[] {
  e.player(playerId).hand = [];
  return defIds.map((d) => give(e, playerId, d));
}

function turn(e: GameEngine, playerId: string) {
  e.state.turnIndex = e.state.players.findIndex((p) => p.id === playerId);
  e.state.turnState = { playerId, playsLeft: 1, drew: false };
}

function play(e: GameEngine, playerId: string, defId: string, opts: Parameters<GameEngine['playCard']>[2] = {}) {
  turn(e, playerId);
  const res = e.playCard(playerId, give(e, playerId, defId).uid, opts);
  expect(res).toEqual({ ok: true });
}

const size = (e: GameEngine, id: string) => e.player(id).hand.length;

describe('Draw Two', () => {
  it('wins the game when it is your last card', () => {
    const e = table();
    const [d2] = only(e, 'p0', 'a:red:draw2:0');
    e.playCard('p0', d2.uid);
    expect(e.player('p0').finished).toBe(true);
    expect(e.player('p0').place).toBe(1);
    // the penalty still has to be answered
    expect(e.state.pending?.type).toBe('draw2-response');
    expect(e.respondDrawTwo('p1', {}).ok).toBe(true);
    expect(e.state.turnState.playerId).toBe('p2');
  });

  it('wins the game when stacking your last card', () => {
    const e = table();
    play(e, 'p0', 'a:red:draw2:0');
    const [stack] = only(e, 'p1', 'a:blue:draw2:0');
    expect(e.respondDrawTwo('p1', { stackCardUid: stack.uid }).ok).toBe(true);
    expect(e.player('p1').finished).toBe(true);
    expect(e.state.pending).toMatchObject({ playerId: 'p2', amount: 4 });
  });

  it('ends the match cleanly when the last card leaves one player', () => {
    const e = table(2);
    const [d2] = only(e, 'p0', 'a:red:draw2:0');
    e.playCard('p0', d2.uid);
    expect(e.state.phase).toBe('ended');
    expect(e.state.pending).toBeNull();
  });

  it('triggers Action Tax like any other Action card', () => {
    const e = table();
    play(e, 'p2', 'r:action-tax');
    const before = size(e, 'p2');
    play(e, 'p0', 'a:red:draw2:0');
    expect(size(e, 'p2')).toBe(before + 1);
  });

  it('moves the colour in play to the stacked card', () => {
    const e = table();
    play(e, 'p0', 'a:red:draw2:0');
    const stack = give(e, 'p1', 'a:blue:draw2:0');
    e.respondDrawTwo('p1', { stackCardUid: stack.uid });
    expect(e.state.activeColor).toBe('blue');
  });

  it.each<[RuleId, object]>([
    ['action-lock', {}],
    ['color-prison', { color: 'blue' }],
  ])('cannot be stacked past %s', (rule, extra) => {
    const e = table();
    play(e, 'p0', `r:${rule}`, { targetId: 'p1', ...extra });
    play(e, 'p0', 'a:red:draw2:0');
    const [stack] = only(e, 'p1', 'a:blue:draw2:0');
    expect(e.state.pending).toMatchObject({ canRespond: false, options: [] });
    expect(e.respondDrawTwo('p1', { stackCardUid: stack.uid }).ok).toBe(false);
    // a bot in the same spot takes the penalty instead of stalling
    e.botTurn('p1');
    expect(e.state.pending).toBeNull();
  });

  it('does not tell the table what the victim is holding', () => {
    const e = table();
    give(e, 'p1', 'a:blue:draw2:0');
    play(e, 'p0', 'a:red:draw2:0');
    expect(toClientState(e, 'p1').pending).toMatchObject({ canRespond: true });
    expect(toClientState(e, 'p2').pending).toMatchObject({ canRespond: false, options: [] });
  });

  it('pays the Wanted bounty to whoever played it', () => {
    const e = table();
    play(e, 'p2', 'r:wanted', { targetId: 'p1' });
    play(e, 'p0', 'a:red:draw2:0');
    const before = size(e, 'p0');
    e.respondDrawTwo('p1', {});
    expect(size(e, 'p0')).toBe(before + 1);
    expect(e.hasRule('p1', 'wanted')).toBe(false);
  });
});

describe('Shield', () => {
  it('is not used up by a Curse that affects the whole table', () => {
    const e = table();
    play(e, 'p1', 'r:shield');
    play(e, 'p0', 'r:color-freeze', { color: 'red' });
    expect(e.hasRule('p1', 'shield')).toBe(true);
  });

  it('blocks Mass Draw for its owner only', () => {
    const e = table();
    play(e, 'p1', 'r:shield');
    const [a, b] = [size(e, 'p1'), size(e, 'p2')];
    play(e, 'p0', 'c:mass-draw');
    expect(size(e, 'p1')).toBe(a);
    expect(size(e, 'p2')).toBe(b + 2);
    expect(e.hasRule('p1', 'shield')).toBe(false);
  });

  it('blocks Random Fate, named up front or chosen afterwards', () => {
    for (const named of [true, false]) {
      const e = table();
      play(e, 'p1', 'r:shield');
      const before = size(e, 'p1');
      play(e, 'p0', 'c:random-fate', named ? { targetId: 'p1' } : {});
      if (!named) expect(e.chooseTarget('p0', 'p1').ok).toBe(true);
      expect(size(e, 'p1')).toBe(before);
      expect(e.hasRule('p1', 'shield')).toBe(false);
    }
  });

  it('blocks a Curse sent back by Curse Reversal', () => {
    const e = table();
    play(e, 'p0', 'r:number-lock', { targetId: 'p1' });
    play(e, 'p0', 'r:shield');
    const curse = e.state.rules.find((r) => r.ruleId === 'number-lock')!;
    play(e, 'p1', 'c:curse-reversal', { curseUid: curse.uid });
    expect(e.hasRule('p0', 'number-lock')).toBe(false);
    expect(e.hasRule('p1', 'number-lock')).toBe(false);
    expect(e.hasRule('p0', 'shield')).toBe(false);
  });
});

describe('Curse Storm', () => {
  it('gives a storm-dealt Color Freeze a colour to freeze', () => {
    let seen = 0;
    for (let seed = 1; seed <= 200 && seen < 3; seed++) {
      const e = table(4, seed);
      play(e, 'p0', 'c:curse-storm');
      for (const r of e.state.rules) {
        if (r.ruleId !== 'color-freeze') continue;
        seen++;
        expect(r.data.color).toBeTruthy();
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('Dark Curse', () => {
  it('keeps BLACK open while another Dark Curse is still active', () => {
    const e = table();
    play(e, 'p0', 'r:dark-curse');
    play(e, 'p1', 'r:dark-curse');
    const [first, second] = e.state.rules.filter((r) => r.ruleId === 'dark-curse');
    e.removeRule(first.uid);
    expect(e.state.blackActive).toBe(true);
    e.removeRule(second.uid);
    expect(e.state.blackActive).toBe(false);
  });

  it('brings the whole Shadow Pack in, and takes it out again', () => {
    const e = table();
    const shadows = () => e.state.deck.filter((c) => getCardDef(c.defId).shadow).length;
    expect(shadows()).toBe(0);
    play(e, 'p0', 'r:dark-curse');
    expect(shadows()).toBe(15);
    const held = give(e, 'p1', 'n:black:4:0');
    e.removeRule(e.state.rules[0].uid);
    expect(shadows()).toBe(0);
    const swapped = e.player('p1').hand.map((c) => getCardDef(c.defId));
    expect(swapped.some((d) => d.color === 'black')).toBe(false);
    expect(e.player('p1').hand.some((c) => c.uid === held.uid)).toBe(false);
    expect(swapped.some((d) => d.number === 4)).toBe(true);
  });
});

describe('Hand Trim', () => {
  it('lets you discard nothing', () => {
    const e = table();
    play(e, 'p0', 'c:hand-trim');
    const before = size(e, 'p0');
    expect(e.chooseCards('p0', [])).toEqual({ ok: true });
    expect(size(e, 'p0')).toBe(before);
    expect(e.state.pending).toBeNull();
  });
});

describe('the main pile', () => {
  it('keeps the number to match when a Rule or Chaos card is played', () => {
    const e = table();
    play(e, 'p0', 'r:shield');
    expect(e.topCard?.defId).toBe('n:red:1:0');
    // same number, different colour: still playable
    turn(e, 'p1');
    expect(e.canPlayCard('p1', give(e, 'p1', 'n:blue:1:0'))).toBe(true);
  });

  it('is not covered, or taxed, by cards thrown away with Hand Trim', () => {
    const e = table();
    play(e, 'p1', 'r:action-tax');
    const [trim, skip] = only(e, 'p0', 'c:hand-trim', 'a:blue:skip:0');
    give(e, 'p0', 'n:blue:9:0');
    turn(e, 'p0');
    e.playCard('p0', trim.uid);
    const before = size(e, 'p2');
    e.chooseCards('p0', [skip.uid]);
    expect(e.topCard?.defId).toBe('n:red:1:0');
    expect(size(e, 'p2')).toBe(before);
  });

  it('does not let Reality Break ignore a Curse', () => {
    const e = table();
    play(e, 'p1', 'r:action-lock', { targetId: 'p0' });
    play(e, 'p0', 'c:reality-break');
    expect(e.canPlayCard('p0', give(e, 'p0', 'a:blue:skip:0'))).toBe(false);
    expect(e.canPlayCard('p0', give(e, 'p0', 'n:blue:9:0'))).toBe(true);
  });
});
