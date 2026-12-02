import { useEffect, useRef, useState, type ReactNode } from 'react';
// Imported through the bundler so the URL respects the deploy base path.
import logoUrl from '../assets/logo.png';
import { audio } from '../lib/audio';

export function Btn({
  children,
  variant,
  size,
  wide,
  className = '',
  silent,
  onClick,
  ...rest
}: {
  /** The action makes its own sound, so the button does not. */
  silent?: boolean;
  children: ReactNode;
  variant?: 'lime' | 'pink' | 'ghost';
  size?: 'small' | 'tiny' | 'mega';
  wide?: boolean;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`btn ${variant ?? ''} ${size ?? ''} ${wide ? 'wide' : ''} ${className}`}
      onClick={(e) => {
        if (!silent) audio.play(variant === 'ghost' ? 'back' : 'click');
        onClick?.(e);
      }}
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
  useEffect(() => {
    audio.play('open');
    return () => audio.play('close');
  }, []);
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
      onClick={() => {
        audio.play(on ? 'toggle-off' : 'toggle-on');
        onChange(!on);
      }}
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
          onClick={() => {
            if (value !== o.value) audio.play('select');
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Floating confetti decorations for menus. */
export function Confetti({ count = 18, rain = false }: { count?: number; rain?: boolean }) {
  const [bits] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      // A celebration pours down at once; menu confetti drifts up slowly.
      delay: rain ? Math.random() * 3 : Math.random() * 18,
      dur: rain ? 2.6 + Math.random() * 2.4 : 14 + Math.random() * 12,
      size: rain ? 10 + Math.random() * 12 : 8 + Math.random() * 12,
      color: ['#c7f36b', '#ff7a9c', '#7ed2ff', '#ffd23f', '#c9a6ff'][i % 5],
      round: i % 2 === 0,
    })),
  );
  return (
    <div className={`confetti-field ${rain ? 'rain' : ''}`} aria-hidden="true">
      {bits.map((b) => (
        <span
          key={b.id}
          className="confetti-bit"
          style={{
            left: `${b.left}%`,
            ...(rain ? { top: '-10vh' } : { bottom: '-10vh' }),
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
 * The cartoon backdrop: a drifting pattern of cracks, cards and stars, with an
 * optional sunburst behind the thing the screen is about.
 */
export function Ambient({ burst = false }: { burst?: boolean }) {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="toon-pattern" />
      {burst && <div className="toon-burst" />}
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
