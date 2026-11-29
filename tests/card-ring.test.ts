/**
 * One ring, on the card, never a square one behind it.
 *
 * Reported from a screenshot: selecting a card left a bright square stroke
 * around a rounded card. Two things had gone wrong at once, and both are the
 * kind of thing a structural test never catches.
 *
 *  1. Two rings were painted. `.hand-card.playable .card` drew a green ring on
 *     the card face, then `.hand-card.selected` drew a second, wider ring as a
 *     box-shadow on the *wrapper* — an unrounded box around the rounded card.
 *     The wrapper's ring is a rectangle, so a square green stroke appeared
 *     behind the card's own rounded edge.
 *  2. A zero-spread box-shadow does not follow a corner radius faithfully. On a
 *     14px radius a 3px ring sweeps a much tighter arc than the card's corner,
 *     so the ring visibly cut the corner off and read as a square-ish outline.
 *
 * The rules now: the ring is a *spread* box-shadow, it lives on `.card` (the
 * element that owns the radius), and each state replaces the previous ring
 * rather than adding to it. These assertions read the real cascade.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const css = readFileSync(path.resolve(__dirname, '../src/styles/cards.css'), 'utf8');

/**
 * Every declaration block whose selector *list* contains `selector`.
 *
 * A selector may be one of several sharing a block (`.a, .b { … }`), so matching
 * a bare `selector {` misses every rule that is not last in its group — which is
 * exactly where these rings live.
 */
function rulesFor(selector: string): string[] {
  const out: string[] = [];
  // Comments must go first: they are full of commas, and a selector list that
  // swallowed a comment would never equal anything.
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (selectors.includes(selector)) out.push(m[2]);
  }
  return out;
}

/** The parts of a box-shadow value that paint a ring: zero-offset, spread>0. */
function ringParts(shadow: string): Array<{ blur: number; spread: number; offsetX: number; offsetY: number }> {
  return shadow
    .split(/,(?![^(]*\))/) // split on commas that are not inside a colour function
    .map((part) => {
      // Offsets and blur are often unitless zeros (`0 0 0 3px`), so take every
      // numeric token, not only the ones carrying `px`.
      const nums = [...part.matchAll(/(-?\d*\.?\d+)(?:px)?/g)].map((m) => parseFloat(m[1]));
      const [offsetX = 0, offsetY = 0, blur = 0, spread = 0] = nums;
      return { offsetX, offsetY, blur, spread };
    })
    .filter((s) => s.offsetX === 0 && s.offsetY === 0 && s.spread > 0);
}

describe('the playable / selected ring', () => {
  // Selectors include the leading dot: the helper matches whole selector lines.
  // Hover is not a state any more: a card under the pointer is exactly the card
  // beside it. The ring belongs to playable (before you touch it) and selected.
  const states = [
    '.hand-card.playable > .card',
    '.hand-card.selected > .card',
  ];

  it('paints the ring on the card face, not on the wrapper around it', () => {
    // A ring on `.hand-card` is a rectangle: the wrapper has no border-radius,
    // because the card inside owns the rounded shape.
    for (const sel of ['.hand-card.selected', '.hand-card.playable']) {
      for (const block of rulesFor(sel)) {
        const shadows = block.match(/box-shadow:\s*([^;]+);/);
        if (!shadows) continue;
        expect({ sel, rings: ringParts(shadows[1]).length }).toEqual({ sel, rings: 0 });
      }
    }
    // ...and it is present on the card for every state.
    for (const sel of states) {
      const blocks = rulesFor(sel);
      expect({ sel, present: blocks.length > 0 }).toEqual({ sel, present: true });
      const ringed = blocks.some((b) => {
        const m = b.match(/box-shadow:\s*([^;]+);/);
        return m ? ringParts(m[1]).length > 0 : false;
      });
      expect({ sel, ringed }).toEqual({ sel, ringed: true });
    }
  });

  it('draws the ring with a spread, so it follows the rounded corner', () => {
    // `0 0 0 3px colour` has spread 3: the shadow is the card's own shape grown
    // outward by 3px. Without the spread the shadow is a tight tighter arc.
    for (const sel of states) {
      for (const block of rulesFor(sel)) {
        const m = block.match(/box-shadow:\s*([^;]+);/);
        if (!m) continue;
        for (const ring of ringParts(m[1])) {
          expect({ sel, blur: ring.blur }).toEqual({ sel, blur: 0 });
        }
      }
    }
  });

  it('draws exactly one ring per state, and never two different greens', () => {
    for (const sel of states) {
      const rings = rulesFor(sel).flatMap((block) => {
        const m = block.match(/box-shadow:\s*([^;]+);/);
        return m ? ringParts(m[1]) : [];
      });
      expect({ sel, count: rings.length }).toEqual({ sel, count: 1 });
    }
  });

  it('gives the same ring to a break card held up for confirmation', () => {
    // The break-confirm card is the same `.card` inside a plain wrapper, so the
    // `.card:has(.card-art).playable` half of the rule must care for it too —
    // otherwise a curse you may play shows no ring while the rest of the hand does.
    const [block] = rulesFor('.card:has(.card-art).playable');
    expect(block).toBeTruthy();
    const m = block.match(/box-shadow:\s*([^;]+);/);
    expect(m).toBeTruthy();
    expect(ringParts(m![1])).toHaveLength(1);
  });

  it('leaves the card shadows (drop and lift) alone', () => {
    // The fix must not flatten the card off the table: the offset shadows that
    // give it thickness are still there.
    const blocks = rulesFor('.hand-card.playable > .card').join('\n');
    expect(blocks).toMatch(/0 6px 0 rgba\(0, 0, 0, 0\.35\)/);
    const selected = rulesFor('.hand-card.selected > .card').join('\n');
    expect(selected).toMatch(/0 10px 0/);
  });
});
