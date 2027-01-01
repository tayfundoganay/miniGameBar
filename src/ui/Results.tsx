import { botsNeeded, isPractice } from '../core/bots';
import { useEffect, useRef } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { canStart, levelOf, type RaceEntry, type Round, type RoomState } from '../core/roomState';
import { levelLabel, type GameDefinition } from '../core/types';
import { LevelPicker } from './LevelPicker';
import { colorOf } from './colors';
import { SurvivalBreak, survivalHeadline } from './Survival';
import { FINALE_FACTOR } from '../core/tournament';
import { TournamentBreak } from './Tournament';
import { describeWeight, explainPoints, formatWeight } from '../core/scoring';
import { ResultRecords } from './Records';
import { roundText } from '../core/shareText';
import { ShareButton } from './Share';
import { useRoundProgress } from './Account';
import { TEAMS, teamOf } from '../core/teams';
import { AgainWish } from './Wishes';

const MEDALS = ['🥇', '🥈', '🥉'];

/** Why a run played alone earned what it did. */
function soloNote(entry?: RaceEntry): string {
  if (!entry?.score) return 'Tek başına oynarken skor yapmadan puan alınmaz.';
  if (!entry.best) return 'İlk denemen: bundan sonra kendi rekorunla yarışırsın.';
  if (entry.score >= entry.best) return `Kendi rekorunu (${entry.best}) ${entry.score > entry.best ? 'geçtin' : 'yakaladın'}: tam puan!`;
  return `Tek başına oynarken puan kendi rekoruna göre: ${entry.best} yapmıştın.`;
}

export function Results({
  room,
  state,
  round,
  game,
  isHost,
}: {
  room: RoomController;
  state: RoomState;
  round: Round;
  game: GameDefinition;
  isHost: boolean;
}) {
  const result = round.result!;
  useRoundProgress(state.code, round, game, room.selfId);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), [round.id]);
  const nameOf = (id: string) => state.players.find((p) => p.id === id);
  const iWon = result.ranking[0]?.includes(room.selfId) && result.ranking.length > 1;
  const t = state.tournament;
  const inTournament = !!t && round.tournamentGame !== undefined;
  const skipped = inTournament && !t!.history.some((h) => h.roundId === round.id);
  const gained = inTournament && !skipped ? round.points : undefined;
  const nextLevel = levelOf(state, game);
  const headline = inTournament && !skipped && t!.survival ? survivalHeadline(t!, room.selfId) : undefined;
  const explained = Object.entries(round.points ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([id, pts]) => [id, explainPoints(result, id, round.weight ?? 1, pts, round.teams)] as const)
    .filter(([, text]) => text);
  const practice = isPractice(round.participants);
  // Somebody left since the round began: computer players can take the empty seats.
  const fill = canStart(state, game).ok ? 0 : botsNeeded(state, game);
  let place = 0;
  return (
    <div class="card results" ref={ref}>
      <h2>{skipped ? 'Oyun geçildi' : headline ? headline : iWon ? (round.teams ? 'Takımın kazandı! 🎉' : 'Tebrikler, kazandın! 🎉') : round.participants.length === 1 && game.kind === 'race' ? `Skorun: ${round.race?.[round.participants[0]]?.score ?? 0} ${game.scoreUnit}` : result.ranking.length === 1 ? 'Berabere!' : 'Tur bitti'}</h2>
      {result.summary && !skipped && <p class="summary">{result.summary}</p>}
      {!skipped && round.weight !== undefined && (
        <p class="hint weight-note" title={describeWeight(game, round.level)}>
          Puan çarpanı <b>{formatWeight(round.weight)}</b> · {describeWeight(game, round.level)}
          {round.finale && ` · 🏁 Büyük final ${formatWeight(FINALE_FACTOR)}`}
          <br />
          <small>
            {round.race && round.participants.length === 1
              ? soloNote(round.race[round.participants[0]])
              : result.coop !== undefined
              ? `Birlikte oynanan oyun: puan takımın başarısına göre (%${Math.round(result.coop * 100)}), en iyi oyuncu +1.`
              : game.kind === 'race' || result.scores
              ? 'Puan skoruna göre: kazananın skoruna ne kadar yaklaştıysan o kadar puan.'
              : 'Bu oyunda skor yok, puan sıralamaya göre.'}
          </small>
        </p>
      )}
      {practice && <p class="hint">🤖 Bilgisayara karşı oynadın: alıştırma sayılır, rekor ve başarımlara işlenmez.</p>}
      {skipped && <p class="summary">{result.summary}</p>}
      {!skipped && <ol class="ranking">
        {result.ranking.map((group) => {
          const p0 = place;
          place += group.length;
          return group.map((id) => {
            const p = nameOf(id);
            return (
              <li key={id} class={id === room.selfId ? 'me' : ''}>
                <span class="medal">{MEDALS[p0] ?? `${p0 + 1}.`}</span>
                <span class="dot" style={{ background: colorOf(p?.color) }} />
                <span class="pname">{p?.name ?? '?'}</span>
                {round.teams && teamOf(round.teams, id) >= 0 && (
                  <span class="team-tag" title={`${TEAMS[teamOf(round.teams, id)].name} takım`}>
                    {TEAMS[teamOf(round.teams, id)].icon}
                  </span>
                )}
                {game.kind === 'race' ? (
                  <span class="muted">
                    {round.race?.[id]?.score ?? 0} {game.scoreUnit}
                  </span>
                ) : (
                  result.scores?.[id] !== undefined && <span class="muted">{result.scores[id]} skor</span>
                )}
                <b class="gain">+{inTournament ? (gained?.[id] ?? 0) : (round.points?.[id] ?? 0)}</b>
              </li>
            );
          });
        })}
      </ol>}
      {!skipped && explained.length > 0 && (
        <details class="scoring-guide">
          <summary>Puanlar nasıl çıktı?</summary>
          <ul>
            {explained.map(([id, text]) => (
              <li key={id}>
                <b>{nameOf(id)?.name ?? '?'}</b>: {text}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!skipped && <ResultRecords room={room} state={state} round={round} game={game} />}
      {inTournament && t!.survival ? (
        <SurvivalBreak room={room} state={state} t={t!} isHost={isHost} />
      ) : inTournament ? (
        <TournamentBreak room={room} state={state} t={t!} isHost={isHost} gained={gained} />
      ) : (
        <>
          {/* Pick the level of the next round right here, without going back to the lobby. */}
          <LevelPicker room={room} game={game} level={nextLevel} isHost={isHost} label="Sonraki tur seviyesi" />
          <AgainWish room={room} state={state} game={game} isHost={isHost} />
          {isHost ? (
            <div class="actions">
              <button class="btn primary" type="button" onClick={() => room.start(fill > 0)}>
                {fill ? '🤖 Bilgisayarla tekrar oyna' : 'Tekrar oyna'}{game.levels ? ` · ${levelLabel(nextLevel)}` : ''}
              </button>
              <button class="btn" type="button" onClick={() => room.backToLobby()}>
                Başka oyun seç
              </button>
            </div>
          ) : (
            <p class="hint">Oda sahibi bir sonraki oyunu seçiyor…</p>
          )}
          <ShareButton text={roundText(state, round, game)} />
        </>
      )}
    </div>
  );
}
