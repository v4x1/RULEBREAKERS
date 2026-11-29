/**
 * The match screen's layout contract.
 *
 * The reported breakage ("ui is very broken") was not a missing style — it was
 * two layouts running at once. A 3-column HUD template from the drawn-table
 * era stayed live while the markup had moved to a single hand row, so every
 * child landed in an arbitrary grid cell and the table collapsed to the
 * top-left. Structural tests passed throughout, because the DOM was correct.
 *
 * These assertions are deliberately about the cascade, not the markup.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const css = readFileSync(path.resolve(__dirname, '../src/styles/table.css'), 'utf8');

/** Every declaration block for a selector, in source order. */
function rulesFor(selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'g');
  return [...css.matchAll(re)].map((m) => m[1]);
}

describe('match screen cascade', () => {
  it('declares each layout container exactly once', () => {
    // Two rules for the same selector is how the last drift happened: the old
    // one silently kept winning where it was more specific.
    for (const sel of ['.game-hud', '.table-wrap', '.hand-row']) {
      expect({ sel, count: rulesFor(sel).length }).toEqual({ sel, count: 1 });
    }
  });

  it('keeps the HUD a single column, not a fixed grid', () => {
    const [hud] = rulesFor('.game-hud');
    expect(hud).toMatch(/display:\s*flex/);
    expect(hud).toMatch(/flex-direction:\s*column/);
    // a fixed track template cannot describe this markup
    expect(hud).not.toMatch(/grid-template-columns/);
  });

  it('centres the table instead of pinning it to a corner', () => {
    const [stage] = rulesFor('.game-screen .table-stage');
    expect(stage).toMatch(/display:\s*grid/);
    expect(stage).toMatch(/place-items:\s*center/);
    const [wrap] = rulesFor('.table-wrap');
    // the painted table's box is gone; a forced aspect ratio letterboxes it
    expect(wrap).not.toMatch(/aspect-ratio/);
    // Seats ring the table, so the wrap is an open field, not a column grid.
    expect(wrap).not.toMatch(/grid-template-areas/);
  });

  it('calls every hook before any early return', () => {
    // React #300 in production ("Something broke — fitting, really") was exactly
    // this: a useMemo added below `if (!game) return null`, so the hook count
    // changed between renders and the screen crashed after the first frame.
    const src = readFileSync(path.resolve(__dirname, '../src/screens/GameScreen.tsx'), 'utf8');
    // Scope to GameScreen's own body. Other components in the file legitimately
    // start with hooks after their own code, and must not trip this.
    const start = src.indexOf('export function GameScreen(');
    const nextComponent = src.slice(start + 10).search(/\n(export )?function [A-Z]/);
    const body = src.slice(start, start + 10 + nextComponent);
    const lines = body.split('\n');
    const firstReturn = lines.findIndex((l) => /^\s+if \(!game\) return null;/.test(l));
    expect(firstReturn).toBeGreaterThan(-1);
    const hookAfterReturn = lines
      .slice(firstReturn)
      .map((l, i) => ({ line: l.trim(), n: firstReturn + i + 1 }))
      .filter(({ line }) => /use(State|Effect|Memo|Callback|Ref|Reducer|Context)\s*[(<]/.test(line));
    expect(hookAfterReturn).toEqual([]);
  });

  it('keeps effect overlays in the top corner, never over the table', () => {
    // A full-screen wash hid the hand at the exact moment it changed, so the
    // player could not see what the Curse did.
    for (const sel of ['.dark-wash', '.goblin-wave', '.shatter-fx']) {
      const [rule] = rulesFor(sel);
      expect({ sel, present: !!rule }).toEqual({ sel, present: true });
      expect({ sel, fills: /inset:\s*0/.test(rule) }).toEqual({ sel, fills: false });
      expect({ sel, corner: /top:\s*\d+px/.test(rule) }).toEqual({ sel, corner: true });
    }
  });

  it('never leaves a rule for an element the markup no longer has', () => {
    const markup = readFileSync(path.resolve(__dirname, '../src/screens/GameScreen.tsx'), 'utf8');
    // The break pillar is gone: breaks live in the hand, so its styles must be
    // gone too rather than left behind as dead weight.
    for (const cls of ['seat-fan', 'area-A::after', 'area-B::before', 'side-pillar', 'side-card']) {
      const base = cls.split('::')[0].split(' ')[0].replace('.', '');
      if (cls.includes('::')) continue; // pseudo-elements have no markup
      const used = new RegExp(`className="[^"]*\\b${base}\\b`).test(markup);
      expect({ cls, styled: rulesFor(`.${base}`).length > 0, used }).toEqual({
        cls,
        styled: false,
        used: false,
      });
    }
  });
});
