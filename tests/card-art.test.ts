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
import { buildBaseDeck, CHAOS_DEFS, RULE_DEFS, SHADOW_PACK } from '../shared/catalogue';
// @ts-expect-error — a plain build script, no type declarations
import { fitDescription, fitName, LAYOUT } from '../scripts/card-text.mjs';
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
    // 50 numbers and 25 actions (five colours, black being the Shadow Pack),
    // 21 rules and 10 chaos cards — one baked image each, no borrowed faces.
    expect(Object.keys(CARD_ART)).toHaveLength(106);
    const faces = new Set(Object.values(CARD_ART).map((h) => h.split('/').pop()));
    expect(faces.size).toBe(106);

    // ...and every card the game can deal resolves to one of them.
    const deck = [...buildBaseDeck('classic'), ...buildBaseDeck('extended'), ...SHADOW_PACK];
    for (const d of deck) {
      const href = artFor(d.id);
      expect(href, d.id).toBeTruthy();
      expect(faces.has(href!.split('/').pop()!), d.id).toBe(true);
    }
  });

  it('gives every black card its own face', () => {
    for (const d of SHADOW_PACK) {
      const name = artFor(d.id)!.split('/').pop();
      expect(name).toMatch(d.category === 'number' ? /^num-black-\d\.webp$/ : /^act-black-/);
    }
  });

  it('fits every description on two lines, at a readable size', () => {
    for (const def of [...Object.values(RULE_DEFS), ...Object.values(CHAOS_DEFS)]) {
      const { lines, scale, width } = fitDescription(def.text, 380);
      expect({ name: def.name, lines: lines.length <= 2 }).toEqual({ name: def.name, lines: true });
      expect({ name: def.name, scale: scale >= 0.9 }).toEqual({ name: def.name, scale: true });
      expect(width).toBeLessThanOrEqual(380 * LAYOUT.description.maxW);
      expect(lines.join(' ')).toBe(def.text);
    }
  });

  it('keeps every name inside its rail', () => {
    for (const def of [...Object.values(RULE_DEFS), ...Object.values(CHAOS_DEFS)]) {
      const { width, size } = fitName(def.name, 380, LAYOUT.panelName);
      expect(width).toBeLessThanOrEqual(380 * LAYOUT.panelName.maxW + 0.5);
      expect({ name: def.name, readable: size >= 380 * 0.06 }).toEqual({ name: def.name, readable: true });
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

  /**
   * Where the art actually lands, measured rather than assumed.
   *
   * This is the test that would have caught the bug the user kept reporting:
   * the number glyphs were fitted to the *well* (which stops at 0.66 so break
   * cards can fit a text panel) and centred on a trim box that included the
   * drop shadow. Both are invisible in a transform and obvious on the card —
   * the digits sat a third of the way up and a shade left of centre.
   */
  it('centres every number glyph on its card face', async () => {
    const sharp = (await import('sharp')).default;
    const faces = ['num-red-7', 'num-blue-6', 'num-green-0', 'num-yellow-9', 'num-black-3'];

    /** The painted face: bright stone, ignoring the card's white frame stroke. */
    const centre = async (file: string) => {
      const { data, info } = await sharp(file).resize(190, 285).raw().toBuffer({ resolveWithObject: true });
      const W = info.width, H = info.height, C = info.channels;
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      for (let y = Math.round(H * 0.06); y < H * 0.94; y++) {
        for (let x = Math.round(W * 0.16); x < W * 0.84; x++) {
          const i = (y * W + x) * C;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r > 170 && g > 150 && b > 150 && Math.min(r, g, b) > 120) {
            if (x / W < x0) x0 = x / W;
            if (x / W > x1) x1 = x / W;
            if (y / H < y0) y0 = y / H;
            if (y / H > y1) y1 = y / H;
          }
        }
      }
      return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: y1 - y0 };
    };

    for (const name of faces) {
      const c = await centre(path.join(ART_DIR, `${name}.webp`));
      const src = await centre(path.join(SOURCE_DIR, 'numbers', name.split('-')[1], `${name.split('-')[2]}.png`));
      // Same place on the card as the supplied art, within a couple of percent.
      expect({ name, cy: Math.abs(c.cy - src.cy) < 0.025 }).toEqual({ name, cy: true });
      expect({ name, cx: Math.abs(c.cx - 0.5) < 0.04 }).toEqual({ name, cx: true });
      // And roughly the same size — not shrunk into the middle of the card.
      expect({ name, h: Math.abs(c.h - src.h) < 0.06 }).toEqual({ name, h: true });
    }
  });

});
