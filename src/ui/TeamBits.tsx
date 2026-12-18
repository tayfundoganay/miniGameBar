import { TEAMS, teamOf } from '../core/teams';
import type { Player, PlayerId } from '../core/types';
import { colorOf } from './colors';

/** "🔴 Kırmızı 3 – 2 Mavi 🔵" with the viewer's team highlighted. */
export function TeamScore({ teams, score, me, label }: { teams: PlayerId[][]; score: number[]; me: PlayerId; label?: string }) {
  const mine = teamOf(teams, me);
  return (
    <div class="tm-score" aria-label="Takım skoru">
      {[0, 1].map((t) => (
        <span key={t} class={`tm-side ${mine === t ? 'mine' : ''}`} style={{ '--tc': TEAMS[t].color } as any}>
          {TEAMS[t].icon} {TEAMS[t].name} <b>{score[t]}</b>
        </span>
      ))}
      {label && <small class="muted">{label}</small>}
    </div>
  );
}

/** Who is on which team, small. */
export function TeamRoster({ teams, players, me, gone = [] }: { teams: PlayerId[][]; players: Player[]; me: PlayerId; gone?: PlayerId[] }) {
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  return (
    <div class="tm-roster">
      {teams.map((t, i) => (
        <span key={i}>
          {TEAMS[i].icon}
          {t.map((id) => (
            <span key={id} class={gone.includes(id) ? 'gone' : ''}>
              <span class="dot" style={{ background: colorOf(players.find((p) => p.id === id)?.color) }} />
              {name(id)}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}
