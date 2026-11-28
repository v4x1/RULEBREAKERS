import type { AvatarRef } from '../../shared/types';

/** Built-in cartoon avatars — original SVG blobs with faces. */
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

const PALETTES: Record<string, { body: string; body2: string; accent: string; eye: string }> = {
  bubble: { body: '#ff8fa8', body2: '#d63a63', accent: '#fff3a8', eye: '#2a0f24' },
  gloop: { body: '#c7f36b', body2: '#7cb52a', accent: '#fff7e8', eye: '#1f3208' },
  fizz: { body: '#7ed2ff', body2: '#1d7fc4', accent: '#ffe27a', eye: '#082133' },
  nib: { body: '#c9a6ff', body2: '#7a45c9', accent: '#c7f36b', eye: '#1e0a33' },
  chomp: { body: '#ffce5c', body2: '#d0901a', accent: '#ff7a5c', eye: '#2f2205' },
  spark: { body: '#9dffe0', body2: '#2fb890', accent: '#ff9ecb', eye: '#06281f' },
  grumble: { body: '#a7b6d6', body2: '#5c6c8f', accent: '#ffd23f', eye: '#121a28' },
  wisp: { body: '#e5d7ff', body2: '#9a7bd6', accent: '#7ef2c2', eye: '#1b1030' },
  tuff: { body: '#ff9d6e', body2: '#cf5a28', accent: '#c7f36b', eye: '#301405' },
  zog: { body: '#8ef0a4', body2: '#35a453', accent: '#f0f7ff', eye: '#082a10' },
  muffin: { body: '#ffb3d9', body2: '#d05b9c', accent: '#fff7e8', eye: '#2e0a24' },
  biter: { body: '#b8a7ff', body2: '#5f45c9', accent: '#ffd23f', eye: '#150a2e' },
};

export function AvatarArt({ id, size = 64 }: { id: string; size?: number }) {
  const p = PALETTES[id] ?? PALETTES.bubble;
  const variant = BUILTIN_AVATARS.indexOf(id as BuiltinAvatarId);
  const shape = variant % 4;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-label={`${id} avatar`} style={{ display: 'block' }}>
      <defs>
        <radialGradient id={`ag-${id}`} cx="35%" cy="26%" r="80%">
          <stop offset="0%" stopColor={p.body} />
          <stop offset="100%" stopColor={p.body2} />
        </radialGradient>
      </defs>
      {shape === 0 && (
        <path
          d="M32 5 C46 5 58 15 58 30 C58 46 46 59 32 59 C18 59 6 46 6 30 C6 15 18 5 32 5 Z"
          fill={`url(#ag-${id})`}
          stroke="#1b0b2b"
          strokeWidth="3"
        />
      )}
      {shape === 1 && (
        <path
          d="M32 6 C48 6 59 18 57 33 C55 48 47 59 32 58 C17 57 7 47 8 32 C9 17 18 6 32 6 Z"
          fill={`url(#ag-${id})`}
          stroke="#1b0b2b"
          strokeWidth="3"
        />
      )}
      {shape === 2 && (
        <g>
          <path d="M14 8 L24 18 L40 18 L50 8 L54 26 C54 46 44 59 32 59 C20 59 10 46 10 26 Z" fill={`url(#ag-${id})`} stroke="#1b0b2b" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="32" cy="4" r="5" fill={p.accent} stroke="#1b0b2b" strokeWidth="2.5" />
        </g>
      )}
      {shape === 3 && (
        <path
          d="M32 4 C50 4 60 16 58 32 C56 48 46 60 32 60 C18 60 8 48 6 32 C4 16 14 4 32 4 Z"
          fill={`url(#ag-${id})`}
          stroke="#1b0b2b"
          strokeWidth="3"
        />
      )}
      {/* glossy highlight */}
      <ellipse cx="23" cy="19" rx="9" ry="6" fill="#fff" opacity="0.42" transform="rotate(-22 23 19)" />
      {/* eyes */}
      <ellipse cx="24" cy="31" rx={variant % 3 === 0 ? 6 : 4.6} ry={variant % 3 === 0 ? 6 : 5.4} fill="#fff" stroke="#1b0b2b" strokeWidth="1.6" />
      <ellipse cx="42" cy="31" rx={variant % 3 === 0 ? 6 : 4.6} ry={variant % 3 === 0 ? 6 : 5.4} fill="#fff" stroke="#1b0b2b" strokeWidth="1.6" />
      <circle cx={variant % 2 === 0 ? 25 : 26} cy="32" r="2.7" fill={p.eye} />
      <circle cx={variant % 2 === 0 ? 43 : 44} cy="32" r="2.7" fill={p.eye} />
      <circle cx={variant % 2 === 0 ? 26 : 27} cy="30.8" r="0.9" fill="#fff" />
      <circle cx={variant % 2 === 0 ? 44 : 45} cy="30.8" r="0.9" fill="#fff" />
      {/* mouth */}
      {variant % 3 === 0 ? (
        <path d="M24 43 q8 8 16 0 q-8 4 -16 0" fill={p.eye} opacity="0.85" />
      ) : variant % 3 === 1 ? (
        <path d="M25 43 q7 6 14 0" fill="none" stroke={p.eye} strokeWidth="2.6" strokeLinecap="round" />
      ) : (
        <ellipse cx="32" cy="45" rx="5.4" ry="4" fill={p.eye} opacity="0.9" />
      )}
      {/* cheeks */}
      <circle cx="17" cy="40" r="3.3" fill="#ff7aa2" opacity="0.4" />
      <circle cx="47" cy="40" r="3.3" fill="#ff7aa2" opacity="0.4" />
      {/* accent horn/spark */}
      {variant % 4 === 1 && <path d="M46 8 l4 -6 l3 7 l7 1 l-5 5 l1 7 l-6 -3 l-6 3 l1 -7 l-5 -5 z" fill={p.accent} stroke="#1b0b2b" strokeWidth="1.6" transform="scale(0.62) translate(28 -4)" />}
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
