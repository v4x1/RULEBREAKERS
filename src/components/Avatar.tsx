import type { AvatarRef } from '../../shared/types';

/**
 * A player's portrait: their uploaded picture, or a little cartoon monster
 * drawn from their name, so every seat has a face and the same player keeps it.
 */
export function AvatarView({
  avatar,
  size = 56,
  name,
}: {
  avatar: AvatarRef;
  size?: number;
  name?: string;
}) {
  if (avatar.kind === 'upload' && avatar.data) {
    return (
      <img
        className="avatar-img"
        src={avatar.data}
        alt={name ? `${name}'s picture` : 'Player picture'}
        width={size}
        height={size}
        draggable={false}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    );
  }
  return <AvatarPlaceholder size={size} seed={name} />;
}

/** [body, backdrop] pairs. */
const MONSTER_COLORS = [
  ['#ff4d6a', '#ffd3a1'],
  ['#36a8ff', '#fff0a8'],
  ['#38cb6c', '#d6c2ff'],
  ['#ffcb2f', '#a9dcff'],
  ['#9b6bff', '#c9f68b'],
  ['#ff8a3d', '#b6f0e4'],
] as const;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const INK = '#1d1135';
const line = { stroke: INK, strokeWidth: 4.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

function Eye({ x, y, r = 10 }: { x: number; y: number; r?: number }) {
  return (
    <g className="monster-eye">
      <circle cx={x} cy={y} r={r} fill="#fff" {...line} strokeWidth={4} />
      <circle cx={x + 1.5} cy={y + 1.5} r={r * 0.45} fill={INK} />
    </g>
  );
}

/** Five faces: cyclops, grinner, horned, antenna and sleepy. */
function Face({ kind, body }: { kind: number; body: string }) {
  switch (kind) {
    case 0:
      return (
        <>
          <Eye x={50} y={47} r={16} />
          <path d="M33 71q17 14 34 0Z" fill={INK} {...line} />
          <path d="M42 72l4 7 4-6Z" fill="#fff" />
        </>
      );
    case 1:
      return (
        <>
          <Eye x={37} y={47} />
          <Eye x={63} y={47} />
          <path d="M32 65q18 24 36 0Z" fill={INK} {...line} />
          <path d="M44 76q6-6 13 0-6 7-13 0Z" fill="#ff7d93" />
        </>
      );
    case 2:
      return (
        <>
          <path d="M27 34 20 11l22 15ZM73 34l7-23-22 15Z" fill="#fff3d6" {...line} />
          <Eye x={37} y={50} r={9} />
          <Eye x={63} y={50} r={9} />
          <path d="M27 36l17 6M73 36l-17 6" fill="none" {...line} />
          <path d="M35 69q17 10 32-3" fill="none" {...line} />
        </>
      );
    case 3:
      return (
        <>
          <path d="M50 27V13" fill="none" {...line} />
          <circle cx="50" cy="12" r="7" fill={body} {...line} />
          <Eye x={33} y={50} r={8} />
          <Eye x={50} y={44} r={9} />
          <Eye x={67} y={50} r={8} />
          <ellipse cx="50" cy="71" rx="9" ry="7" fill={INK} />
        </>
      );
    default:
      return (
        <>
          <Eye x={37} y={49} />
          <Eye x={63} y={49} />
          <path d="M27 49a10 10 0 0 1 20 0ZM53 49a10 10 0 0 1 20 0Z" fill={body} {...line} strokeWidth={4} />
          <path d="M38 70h24" fill="none" {...line} />
          <path d="M54 70v7q4 3 7-1v-6" fill="#fff" {...line} strokeWidth={3.5} />
        </>
      );
  }
}

export function AvatarPlaceholder({ size = 56, seed = 'rulebreaker' }: { size?: number; seed?: string }) {
  const h = hash(seed || 'rulebreaker');
  const [body, back] = MONSTER_COLORS[h % MONSTER_COLORS.length];
  return (
    <svg
      className="avatar-placeholder"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="No picture yet"
      style={{ display: 'block' }}
    >
      <rect width="100" height="100" fill={back} />
      <path d="M14 104V57c0-21 15-34 36-34s36 13 36 34v47Z" fill={body} {...line} />
      <Face kind={(h >>> 8) % 5} body={body} />
    </svg>
  );
}

/**
 * Downscales a picked file to a 192px square data URL so portraits stay tiny
 * on the wire. Returns an error message instead of throwing.
 */
export function readAvatarFile(file: File): Promise<{ data?: string; error?: string }> {
  return new Promise((resolve) => {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      resolve({ error: 'Please choose a PNG, JPG, WEBP or GIF image.' });
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      resolve({ error: 'That picture is too big — 6 MB maximum.' });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => resolve({ error: 'That file could not be read.' });
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ error: 'That picture could not be read.' });
      img.onload = () => {
        const size = 192;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ error: 'Your browser could not process that picture.' });
          return;
        }
        // cover-crop to a square, centred
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve({ data: canvas.toDataURL('image/png') });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
