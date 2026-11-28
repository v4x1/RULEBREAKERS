import type { AvatarRef } from '../../shared/types';

/**
 * Built-in cartoon avatars — twelve original characters, each with its own
 * silhouette, palette, expression and prop. Drawn with layered SVG: thick ink
 * outlines, gummy gradient bodies, specular highlights and blush.
 * Every character shares a 100x100 art box so it drops into any circular frame.
 */
export const BUILTIN_AVATARS = [
  'bubble',
  'gloop',
  'fizz',
  'nib',
  'chomp',
  'spark',
  'grumble',
  'wisp',
  'tuff',
  'zog',
  'muffin',
  'biter',
] as const;

export type BuiltinAvatarId = (typeof BUILTIN_AVATARS)[number];

type Palette = {
  body: string;
  bodyDark: string;
  bodyLight: string;
  accent: string;
  eye: string;
  blush: string;
};

const PALETTES: Record<BuiltinAvatarId, Palette> = {
  bubble: { body: '#ff7fa2', bodyDark: '#c22b57', bodyLight: '#ffc2d2', accent: '#fff3a8', eye: '#2c0c1d', blush: '#ff5c86' },
  gloop: { body: '#b9ef5c', bodyDark: '#5f8f1c', bodyLight: '#e2ffa4', accent: '#ff7a9c', eye: '#1f3305', blush: '#93d32f' },
  fizz: { body: '#6fd0ff', bodyDark: '#1668a8', bodyLight: '#bdeaff', accent: '#ffe27a', eye: '#062033', blush: '#3fb4ee' },
  nib: { body: '#c39dff', bodyDark: '#6633b8', bodyLight: '#e6d6ff', accent: '#c7f36b', eye: '#1e0a33', blush: '#a97bf0' },
  chomp: { body: '#ffc94d', bodyDark: '#c07f08', bodyLight: '#ffe9a3', accent: '#ff6b4a', eye: '#2f2205', blush: '#f2a72c' },
  spark: { body: '#8ff2d6', bodyDark: '#1c9c7c', bodyLight: '#c9fff0', accent: '#ff9ecb', eye: '#06281f', blush: '#4ddcbb' },
  grumble: { body: '#a3b3d4', bodyDark: '#4a5b7d', bodyLight: '#d7e1f2', accent: '#ffd23f', eye: '#121a28', blush: '#8b9cbd' },
  wisp: { body: '#eadcff', bodyDark: '#8a6ac9', bodyLight: '#ffffff', accent: '#7ef2c2', eye: '#241248', blush: '#cbaef5' },
  tuff: { body: '#ff9a66', bodyDark: '#bf4a17', bodyLight: '#ffc7a6', accent: '#c7f36b', eye: '#301405', blush: '#e87338' },
  zog: { body: '#82e79a', bodyDark: '#2a8f48', bodyLight: '#c0ffcd', accent: '#f0f7ff', eye: '#082a10', blush: '#4cc96c' },
  muffin: { body: '#ffaed7', bodyDark: '#bc4d8c', bodyLight: '#ffdcf0', accent: '#fff7e8', eye: '#2e0a24', blush: '#f27cb5' },
  biter: { body: '#b0a0ff', bodyDark: '#4d33b3', bodyLight: '#dcd4ff', accent: '#ffd23f', eye: '#150a2e', blush: '#8f7bf0' },
};

const INK = '#1a0a29';
const SW = 3.4; // outline weight

/* ------------------------------------------------------------------------- */
/* Shared pieces                                                             */
/* ------------------------------------------------------------------------- */

function Body({ id, palette, d }: { id: string; palette: Palette; d: string }) {
  return (
    <>
      <path d={d} fill={`url(#body-${id})`} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {/* rim light along the lower edge */}
      <path d={d} fill="none" stroke={palette.bodyLight} strokeWidth={1.6} opacity="0.35" strokeLinejoin="round" />
    </>
  );
}

