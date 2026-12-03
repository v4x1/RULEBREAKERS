import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTION_LABEL, CHAOS_DEFS, RULE_DEFS } from '../shared/catalogue';
import { AR_ACTIONS, AR_CHAOS, AR_RULES } from '../shared/ar';
import { translateArabic } from '../src/locales/ar';

const arFiles = new Set(readdirSync('src/assets/card-art-ar'));
const arLarge = new Set(readdirSync('src/assets/card-art-large-ar'));

describe('Arabic cards', () => {
  it('has a name and a rule for every card that carries words', () => {
    for (const id of Object.keys(RULE_DEFS)) {
      expect(AR_RULES[id]?.name, id).toBeTruthy();
      expect(AR_RULES[id]?.text, id).toBeTruthy();
    }
    for (const id of Object.keys(CHAOS_DEFS)) {
      expect(AR_CHAOS[id]?.name, id).toBeTruthy();
      expect(AR_CHAOS[id]?.text, id).toBeTruthy();
    }
    for (const k of Object.keys(ACTION_LABEL)) expect(AR_ACTIONS[k]?.name, k).toBeTruthy();
  });

  it('has a baked Arabic face for each of them, at both sizes where there is a rule', () => {
    for (const id of Object.keys(RULE_DEFS)) {
      expect(arFiles.has(`rule-${id}.webp`), id).toBe(true);
      expect(arLarge.has(`rule-${id}.webp`), id).toBe(true);
    }
    for (const id of Object.keys(CHAOS_DEFS)) {
      expect(arFiles.has(`chaos-${id}.webp`), id).toBe(true);
      expect(arLarge.has(`chaos-${id}.webp`), id).toBe(true);
    }
    for (const color of ['red', 'blue', 'green', 'yellow', 'black'])
      for (const a of Object.keys(ACTION_LABEL)) expect(arFiles.has(`act-${color}-${a}.webp`)).toBe(true);
  });
});

describe('Arabic text', () => {
  it('translates card names and rules with the wording printed on the cards', () => {
    expect(translateArabic('Color Prison')).toBe(AR_RULES['color-prison'].name);
    expect(translateArabic(RULE_DEFS['shield'].text)).toBe(AR_RULES['shield'].text);
    expect(translateArabic('COLOR PRISON')).toBe(AR_RULES['color-prison'].name);
  });

  it('translates the sentences the game server writes, keeping players\' names', () => {
    expect(translateArabic('Mia draws 2 cards.')).toBe('Mia يسحب بطاقتين.');
    expect(translateArabic('Mia swapped hands with Omar.')).toBe('Mia بدّل يده مع Omar.');
    expect(translateArabic('Color Prison — Omar')).toBe(`${AR_RULES['color-prison'].name} — Omar`);
  });

  it('leaves strings it does not know in English instead of breaking them', () => {
    expect(translateArabic('Some brand new message')).toBeNull();
  });

  it('knows every fixed title the server uses', () => {
    const src = readFileSync('server/engine.ts', 'utf8');
    const titles = [...src.matchAll(/title:\s*(?:'([^'$`]+)'|"([^"$`]+)")/g)].map((m) => m[1] ?? m[2]);
    expect(titles.length).toBeGreaterThan(30);
    const missing = titles.filter((t) => translateArabic(t) === null);
    expect(missing).toEqual([]);
  });
});
