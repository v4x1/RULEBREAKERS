import { useEffect } from 'react';
import { audio } from '../lib/audio';
import { useStore } from '../lib/store';
import { Ambient, Btn, Confetti, Logo, Panel } from '../components/ui';
import { AvatarView } from '../components/Avatar';

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100) - (n % 10) === 10 ? 0 : n % 10]}`;

export function ResultScreen() {
  const { game, leaveRoom, requestRematch, playerId, room, pushToast } = useStore();
  // The result of the match, once: first place is a win, last place of three
  // or more is a loss, anything in between is a respectable finish.
  const myPlace = game?.winners.find((w) => w.playerId === game.youId)?.place;
  const seats = game?.players.length ?? 0;
  useEffect(() => {
    if (!myPlace) return;
    // the blocks rise one after another; the verdict sound lands with the winner's block
    const ticks = [350, 800].map((ms) => window.setTimeout(() => audio.play('tick'), ms));
    const t = window.setTimeout(
      () => audio.play(myPlace === 1 ? 'win' : seats > 2 && myPlace === seats ? 'lose' : 'place'),
      1350,
    );
    return () => [t, ...ticks].forEach((id) => window.clearTimeout(id));
  }, [myPlace, seats]);
  if (!game) return null;
  const ranked = [...game.winners].sort((a, b) => a.place - b.place);
  const mine = ranked.find((r) => r.playerId === game.youId);
  const isHost = room?.hostId === playerId;

  return (
    <div className="screen result-screen">
      <Ambient burst />
      <Confetti count={46} rain />
      <div className="screen-inner" style={{ maxWidth: 620 }}>
        <Logo small />
        <Panel>
          <div className="panel-top">
            <h2 className="panel-title">Match over</h2>
            <span className="pill">{ranked.length} players</span>
          </div>

          <p className="result-verdict">
            {mine ? (mine.place === 1 ? 'You win!' : `You came ${ordinal(mine.place)}`) : 'Final places'}
          </p>

          {/* The top three stand on blocks, first in the middle. */}
          <ol className="podium">
            {ranked.map((w) => {
              const p = game.players.find((x) => x.id === w.playerId);
              return (
                <li
                  key={w.playerId}
                  className={`podium-spot place-${Math.min(w.place, 4)} ${w.playerId === game.youId ? 'you' : ''}`}
                >
                  <span className="podium-face">
                    {w.place === 1 && <Crown />}
                    {p && <AvatarView avatar={p.avatar} size={72} name={p.name} />}
                  </span>
                  <span className="podium-name">
                    {p?.name ?? 'Player'}
                    {w.playerId === game.youId ? ' (you)' : ''}
                  </span>
                  <span className="podium-block">#{w.place}</span>
                </li>
              );
            })}
          </ol>

          <div className="row" style={{ gap: 12 }}>
            <Btn
              variant="lime"
              style={{ flex: 1 }}
              onClick={async () => {
                const err = await requestRematch();
                if (err) pushToast({ title: 'REMATCH', text: err, style: 'bad' });
              }}
              disabled={!isHost}
              title={isHost ? 'Back to the lobby with the same players' : 'Only the host can start a rematch'}
            >
              {isHost ? 'Rematch' : 'Waiting for host'}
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

function Crown() {
  return (
    <svg className="podium-crown" viewBox="0 0 100 70" aria-hidden="true">
      <path
        d="M10 62 4 16l26 20L50 6l20 30 26-20-6 46Z"
        fill="#ffcb2f"
        stroke="#1d1135"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="46" r="7" fill="#ff4767" stroke="#1d1135" strokeWidth="4" />
    </svg>
  );
}