/** Big glossy cartoon eye with an iris and two specular dots. */
function Eye({
  x,
  y,
  r = 8,
  look = 0,
  palette,
  sleepy,
  angry,
  key,
}: {
  x: number;
  y: number;
  r?: number;
  look?: number;
  palette: Palette;
  sleepy?: boolean;
  angry?: boolean;
  key?: string;
}) {
  return (
    <g key={key}>
      <ellipse cx={x} cy={y} rx={r} ry={sleepy ? r * 0.72 : r} fill="#fff" stroke={INK} strokeWidth={2.2} />
      {!sleepy && (
        <>
          <circle cx={x + look} cy={y + 1.4} r={r * 0.5} fill={palette.eye} />
          <circle cx={x + look - r * 0.18} cy={y - r * 0.16} r={r * 0.19} fill="#fff" />
          <circle cx={x + look + r * 0.2} cy={y + r * 0.34} r={r * 0.1} fill="#fff" opacity="0.75" />
        </>
      )}
      {sleepy && (
        <path d={`M${x - r} ${y + 1} q${r} ${r * 0.5} ${r * 2} 0`} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
      )}
      {angry && (
        <path d={`M${x - r} ${y - r - 2} l${r * 2} ${r * 0.6}`} stroke={INK} strokeWidth={3} strokeLinecap="round" />
      )}
      <path
        d={`M${x - r * 0.86} ${y - r * 0.6} q${r * 0.5} ${-r * 0.42} ${r * 0.9} ${-r * 0.16}`}
        fill="none"
        stroke="#fff"
        strokeWidth={2.4}
        strokeLinecap="round"
        opacity="0.95"
      />
    </g>
  );
}

function Blush({ x, y, palette }: { x: number; y: number; palette: Palette }) {
  return <ellipse cx={x} cy={y} rx={6} ry={3.6} fill={palette.blush} opacity="0.45" />;
}

function Gloss({ x = 30, y = 26, rx = 13, ry = 8, rot = -24 }: { x?: number; y?: number; rx?: number; ry?: number; rot?: number }) {
  return <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#fff" opacity="0.5" transform={`rotate(${rot} ${x} ${y})`} />;
}

/* ------------------------------------------------------------------------- */
/* Characters                                                               */
/* ------------------------------------------------------------------------- */

function Bubble(p: Palette) {
  return (
    <>
      <Body id="bubble" palette={p} d="M50 8c22 0 39 14 39 35 0 22-17 39-39 39S11 65 11 43C11 22 28 8 50 8Z" />
      {/* bunny-ish ear tufts */}
      <path d="M34 12c-3-8 1-13 6-12 5 1 6 7 4 13" fill={p.body} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M58 11c1-8 6-11 9-8 3 3 1 9-3 12" fill={p.body} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <Gloss />
      <Eye x={37} y={44} r={9} palette={p} look={1.5} />
      <Eye x={64} y={44} r={9} palette={p} look={1.5} />
      <Blush x={24} y={55} palette={p} />
      <Blush x={77} y={55} palette={p} />
      {/* open happy mouth with tongue */}
      <path d="M40 60q10 12 20 0q-10 5-20 0Z" fill="#4a0d22" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <path d="M45 64q5 6 10 0q-5 2-10 0Z" fill={p.accent} opacity="0.9" />
    </>
  );
}

function Gloop(p: Palette) {
  return (
    <>
      {/* melting slime blob with drips */}
      <Body
        id="gloop"
        palette={p}
        d="M50 14c20 0 34 11 34 27 0 6-2 10-2 15 0 7 4 8 4 14 0 8-14 14-36 14S14 78 14 70c0-6 4-7 4-14 0-5-2-9-2-15 0-16 14-27 34-27Z"
      />
      {/* bubbles inside the slime */}
      <circle cx="32" cy="66" r="3.4" fill="#fff" opacity="0.32" />
      <circle cx="70" cy="70" r="2.6" fill="#fff" opacity="0.28" />
      <circle cx="58" cy="60" r="2" fill="#fff" opacity="0.3" />
      <Gloss x={32} y={30} rx={12} ry={7} rot={-18} />
      <Eye x={38} y={42} r={8.6} palette={p} look={1} />
      <Eye x={63} y={42} r={8.6} palette={p} look={1} />
      <Blush x={25} y={54} palette={p} />
      <Blush x={76} y={54} palette={p} />
      {/* cheeky grin */}
      <path d="M36 56q14 11 28 0" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
      <path d="M40 57q10 7 20 0" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" opacity="0.6" />
    </>
  );
}

