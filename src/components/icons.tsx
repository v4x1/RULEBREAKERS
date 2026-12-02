/**
 * The icon set: one drawing language throughout — a dark navy outline, flat
 * fills in the card colours, one soft highlight, and a gold accent. They are
 * drawn here, not borrowed, so they sit with the cards and the logo.
 */
import type { ReactNode } from 'react';

const INK = '#15102f';
const CREAM = '#fff3d6';
const CREAM_D = '#ecd9a8';
const GOLD = '#f1c349';
const GOLD_D = '#c8932a';
const PURPLE = '#7a4be0';
const PURPLE_D = '#4f2fa8';
const GREEN = '#3fae72';
const GREEN_D = '#287a4e';
const RED = '#e5546b';
const RED_D = '#a8304a';
const BLUE = '#4d93d6';
const BLUE_D = '#2d62a0';
const ORANGE = '#f08a3a';
const ORANGE_D = '#b8561a';

function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke={INK}
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** A card, as a rotated rounded rectangle with a lit edge. */
function Card({
  x = 0,
  y = 0,
  rot = 0,
  w = 26,
  h = 38,
  fill,
  edge,
  children,
}: {
  x?: number;
  y?: number;
  rot?: number;
  w?: number;
  h?: number;
  fill: string;
  edge: string;
  children?: ReactNode;
}) {
  return (
    <g transform={`translate(${32 + x} ${32 + y}) rotate(${rot})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="5" fill={fill} />
      <path d={`M${-w / 2 + 3} ${h / 2 - 2.5}h${w - 6}`} stroke={edge} strokeWidth="3" />
      <path d={`M${-w / 2 + 3.5} ${-h / 2 + 8}v-2.5q0-2 2-2h4`} stroke="#fff" strokeOpacity=".55" strokeWidth="2.4" />
      {children}
    </g>
  );
}

/* ------------------------------------------------------------ the menu */
export function PlayIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={-9} y={2} rot={-14} fill={RED} edge={RED_D} />
      <Card x={8} y={0} rot={10} fill={CREAM} edge={CREAM_D}>
        <path d="M-4.5 -8l11 8-11 8z" fill={INK} stroke={INK} strokeWidth="2.4" />
      </Card>
    </Svg>
  );
}

export function BookIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M6 15c9-3 18-2 26 3 8-5 17-6 26-3v34c-9-3-18-2-26 3-8-5-17-6-26-3z" fill={CREAM} />
      <path d="M32 18v34" />
      <path d="M12 24c5-1 10-.5 15 2M12 33c5-1 10-.5 15 2M37 26c5-2.500 10-3 15-2M37 35c5-2.500 10-3 15-2" stroke={CREAM_D} strokeWidth="3" />
      <path d="M46 6v17l5-4 5 4V8z" fill={RED} stroke={INK} strokeWidth="3" />
    </Svg>
  );
}

export function CogIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path
        d="M27 6h10l2 7 5 2.500 7-3 5 8.500-5.500 5v6l5.500 5-5 8.500-7-3-5 2.500-2 7H27l-2-7-5-2.500-7 3-5-8.500L13 35v-6l-5.500-5 5-8.500 7 3 5-2.500z"
        fill={CREAM}
        transform="translate(0 1) scale(.96) translate(1.300 1.200)"
      />
      <circle cx="32" cy="32" r="9.500" fill={BLUE} />
      <path d="M26 30a7 7 0 0 1 6-5" stroke="#fff" strokeOpacity=".7" strokeWidth="2.600" />
    </Svg>
  );
}

export function CreateIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={-4} y={2} rot={-8} fill={PURPLE} edge={PURPLE_D} />
      <circle cx="44" cy="20" r="13" fill={GOLD} />
      <path d="M44 14v12M38 20h12" strokeWidth="4.200" />
    </Svg>
  );
}

export function JoinIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <rect x="30" y="8" width="26" height="48" rx="5" fill={BLUE} />
      <path d="M34 14a3 3 0 0 1 3-3h12" stroke="#fff" strokeOpacity=".55" strokeWidth="2.400" />
      <path d="M6 32h24M21 22l10 10-10 10" stroke={INK} strokeWidth="5.500" />
      <path d="M6 32h24M21 22l10 10-10 10" stroke={GOLD} strokeWidth="2.300" />
    </Svg>
  );
}

/* ------------------------------------------------------ how to play */
export function BasicsIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={-12} y={3} rot={-18} fill={BLUE} edge={BLUE_D} />
      <Card x={0} y={-1} rot={0} fill={GREEN} edge={GREEN_D} />
      <Card x={12} y={3} rot={18} fill={RED} edge={RED_D}>
        <path d="M0-5l2.400 5 5.200.6-3.900 3.600 1 5.200L0 6.400l-4.700 3 1-5.200-3.900-3.600 5.200-.6z" fill={GOLD} strokeWidth="2.200" />
      </Card>
    </Svg>
  );
}

export function MatchIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={-12} y={0} rot={-6} fill={RED} edge={RED_D}>
        <path d="M-3-6h6M0-6v12" strokeWidth="3.600" stroke={CREAM} />
      </Card>
      <Card x={12} y={0} rot={6} fill={BLUE} edge={BLUE_D}>
        <path d="M-3-6h6M0-6v12" strokeWidth="3.600" stroke={CREAM} />
      </Card>
      <circle cx="32" cy="32" r="8" fill={GOLD} />
      <path d="M28 30h8M28 34h8" strokeWidth="2.600" />
    </Svg>
  );
}

export function DrawIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <rect x="14" y="12" width="26" height="38" rx="5" fill={PURPLE_D} transform="rotate(-8 27 31)" />
      <rect x="16" y="9" width="26" height="38" rx="5" fill={PURPLE_D} transform="rotate(4 29 28)" />
      <Card x={-4} y={-4} fill={PURPLE} edge={PURPLE_D}>
        <path d="M-5-3l5 5 5-5" stroke={CREAM} strokeWidth="3" />
      </Card>
      <path d="M48 22v26M41 41l7 8 7-8" stroke={INK} strokeWidth="6" />
      <path d="M48 22v26M41 41l7 8 7-8" stroke={GOLD} strokeWidth="2.600" />
    </Svg>
  );
}

export function ActionIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={0} y={0} rot={-6} w={34} h={46} fill={GREEN} edge={GREEN_D} />
      <path d="M36 8 20 35h10l-3 21 17-29H33z" fill={GOLD} />
      <path d="M31 14 24 27" stroke="#fff" strokeOpacity=".6" strokeWidth="2.200" />
    </Svg>
  );
}

export function CurseIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={0} y={0} rot={-5} w={34} h={46} fill={PURPLE} edge={PURPLE_D} />
      <path d="M17 33c5-9 25-9 30 0-5 9-25 9-30 0z" fill={CREAM} />
      <circle cx="32" cy="33" r="5.500" fill={RED} />
      <path d="M32 29v8" strokeWidth="2.600" />
      <path d="M20 21l5 4M44 21l-5 4M32 15v5" strokeWidth="2.800" stroke={GOLD} />
    </Svg>
  );
}

export function RewardIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M32 6 40 22l17 2.500-12.300 12 3 17L32 45.500 16.300 53.500l3-17L7 24.500 24 22z" fill={GOLD} />
      <path d="M32 13l5 10.500M16 26l9-1.500" stroke="#fff" strokeOpacity=".6" strokeWidth="2.600" />
      <path d="M32 24v14M25 31h14" stroke={GOLD_D} strokeWidth="3" />
    </Svg>
  );
}

export function ChaosIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <Card x={-14} y={-6} rot={-24} w={22} h={32} fill={ORANGE} edge={ORANGE_D} />
      <Card x={14} y={-4} rot={22} w={22} h={32} fill={BLUE} edge={BLUE_D} />
      <Card x={0} y={8} rot={-3} w={24} h={34} fill={GREEN} edge={GREEN_D} />
      <path d="M10 14c6-8 14-8 22 0M54 50c-6 8-14 8-22 0" stroke={GOLD} strokeWidth="3.400" />
    </Svg>
  );
}

export function DarkIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <circle cx="32" cy="32" r="25" fill="#2a2150" />
      <path d="M40 14a18 18 0 1 0 8 26 14 14 0 0 1-8-26z" fill={CREAM} />
      <path d="M46 14l1.500 3.500 3.500 1.500-3.500 1.500L46 24l-1.500-3.500L41 19l3.500-1.500z" fill={GOLD} strokeWidth="2" />
    </Svg>
  );
}

export function BreakIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M17 7h22l-6 16 10 4-5 12 8 3-3 15H17a5 5 0 0 1-5-5V12a5 5 0 0 1 5-5z" fill={CREAM} />
      <path d="M39 7h8a5 5 0 0 1 5 5v40a5 5 0 0 1-5 5h-3l3-15-8-3 5-12-10-4z" fill={RED} transform="translate(2 1)" />
      <path d="M40 4l-2 7M50 38l7 2M12 50l-6 3" stroke={GOLD} strokeWidth="3.200" />
    </Svg>
  );
}

export function TrophyIcon({ className }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="M18 8h28v14a14 14 0 0 1-28 0z" fill={GOLD} />
      <path d="M18 14h-8v4a9 9 0 0 0 9 9M46 14h8v4a9 9 0 0 1-9 9" />
      <path d="M32 36v10M22 56h20M25 46h14v10H25z" fill={GOLD_D} />
      <path d="M24 13v8" stroke="#fff" strokeOpacity=".65" strokeWidth="3" />
    </Svg>
  );
}
