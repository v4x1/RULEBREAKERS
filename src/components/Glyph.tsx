import type { JSX } from 'react';

const S = (props: { children: JSX.Element | JSX.Element[]; vb?: string }) => (
  <g data-vb={props.vb ?? '0 0 64 64'}>{props.children}</g>
);

/** Hand-drawn cartoon glyph set. Every symbol is original vector art. */
export function Glyph({ name, className }: { name: string; className?: string }) {
  const art: Record<string, JSX.Element> = {
    skip: (
      <S>
        <circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M19 45 L45 19" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M14 20 L20 14 L26 20" stroke="currentColor" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </S>
    ),
    reverse: (
      <S>
        <path d="M18 24 h22 a8 8 0 0 1 0 16 h-6" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M24 17 L16 25 L24 33" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M46 40 h-22 a8 8 0 0 1 0 -16 h6" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M40 47 L48 39 L40 31" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </S>
    ),
    draw2: (
      <S>
        <rect x="14" y="18" width="24" height="32" rx="5" fill="none" stroke="currentColor" strokeWidth="4.5" transform="rotate(-9 26 34)" />
        <rect x="26" y="16" width="24" height="32" rx="5" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="4.5" transform="rotate(9 38 32)" />
        <text x="38" y="39" textAnchor="middle" fontSize="17" fontWeight="700" fill="currentColor" transform="rotate(9 38 32)">+2</text>
      </S>
    ),
    swap: (
      <S>
        <path d="M16 24 h26" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M36 16 l9 8 l-9 8" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M48 41 h-26" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M28 49 l-9 -8 l9 -8" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      </S>
    ),
    steal: (
      <S>
        {/* stacked cards */}
        <rect x="28" y="30" width="22" height="28" rx="4" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="3.6" transform="rotate(10 39 44)" />
        <rect x="24" y="12" width="20" height="26" rx="4" fill="currentColor" fillOpacity="0.6" stroke="currentColor" strokeWidth="3.6" transform="rotate(-12 34 25)" />
        {/* grabbing arm pulling the top card away */}
        <path d="M12 52c2-10 8-16 16-18" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M12 52l-3 8M12 52l8 4" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
        {/* motion ticks */}
        <path d="M48 10l6-4M50 18l7-1" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
      </S>
    ),
    prison: (
      <S>
        <rect x="14" y="14" width="36" height="36" rx="8" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="4.5" />
        <path d="M23 17 v30 M32 17 v30 M41 17 v30" stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" />
        {/* heavy top bar + bolt heads */}
        <path d="M15 15h34" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        <circle cx="19" cy="47" r="2" fill="currentColor" />
        <circle cx="45" cy="47" r="2" fill="currentColor" />
      </S>
    ),
    lock: (
      <S>
        <rect x="16" y="29" width="32" height="24" rx="7" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="4.5" />
        <path d="M23 29 v-7 a9 9 0 0 1 18 0 v7" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <circle cx="32" cy="40" r="3.5" fill="currentColor" />
      </S>
    ),
    weight: (
      <S>
        {/* a chunky iron weight with a ring handle */}
        <path d="M20 22h24l7 32H13z" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth="3.6" strokeLinejoin="round" />
        <path d="M20 22l-4-7h32l-4 7" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M32 6a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
        <text x="32" y="47" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor" stroke="none">1</text>
      </S>
    ),
    eye: (
      <S>
        <path d="M10 32 q22 -19 44 0 q-22 19 -44 0 z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="4.5" strokeLinejoin="round" />
        <circle cx="32" cy="32" r="7" fill="currentColor" />
        <circle cx="34" cy="29" r="2.5" fill="#fff" />
      </S>
    ),
    numbers: (
      <S>
        <text x="32" y="43" textAnchor="middle" fontSize="26" fontWeight="700" fill="currentColor" letterSpacing="-2">789</text>
        <path d="M12 50 L52 14" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </S>
    ),
    snow: (
      <S>
        <path d="M32 10 v44 M13 20 l38 24 M51 20 L13 44" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M32 10 l-5 6 M32 10 l5 6 M32 54 l-5 -6 M32 54 l5 -6" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </S>
    ),
    tax: (
      <S>
        <circle cx="32" cy="32" r="19" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="4.5" />
        <text x="32" y="41" textAnchor="middle" fontSize="20" fontWeight="700" fill="currentColor">%</text>
      </S>
    ),
    moon: (
      <S>
        <circle cx="32" cy="32" r="23" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2.6" strokeDasharray="3 6" />
        <path d="M40 9a25 25 0 1 0 15 37a20 20 0 0 1 -15 -37z" fill="currentColor" fillOpacity="0.9" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
        <circle cx="30" cy="26" r="3.4" fill="currentColor" fillOpacity="0.25" />
        <circle cx="28" cy="42" r="2.2" fill="currentColor" fillOpacity="0.25" />
        <path d="M52 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="currentColor" opacity="0.8" />
      </S>
    ),
    coins: (
      <S>
        <ellipse cx="24" cy="44" rx="13" ry="6.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="3.6" />
        <path d="M11 30v14a13 6.5 0 0 0 26 0V30" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="3.6" />
        <ellipse cx="40" cy="38" rx="13" ry="6.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="3.6" />
        <path d="M27 24v14a13 6.5 0 0 0 26 0V24" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="3.6" />
        <ellipse cx="24" cy="24" rx="13" ry="6.5" fill="currentColor" fillOpacity="0.34" stroke="currentColor" strokeWidth="3.6" />
        <ellipse cx="40" cy="18" rx="13" ry="6.5" fill="currentColor" fillOpacity="0.34" stroke="currentColor" strokeWidth="3.6" />
        <path d="M37 16h6M32 22h6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </S>
    ),
    mirror: (
      <S>
        <ellipse cx="32" cy="27" rx="15" ry="18" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="4.5" />
        <path d="M32 45 v8 M24 56 h16" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M26 20 q6 -5 12 0" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
      </S>
    ),
    leech: (
      <S>
        {/* segmented worm curling upward, with a drop of stolen life */}
        <path
          d="M20 56c-8-8-4-16 3-18c8-2 12 3 12 8c0 5-5 7-9 5c-3-2-3-6 0-8"
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path d="M14 50c-3-3-3-8 1-11" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.6" />
        <circle cx="44" cy="20" r="8" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="3.2" />
        <path d="M44 8c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" fill="currentColor" />
        <path d="M40 32l-2 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </S>
    ),
    wanted: (
      <S>
        {/* poster with a face */}
        <path d="M18 8h28v44l-14-6l-14 6z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
        <circle cx="32" cy="25" r="7" fill="none" stroke="currentColor" strokeWidth="3.2" />
        <circle cx="29.4" cy="24" r="1.6" fill="currentColor" />
        <circle cx="34.6" cy="24" r="1.6" fill="currentColor" />
        <path d="M28 41q4 3 8 0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M24 35l16 12M40 35L24 47" stroke="currentColor" strokeWidth="2.4" opacity="0.7" />
        <path d="M14 12l-6-4M50 12l6-4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </S>
    ),
    goblin: (
      <S>
        <path d="M17 21q-11-1-11 11q10 2 14-5" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M47 21q11-1 11 11q-10 2-14-5" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M32 14c11 0 19 8 19 19c0 12-9 20-19 20S13 45 13 33c0-11 8-19 19-19z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="3.8" />
        <ellipse cx="25" cy="31" rx="3.6" ry="4.2" fill="currentColor" />
        <ellipse cx="39" cy="31" rx="3.6" ry="4.2" fill="currentColor" />
        <path d="M22 42q10 9 20 0q-10 5-20 0z" fill="currentColor" />
        <path d="M26 42l1.6 4 1.6-4M36 42l1.6 4 1.6-4" fill="currentColor" />
      </S>
    ),
    shield: (
      <S>
        <path d="M32 6 l21 7 v18 q0 16 -21 25 q-21 -9 -21 -25 v-18 z" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth="3.8" strokeLinejoin="round" />
        <path d="M32 12 l14 5 v14 q0 11 -14 18 q-14 -7 -14 -18 v-14 z" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.55" />
        <path d="M22 33 l7 7 l13 -15" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M32 3v4M12 9l3 1M52 9l-3 1" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </S>
    ),
    double: (
      <S>
        <rect x="13" y="17" width="24" height="32" rx="5" fill="none" stroke="currentColor" strokeWidth="4" transform="rotate(-10 25 33)" />
        <rect x="28" y="15" width="24" height="32" rx="5" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="4" transform="rotate(9 40 31)" />
        <path d="M33 27 l4 4 l8 -9" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </S>
    ),
    rainbow: (
      <S>
        <path d="M10 44 a22 22 0 0 1 44 0" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
        <path d="M18 44 a14 14 0 0 1 28 0" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" opacity="0.65" />
        <path d="M25 44 a7 7 0 0 1 14 0" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" opacity="0.4" />
      </S>
    ),
    guard: (
      <S>
        <path d="M32 8 l18 6 v16 q0 14 -18 22 q-18 -8 -18 -22 v-16 z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
        <path d="M32 24 v14 M32 24 a4 4 0 1 1 0 -0.1" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </S>
    ),
    oracle: (
      <S>
        <circle cx="32" cy="32" r="19" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="4" />
        <circle cx="32" cy="32" r="9" fill="none" stroke="currentColor" strokeWidth="4" />
        <path d="M32 6 v6 M32 52 v6 M6 32 h6 M52 32 h6" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </S>
    ),
    anti: (
      <S>
        <path d="M32 8 l18 6 v16 q0 14 -18 22 q-18 -8 -18 -22 v-16 z" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
        <path d="M18 50 L46 14" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </S>
    ),
    lucky: (
      <S>
        <path d="M20 40 q-6 -14 4 -22 q8 -6 14 2 q10 -2 10 8 q0 12 -14 12 q-10 0 -14 0 z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
        <circle cx="27" cy="27" r="2.5" fill="currentColor" />
        <circle cx="37" cy="31" r="2.5" fill="currentColor" />
        <path d="M42 46 v8 M38 50 h8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </S>
    ),
    apocalypse: (
      <S>
        <path d="M32 8 l8 16 l16 8 l-16 8 l-8 16 l-8 -16 l-16 -8 z" fill="currentColor" fillOpacity="0.8" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
        <circle cx="32" cy="32" r="4" fill="#fff" />
      </S>
    ),
    exchange: (
      <S>
        <path d="M12 24 h30 a10 10 0 0 1 0 20" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M20 16 l-9 8 l9 8" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M52 48 h-12" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M46 54 l8 -6 l-8 -6" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </S>
    ),
    massdraw: (
      <S>
        <path d="M16 50 v-8 h12 v-8 h12 v-8 h10" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinejoin="round" />
        <rect x="42" y="18" width="12" height="18" rx="3" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="3" />
      </S>
    ),
    fate: (
      <S>
        <rect x="13" y="13" width="38" height="38" rx="9" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="4" />
        <circle cx="24" cy="24" r="3.4" fill="currentColor" />
        <circle cx="40" cy="24" r="3.4" fill="currentColor" />
        <circle cx="32" cy="32" r="3.4" fill="currentColor" />
        <circle cx="24" cy="40" r="3.4" fill="currentColor" />
        <circle cx="40" cy="40" r="3.4" fill="currentColor" />
      </S>
    ),
    storm: (
      <S>
        <path d="M20 16 q8 8 0 16 q-8 8 0 16" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M32 12 q10 10 0 20 q-10 10 0 20" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M44 16 q8 8 0 16 q-8 8 0 16" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" opacity="0.6" />
      </S>
    ),
    slate: (
      <S>
        <rect x="12" y="14" width="40" height="36" rx="8" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="4" />
        <path d="M22 32 l7 7 l14 -16" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </S>
    ),
    trim: (
      <S>
        <circle cx="20" cy="46" r="7" fill="none" stroke="currentColor" strokeWidth="4" />
        <circle cx="44" cy="46" r="7" fill="none" stroke="currentColor" strokeWidth="4" />
        <path d="M25 41 L46 12 M39 41 L18 12" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
      </S>
    ),
    boon: (
      <S>
        <path d="M32 8 l6 13 l14 2 l-10 10 l3 14 l-13 -7 l-13 7 l3 -14 l-10 -10 l14 -2 z" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M44 44 q6 4 8 10" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </S>
    ),
    reversal: (
      <S>
        <path d="M14 32 h26" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        <path d="M34 23 l9 9 l-9 9" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M50 18 v28" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
        <path d="M44 46 q6 -2 6 -8" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </S>
    ),
    reality: (
      <S>
        <path d="M14 12 l10 8 l-6 10 l12 -4 l6 12 l8 -12 l10 4 l-4 -12 l8 -8 z" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
        <path d="M32 44 v12" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      </S>
    ),
  };

  return (
    <span className={className ? `glyph ${className}` : 'glyph'} aria-hidden="true">
      <svg viewBox="0 0 64 64" width="100%" height="100%" style={{ display: 'block' }}>
        {art[name] ?? art.fate}
      </svg>
    </span>
  );
}
