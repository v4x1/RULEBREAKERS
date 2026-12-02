import { useEffect, useRef, useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../shared/config';
import { useStore } from '../lib/store';
import { buildInviteUrl } from '../lib/webrtcHost';
import { audio } from '../lib/audio';
import { Ambient, Btn, Logo, Panel } from '../components/ui';
import { AvatarView } from '../components/Avatar';

type Copied = 'code' | 'link' | null;

const CONNECTION_COPY: Record<string, { dot: string; text: string }> = {
  online: { dot: 'online', text: 'Connected' },
  connecting: { dot: 'connecting', text: 'Connecting…' },
  recovering: { dot: 'connecting', text: 'Reconnecting…' },
  'host-gone': { dot: 'offline', text: 'Host disconnected' },
  error: { dot: 'offline', text: 'Connection problem' },
  idle: { dot: 'offline', text: 'Disconnected' },
};

export function LobbyScreen() {
  const {
    room,
    playerId,
    toggleReady,
    addBot,
    removeBot,
    startGame,
    leaveRoom,
    connection,
    transportMode,
    p2p,
  } = useStore();
  const [copied, setCopied] = useState<Copied>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [startingHand, setStartingHand] = useState(7);
  const [cursePool, setCursePool] = useState<'classic' | 'extended'>('classic');
  // Someone arriving or leaving, heard even when it is not you who pressed it.
  const seen = useRef(room?.players.length ?? 0);
  useEffect(() => {
    if (!room) return;
    const n = room.players.length;
    if (n > seen.current) audio.play('join');
    else if (n < seen.current) audio.play('leave');
    seen.current = n;
  }, [room?.players.length]);

  if (!room) return null;
  const me = room.players.find((p) => p.id === playerId);
  const isHost = room.hostId === playerId;
  const hostGone = transportMode === 'p2p' && p2p?.status === 'host-gone';
  const statusKey =
    transportMode === 'p2p' && p2p
      ? p2p.status
      : connection === 'online'
        ? 'online'
        : connection === 'connecting'
          ? 'connecting'
          : 'idle';
  const conn = CONNECTION_COPY[statusKey] ?? CONNECTION_COPY.idle;
  const allReady = room.players.length >= MIN_PLAYERS && room.players.every((p) => p.ready);

  async function start() {
    setError(null);
    setBusy(true);
    const err = await startGame({ startingHand, cursePool });
    if (err) setError(err);
    setBusy(false);
  }

  function flash(kind: Exclude<Copied, null>) {
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1600);
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fall through to the legacy path */
    }
    // Clipboard API can be unavailable (non-secure context, denied permission).
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  function copyCode() {
    void copyText(room!.code).then((ok) => ok && flash('code'));
  }

  function inviteLink(): string {
    return buildInviteUrl(room!.code);
  }

  function copyInviteLink() {
    void copyText(inviteLink()).then((ok) => ok && flash('link'));
  }

  async function shareInvite() {
    const url = inviteLink();
    const shareData = {
      title: 'RULEBREAKERS — room invite',
      text: `Join my RULEBREAKERS room with code ${room!.code}`,
      url,
    };
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        // A dismissed share sheet is not an error; anything else falls back to copy.
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    void copyText(url).then((ok) => ok && flash('link'));
  }

  /**
   * The chairs are the table.
   *
   * The lobby used to grow a column of empty seats as people arrived, capped at
   * eight, so it never showed the shape of the match you were about to play.
   * Now the table always seats four, in seating order, so you can see who is
   * sitting where — and which chairs are still free.
   */
  const slots = [...room.players];
  while (slots.length < MAX_PLAYERS) slots.push(null as never);

  return (
    <div className="screen">
      <Ambient />
      <div className="screen-inner" style={{ maxWidth: 760 }}>
        <Logo small onClick={leaveRoom} />
        <Panel style={{ marginTop: 10 }}>
          <div className="panel-top">
            <h2 className="panel-title">Waiting lobby</h2>
            <span className="pill">
              {room.players.length}/{MAX_PLAYERS} players
            </span>
          </div>

          <div className="transport-bar">
            <span className={`transport-pill ${transportMode}`}>
              {transportMode === 'p2p'
                ? 'P2P · Online'
                : transportMode === 'server'
                  ? 'Game server'
                  : 'This device'}
            </span>
            <span className="conn-status" role="status">
              <span className={`conn-dot ${conn.dot}`} aria-hidden="true" />
              {conn.text}
            </span>
          </div>

          <div className="code-display">
            <div>
              <div className="code-hint">Room code</div>
              <div className="code-text">
                {[...room.code].map((ch, i) => (
                  <span key={i}>{ch}</span>
                ))}
              </div>
            </div>
            <div className="spacer" />
            <div className="invite-actions">
              <Btn variant="ghost" size="small" onClick={copyCode}>
                {copied === 'code' ? 'Copied!' : 'Copy code'}
              </Btn>
              <Btn variant="ghost" size="small" onClick={copyInviteLink}>
                {copied === 'link' ? 'Copied!' : 'Copy invite link'}
              </Btn>
              <Btn variant="lime" size="small" onClick={() => void shareInvite()}>
                Share
              </Btn>
            </div>
          </div>

          {hostGone && (
            <div className="error-text" role="alert" style={{ marginBottom: 10 }}>
              The host closed this P2P room — it is no longer available. Ask them to create a
              new room and share the fresh code.
            </div>
          )}

          <div className="lobby-progress" aria-hidden="true">
            <div
              className="lobby-progress-fill"
              style={{
                width: `${Math.round((room.players.filter((p) => p.ready).length / MAX_PLAYERS) * 100)}%`,
              }}
            />
            <span className="lobby-progress-text">
              {room.players.filter((p) => p.ready).length} of {room.players.length} ready
            </span>
          </div>

          <div className="lobby-grid">
            {slots.map((p, i) =>
              p ? (
                <div
                  key={p.id}
                  className={`lobby-player ${p.ready ? 'ready' : ''} ${p.id === playerId ? 'is-you' : ''}`}
                  data-seat={i + 1}
                >
                  <div className="lobby-avatar">
                    <AvatarView avatar={p.avatar} size={52} name={p.name} />
                  </div>
                  <span className="lobby-name" title={p.name}>
                    {p.name}
                    {p.id === playerId ? ' (you)' : ''}
                  </span>
                  <div className="row" style={{ gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                    {p.isHost && <span className="lobby-tag host">Host</span>}
                    {p.isBot && <span className="lobby-tag bot">Bot</span>}
                    <span className={`lobby-tag ${p.ready ? 'ready' : 'waiting'}`}>
                      {p.ready ? 'Ready' : 'Waiting'}
                    </span>
                  </div>
                  {isHost && p.isBot && (
                    <button
                      className="upload-btn"
                      style={{ position: 'absolute', top: 4, right: 4, padding: '0 5px', fontSize: 10 }}
                      onClick={() => removeBot(p.id)}
                      title="Remove bot"
                    >
                      ✕
                    </button>
                  )}
                  {!p.connected && <span className="offline-tag">offline</span>}
                </div>
              ) : (
                <div key={`empty-${i}`} className="lobby-empty" data-seat={i + 1}>
                  <span className="lobby-empty-glyph" aria-hidden="true">
                    +
                  </span>
                  <span>empty</span>
                </div>
              ),
            )}
          </div>

          {isHost && (
            <div className="row" style={{ gap: 16, marginBottom: 14, flexWrap: 'wrap' }}>
              <div>
                <div className="code-hint" style={{ marginBottom: 3 }}>
                  Starting hand
                </div>
                <div className="seg">
                  {[5, 7, 8, 10].map((nVal) => (
                    <button
                      key={nVal}
                      className={startingHand === nVal ? 'active' : ''}
                      onClick={() => setStartingHand(nVal)}
                    >
                      {nVal}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="code-hint" style={{ marginBottom: 3 }}>
                  Rule pool
                </div>
                <div className="seg">
                  <button
                    className={cursePool === 'classic' ? 'active' : ''}
                    onClick={() => setCursePool('classic')}
                    title="The 8 printed curses and 7 rewards"
                  >
                    Classic
                  </button>
                  <button
                    className={cursePool === 'extended' ? 'active' : ''}
                    onClick={() => setCursePool('extended')}
                    title="Adds Action Tax, Reverse Tax, Compound Tax, Mirror Curse, The Leech and Wanted"
                  >
                    Extended
                  </button>
                </div>
              </div>
            </div>
          )}

          {error && <div className="error-text">{error}</div>}

          {!allReady && (
            <div className="howto-note" style={{ marginBottom: 12 }}>
              {room.players.length < MIN_PLAYERS
                ? 'Invite at least one more player (or add a bot) before the host can start.'
                : 'Everyone must be marked READY before the match can begin.'}
            </div>
          )}

          <div className="row" style={{ gap: 9, flexWrap: 'wrap' }}>
            <Btn
              variant={me?.ready ? 'ghost' : 'lime'}
              disabled={hostGone}
              onClick={() => { audio.play(me?.ready ? 'toggle-off' : 'ready'); void toggleReady(); }}
            >
              {me?.ready ? 'Unready' : 'Ready up'}
            </Btn>
            {isHost && room.players.length < MAX_PLAYERS && !hostGone && (
              <Btn variant="ghost" onClick={() => { void addBot(); }}>
                + Add bot
              </Btn>
            )}
            <div className="spacer" />
            {isHost ? (
              <Btn variant="lime" onClick={start} disabled={!allReady || busy || hostGone}>
                {busy ? 'Starting…' : 'Start match'}
              </Btn>
            ) : (
              <span className="muted" style={{ alignSelf: 'center' }}>
                Waiting for the host…
              </span>
            )}
            <Btn variant="ghost" size="small" onClick={leaveRoom}>
              Leave
            </Btn>
          </div>
        </Panel>
        {!hostGone && connection !== 'online' && (
          <p className="muted" style={{ marginTop: 10 }} role="status">
            Connection lost — trying to reconnect…
          </p>
        )}
      </div>
    </div>
  );
}
