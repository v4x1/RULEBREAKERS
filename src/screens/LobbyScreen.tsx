import { useEffect, useRef, useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../../shared/config';
import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Logo, Panel } from '../components/ui';
import { AvatarView } from '../components/Avatar';

export function LobbyScreen() {
  const { room, playerId, toggleReady, addBot, removeBot, startGame, leaveRoom, connection } =
    useStore();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [startingHand, setStartingHand] = useState(7);
  const [cursePool, setCursePool] = useState<'classic' | 'extended'>('classic');

  if (!room) return null;
  const me = room.players.find((p) => p.id === playerId);
  const isHost = room.hostId === playerId;
  // Someone arriving or leaving, heard even when it is not you who pressed it.
  const seen = useRef(room.players.length);
  useEffect(() => {
    const n = room.players.length;
    if (n > seen.current) audio.play('join');
    else if (n < seen.current) audio.play('leave');
    seen.current = n;
  }, [room.players.length]);
  const allReady = room.players.length >= MIN_PLAYERS && room.players.every((p) => p.ready);

  async function start() {
    setError(null);
    setBusy(true);
    const err = await startGame({ startingHand, cursePool });
    if (err) setError(err);
    setBusy(false);
  }

  function copyCode() {
    navigator.clipboard?.writeText(room!.code).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => setCopied(false),
    );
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
            <Btn variant="ghost" size="small" onClick={copyCode}>
              {copied ? 'Copied!' : 'Copy'}
            </Btn>
          </div>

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
            <Btn variant={me?.ready ? 'ghost' : 'lime'} onClick={() => { audio.play(me?.ready ? 'toggle-off' : 'ready'); void toggleReady(); }}>
              {me?.ready ? 'Unready' : 'Ready up'}
            </Btn>
            {isHost && room.players.length < MAX_PLAYERS && (
              <Btn variant="ghost" onClick={() => { void addBot(); }}>
                + Add bot
              </Btn>
            )}
            <div className="spacer" />
            {isHost ? (
              <Btn variant="lime" onClick={start} disabled={!allReady || busy}>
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
        {connection !== 'online' && (
          <p className="muted" style={{ marginTop: 10 }}>
            Connection lost — trying to reconnect…
          </p>
        )}
      </div>
    </div>
  );
}
