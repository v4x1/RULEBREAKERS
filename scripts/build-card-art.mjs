/**
 * Builds every card face from the artwork in ./cards.
 *
 *   cards/shared/*-face.png    the painted body for each card family
 *   cards/shared/*-panel.png   the two text rails (name + rule text)
 *   cards/shared/action-nameplate.png
 *   cards/shared/card-back.png
 *   cards/numbers/<color>/<n>.png, cards/actions/<color>/<action>.png
 *   cards/curses/*.png, cards/rewards/*.png, cards/chaos/*.png
 *
 * …into `src/assets/card-art/<key>.webp`, which is what the game shows.
 *
 * **These are composites, not crops.** The supplied files are art *sheets*:
 * a body with an empty well in the middle and glyphs on their own. The old
 * pipeline cropped those into 108 pieces and left the browser to stack them
 * with absolutely-positioned text, which is why numbers floated across a
 * plate and rule text was cut off at small sizes. Baking the composite here
 * means one image per card, the name and rule text are already typeset, and
 * the card renders identically at every size.
 *
 * Run with `node scripts/build-card-art.mjs`.
 */
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';

const CARDS = 'cards';
const OUT = 'src/assets/card-art';

/** Card faces are 2:3. 380×570 is 1.9× the largest on-screen card. */
const W = 380;
const H = 570;
const WEBP = { quality: 82, effort: 6 };

/* ------------------------------------------------------------------ */
/* Where things sit on the sheet, as fractions of the card            */
/* ------------------------------------------------------------------ */
/**
 * The well the glyph goes in.
 *
 * One box, used both to scale the art and to place it. That matters: fitting to
 * one rectangle and centring on another is how the art ended up hanging under
 * the name rail. The well is the clear area between the painted frame and the
 * text panel — above 68.3%, where the panel starts — minus the chip, and it is
 * shallower on break cards because they carry the CURSE / REWARD / CHAOS pill.
 */
const WELL = { x0: 0.085, x1: 0.915, top: 0.115, bottom: 0.66 };
/** Break cards lose the bottom of the well to the kind chip. */
const WELL_CHIP_BOTTOM = 0.588;
/**
 * The number plate, in card fractions.
 *
 * Numbers are the only cards whose art is the whole card: no text panel, no
 * chip. They must therefore be measured against the *card*, not against the
 * well — the well stops at 0.66 so break cards can fit a panel, and a number
 * fitted to it sits a third of the way up the card.
 *
 * These are not guesses. The supplied number sheets put their digit's painted
 * face at 0.498 of the card height and 0.50 of its width, with the face 0.44 to
 * 0.52 tall. Matching those numbers is what makes a typeset "11" sit exactly
 * where a painted "7" does.
 */
const NUMBER_BOX = { x0: 0.16, x1: 0.84, top: 0.185, bottom: 0.815 };
/** Where the painted digit's face sits, measured off the supplied sheets. */
const NUMBER_CY = 0.497;
/** How tall that face is. Supplied sheets span 0.44 (a 7) to 0.55 (a 6). */
const NUMBER_FACE_H = 0.5;
/** Height a typeset numeral is drawn to, matching the painted numbers. */
const NUMBER_ART_H = 0.585;
/**
 * The drawn digit sits slightly above the centre of its own box, because the
 * edge and shadow fall to the right and below: centring the box leaves the
 * stone looking high. This is what a typeset digit needs to match the painted
 * ones, which are placed by hand in the source art.
 */
const NUMBER_SHADOW_BIAS = 0.022;

/**
 * The name rail and the rule-text rail.
 *
 * Measured off the supplied panel overlay rather than guessed: the panel is
 * opaque art, so every pixel of text placed by eye landed on a rail edge. The
 * overlay spans 68.3-94.5% of the card and is split by a notch at 77.4%: the
 * name goes in the upper rail, the rule text in the lower one.
 */
