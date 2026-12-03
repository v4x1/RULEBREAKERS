/**
 * Language.
 *
 * English is the source language: every string in the game is written in English
 * once, where it is used. Arabic is a dictionary of those same strings
 * (`locales/ar.ts`) plus patterns for the sentences the game server writes
 * ("Mia draws 2 cards."). `applyLanguage('ar')` flips the page to right-to-left
 * and translates what is on screen, then keeps translating as the screen
 * changes. A string with no Arabic entry simply stays in English, so a missing
 * translation is never a blank.
 *
 * Switching language re-creates the app (see App.tsx), so no screen has to know
 * how to turn its text back.
 */
import { translateArabic } from '../locales/ar';
import { setArtLang } from '../components/cardArt';

export type Lang = 'en' | 'ar';

export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'العربية' },
];

let current: Lang = 'en';
let observer: MutationObserver | null = null;

export const getLang = () => current;
export const isArabic = () => current === 'ar';

/** The language the browser asks for, used the first time the game opens. */
export function preferredLang(): Lang {
  if (typeof navigator === 'undefined') return 'en';
  return /^ar\b/i.test(navigator.language ?? '') ? 'ar' : 'en';
}

/** Translate one piece of text, keeping its surrounding spaces. Null = leave it. */
function translateText(raw: string): string | null {
  const core = raw.trim();
  if (!core || !/[A-Za-z]/.test(core)) return null;
  const out = translateArabic(core);
  if (!out || out === core) return null;
  return raw.slice(0, raw.indexOf(core)) + out + raw.slice(raw.indexOf(core) + core.length);
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'] as const;

function skip(el: Element | null): boolean {
  return !!el?.closest('script,style,textarea,[translate="no"]');
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    const t = root as Text;
    if (skip(t.parentElement)) return;
    const out = translateText(t.nodeValue ?? '');
    if (out !== null) t.nodeValue = out;
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (skip(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    const out = v && translateText(v);
    if (out) el.setAttribute(a, out);
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null = walker.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n as Text;
      if (!skip(t.parentElement)) {
        const out = translateText(t.nodeValue ?? '');
        if (out !== null) t.nodeValue = out;
      }
    } else {
      const e = n as Element;
      for (const a of ATTRS) {
        const v = e.getAttribute(a);
        const out = v && translateText(v);
        if (out) e.setAttribute(a, out);
      }
    }
    n = walker.nextNode();
  }
}

export function applyLanguage(lang: Lang) {
  current = lang;
  setArtLang(lang);
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('lang-ar', lang === 'ar');
  observer?.disconnect();
  observer = null;
  if (lang !== 'ar' || typeof MutationObserver === 'undefined') return;
  translateTree(document.body);
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') r.addedNodes.forEach((n) => translateTree(n));
      else if (r.type === 'characterData') translateTree(r.target);
      else if (r.type === 'attributes' && r.target instanceof Element) {
        const a = r.attributeName!;
        const v = r.target.getAttribute(a);
        const out = v && translateText(v);
        if (out) r.target.setAttribute(a, out);
      }
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRS],
  });
}

/** A string made in code (a toast, a prompt) in the current language. */
export function tr(text: string): string {
  return current === 'ar' ? (translateArabic(text.trim()) ?? text) : text;
}
