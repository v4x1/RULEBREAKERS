import { useRef, useState } from 'react';
import { useStore } from '../lib/store';
import { currentHost, serverUrl, setTransportMode } from '../lib/socket';
import { runConnectionDiagnostics, type ConnectionDiagnostic } from '../lib/webrtcHost';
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
    transportMode,
    joinCodeDraft,
  } = useStore();
  const [name, setName] = useState(identity?.name ?? settings.nickname ?? '');
  const [avatar, setAvatar] = useState<AvatarRef>(identity?.avatar ?? { kind: 'none' });
  const [code, setCode] = useState(() => joinCodeDraft.toUpperCase());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [diag, setDiag] = useState<'running' | ConnectionDiagnostic | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const trimmed = name.trim();
  const mode = transportMode;
  const hasServer = !!serverUrl();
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

  async function runDiag() {
    setDiag('running');
    try {
      setDiag(await runConnectionDiagnostics());
    } catch {
      setDiag({
        webrtc: typeof RTCPeerConnection !== 'undefined',
        signaling: 'failed',
        ice: { host: false, srflx: false, relay: false, candidates: [] },
        error: 'CONNECTION_FAILED',
      });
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
              {mode === 'local' && (
                <p className="field-hint">
                  A friend&rsquo;s code will not work here — codes only find rooms in{' '}
                  <strong>another tab of this site{hostName ? ` (${hostName})` : ''}</strong>.
                </p>
              )}
              {nextIntent === 'join' && joinCodeDraft && (
                <p className="field-hint">
                  You were invited — the code is filled in. Pick your nickname and picture, and
                  you&rsquo;re in.
                </p>
              )}
            </Field>
          )}

          {/* Multiplayer transport. Only shown when no game server is
              configured — a configured server always wins, by design. */}
          {hasServer ? (
            <div className="transport-bar" aria-label="Multiplayer transport">
              <span className="transport-pill server">Game server</span>
              <span className="transport-note">Online through your dedicated server.</span>
            </div>
          ) : (
            <div className="transport-bar" role="group" aria-label="Multiplayer mode">
              <button
                type="button"
                className={`transport-pill ${mode === 'p2p' ? 'p2p active' : ''}`}
                aria-pressed={mode === 'p2p'}
                onClick={() => setTransportMode('p2p')}
              >
                Online (P2P)
              </button>
              <button
                type="button"
                className={`transport-pill ${mode === 'local' ? 'local active' : ''}`}
                aria-pressed={mode === 'local'}
                onClick={() => setTransportMode('local')}
              >
                This device
              </button>
              <span className="transport-note">
                {mode === 'p2p'
                  ? 'Peer-to-peer between devices — the host’s browser runs the match.'
                  : 'Same browser only — rooms live in tabs of this site.'}
              </span>
            </div>
          )}

          {mode === 'p2p' && !hasServer && (
            <div className="mode-note">
              {settings.language === 'ar' ? (
                <>
                  <strong>نظير إلى نظير</strong> — لا حاجة إلى خادم. اللاعب الذي ينشئ الغرفة
                  يستضيفها في متصفحه، وينضم الباقون برمز من خمسة أحرف من أي جهاز. أبقِ تبويب المضيف
                  مفتوحاً ومتصلاً — إن أُغلق أُغلقت الغرفة.
                </>
              ) : (
                <>
                  <strong>Peer-to-peer</strong> — no game server needed. The player who creates the
                  room hosts it in their browser; everyone else joins with the five-letter code, from
                  any device. Keep the host&rsquo;s tab open and online — if it closes, the room closes.
                </>
              )}
              <div className="diag-row">
                <button type="button" className="diag-toggle" onClick={() => void runDiag()} disabled={diag === 'running'}>
                  {diag === 'running' ? 'Checking…' : 'Connection check'}
                </button>
                {diag && diag !== 'running' && (
                  <ul className="diag-list">
                    <li className={diag.webrtc ? 'ok' : 'bad'}>
                      WebRTC: {diag.webrtc ? 'supported' : 'not available in this browser'}
                    </li>
                    <li className={diag.signaling === 'ok' ? 'ok' : 'bad'}>
                      Matchmaking: {diag.signaling === 'ok' ? 'reachable' : `unreachable (${diag.error ?? 'try again'})`}
                    </li>
                    <li className={diag.ice.srflx || diag.ice.host || diag.ice.relay ? 'ok' : 'bad'}>
                      Direct path: {diag.ice.srflx || diag.ice.host ? 'yes' : diag.ice.relay ? 'no (relay only)' : 'not found'}
                    </li>
                    <li className={diag.ice.relay ? 'ok' : 'warn'}>
                      TURN relay: {diag.ice.relay ? 'available' : 'none — set window.__RB_ICE_SERVERS__ for strict networks'}
                    </li>
                  </ul>
                )}
              </div>
            </div>
          )}
          {mode === 'local' && (
            <div className="mode-note">
              {settings.language === 'ar' ? (
                <>
                  <strong>هذا الجهاز</strong> — تجري المباريات داخل هذا المتصفح. يمكنك اللعب ضد
                  الروبوتات، أو ضد لاعب ثانٍ في <em>تبويب آخر من هذا الموقع</em>. الأوراق نفسها
                  والقواعد نفسها.
                  <br />
                  للعب بين الأجهزة اختر <strong>أونلاين (P2P)</strong> أعلاه — أو انشر خادم اللعبة
                  (Node)، والخطوات في <code>DEPLOY-SERVER.md</code>.
                </>
              ) : (
                <>
                  <strong>This device</strong> — matches run inside this browser. You can play bots,
                  or a second player in <em>another tab of this site{hostName ? ` (${hostName})` : ''}</em>.
                  Same deck, same rules.
                  <br />
                  For cross-device play choose <strong>Online (P2P)</strong> above — or deploy the
                  Node game server, the steps are in <code>DEPLOY-SERVER.md</code>.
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