function Fizz(p: Palette) {
  return (
    <>
      {/* cat-eared round head */}
      <path d="M30 18 26 6c0-2 3-3 5-1l9 8" fill={p.body} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M70 18 74 6c0-2-3-3-5-1l-9 8" fill={p.body} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Body id="fizz" palette={p} d="M50 17c21 0 36 13 36 32 0 21-16 37-36 37S14 70 14 49c0-19 15-32 36-32Z" />
      <Gloss x={31} y={31} rx={11} ry={6.5} rot={-20} />
      <Eye x={37} y={46} r={9.4} palette={p} look={0} />
      <Eye x={64} y={46} r={9.4} palette={p} look={0} />
      <Blush x={23} y={58} palette={p} />
      <Blush x={78} y={58} palette={p} />
      {/* little triangle nose + w-mouth */}
      <path d="M50 54l-4 4h8Z" fill={p.accent} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <path d="M42 61q4 5 8 0q4 5 8 0" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      {/* whiskers */}
      <g stroke={INK} strokeWidth={2} strokeLinecap="round" opacity="0.85">
        <path d="M18 52h-8M19 59l-8 3M82 52h8M81 59l8 3" />
      </g>
    </>
  );
}

function Nib(p: Palette) {
  return (
    <>
      {/* horned goblin head */}
      <path d="M28 22C20 16 18 8 20 5c3-3 9 1 13 8" fill={p.accent} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M72 22c8-6 10-14 8-17-3-3-9 1-13 8" fill={p.accent} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Body id="nib" palette={p} d="M50 15c21 0 36 13 36 33 0 21-16 37-36 37S14 69 14 48c0-20 15-33 36-33Z" />
      <Gloss x={30} y={30} rx={11} ry={6.5} rot={-22} />
      <Eye x={37} y={45} r={9} palette={p} look={0} angry />
      <Eye x={64} y={45} r={9} palette={p} look={0} angry />
      <Blush x={24} y={56} palette={p} />
      <Blush x={77} y={56} palette={p} />
      {/* snaggletooth grin */}
      <path d="M36 58q14 12 28 0" fill="#3a0e18" stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M44 59l3 6l3-6Z" fill="#fff" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
      <path d="M54 59l3 5l3-5Z" fill="#fff" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
    </>
  );
}

function Chomp(p: Palette) {
  return (
    <>
      <Body id="chomp" palette={p} d="M50 10c20 0 35 10 35 26 0 6-3 9-3 14 0 8 5 12 5 22 0 10-17 18-37 18S13 82 13 72c0-10 5-14 5-22 0-5-3-8-3-14 0-16 15-26 35-26Z" />
      {/* bitten chunk out of the top-right */}
      <circle cx="82" cy="20" r="9" fill="#20112f" />
      <circle cx="82" cy="20" r="9" fill="none" stroke={INK} strokeWidth={SW} />
      <Gloss x={28} y={30} rx={11} ry={6} rot={-20} />
      <Eye x={36} y={44} r={8} palette={p} look={1} />
      <Eye x={62} y={44} r={8} palette={p} look={1} />
      <Blush x={23} y={54} palette={p} />
      <Blush x={75} y={54} palette={p} />
      {/* wide munching mouth with two fangs */}
      <path d="M28 58q22 20 44 0q-22 8-44 0Z" fill="#4a1408" stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M34 60l3 6l4-5Z" fill="#fff" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
      <path d="M62 61l4 5l3-6Z" fill="#fff" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
      <ellipse cx="50" cy="67" rx="8" ry="4.6" fill={p.accent} opacity="0.9" />
    </>
  );
}

function Spark(p: Palette) {
  return (
    <>
      {/* starburst head */}
      <Body
        id="spark"
        palette={p}
        d="M50 8l8 14 16-6-2 17 17 3-12 12 9 15-17 1-3 17-13-11-13 11-3-17-17-1 9-15L4 36l17-3-2-17 16 6Z"
      />
      <Gloss x={36} y={28} rx={9} ry={5} rot={-26} />
      <Eye x={41} y={45} r={8} palette={p} look={0} />
      <Eye x={62} y={45} r={8} palette={p} look={0} />
      <Blush x={29} y={56} palette={p} />
      <Blush x={74} y={56} palette={p} />
      <path d="M42 58q8 8 16 0" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
      {/* sparkles around the head */}
      <g fill="#fff" opacity="0.9">
        <path d="M84 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
        <path d="M16 68l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6Z" />
      </g>
    </>
  );
}

