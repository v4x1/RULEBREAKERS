import { useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Field, Logo, Panel } from '../components/ui';
import { AvatarArt, AvatarView, BUILTIN_AVATARS } from '../components/Avatar';
import type { AvatarRef } from '../../shared/types';

const FUN_NAMES = [
  'Gloopster', 'Zogzilla', 'Muffinhead', 'Nibbles', 'Fizzbang', 'Chompy', 'Wispy', 'Tuffluck',
  'Sparkplug', 'Grumbleton', 'Biterling', 'Bubblegum',
];

export function IdentityScreen() {
  const {
    settings,
    identity,
    setIdentity,
    setScreen,
    nextIntent,
    createRoom,
    joinRoom,
    updateSettings,
  } = useStore();
  const [name, setName] = useState(identity?.name ?? settings.nickname ?? '');
  const [avatar, setAvatar] = useState<AvatarRef>(
    identity?.avatar ?? { kind: 'builtin', id: settings.avatar || 'bubble' },
  );
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const trimmed = name.trim();

  function onUpload(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
      setError('Please choose a PNG, JPG, WEBP or GIF image.');
      return;
    }
    if (file.size > 2.5 * 1024 * 1024) {
      setError('That image is too big — 2.5 MB maximum.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Downscale to a 192px square so avatars stay tiny on the wire.
        const canvas = document.createElement('canvas');
        const size = 192;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        setAvatar({ kind: 'upload', data: canvas.toDataURL('image/png') });
      };
      img.onerror = () => setError('That image could not be read.');
      img.src = String(reader.result);
    };
    reader.onerror = () => setError('That file could not be read.');
    reader.readAsDataURL(file);
  }

  async function submit() {
    setError(null);
    if (trimmed.length < 2) {
      setError('Pick a nickname with at least 2 characters.');
      return;
    }
    if (nextIntent === 'join' && code.replace(/\s/g, '').length < 4) {
      setError('Enter the 5-letter room code.');
      return;
    }
    setBusy(true);
    const who = { name: trimmed, avatar };
    setIdentity(who);
    updateSettings({ nickname: trimmed, avatar: avatar.kind === 'builtin' ? avatar.id : settings.avatar });
    try {
      const err =
        nextIntent === 'create' ? await createRoom(who) : await joinRoom(code, who);
      if (err) setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <Ambient />
      <div className="screen-inner">
        <Logo small onClick={() => setScreen('play')} />
        <Panel className="modal" style={{ marginTop: 12 }}>
          <div className="panel-top">
            <h2 className="panel-title">Your identity</h2>
            <Btn variant="ghost" size="tiny" onClick={() => setScreen('play')}>
              ✕
            </Btn>
          </div>

          <div className="preview-row">
            <div className="preview-avatar">
              <AvatarView avatar={avatar} size={62} />
            </div>
            <div>
              <div className="preview-name">{trimmed || 'Anonymous Rulebreaker'}</div>
              <div className="muted">
                {nextIntent === 'create' ? 'You will host the room' : 'Ready to join a room'}
              </div>
            </div>
            <div className="spacer" />
            <button className="upload-btn" onClick={() => fileRef.current?.click()}>
              ⇪ Upload
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={(e) => onUpload(e.target.files?.[0])}
            />
          </div>

          <Field label="Nickname">
            <input
              className="input"
              value={name}
              maxLength={16}
              placeholder="e.g. Gloopster"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              autoFocus
            />
          </Field>

          <div className="field">
            <span className="field-row">
              <span className="field-label">Pick a cartoon avatar</span>
              <button
                className="shuffle-btn"
                type="button"
                onClick={() => {
                  audio.play('hover');
                  const pick = BUILTIN_AVATARS[Math.floor(Math.random() * BUILTIN_AVATARS.length)];
                  setAvatar({ kind: 'builtin', id: pick });
                  if (!trimmed) setName(FUN_NAMES[Math.floor(Math.random() * FUN_NAMES.length)]);
                }}
              >
                <span aria-hidden="true">🎲</span> Surprise me
              </button>
            </span>
            <div className="avatar-grid">
              {BUILTIN_AVATARS.map((id) => (
                <button
                  key={id}
                  className={`avatar-option ${avatar.kind === 'builtin' && avatar.id === id ? 'active' : ''}`}
                  onClick={() => {
                    audio.play('hover');
                    setAvatar({ kind: 'builtin', id });
                  }}
                  title={id}
                >
                  <AvatarArt id={id} size={40} />
                </button>
              ))}
            </div>
          </div>

          {nextIntent === 'join' && (
            <Field label="Room code">
              <input
                className="input code"
                value={code}
                maxLength={6}
                placeholder="ABCDE"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            </Field>
          )}

          {error && <div className="error-text">{error}</div>}

          <Btn variant="lime" wide onClick={submit} disabled={busy}>
            {busy
              ? 'Connecting…'
              : nextIntent === 'create'
                ? 'Create Room →'
                : 'Join Room →'}
          </Btn>
        </Panel>
      </div>
    </div>
  );
}