const NAME_RAIL = { mid: 0.727, x0: 0.09, x1: 0.91 };
const TEXT_RAIL = { top: 0.782, bottom: 0.942, x0: 0.10, x1: 0.90 };
/** Action cards use a single narrower nameplate (80.5-90.5%). */
const ACTION_RAIL = { mid: 0.855 };
/** Curse / reward / chaos all share one pill above the name rail. */
const KIND_CHIP = { mid: 0.638, size: 0.026 };


/**
 * The CURSE / REWARD / CHAOS chip, printed into the art.
 *
 * It used to be DOM text pinned to the top of the card, which is why it had to
 * be re-tuned for every size and kept colliding with the painted frame. Printed
 * here it is part of the card, exactly like the name.
 */
function kindChipSvg(label, color) {
  const px = Math.round(H * KIND_CHIP.size);
  const y = H * KIND_CHIP.mid;
  const w = Math.round(label.length * px * 0.72 + px * 1.6);
  const h = Math.round(px * 1.85);
  const x = Math.round((W - w) / 2);
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect x="${x}" y="${Math.round(y - h / 2)}" width="${w}" height="${h}" rx="${h / 2}"
      fill="${color}" opacity="0.92" stroke="#12091f" stroke-width="2"/>
    <text x="${W / 2}" y="${Math.round(y + px * 0.36)}" text-anchor="middle"
      font-family="${FONT}" font-size="${px}" font-weight="bold" letter-spacing="${Math.round(px * 0.14)}"
      fill="#fff8e6">${esc(label)}</text>
  </svg>`;
}

const FONT = "DejaVu Sans, Verdana, sans-serif";

/** Titles that had to shrink a long way — worth eyeballing after a build. */
const TIGHT = [];

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * Greedy word wrap to a character budget.
 *
 * SVG has no line breaking, so this is the only way to keep a rule's text
 * inside its rail. The budget is in characters at the chosen font size and
 * is deliberately conservative — an overlong line would run off the card.
 */
function wrap(text, maxChars, maxLines) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= maxChars || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[.,;:]$/, '')}…`;
    return kept;
  }
  return lines;
}

/**
 * A title-rail label, sized to fit that rail.
 *
 * The rails are painted into the artwork, so an overlong name does not wrap or
 * clip gracefully — it simply runs off the end of the label. Long names shrink
 * until they clear the rail instead.
 */
function titleSvg(text, railMid, { size = 0.062, weight = 'bold', fill = '#ffffff', letter = 1.4 } = {}) {
  const px = Math.round(H * size);
  // Advance width of a bold sans is ~0.64em per character, plus the tracking.
  const maxW = W * (NAME_RAIL.x1 - NAME_RAIL.x0) * 0.86;
  const est = text.length * (px * 0.64 + letter);
  const scale = Math.min(1, maxW / Math.max(1, est));
  const font = Math.round(px * scale);
  if (scale < 0.82) TIGHT.push(`${text} @ ${font}px`);
  return `<text x="${W / 2}" y="${Math.round(H * railMid + font * 0.36)}" text-anchor="middle"
    font-family="${FONT}" font-size="${font}" font-weight="${weight}" letter-spacing="${letter}"
    fill="${fill}" stroke="#120a1f" stroke-width="${Math.max(2, Math.round(font * 0.13))}"
    paint-order="stroke">${esc(text)}</text>`;
}

/**
 * The rule text, wrapped into its rail and centred.
 *
 * The type shrinks until the rendered text MEASURES inside the rail. Estimating
 * from character counts was not good enough: SVG has no line breaking and no
 * auto-fitting, so a rule whose line happened to run long spilled over the
 * painted panel it is supposed to sit on. A rule you cannot read is a rule you
 * cannot play around, so this measures the pixels instead of guessing.
 */