function Grumble(p: Palette) {
  return (
    <>
      {/* square-ish grumpy robot */}
      <Body
        id="grumble"
        palette={p}
        d="M22 22h56c5 0 8 3 8 8v40c0 5-3 8-8 8H22c-5 0-8-3-8-8V30c0-5 3-8 8-8Z"
      />
      {/* antenna */}
      <path d="M50 22V10" stroke={INK} strokeWidth={3} strokeLinecap="round" />
      <circle cx="50" cy="8" r="5" fill={p.accent} stroke={INK} strokeWidth={2.6} />
      {/* side bolts */}
      <circle cx="15" cy="46" r="4" fill={p.bodyLight} stroke={INK} strokeWidth={2.4} />
      <circle cx="85" cy="46" r="4" fill={p.bodyLight} stroke={INK} strokeWidth={2.4} />
      <Gloss x={32} y={31} rx={13} ry={5} rot={-6} />
      <Eye x={37} y={45} r={7.4} palette={p} look={0} angry />
      <Eye x={63} y={45} r={7.4} palette={p} look={0} angry />
      {/* grille mouth */}
      <rect x="36" y="58" width="28" height="12" rx="4" fill="#2a3550" stroke={INK} strokeWidth={2.4} />
      <g stroke={p.accent} strokeWidth={2.2} strokeLinecap="round">
        <path d="M42 61v6M50 61v6M58 61v6" />
      </g>
    </>
  );
}

function Wisp(p: Palette) {
  return (
    <>
      {/* ghost with a wavy tail */}
      <Body
        id="wisp"
        palette={p}
        d="M50 10c19 0 31 13 31 31v34c0 4-4 6-7 3l-7-6-6 7c-2 3-6 3-8 0l-6-7-6 7c-2 3-6 3-8 0l-6-7-7 6c-3 3-7 1-7-3V41c0-18 12-31 31-31Z"
      />
      <Gloss x={34} y={26} rx={11} ry={6} rot={-22} />
      <Eye x={39} y={44} r={8.6} palette={p} look={0} />
      <Eye x={63} y={44} r={8.6} palette={p} look={0} />
      <Blush x={27} y={55} palette={p} />
      <Blush x={75} y={55} palette={p} />
      <path d="M43 56q7 8 14 0Z" fill="#31184f" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <ellipse cx="50" cy="60" rx="3.4" ry="2.2" fill={p.accent} opacity="0.9" />
      {/* floating sparks */}
      <g fill={p.accent} opacity="0.85">
        <circle cx="82" cy="24" r="3" />
        <circle cx="20" cy="30" r="2.2" />
      </g>
    </>
  );
}

function Tuff(p: Palette) {
  return (
    <>
      {/* spiky punk blob */}
      <Body
        id="tuff"
        palette={p}
        d="M50 6l11 10 15-3 1 15 14 6-9 12 6 14-15 2-6 14-12-9-12 9-6-14-15-2 6-14-9-12 14-6 1-15 15 3Z"
      />
      <Gloss x={34} y={28} rx={10} ry={5.4} rot={-24} />
      <Eye x={39} y={45} r={8.4} palette={p} look={1} />
      <Eye x={62} y={45} r={8.4} palette={p} look={1} />
      <Blush x={26} y={56} palette={p} />
      <Blush x={75} y={56} palette={p} />
      {/* smirk with one tooth */}
      <path d="M38 57q12 9 24-2" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
      <path d="M52 59l3 5l3-5Z" fill="#fff" stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
    </>
  );
}

function Zog(p: Palette) {
  return (
    <>
      {/* one-eyed round alien with stalks */}
      <g stroke={INK} strokeWidth={2.6} strokeLinecap="round">
        <path d="M38 18q-4-10-10-9" fill="none" />
        <path d="M62 18q4-10 10-9" fill="none" />
      </g>
      <circle cx="26" cy="8" r="4" fill={p.accent} stroke={INK} strokeWidth={2.4} />
      <circle cx="74" cy="8" r="4" fill={p.accent} stroke={INK} strokeWidth={2.4} />
      <Body id="zog" palette={p} d="M50 14c20 0 35 13 35 33 0 21-16 37-35 37S15 68 15 47c0-20 15-33 35-33Z" />
      <Gloss x={30} y={29} rx={11} ry={6} rot={-20} />
      {/* single big eye */}
      <ellipse cx="50" cy="45" rx="15" ry="13" fill="#fff" stroke={INK} strokeWidth={2.6} />
      <circle cx="52" cy="46" r="6.4" fill={p.eye} />
      <circle cx="49.6" cy="43" r="2.4" fill="#fff" />
      <Blush x={23} y={58} palette={p} />
      <Blush x={77} y={58} palette={p} />
      <path d="M42 62q8 7 16 0" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
    </>
  );
}

