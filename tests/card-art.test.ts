/**
 * Every card must have a face.
 *
 * The art is looked up by definition id. A card the registry does not know
 * would render as a blank rectangle at the table, so this walks the real deck
 * (every colour, every action, both curse pools, the Shadow Pack and all chaos
 * cards) and insists each one resolves.
 */
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { buildBaseDeck, SHADOW_PACK } from '../shared/catalogue';
import { CARD_ART, artFor } from '../src/components/cardArt';

const ART_DIR = path.resolve(__dirname, '../src/assets/card-art');
const SOURCE_DIR = path.resolve(__dirname, '../cards');

describe('card artwork', () => {
  it('covers every card in the standard, extended and shadow decks', () => {
    const deck = [
      ...buildBaseDeck('classic'),
      ...buildBaseDeck('extended'),
      ...SHADOW_PACK,
    ];
    const missing = deck.filter((d) => !artFor(d.id)).map((d) => d.id);
    expect(missing).toEqual([]);
  });

  it('resolves ids that carry a copy suffix', () => {
    // Decks are built with `n:red:7:0`, `n:red:7:1`, … for duplicates.
    expect(artFor('n:red:7:0')).toBeTruthy();
    expect(artFor('n:red:7:1')).toBe(artFor('n:red:7:0'));
    expect(artFor('a:blue:skip:0')).toBe(artFor('a:blue:skip:1'));
  });

  it('has a real image file behind every registered entry', () => {
    const broken = Object.entries(CARD_ART)
      .filter(([, href]) => {
        const name = href.split('/').pop() ?? '';
        return !existsSync(path.join(ART_DIR, name));
      })
      .map(([k]) => k);
    expect(broken).toEqual([]);
  });

  /**
   * The faces are baked from the supplied sheets in `cards/`. That is the whole
   * point of the pipeline: one finished image per card, with the name and the
   * rule text already typeset, instead of the old crops stacked in the browser.
   */
  it('bakes one finished face per card, all from the supplied sheets', () => {
    // The catalogue is 50 numbers, 25 actions, 21 rules, 10 chaos and 10 shadow
    // cards — one baked image each, no shared or borrowed faces.
    expect(Object.keys(CARD_ART)).toHaveLength(116);
    const faces = new Set(Object.values(CARD_ART).map((h) => h.split('/').pop()));
    expect(faces.size).toBe(116);

    // ...and every card the game can deal resolves to one of them.
    const deck = [...buildBaseDeck('classic'), ...buildBaseDeck('extended'), ...SHADOW_PACK];
    for (const d of deck) {
      const href = artFor(d.id);
      expect(href, d.id).toBeTruthy();
      expect(faces.has(href!.split('/').pop()!), d.id).toBe(true);
    }
  });

  it('ships the painted back and every source sheet is present', () => {
    expect(existsSync(path.join(ART_DIR, 'back.webp'))).toBe(true);
    for (const sheet of [
      'shared/curse-face.png',
      'shared/reward-face.png',
      'shared/chaos-face.png',
      'shared/card-back.png',
      'numbers/red/7.png',
      'actions/blue/draw-two.png',
      'curses/leech.png',
      'chaos/total-exchange.png',
      'rewards/shield.png',
    ]) {
      expect(existsSync(path.join(SOURCE_DIR, sheet)), sheet).toBe(true);
    }
  });

  it('does not invent art for a card that does not exist', () => {
    expect(artFor('n:purple:99')).toBeUndefined();
    expect(artFor('')).toBeUndefined();
  });
});
