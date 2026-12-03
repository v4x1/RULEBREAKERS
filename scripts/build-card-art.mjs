/**
 * Builds every card face from the artwork in ./cards.
 *
 *   cards/shared/*-face.png       the painted body for each card family
 *   cards/shared/*-panel.png      the name + description rails
 *   cards/shared/action-nameplate.png
 *   cards/shared/card-back.png
 *   cards/numbers/<color>/<n>.png, cards/actions/<color>/<action>.png
 *   cards/curses/*.png, cards/rewards/*.png, cards/chaos/*.png
 *
 * …into `src/assets/card-art/<key>.webp`, which is what the game shows.
 *
 * Every PNG is a full 1024×1536 sheet, already positioned. They are stacked at
 * the same origin and never trimmed, scaled or nudged individually — doing so
 * is what moves art off centre and into the text boxes.
 *
 * Words on cards (see ./card-text.mjs):
 *   - Action cards show their name.
 *   - Curse, Reward and Chaos cards show their name and description, read from
 *     `shared/catalogue.ts` — edit the text there and rebuild.
 *   - Number cards (including the black Shadow Pack) show only the numeral.
 *
 * Run with `npm run build:art`.
 */
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LAYOUT, textSvg, arabicLayers } from './card-text.mjs';

const CARDS = 'cards';
const OUT = 'src/assets/card-art';

/** Card faces are 2:3. 380×570 is 1.9× the largest on-screen card. */
const W = 380;
const H = 570;
const WEBP = { quality: 82, effort: 6 };
/**
 * Cards with a rule to read are also baked at twice the size: they are held up
 * full screen, where the 380px face would be soft.
 */
const LARGE_OUT = 'src/assets/card-art-large';
const AR_OUT = 'src/assets/card-art-ar';
const AR_LARGE_OUT = 'src/assets/card-art-large-ar';

async function layer(file, w, h) {
  const source = path.join(CARDS, file);
  const meta = await sharp(source).metadata();
  if (meta.width * 3 !== meta.height * 2) {
    throw new Error(`${source} is ${meta.width}×${meta.height}; card layers must be 2:3 sheets`);
  }
  return sharp(source).resize(w, h, { fit: 'fill' }).png().toBuffer();
}

async function buildFace({ layers, out, text }, dir = OUT, scale = 1, lang = 'en') {
  const w = W * scale;
  const h = H * scale;
  const [base, ...rest] = await Promise.all(layers.map((file) => layer(file, w, h)));
  const composite = rest.map((input) => ({ input, left: 0, top: 0 }));
  if (text && lang === 'ar') {
    composite.push(...(await arabicLayers({ width: w, height: h, ...text })));
  } else if (text) {
    composite.push({
      input: Buffer.from(textSvg({ width: w, height: h, ...text })),
      left: 0,
      top: 0,
    });
  }
  await sharp(base).composite(composite).webp(WEBP).toFile(path.join(dir, `${out}.webp`));
}

/* ------------------------------------------------------------------ */
/* Card tables                                                        */
/* ------------------------------------------------------------------ */
/** `black` is the Shadow Pack: the same cards on the black sheets. */
const COLORS = ['red', 'blue', 'green', 'yellow', 'black'];

/** Game id → artwork file name, where the two differ. */
const ACTION_FILES = {
  skip: 'skip',
  reverse: 'reverse',
  draw2: 'draw-two',
  swap: 'swap-hands',
  steal: 'steal-one',
};
const RULE_FILES = { 'the-leech': 'leech' };

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  await fs.mkdir(LARGE_OUT, { recursive: true });
  const { RULE_DEFS, CHAOS_DEFS, ACTION_LABEL } = await import('../shared/catalogue.ts');

  const jobs = [];

  for (const color of COLORS) {
    for (let n = 0; n <= 9; n++) {
      jobs.push({
        layers: [`shared/number-face-${color}.png`, `numbers/${color}/${n}.png`],
        out: `num-${color}-${n}`,
      });
    }
    for (const [action, file] of Object.entries(ACTION_FILES)) {
      jobs.push({
        layers: [
          `shared/action-face-${color}.png`,
          `actions/${color}/${file}.png`,
          'shared/action-nameplate.png',
        ],
        out: `act-${color}-${action}`,
        text: { name: ACTION_LABEL[action], nameBox: LAYOUT.actionName },
      });
    }
  }

  const described = (family, folder, file, def, out) => ({
    layers: [`shared/${family}-face.png`, `${folder}/${file}.png`, `shared/${family}-panel.png`],
    out,
    text: { name: def.name, nameBox: LAYOUT.panelName, description: def.text },
  });

  for (const [id, def] of Object.entries(RULE_DEFS)) {
    jobs.push(
      described(def.kind, `${def.kind}s`, RULE_FILES[id] ?? id, def, `rule-${id}`),
    );
  }
  for (const [id, def] of Object.entries(CHAOS_DEFS)) {
    jobs.push(described('chaos', 'chaos', id, def, `chaos-${id}`));
  }

  let done = 0;
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const job = queue.shift();
        await buildFace(job);
        if (job.text?.description) await buildFace(job, LARGE_OUT, 2);
        done++;
      }
    }),
  );

  // Arabic faces: the cards that carry words (Action names, and the name and
  // rule on Curse, Reward and Chaos cards). Number cards are the same in every
  // language, so they have no Arabic variant and the game uses the English file.
  const ar = await import('../shared/ar.ts');
  const arJobs = jobs
    .filter((j) => j.text)
    .map((j) => {
      let card;
      if (j.out.startsWith('act-')) card = ar.AR_ACTIONS[j.out.split('-')[2]];
      else if (j.out.startsWith('rule-')) card = ar.AR_RULES[j.out.slice(5)];
      else card = ar.AR_CHAOS[j.out.slice(6)];
      if (!card) throw new Error(`No Arabic text for ${j.out}`);
      const text = { ...j.text, name: card.name };
      if (j.text.description) text.description = card.text;
      return { ...j, text };
    });
  await fs.mkdir(AR_OUT, { recursive: true });
  await fs.mkdir(AR_LARGE_OUT, { recursive: true });
  const arQueue = [...arJobs];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (arQueue.length) {
        const job = arQueue.shift();
        await buildFace(job, AR_OUT, 1, 'ar');
        if (job.text.description) await buildFace(job, AR_LARGE_OUT, 2, 'ar');
      }
    }),
  );
  console.log(`Arabic card art: ${arJobs.length} faces → ${AR_OUT}`);

  await sharp(path.join(CARDS, 'shared/card-back.png'))
    .resize(W, H, { fit: 'fill' })
    .webp(WEBP)
    .toFile(path.join(OUT, 'back.webp'));

  // A file nothing builds any more would otherwise linger unnoticed.
  const expected = new Set([...jobs.map((j) => `${j.out}.webp`), 'back.webp']);
  const orphans = (await fs.readdir(OUT)).filter((f) => f.endsWith('.webp') && !expected.has(f));

  console.log(`card art: ${done} faces + 1 back → ${OUT} (${W}×${H} webp)`);
  if (orphans.length) console.log('no longer built (safe to remove):', orphans.join(', '));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