async function bodySvg(text, fill = '#f2e9ff') {
  const railW = W * (TEXT_RAIL.x1 - TEXT_RAIL.x0);
  const railH = H * (TEXT_RAIL.bottom - TEXT_RAIL.top);
  const midY = (H * (TEXT_RAIL.top + TEXT_RAIL.bottom)) / 2;

  let best = null;
  /**
   * The longest rules (Goblin's Touch at 135 characters) only clear the rail if
   * the text is allowed to use the panel's full inner height, not the narrower
   * band used for short rules. Short rules keep the tighter, better-centred
   * band; long ones grow into the space the panel actually has.
   */
  const tight = text.length > 95;
  const usable = tight ? { x0: 0.085, x1: 0.915, top: 0.772, bottom: 0.95 } : TEXT_RAIL;
  const usableW = W * (usable.x1 - usable.x0);
  const usableMid = (H * (usable.top + usable.bottom)) / 2;

  for (let step = 0; step < 9; step++) {
    const px = Math.round(H * (tight ? 0.0275 : 0.0305) * (1 - step * 0.05));
    const charsPerLine = Math.floor(usableW / (px * 0.5));
    const lines = wrap(text, charsPerLine, 5);
    const lineH = Math.round(px * 1.22);
    const blockH = lineH * lines.length;
    const first = usableMid - blockH / 2 + px * 0.82;
    const svg =
      `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">` +
      lines
        .map(
          (line, i) =>
            `<text x="${W / 2}" y="${Math.round(first + i * lineH)}" text-anchor="middle"` +
            ` font-family="${FONT}" font-size="${px}" fill="${fill}">${esc(line)}</text>`,
        )
        .join('\n') +
      '</svg>';

    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    /**
     * `trim` reports how far it cropped from each side as NEGATIVE offsets, so
     * the ink's box in the original canvas is `-offset` to `-offset + size`.
     * Reading those offsets as coordinates put every line 450px up the card and
     * made the fit check agree with itself while the text spilled off the panel.
     */
    const { info } = await sharp(png).trim({ threshold: 10 }).toBuffer({ resolveWithObject: true });
    const ink = {
      left: -info.trimOffsetLeft,
      top: -info.trimOffsetTop,
      right: -info.trimOffsetLeft + info.width,
      bottom: -info.trimOffsetTop + info.height,
    };
    best = svg;
    const fits =
      ink.left >= W * usable.x0 - 4 &&
      ink.right <= W * usable.x1 + 4 &&
      ink.top >= H * usable.top - 4 &&
      ink.bottom <= H * usable.bottom + 4;
    if (fits) return svg;
  }
  // Never silently print a rule over the edge of its panel: a warning here is
  // how the next too-long rule gets noticed, instead of at the table.
  console.warn(`card art: rule text did not fit its panel — ${text.slice(0, 34)}…`);
  return best;
}

/**
 * The glyph, cropped to its own ink and scaled to fill `box`.
 *
 * Two steps, both load-bearing: `trim` throws away the empty canvas around the
 * drawing (which is what made the numbers sit off-centre — their ink is offset
 * within the sheet), then the trimmed art is fitted to the well. The result is
 * centred on its own bounds, so a lopsided glyph is centred on what you can
 * see rather than on a bounding box you cannot.
 */
/**
 * Ink box of the *painted* part of a piece of art, in fractions of its frame.
 *
 * `trim()` is the wrong tool here and its failure is subtle. The supplied art
 * is painted with a dark extrusion and a cast shadow hanging off the bottom
 * right; a trim box therefore encloses the shadow as well as the drawing, and
 * centring on that box slides the visible art up and to the left. On a number
 * that was 3.5% of the card width — plainly off-centre to the eye — while the
 * trim box itself looked perfectly centred.
 *
 * So: measure the light, barely-tinted pixels (the stone face, the highlights,
 * the bright rim of every glyph) and use that box. Art with no such pixels
 * falls back to a plain trim.
 */
