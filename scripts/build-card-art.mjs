/**
 * Turns the generated card art in ./card-art-src into compact web assets:
 *
 *   public/card-art/plate-<colour>.png   card face plates (no glyph)
 *   public/card-art/back.png             card back
 *   public/card-art/icon-<name>.png      glyphs keyed off a flat magenta bg
 *
 * Run with `node scripts/build-card-art.mjs` after adding raw art.
 */
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';

const SRC = 'card-art-src';
const OUT = 'public/card-art';
const PLATE_W = 320;
const PLATE_H = 464;
const ICON = 200;

const PLATES = ['red', 'blue', 'green', 'yellow', 'black'];

/**
 * Finds the card bounds by locating the card's own outer edge: start from the
 * page centre (always card) and walk out until the colour stops changing
 * smoothly on all four sides. The walk is done on several parallel lines and
 * the median is used, so notches and props do not drag the box open.
 */
async function findCardBox(file) {
  const full = await sharp(file).metadata();
  const W = 420;
  const { data, info } = await sharp(file)
    .resize(W, null)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const px = (x, y) => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const diff = (a, b) =>
    Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  // a hard edge in these renders is >90; card gradients stay well under 40
  const EDGE = 80;
  const walk = (sx, sy, dx, dy, limit) => {
    let x = sx;
    let y = sy;
    let prev = px(x, y);
    for (let i = 0; i < limit; i++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) return i;
      const cur = px(nx, ny);
      if (diff(prev, cur) > EDGE) return i;
      prev = cur;
      x = nx;
      y = ny;
    }
    return limit;
  };
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  const med = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  // sample lines across the middle 55% of the card
  const lines = [-0.22, -0.12, -0.04, 0.04, 0.12, 0.22];
  const left = med(lines.map((t) => walk(cx, Math.round(cy + t * height), -1, 0, width)));
  const right = med(lines.map((t) => walk(cx, Math.round(cy + t * height), 1, 0, width)));
  const top = med(lines.map((t) => walk(Math.round(cx + t * width), cy, 0, -1, height)));
  const bottom = med(lines.map((t) => walk(Math.round(cx + t * width), cy, 0, 1, height)));
  const s = full.width / width;
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
  const x0 = clamp((cx - left) * s, full.width - 1);
  const y0 = clamp((cy - top) * s, full.height - 1);
  const x1 = clamp((cx + right) * s, full.width - 1);
  const y1 = clamp((cy + bottom) * s, full.height - 1);
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Recolours a blue plate to another hue, keeping luminance and border tone. */
async function recolour(srcName, outName, hueShiftDeg, satBias = 1) {
  const file = path.join(SRC, `${srcName}.png`);
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.from(data);
  // The master plate is blue (hue ~210). Remap only neighbouring blues so the
  // cream border and the neutral shadow stay untouched.
  const BASE = 210;
  for (let i = 0; i < data.length; i += 4) {
    let [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    const dh = Math.abs(((h - BASE + 540) % 360) - 180);
    // Two passes:
    //  • vivid blue pixels are the card body → full recolour
    //  • muted blue-grey pixels are shading and the pale frame → recast in the
    //    new hue at one-third strength so nothing stays blue
    if (l > 0.06 && l < 0.95 && dh < 55) {
      if (s > 0.32) {
        h = (BASE + hueShiftDeg + 360) % 360;
        s = Math.min(1, s * satBias);
      } else if (s > 0.06) {
        h = (BASE + hueShiftDeg + 360) % 360;
        s = s * 0.8;
        l = Math.min(1, l * 0.92);
      }
    }
    const [r, g, b] = hslToRgb(h, s, l);
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
  }
  await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize(PLATE_W, PLATE_H, { fit: 'fill' })
    .png({ compressionLevel: 9, palette: true, quality: 92 })
    .toFile(path.join(OUT, outName));
  console.log('recolour', outName);
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h * 360, s, l];
}

function hslToRgb(h, s, l) {
  h /= 360;
  const f = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}

async function makePlate(srcName, outName) {
  const src = path.join(SRC, `${srcName}.png`);
  const box = await findCardBox(src);
  await sharp(src)
    .extract(box)
    .resize(PLATE_W, PLATE_H, { fit: 'fill' })
    .png({ compressionLevel: 9, palette: true, quality: 92 })
    .toFile(path.join(OUT, outName));
  console.log('plate', outName, `${box.width}x${box.height}`);
}

/** Keys a flat magenta emblem background away and writes a centred square icon. */
async function makeIcon(name) {
  const file = path.join(SRC, `icon-${name}.png`);
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const magenta = Math.min(r, b) - g;
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = magenta > 60 ? 0 : magenta > 8 ? Math.round(255 * (1 - (magenta - 8) / 52)) : 255;
  }
  await sharp(out, { raw: { width, height, channels: 4 } })
    .trim({ threshold: 2 })
    .resize(ICON, ICON, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, `icon-${name}.png`));
  console.log('icon', name);
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const what = process.argv[2] ?? 'all';
  if (what === 'recolour') {
    // the generated blue card is the master plate; the other colours are hues
    // target hues: red 356, green 118, yellow 46  (base plate is blue at 210)
    await recolour('fb-blue', 'plate-red.png', 146, 1.15);
    await recolour('fb-blue', 'plate-green.png', -92, 1.05);
    await recolour('fb-blue', 'plate-yellow.png', -164, 1.2);
    return;
  }
  if (what === 'icons' || what === 'all') {
    const files = await fs.readdir(SRC);
    const icons = files.filter((f) => f.startsWith('icon-')).map((f) => f.slice(5, -4));
    for (const name of icons) await makeIcon(name);
  }
  if (what === 'plates' || what === 'all') {
    for (const c of PLATES) await makePlate(`plate-${c}`, `plate-${c}.png`);
    await makePlate('back', 'back.png');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