function Muffin(p: Palette) {
  return (
    <>
      {/* cupcake character */}
      {/* fluted wrapper with a rounded, slightly bulging base */}
      <path
        d="M25 48h50l-7 33c-1 5-5 8-10 8H42c-5 0-9-3-10-8Z"
        fill="url(#muffin-cup)"
        stroke={INK}
        strokeWidth={SW}
        strokeLinejoin="round"
      />
      <g stroke={INK} strokeWidth={1.8} opacity="0.7">
        <path d="M36 52l-4 32M50 52v36M64 52l4 32" />
      </g>
      <ellipse cx="50" cy="48" rx="26" ry="5" fill="#f7c579" stroke={INK} strokeWidth={2.4} />
      {/* swirled frosting dome */}
      <Body
        id="muffin"
        palette={p}
        d="M50 4c15 0 25 12 25 24 0 5-2 9-6 12 6 1 9 5 9 9 0 7-12 11-28 11S22 56 22 49c0-4 3-8 9-9-4-3-6-7-6-12C25 16 35 4 50 4Z"
      />
      <Gloss x={34} y={18} rx={11} ry={5.6} rot={-18} />
      <Eye x={40} y={32} r={7.4} palette={p} look={0} />
      <Eye x={60} y={32} r={7.4} palette={p} look={0} />
      <Blush x={27} y={41} palette={p} />
      <Blush x={73} y={41} palette={p} />
      <path d="M43 41q7 6 14 0" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      {/* cherry on top */}
      <circle cx="67" cy="7" r="6.4" fill="#ff4f6d" stroke={INK} strokeWidth={2.4} />
      <circle cx="65" cy="5" r="1.8" fill="#fff" opacity="0.8" />
      <path d="M67 1q6-5 9-1" fill="none" stroke={INK} strokeWidth={2.1} strokeLinecap="round" />
    </>
  );
}

function Biter(p: Palette) {
  return (
    <>
      {/* bat-eared vampire blob */}
      <path d="M24 30C12 24 6 14 8 8c2-4 10 0 18 10" fill={p.bodyDark} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M76 30c12-6 18-16 16-22-2-4-10 0-18 10" fill={p.bodyDark} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <Body id="biter" palette={p} d="M50 16c20 0 34 13 34 32 0 21-15 36-34 36S16 69 16 48c0-19 14-32 34-32Z" />
      <Gloss x={31} y={31} rx={11} ry={6} rot={-22} />
      <Eye x={37} y={45} r={8.4} palette={p} look={0} />
      <Eye x={63} y={45} r={8.4} palette={p} look={0} />
      <Blush x={24} y={56} palette={p} />
      <Blush x={76} y={56} palette={p} />
      {/* fanged grin */}
      <path d="M38 57q12 11 24 0" fill="#3b0d24" stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
      <path d="M42 58l2 7l3-6Z" fill="#fff" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M54 59l3 6l2-7Z" fill="#fff" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      {/* accent gem on the forehead */}
      <path d="M50 24l5 6-5 6-5-6Z" fill={p.accent} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    </>
  );
}

const CHARACTERS: Record<BuiltinAvatarId, (p: Palette) => JSX.Element> = {
  bubble: Bubble,
  gloop: Gloop,
  fizz: Fizz,
  nib: Nib,
  chomp: Chomp,
  spark: Spark,
  grumble: Grumble,
  wisp: Wisp,
  tuff: Tuff,
  zog: Zog,
  muffin: Muffin,
  biter: Biter,
};

export function AvatarArt({ id, size = 64 }: { id: string; size?: number }) {
  const key = (BUILTIN_AVATARS as readonly string[]).includes(id) ? (id as BuiltinAvatarId) : 'bubble';
  const p = PALETTES[key];
  const Draw = CHARACTERS[key];
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={`${key} avatar`}
      style={{ display: 'block', overflow: 'visible' }}
    >
      <defs>
        <radialGradient id={`body-${key}`} cx="34%" cy="24%" r="82%">
          <stop offset="0%" stopColor={p.bodyLight} />
          <stop offset="42%" stopColor={p.body} />
          <stop offset="100%" stopColor={p.bodyDark} />
        </radialGradient>
        <linearGradient id="muffin-cup" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffd9a0" />
          <stop offset="100%" stopColor="#e09b45" />
        </linearGradient>
      </defs>
      <g strokeLinecap="round" strokeLinejoin="round">
        <Draw {...p} />
      </g>
    </svg>
  );
}

export function AvatarView({ avatar, size = 56 }: { avatar: AvatarRef; size?: number }) {
  if (avatar.kind === 'upload' && avatar.data) {
    return (
      <img
        src={avatar.data}
        alt="Player avatar"
        width={size}
        height={size}
        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
      />
    );
  }
  return <AvatarArt id={avatar.kind === 'builtin' ? avatar.id : 'bubble'} size={size} />;
}
