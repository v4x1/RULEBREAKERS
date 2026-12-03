import { useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { currentHost, getMode } from '../lib/socket';
import { audio } from '../lib/audio';
import { Ambient, Btn, Field, Logo, Panel } from '../components/ui';
import { AvatarPlaceholder, AvatarView, readAvatarFile } from '../components/Avatar';
import type { AvatarRef } from '../../shared/types';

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
  const [avatar, setAvatar] = useState<AvatarRef>(identity?.avatar ?? { kind: 'none' });
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const trimmed = name.trim();
  // On a static host there is no server to reach, so the game runs on this
  // device. Say so plainly instead of failing with a connection error.
  const localMode = getMode() === 'local';
  const hostName = currentHost();

  async function onUpload(file: File | undefined) {
    setError(null);
    if (!file) return;
    const result = await readAvatarFile(file);
    if (result.error) setError(result.error);
    else if (result.data) {
      setAvatar({ kind: 'upload', data: result.data });
      audio.play('select');
    }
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
    updateSettings({ nickname: trimmed });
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

          <div className="portrait-picker">
            <button
              type="button"
              className={`portrait-drop ${avatar.kind === 'upload' ? 'has-photo' : ''}`}
              onClick={() => fileRef.current?.click()}
              title={avatar.kind === 'upload' ? 'Change your picture' : 'Upload a picture'}
            >
              <span className="portrait-frame">
                {avatar.kind === 'upload' ? (
                  <AvatarView avatar={avatar} size={86} name={trimmed} />
                ) : (
                  <AvatarPlaceholder size={86} seed={trimmed} />
                )}
              </span>
              <span className="portrait-cta">
                {avatar.kind === 'upload' ? 'Change picture' : 'Upload picture'}
              </span>
            </button>

            <div className="portrait-copy">
              <div className="preview-name">{trimmed || 'Anonymous Rulebreaker'}</div>
              <p className="portrait-hint">
                {avatar.kind === 'upload'
                  ? 'Looking good. You can swap it any time.'
                  : 'Pick a photo from your device — PNG, JPG, WEBP or GIF, up to 6 MB.'}
              </p>
              {avatar.kind === 'upload' && (
                <button type="button" className="portrait-remove" onClick={() => setAvatar({ kind: 'none' })}>
                  Remove picture
                </button>
              )}
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            style={{ display: 'none' }}
            onChange={(e) => void onUpload(e.target.files?.[0])}
          />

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
              {localMode && (
                <p className="field-hint">
                  A friend&rsquo;s code will not work here — codes only find rooms in{' '}
                  <strong>another tab of this site{hostName ? ` (${hostName})` : ''}</strong>.
                </p>
              )}
            </Field>
          )}

          {localMode && (
            <div className="mode-note">
              {settings.language === 'ar' ? (
                <>
                  <strong>هذا الجهاز</strong> — لم يُضبط خادم للعبة، لذا تجري المباريات داخل هذا المتصفح.
                  يمكنك اللعب ضد الروبوتات، أو ضد لاعب ثانٍ في <em>تبويب آخر من هذا الموقع</em>. الأوراق
                  نفسها والقواعد نفسها.
                  <br />
                  <strong>لا يمكن الانضمام من هنا برمز من صديق على جهاز آخر.</strong> اللعب بين الأجهزة
                  يحتاج إلى خادم اللعبة (Node) منشوراً وإلى ربط هذا الموقع به — الخطوات في{' '}
                  <code>DEPLOY-SERVER.md</code>.
                </>
              ) : (
                <>
              <strong>This device</strong> — no game server is configured, so matches run
              inside this browser. You can play bots, or a second player in{' '}
              <em>another tab of this site{hostName ? ` (${hostName})` : ''}</em>. Same deck,
              same rules.
              <br />
              <strong>
                A code from a friend on another device cannot be joined from here.
              </strong>{' '}
              Cross-device play needs the Node game server deployed and this site pointed
              at it — the steps are in <code>DEPLOY-SERVER.md</code>.
                </>
              )}
            </div>
          )}

          {error && <div className="error-text">{error}</div>}

          <Btn variant="lime" wide onClick={submit} disabled={busy}>
            {busy
              ? 'Connecting…'
              : nextIntent === 'create'
                ? 'Create room'
                : 'Join room'}
          </Btn>
        </Panel>
      </div>
    </div>
  );
}