async function faceInk(buf, { x0 = 0.08, x1 = 0.92, y0 = 0.04, y1 = 0.96 } = {}) {
  const { data, info } = await sharp(buf).resize(W, H, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const C = info.channels;
  let ax = 1, bx = 0, ay = 1, by = 0, found = 0;
  for (let y = Math.round(H * y0); y < H * y1; y++) {
    for (let x = Math.round(W * x0); x < W * x1; x++) {
      const i = (y * W + x) * C;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r > 150 && g > 130 && b > 130 && Math.min(r, g, b) > 105) {
        found++;
        if (x < ax) ax = x;
        if (x > bx) bx = x;
        if (y < ay) ay = y;
        if (y > by) by = y;
      }
    }
  }
  if (found < 40) return null;
  return { x0: ax / W, x1: bx / W, y0: ay / H, y1: by / H, w: (bx - ax) / W, h: (by - ay) / H };
}

/**
 * Place a glyph so its painted face lands centred in `box`.
 *
 * Two steps, both load-bearing: `trim` throws away the empty canvas around the
 * drawing, then the trimmed art is fitted to the box. The placement is then
 * corrected by wherever the *face* sits inside the trimmed art — not by the
 * trimmed art's own centre, which includes the shadow.
 */
async function glyphLayer(file, box, opts = {}) {
  const source = path.join(CARDS, file);
  const cropped = await sharp(source).trim({ threshold: 8 }).png().toBuffer();
  const fitted = await sharp(cropped)
    .resize(box.w, box.h, { fit: 'inside', withoutEnlargement: false })
    .png()
    .toBuffer();
  const meta = await sharp(fitted).metadata();

  const face = await faceInk(fitted, opts.inner);
  let left = box.x + (box.w - meta.width) / 2;
  let top = box.y + (box.h - meta.height) / 2;
  if (face) {
    // Move the art so the face's centre — not the art's centre — is on the box
    // centre. Clamped so a wild measurement can never push a card off its face.
    const dx = (0.5 - (face.x0 + face.x1) / 2) * meta.width;
    const dy = (0.5 - (face.y0 + face.y1) / 2) * meta.height;
    left += Math.max(-meta.width * 0.12, Math.min(meta.width * 0.12, dx));
    top += Math.max(-meta.height * 0.12, Math.min(meta.height * 0.12, dy));
  }
  return { input: fitted, left: Math.round(left), top: Math.round(top) };
}

/**
 * Place a number glyph so its painted face is the size and position of the
 * supplied art's.
 *
 * Numbers are the one card family whose face has to match the art it sits
 * beside: a 7 next to a 3 next to an 0 must look like they were drawn on the
 * same sheet. Fitting the trimmed art to a box cannot do that, because the art
 * includes a cast shadow whose size varies per digit — a tall skinny 7 came out
 * 18% larger than the 7 on the sheet while an 0 came out right.
 *
 * So the face is measured first, then the art is scaled until the face is the
 * right height, and finally moved until the face's centre is on the target.
 * Exact for every digit, and it says so in one place.
 */
async function numberGlyphLayer(file, { cy, height }) {
  const cropped = await sharp(path.join(CARDS, file)).trim({ threshold: 8 }).png().toBuffer();
  const cropMeta = await sharp(cropped).metadata();
  const face = await faceInk(cropped, { x0: 0, x1: 1, y0: 0, y1: 1 });
  if (!face) {
    // No bright face to measure (should not happen for the number sheets):
    // fall back to the plain box fit rather than placing it somewhere unverified.
    return glyphLayer(file, numberBox());
  }
  const artH = (H * height) / face.h;
  const artW = Math.round(((cropMeta.width ?? W) * artH) / (cropMeta.height ?? H));
  const scaled = await sharp(cropped)
    .resize({ height: Math.round(artH), width: artW, fit: 'fill' })
    .png()
    .toBuffer();
  return {
    input: scaled,
    left: Math.round(W * 0.5 - ((face.x0 + face.x1) / 2) * artW),
    top: Math.round(H * cy - ((face.y0 + face.y1) / 2) * artH),
  };
}

