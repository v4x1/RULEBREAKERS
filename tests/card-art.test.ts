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

  it('does not invent art for a card that does not exist', () => {
    expect(artFor('n:purple:99')).toBeUndefined();
    expect(artFor('')).toBeUndefined();
  });
});
