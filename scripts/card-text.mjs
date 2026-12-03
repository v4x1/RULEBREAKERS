/**
 * Where the words go on a card, and how big they are.
 *
 * The art layers in ./cards are 1024×1536 sheets drawn to be stacked, with an
 * empty box left on them for the name and (on Curse, Reward and Chaos cards)
 * the description. These are those boxes. Widths and type sizes are fractions
 * of the card WIDTH; vertical positions are fractions of the card HEIGHT.
 *
 * Text is drawn as vector outlines from the two bundled fonts, so a build on
 * any machine produces the same card — system fonts are never involved.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import opentype from 'opentype.js';

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../cards/fonts');

function load(file) {
  const buf = readFileSync(path.join(FONT_DIR, file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

const NAME_FONT = load('lilita-one.woff');
const BODY_FONT = load('barlow-condensed-bold.woff');

export const LAYOUT = {
  /** The nameplate on an Action card. */
  actionName: { cy: 0.8463, maxW: 0.72, size: 0.078 },
  /** The upper rail of the Curse / Reward / Chaos panel. */
  panelName: { cy: 0.7227, maxW: 0.72, size: 0.078 },
  /** The lower rail of that panel. */
  description: { cy: 0.8509, maxW: 0.816, size: 0.055, leading: 1.18, maxLines: 2 },
};

const widthOf = (font, text, size) => font.getAdvanceWidth(text, size);

/** One line, upper case; a long name shrinks until it clears the rail. */
export function fitName(text, cardWidth, box) {
  const label = String(text).toUpperCase();
  const full = cardWidth * box.size;
  const max = cardWidth * box.maxW;
  const size = Math.min(full, (full * max) / widthOf(NAME_FONT, label, full));
  return { lines: [label], size, width: widthOf(NAME_FONT, label, size) };
}

/** The most even way to break `text` into at most two lines. */
function balance(text, size, max) {
  if (widthOf(BODY_FONT, text, size) <= max) return [text];
  const words = text.split(/\s+/);
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const widest = Math.max(...lines.map((l) => widthOf(BODY_FONT, l, size)));
    if (!best || widest < best.widest) best = { lines, widest };
  }
  return best && best.widest <= max ? best.lines : null;
}

/**
 * Wrap a description to two lines at most, shrinking only if it has to.
 *
 * Throws rather than truncating: a rule with its ending cut off is a rule the
 * player cannot play around, so a too-long one has to be noticed at build time.
 */
export function fitDescription(text, cardWidth) {
  const box = LAYOUT.description;
  const full = cardWidth * box.size;
  const max = cardWidth * box.maxW;
  for (let scale = 1; scale >= 0.75; scale -= 0.025) {
    const size = full * scale;
    const lines = balance(String(text).trim(), size, max);
    if (lines) {
      const width = Math.max(...lines.map((l) => widthOf(BODY_FONT, l, size)));
      return { lines, size, width, scale };
    }
  }
  throw new Error(`Description is too long for its card: "${text}"`);
}

function outline(font, text, cx, baseline, size, fill) {
  const x = cx - widthOf(font, text, size) / 2;
  return `<path d="${font.getPath(text, x, baseline, size).toPathData(2)}" fill="${fill}"/>`;
}

/** The SVG overlay holding a card's words. */
export function textSvg({ width, height, name, nameBox, description }) {
  const cx = width / 2;
  const parts = [];

  const title = fitName(name, width, nameBox);
  // Names are capitals, so centre them on the cap height.
  const cap = (NAME_FONT.tables.os2.sCapHeight || NAME_FONT.ascender * 0.72) / NAME_FONT.unitsPerEm;
  parts.push(
    outline(NAME_FONT, title.lines[0], cx, height * nameBox.cy + (cap * title.size) / 2, title.size, '#ffffff'),
  );

  if (description) {
    const box = LAYOUT.description;
    const { lines, size } = fitDescription(description, width);
    const lineH = size * box.leading;
    const top = height * box.cy - (lines.length * lineH) / 2;
    const mid =
      ((BODY_FONT.ascender + BODY_FONT.descender) / 2 / BODY_FONT.unitsPerEm) * size;
    lines.forEach((line, i) => {
      parts.push(outline(BODY_FONT, line, cx, top + (i + 0.5) * lineH + mid, size, '#f6f1ff'));
    });
  }

  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Arabic                                                             */
/* ------------------------------------------------------------------ */
/**
 * Arabic has to be shaped (letters change form and join, and the line runs right
 * to left), which the outline code above does not do. The words are therefore
 * set by Pango, through sharp, from the bundled Cairo fonts. The result is a
 * picture of the text, laid over the card exactly like the English outlines.
 */
import sharp from 'sharp';

const AR_NAME = { font: 'Cairo ExtraBold', file: 'cairo-extrabold.ttf' };
const AR_BODY = { font: 'Cairo Bold', file: 'cairo-bold.ttf' };

async function setText(text, { font, file }, px, extra = {}) {
  const markup = `<span foreground="white" font="${font} ${px}">${String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
  const buf = await sharp({
    text: { text: markup, fontfile: path.join(FONT_DIR, file), rgba: true, dpi: 72, ...extra },
  })
    .png()
    .toBuffer();
  const { width, height } = await sharp(buf).metadata();
  return { buf, width, height };
}

/** Name (one line, shrunk to fit) and description (two lines at most). */
export async function arabicLayers({ width, height, name, nameBox, description }) {
  const out = [];
  const place = (img, cx, cy) => ({
    input: img.buf,
    left: Math.round(cx - img.width / 2),
    top: Math.round(cy - img.height / 2),
  });

  // The name: big, white, one line.
  let px = width * nameBox.size * 1.12;
  let img = await setText(name, AR_NAME, px);
  const maxW = width * nameBox.maxW;
  if (img.width > maxW) {
    px = (px * maxW) / img.width;
    img = await setText(name, AR_NAME, px);
  }
  // Cairo's line box sits a little low of the glyph mass.
  out.push(place(img, width / 2, height * nameBox.cy - px * 0.04));

  if (description) {
    const box = LAYOUT.description;
    const limit = width * box.maxW * 0.95;
    let body = null;
    for (let scale = 1.18; scale >= 0.6; scale -= 0.04) {
      const size = width * box.size * scale;
      const lineH = size * 1.5;
      const img2 = await setText(description, AR_BODY, size, {
        width: Math.floor(limit),
        align: 'centre',
        spacing: 0,
      });
      if (img2.height <= lineH * box.maxLines + size * 0.35) {
        body = img2;
        if (scale < 0.8) console.log(`  small Arabic text (${scale.toFixed(2)}): ${description}`);
        break;
      }
    }
    if (!body) throw new Error(`Arabic description is too long for its card: "${description}"`);
    out.push(place(body, width / 2, height * box.cy - body.height * 0.02));
  }
  return out;
}
