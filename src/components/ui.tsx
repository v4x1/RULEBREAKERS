import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LogoScene } from './LogoScene';

export function Btn({
  children,
  variant,
  size,
  wide,
  className = '',
  ...rest
}: {
  children: ReactNode;
  variant?: 'lime' | 'pink' | 'ghost';
  size?: 'small' | 'tiny' | 'mega';
  wide?: boolean;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`btn ${variant ?? ''} ${size ?? ''} ${wide ? 'wide' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Panel({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`panel ${className}`} style={style}>
      {children}
    </div>
  );
}

export function Modal({
  children,
  onClose,
  labelledBy,
}: {
  children: ReactNode;
  onClose?: () => void;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  // A wrapping <label> gives an implicit, accessible association with the input.
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Switch({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      className={`switch ${on ? 'on' : ''}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    />
  );
}

export function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button
          key={o.value}
          className={value === o.value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Floating confetti decorations for menus. */
export function Confetti({ count = 18 }: { count?: number }) {
  const [bits] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 18,
      dur: 14 + Math.random() * 12,
      size: 6 + Math.random() * 12,
      color: ['#c7f36b', '#ff7a9c', '#7ed2ff', '#ffd23f', '#c9a6ff'][i % 5],
      round: i % 2 === 0,
    })),
  );
  return (
    <div className="confetti-field" aria-hidden="true">
      {bits.map((b) => (
        <span
          key={b.id}
          className="confetti-bit"
          style={{
            left: `${b.left}%`,
            bottom: '-10vh',
            width: b.size,
            height: b.round ? b.size : b.size * 0.55,
            background: b.color,
            borderRadius: b.round ? '50%' : 3,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.dur}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Hand-inked background: paper hatch, wobbly hills and margin doodles. */
export function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <svg className="ambient-art" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="amb-hatch" width="46" height="46" patternUnits="userSpaceOnUse">
            <path
              d="M-6 38C6 30 14 42 22 33c9-11 12 8 24 1"
              fill="none"
              stroke="rgba(255,255,255,0.055)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </pattern>
          <pattern id="amb-dots" width="120" height="120" patternUnits="userSpaceOnUse">
            <circle cx="18" cy="26" r="4" fill="rgba(217,197,255,0.09)" />
            <circle cx="86" cy="72" r="3" fill="rgba(199,243,107,0.1)" />
            <circle cx="58" cy="108" r="2.5" fill="rgba(255,247,232,0.07)" />
          </pattern>
        </defs>

        <rect width="1440" height="900" fill="url(#amb-hatch)" />
        <rect width="1440" height="900" fill="url(#amb-dots)" />

        {/* wobbly hand-inked hills */}
        <g className="amb-hills" stroke="#0f0619" strokeWidth="7" strokeLinejoin="round">
          <path
            d="M-40 690C120 628 300 660 430 636c140-26 250 18 380-16 150-38 300 10 430-28 110-32 210-4 240 6v318H-40Z"
            fill="#3d1d68"
          />
          <path
            d="M-40 772C140 716 330 760 470 736c150-26 268 24 402-10 140-36 300 16 420-14 90-22 150-4 150 0v208H-40Z"
            fill="#4b2480"
          />
          <path
            d="M-40 846C160 800 340 840 500 820c160-20 280 26 420-2 140-28 300 20 420-6 60-12 100-6 120 0v108H-40Z"
            fill="#5a2c94"
          />
        </g>

        {/* margin doodles: candy, stars, swirls — drawn like a kid's sketchbook */}
        <g className="amb-doodles" stroke="#120820" strokeWidth="6" strokeLinecap="round">
          {/* left side lollipop */}
          <g transform="translate(96 556) rotate(-13)" opacity="0.9">
            <path d="M-9 40l7 82" strokeWidth="7" fill="none" />
            <circle r="40" fill="#ff8fb0" />
            <path
              d="M0 0c-22 4-26 26-6 30 18 4 24-14 10-22-12-7-22 4-16 14"
              fill="none"
              stroke="#fff0f5"
              strokeWidth="8"
            />
            <circle cx="-14" cy="-16" r="7" fill="rgba(255,255,255,0.6)" stroke="none" />
          </g>

          {/* right side gumdrop + sparkle cluster */}
          <g transform="translate(1322 470) rotate(9)" opacity="0.9">
            <path
              d="M-52 40c-6-34 10-66 44-72 34-6 62 16 66 46 2 16-10 26-30 30-30 6-72 8-80-4Z"
              fill="#8fd7ff"
            />
            <path d="M-40 8c10-14 30-20 48-14" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="8" />
            <circle cx="-12" cy="26" r="5" fill="#120820" stroke="none" />
            <circle cx="34" cy="22" r="5" fill="#120820" stroke="none" />
          </g>
          <g transform="translate(1258 250) rotate(-14)" opacity="0.85">
            <path d="M0-38 15-13 43-7 23 13 27 42 0 29-27 42-23 13-43-7-15-13Z" fill="#c7f36b" />
          </g>

          {/* top-left star + tiny plus signs */}
          <g transform="translate(196 214) rotate(11)" opacity="0.85">
            <path d="M0-30 9-8 33-2 12 12 16 36-6 23-30 32-24 8-40-6-14-10Z" fill="#ffd166" />
          </g>
          <g stroke="#0f0619" strokeWidth="5" fill="none" opacity="0.55">
            <path d="M690 118l14-3M697 104l1 26" />
            <path d="M1180 700l16-4M1188 684l1 30" />
            <path d="M312 760l14-4M319 744l1 28" />
          </g>

          {/* swirl + squiggle trails */}
          <g fill="none" stroke="#d9c5ff" strokeWidth="5" opacity="0.4">
            <path d="M560 250c-26-16-52 4-44 26 8 20 40 14 42-6 2-16-18-24-30-12" />
            <path d="M880 690c18-12 38 0 40 16 2 16-16 26-28 16" />
            <path d="M1160 120c18 0 30 14 24 28-6 12-24 12-28 0" />
          </g>

          {/* dotted hop trails */}
          <g fill="#fff7e8" opacity="0.35" stroke="none">
            <circle cx="1290" cy="600" r="4" />
            <circle cx="1312" cy="576" r="3.4" />
            <circle cx="1330" cy="548" r="2.8" />
            <circle cx="160" cy="330" r="4" />
            <circle cx="182" cy="308" r="3.2" />
            <circle cx="200" cy="282" r="2.6" />
          </g>

          {/* moon with craters, top-left */}
          <g transform="translate(300 96) rotate(-8)" opacity="0.9">
            <circle r="46" fill="#fff3c4" />
            <circle cx="-16" cy="-10" r="9" fill="rgba(214,155,18,0.35)" stroke="none" />
            <circle cx="14" cy="12" r="6.5" fill="rgba(214,155,18,0.32)" stroke="none" />
            <circle cx="8" cy="-22" r="4.5" fill="rgba(214,155,18,0.28)" stroke="none" />
          </g>

          {/* puffy clouds */}
          <g fill="#6b45a8" opacity="0.55" stroke="none">
            <path d="M1040 96c-14-26 10-50 36-42 6-26 44-30 56-6 24-8 46 12 36 32 20 6 18 32-4 34h-114c-16-1-18-14-10-18Z" />
          </g>

          {/* mushrooms growing on the hills */}
          <g transform="translate(660 742)" >
            <path d="M-12 10h26l4 46c-12 8-26 8-34 0Z" fill="#fff2dc" />
            <path d="M-52 14c-4-30 22-56 52-56 32 0 56 24 52 56-1 8-8 12-18 12h-68c-10 0-17-4-18-12Z" fill="#ff5d7a" />
            <circle cx="-18" cy="-14" r="8" fill="#fff2dc" stroke="none" />
            <circle cx="16" cy="-20" r="6" fill="#fff2dc" stroke="none" />
            <circle cx="26" cy="0" r="5" fill="#fff2dc" stroke="none" />
          </g>
          <g transform="translate(1150 700) scale(0.8)">
            <path d="M-12 10h26l4 46c-12 8-26 8-34 0Z" fill="#fff2dc" />
            <path d="M-52 14c-4-30 22-56 52-56 32 0 56 24 52 56-1 8-8 12-18 12h-68c-10 0-17-4-18-12Z" fill="#c7f36b" />
            <circle cx="-16" cy="-12" r="7" fill="#fff7e8" stroke="none" />
            <circle cx="18" cy="-18" r="5" fill="#fff7e8" stroke="none" />
          </g>

          {/* bottom candy pair */}
          <g transform="translate(1250 806) rotate(-8)" opacity="0.9">
            <path d="M-40-18c18-14 44-14 62 0 16 12 14 36-4 44-20 10-46 8-58-4-10-10-6-30 0-40Z" fill="#b78bff" />
            <path d="M-24 4h30" stroke="rgba(255,255,255,0.5)" strokeWidth="7" />
            <circle cx="-14" cy="4" r="4.5" fill="#120820" stroke="none" />
            <circle cx="6" cy="6" r="4.5" fill="#120820" stroke="none" />
          </g>
          <g transform="translate(430 872) rotate(7)" opacity="0.85">
            <path d="M-34-20c16-12 40-12 56 0 14 10 12 32-4 38-18 8-42 6-52-4-8-8-4-26 0-34Z" fill="#ff9f6e" />
            <circle cx="-12" cy="0" r="4.5" fill="#120820" stroke="none" />
            <circle cx="10" cy="2" r="4.5" fill="#120820" stroke="none" />
          </g>
        </g>
      </svg>
    </div>
  );
}

export function Logo({ onClick, small }: { onClick?: () => void; small?: boolean }) {
  // The animation is identical on hover: it never speeds up or changes shape.
  return (
    <div className="logo-stage">
      <LogoScene />
      <div
        className="logo-wrap"
        onClick={onClick}
        style={{ cursor: onClick ? 'pointer' : 'default', marginBottom: small ? -6 : 4 }}
        title="RULEBREAKERS"
      >
        <img
          className="logo-img"
          src="/logo.png"
          alt="RULEBREAKERS"
          style={small ? { width: 'min(330px, 68vw)' } : undefined}
          draggable={false}
        />
      </div>
    </div>
  );
}
