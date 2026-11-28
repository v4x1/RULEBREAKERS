import { useStore } from '../lib/store';
import { Ambient, Btn, Logo, Panel } from '../components/ui';
import { AvatarView } from '../components/Avatar';

const MEDALS = ['🥇', '🥈', '🥉'];

export function ResultScreen() {
  const { game, leaveRoom, requestRematch, playerId, room, pushToast } = useStore();
  if (!game) return null;
  const ranked = [...game.winners].sort((a, b) => a.place - b.place);
  const mine = ranked.find((r) => r.playerId === game.youId);

  return (
    <div className="screen">
      <Ambient />
      <div className="screen-inner" style={{ maxWidth: 620 }}>
        <Logo small />
        <Panel style={{ marginTop: 12 }}>
          <div className="panel-top">
            <h2 className="panel-title">Match over</h2>
            <span className="pill">{ranked.length} players</span>
          </div>

          <p className="center-text" style={{ fontSize: 16, marginBottom: 14, color: 'var(--lime)' }}>
            {mine
              ? mine.place === 1
                ? '🏆 You broke every rule and won!'
                : `You finished in place #${mine.place}.`
              : 'Final rankings'}
          </p>

          <div className={`results-crown ${ranked.length ? 'show' : ''}`}>
            <span className="results-crown-star" aria-hidden="true">★</span>
          </div>

          <div className="results-list">
            {ranked.map((w) => {
              const p = game.players.find((x) => x.id === w.playerId);
              return (
                <div
                  key={w.playerId}
                  className={`result-row ${w.place === 1 ? 'first' : ''} ${
                    w.playerId === game.youId ? 'you' : ''
                  }`}
                >
                  <span className="result-place">
                    {MEDALS[w.place - 1] ?? `#${w.place}`}
                    <span className="result-rank">#{w.place}</span>
                  </span>
                  <span
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      overflow: 'hidden',
                      border: '3px solid var(--ink)',
                      display: 'block',
                      flex: '0 0 auto',
                    }}
                  >
                    {p && <AvatarView avatar={p.avatar} size={38} />}
                  </span>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>
                    {p?.name ?? 'Player'}
                    {w.playerId === game.youId ? ' (you)' : ''}
                  </span>
                  <div className="spacer" />
                  {w.place === 1 && <span className="result-crown">👑</span>}
                </div>
              );
            })}
          </div>

          <div className="row" style={{ gap: 9 }}>
            <Btn
              variant="lime"
              style={{ flex: 1 }}
              onClick={async () => {
                const err = await requestRematch();
                if (err) pushToast({ title: 'REMATCH', text: err, style: 'bad' });
              }}
              disabled={room?.hostId !== playerId}
              title={room?.hostId === playerId ? 'Back to the lobby with the same players' : 'Only the host can start a rematch'}
            >
              {room?.hostId === playerId ? 'Rematch' : 'Waiting for host'}
            </Btn>
            <Btn variant="ghost" onClick={leaveRoom}>
              Main menu
            </Btn>
          </div>
        </Panel>
      </div>
    </div>
  );
}
