import { useEffect, useRef, useState, type ReactNode } from 'react';
// Imported through the bundler so the URL respects the deploy base path.
import logoUrl from '../assets/logo.png';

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

/**
 * Calm background: a smooth vertical gradient with a soft glow and very faint
 * radiating lines. No scenery, no doodles — just depth behind the UI.
 */
export function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <svg className="ambient-rays" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="ray-fade" cx="50%" cy="34%" r="62%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="55%" stopColor="#ffffff" stopOpacity="0.05" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <mask id="ray-mask">
            <rect width="1440" height="900" fill="url(#ray-fade)" />
          </mask>
        </defs>
        <g mask="url(#ray-mask)" stroke="#efe3ff" strokeWidth="2" opacity="0.5">
          {Array.from({ length: 18 }, (_, i) => {
            const a = (i / 18) * Math.PI * 2;
            const x1 = 720 + Math.cos(a) * 190;
            const y1 = 330 + Math.sin(a) * 190;
            const x2 = 720 + Math.cos(a) * 1500;
            const y2 = 330 + Math.sin(a) * 1500;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
        </g>
      </svg>
    </div>
  );
}

export function Logo({ onClick, small }: { onClick?: () => void; small?: boolean }) {
  // The animation is identical on hover: it never speeds up or changes shape.
  return (
    <div className="logo-stage">
      <div
        className="logo-wrap"
        onClick={onClick}
        style={{ cursor: onClick ? 'pointer' : 'default', marginBottom: small ? -6 : 4 }}
        title="RULEBREAKERS"
      >
        <img
          className="logo-img"
          src={logoUrl}
          alt="RULEBREAKERS"
          style={small ? { width: 'min(330px, 68vw)' } : undefined}
          draggable={false}
        />
      </div>
    </div>
  );
}
