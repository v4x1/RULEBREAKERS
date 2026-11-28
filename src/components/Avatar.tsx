import type { AvatarRef } from '../../shared/types';

/**
 * Player portraits are the player's own uploaded picture — there is no
 * built-in cartoon gallery. `AvatarView` renders the picture when there is
 * one and a neutral silhouette otherwise (lobby players, bots, etc.).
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
  return <AvatarPlaceholder size={size} />;
}

/** Neutral head-and-shoulders silhouette used until a picture is picked. */
export function AvatarPlaceholder({ size = 56 }: { size?: number }) {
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
      <rect width="100" height="100" fill="#3a2158" />
      <circle cx="50" cy="38" r="17" fill="#6d4a97" />
      <path d="M18 92c2-19 15-29 32-29s30 10 32 29Z" fill="#6d4a97" />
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