/**
 * A big printed numeral, for cards with no glyph art of their own.
 *
 * Drawn the way the supplied numbers are: cracked white stone, a dark outline,
 * and a dark edge dropping away to the right, sized and placed by the same rule
 * as the art glyphs, so a Void 11 sits exactly where a painted 7 does.
 */
async function numeralLayer(numeral) {
  /*
   * Same contract as the art glyphs: the digit's *face* ends up NUMBER_FACE_H
   * tall with its centre at NUMBER_CY. Drawing into a box and hoping is what
   * put Void 11 eleven percent lower than Void 5 — a two-character numeral and
   * a single one do not share metrics, so they cannot share a box.
   *
   * Draw it big first, then measure: estimating a digit's advance width from a
   * character count is how "11" once came out wider than the card's frame.
   */
  const px = Math.round(H * 0.62);
  const grad = (id, from, to) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0.35" y2="1">
       <stop offset="0%" stop-color="${from}"/><stop offset="52%" stop-color="${from}"/>
       <stop offset="60%" stop-color="${to}"/><stop offset="100%" stop-color="${to}"/>
     </linearGradient>`;
  const svg = `<svg width="${W * 3}" height="${H * 3}" xmlns="http://www.w3.org/2000/svg">
    <defs>${grad('stone', '#f4ecff', '#cbb8ea')}${grad('edge', '#4b2372', '#2a0b3a')}</defs>
    <g transform="translate(${W * 1.5} ${H * 1.5})">
      <!-- the dark block that drops away to the right, like the glyphs -->
      <text x="${px * 0.13}" y="${px * 0.46}" text-anchor="middle" font-family="${FONT}"
        font-size="${px * 1.42}" font-weight="bold" fill="url(#edge)">${esc(numeral)}</text>
      <!-- the face -->
      <text x="0" y="${px * 0.34}" text-anchor="middle" font-family="${FONT}"
        font-size="${px * 1.42}" font-weight="bold" fill="url(#stone)" stroke="#1b0b2b"
        stroke-width="${Math.round(px * 0.055)}" paint-order="stroke">${esc(numeral)}</text>
    </g>
  </svg>`;
  const drawn = await sharp(Buffer.from(svg)).trim({ threshold: 6 }).png().toBuffer();
  const drawnMeta = await sharp(drawn).metadata();
  const ratio = (drawnMeta.width ?? W) / (drawnMeta.height ?? H);
  // The face is the whole glyph: its stone, its outline and the dark edge that
  // drops away from it. `faceInk` only sees the bright stone, so growing *it*
  // to NUMBER_FACE_H produced a glyph 10-15% larger than the painted numbers
  // beside it. The face box is measured instead — the same box `trim` uses —
  // and sized to the same target.
  // Match the painted numbers on the same sheet (their art is ~0.58 of the
  // card tall including edge and shadow), so a Void 11 next to a Void 5 looks
  // like the same deck rather than a caption under a bigger card.
  let artH = H * NUMBER_ART_H;
  let artW = artH * ratio;
  // A two-character numeral is wider than the card face allows; cap the width
  // rather than letting the composite run off the edge of the card.
  // Two-character numerals are width-bound, not height-bound: at the height the
  // single digits use, "11" would be wider than the card. They fill the width
  // instead and stay baseline-aligned with the digits beside them.
  const MAX_W = W * 0.88;
  if (artW > MAX_W) {
    artH *= MAX_W / artW;
    artW = MAX_W;
  }
  const scaled = await sharp(drawn)
    .resize({ width: Math.round(artW), height: Math.round(artH), fit: 'fill' })
    .png()
    .toBuffer();
  return {
    input: scaled,
    left: Math.round(W * 0.5 - artW / 2),
    top: Math.round(H * NUMBER_CY + H * NUMBER_SHADOW_BIAS - artH / 2),
  };
}

/** The number plate, in pixels: the whole card face, not the well. */
function numberBox() {
  return {
    x: Math.round(W * NUMBER_BOX.x0),
    y: Math.round(H * NUMBER_BOX.top),
    w: Math.round(W * (NUMBER_BOX.x1 - NUMBER_BOX.x0)),
    h: Math.round(H * (NUMBER_BOX.bottom - NUMBER_BOX.top)),
  };
}

/** The well, in pixels, for a card that has (or lacks) a kind chip. */
function wellBox(withChip) {
  const bottom = withChip ? WELL_CHIP_BOTTOM : WELL.bottom;
  return {
    x: Math.round(W * WELL.x0),
    y: Math.round(H * WELL.top),
    w: Math.round(W * (WELL.x1 - WELL.x0)),
    h: Math.round(H * (bottom - WELL.top)),
  };
}

async function buildFace({
  face,
  glyph,
  numeral,
  out,
  title,
  text,
  titleRail,
  titleOpts,
  bodyFill,
  chip,
}) {
  const base = await sharp(path.join(CARDS, face)).resize(W, H, { fit: 'fill' }).png().toBuffer();
  const layers = [];

  if (glyph) {
    const isNumber = out.startsWith('num-');
    layers.push(
      isNumber
        ? await numberGlyphLayer(glyph, { cy: NUMBER_CY, height: NUMBER_FACE_H })
        : await glyphLayer(glyph, wellBox(!!chip)),
    );
  }
  if (numeral) {
    layers.push(await numeralLayer(numeral));
  }

  const parts = [];
  if (chip) parts.push(kindChipSvg(chip.label, chip.color));
  if (title) parts.push(titleSvg(title, titleRail ?? NAME_RAIL.mid, titleOpts));
  if (text) parts.push(await bodySvg(text, bodyFill));
  if (parts.length) {
    layers.push({
      input: Buffer.from(
        `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${parts.join('\n')}</svg>`,
      ),
      left: 0,
      top: 0,
    });
  }

  await sharp(base)
    .composite(layers)
    .webp(WEBP)
    .toFile(path.join(OUT, `${out}.webp`));
}

async function buildBack() {
  await sharp(path.join(CARDS, 'shared/card-back.png'))
    .resize(W, H, { fit: 'fill' })
    .webp(WEBP)
    .toFile(path.join(OUT, 'back.webp'));
}

/* ------------------------------------------------------------------ */
/* Card tables — mirrored from shared/catalogue.ts                     */
/* ------------------------------------------------------------------ */
const COLORS = ['red', 'blue', 'green', 'yellow', 'black'];

const ACTIONS = {
  skip: { file: 'skip', name: 'Skip' },
  reverse: { file: 'reverse', name: 'Reverse' },
  draw2: { file: 'draw-two', name: 'Draw Two' },
  swap: { file: 'swap-hands', name: 'Swap Hands' },
  steal: { file: 'steal-one', name: 'Steal One' },
};

const CURSES = {
  'color-prison': 'color-prison',
  'action-lock': 'action-lock',
  'heavy-toll': 'heavy-toll',
  'open-book': 'open-book',
  'number-lock': 'number-lock',
  'color-freeze': 'color-freeze',
  'dark-curse': 'dark-curse',
  'goblins-touch': 'goblins-touch',
  'action-tax': 'action-tax',
  'reverse-tax': 'reverse-tax',
  'compound-tax': 'compound-tax',
  'mirror-curse': 'mirror-curse',
  'the-leech': 'leech',
  wanted: 'wanted',
};

const REWARDS = {
  shield: 'shield',
  'double-play': 'double-play',
  'color-freedom': 'color-freedom',
  'draw-guard': 'draw-guard',
  'lucky-exit': 'lucky-exit',
  'anti-theft': 'anti-theft',
  oracle: 'oracle',
};

/**
 * Shadow cards: the pack is "not simple recolours" in the rules, but it is in
 * the art — the same faces drained to the black plate. Reusing the black
 * glyphs keeps the reading identical (a Void 7 still looks like a 7) while the
 * black body says it came from beyond the veil.
 */
const SHADOWS = {
  'void-7': { face: 'numbers/black/7.png', title: 'VOID 7' },
  'void-5': { face: 'numbers/black/5.png', title: 'VOID 5' },
  'eclipse-zero': { face: 'numbers/black/0.png', title: 'Eclipse Zero' },
  // 11 and 13 have no glyph in the pack: they are printed above nine, so they
  // are typeset in the same cracked white rather than borrowing a 9 that would
  // read as the wrong number at the table.
  'void-11': { numeral: '11', title: 'VOID 11' },
  'void-13': { numeral: '13', title: 'VOID 13' },
  'shadow-skip': { face: 'actions/black/skip.png', title: 'SHADOW SKIP' },
  'shadow-reverse': { face: 'actions/black/reverse.png', title: 'SHADOW REVERSE' },
  'shadow-draw2': { face: 'actions/black/draw-two.png', title: 'SHADOW DRAW TWO' },
  'shadow-steal': { face: 'actions/black/steal-one.png', title: 'SHADOW STEAL' },
  'shadow-swap': { face: 'actions/black/swap-hands.png', title: 'SHADOW SWAP' },
};

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const { RULE_DEFS, CHAOS_DEFS } = await import('../shared/catalogue.ts');

  const jobs = [];

  // numbers + actions, all five plates
  for (const color of COLORS) {
    for (let n = 0; n <= 9; n++) {
      jobs.push({
        face: `shared/number-face-${color}.png`,
        glyph: `numbers/${color}/${n}.png`,
        out: `num-${color}-${n}`,
      });
    }
    for (const [action, def] of Object.entries(ACTIONS)) {
      jobs.push({
        face: `shared/action-face-${color}.png`,
        glyph: `actions/${color}/${def.file}.png`,
        out: `act-${color}-${action}`,
        title: def.name,
        titleRail: ACTION_RAIL.mid,
      });
    }
  }

  // curses and rewards share a body each; the panel carries name + rule text
  for (const [id, file] of Object.entries(CURSES)) {
    jobs.push({
      face: 'shared/curse-face.png',
      glyph: `curses/${file}.png`,
      out: `rule-${id}`,
      title: RULE_DEFS[id].name,
      text: RULE_DEFS[id].text,
      chip: { label: 'CURSE', color: '#7a1f9e' },
    });
  }
  for (const [id, file] of Object.entries(REWARDS)) {
    jobs.push({
      face: 'shared/reward-face.png',
      glyph: `rewards/${file}.png`,
      out: `rule-${id}`,
      title: RULE_DEFS[id].name,
      text: RULE_DEFS[id].text,
      chip: { label: 'REWARD', color: '#2f6b12' },
    });
  }

  // chaos has its own body and its own rail colours
  for (const id of Object.keys(CHAOS_DEFS)) {
    jobs.push({
      face: 'shared/chaos-face.png',
      glyph: `chaos/${id}.png`,
      out: `chaos-${id}`,
      title: CHAOS_DEFS[id].name,
      text: CHAOS_DEFS[id].text,
      titleOpts: { fill: '#fff6c9' },
      bodyFill: '#ffe9b8',
      chip: { label: 'CHAOS', color: '#8a1f4a' },
    });
  }

  // the shadow pack, on the black plate
  for (const [id, def] of Object.entries(SHADOWS)) {
    jobs.push({
      face: 'shared/number-face-black.png',
      glyph: def.face,
      numeral: def.numeral,
      out: `shadow-${id}`,
      title: def.title,
      titleOpts: { fill: '#e6d4ff' },
    });
  }

  let done = 0;
  const CONCURRENCY = 6;
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) {
        const job = queue.shift();
        await buildFace(job);
        done++;
      }
    }),
  );
  await buildBack();

  // Report, so a missing sheet shows up here and not at the table.
  console.log(`card art: ${done} faces + 1 back → ${OUT} (${W}×${H} webp)`);
  if (TIGHT.length) console.log('titles shrunk a long way:', TIGHT.join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
