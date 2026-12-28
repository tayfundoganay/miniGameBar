import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import type { Round, RoomState } from '../core/roomState';
import { BOARD_SIZE, placeOf, recordKind, submissionFor, unitOf } from '../core/records';
import { LEVEL_NAMES, levelFor, levelLabel, type GameDefinition } from '../core/types';
import { getRecords, type Board, type SubmitOutcome } from '../net/records';
import { noteRecord } from './Account';

const MEDALS = ['🥇', '🥈', '🥉'];

function useBoard(game: GameDefinition, level: number): Board | null {
  const [board, setBoard] = useState<Board | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => getRecords().subscribe(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    let alive = true;
    setBoard(null);
    getRecords()
      .board(game, level)
      .then((b) => alive && setBoard(b));
    return () => {
      alive = false;
    };
  }, [game.id, level, tick]);
  return board;
}

/**
 * All-time top 10 of a game (the rest opens with "Tümünü göster"), one table per level (Çaylak / Usta / Efsane, and Kâbus where it exists),
 * plus this device's personal best. `highlight` marks a player's line.
 */
export function RecordsBoard({
  game,
  level,
  highlight,
  compact = false,
}: {
  game: GameDefinition;
  level: number;
  highlight?: string;
  compact?: boolean;
}) {
  const [shown, setShown] = useState(() => levelFor(game, level));
  useEffect(() => setShown(levelFor(game, level)), [game.id, level]);
  const board = useBoard(game, shown);
  const unit = unitOf(game);
  const mine = getRecords().personal(game.id, shown);
  const wins = recordKind(game) === 'win';
  const rows = compact ? 5 : BOARD_SIZE;
  const [all, setAll] = useState(false);
  useEffect(() => setAll(false), [game.id, shown]);
  const total = board?.entries.length ?? 0;

  return (
    <div class={`records ${compact ? 'compact' : ''}`}>
      <div class="records-head">
        <b>🏆 Tüm zamanların en iyi {rows}'{rows === 10 ? 'u' : 'i'}</b>
        <small class="muted">{wins ? 'en çok galibiyet' : `en yüksek ${unit}`}</small>
      </div>
      {game.levels && (
        <div class="seg records-levels" role="tablist" aria-label="Seviye tablosu">
          {game.levels.map((_, i) => (
            <button
              type="button"
              role="tab"
              key={i}
              aria-selected={shown === i}
              class={shown === i ? 'on' : ''}
              onClick={(e) => {
                e.stopPropagation();
                setShown(i);
              }}
            >
              {levelLabel(i)}
            </button>
          ))}
        </div>
      )}
      {!board ? (
        <p class="hint">Yükleniyor…</p>
      ) : board.entries.length === 0 ? (
        <p class="hint">
          {game.levels ? `${LEVEL_NAMES[shown]} seviyesinde` : 'Bu oyunda'} henüz rekor yok. İlk sen ol!
        </p>
      ) : (
        <ol class="records-list">
          {board.entries.slice(0, all ? total : rows).map((e, i) => (
            <li key={`${i}:${e.player}`} class={highlight && placeOf([e], highlight) ? 'me' : ''}>
              <span class="medal">{MEDALS[i] ?? `${i + 1}.`}</span>
              <span class="pname">{e.player}</span>
              <b>{e.value}</b>
              <small class="muted">{unit}</small>
            </li>
          ))}
        </ol>
      )}
      {total > rows && (
        <button
          type="button"
          class="btn small records-more"
          aria-expanded={all}
          onClick={(e) => {
            e.stopPropagation();
            setAll(!all);
          }}
        >
          {all ? 'Daha az göster' : `Tümünü göster (${total})`}
        </button>
      )}
      <p class="records-mine">
        {wins ? 'Bu cihazdaki galibiyetlerin' : 'Kişisel rekorun'}:{' '}
        <b>{mine !== undefined ? `${mine} ${unit}` : 'henüz yok'}</b>
      </p>
      {board?.source === 'device' && (
        <p class="hint records-note">
          {getRecords().hasServer
            ? 'Çevrim içi tabloya şu an ulaşılamıyor; bu cihazda oynanan oyunlar gösteriliyor.'
            : 'Yerel modda yalnızca bu cihazda oynanan oyunlar gösteriliyor.'}
        </p>
      )}
    </div>
  );
}

/** "🏆" button on a game card that opens the all-time tables. */
export function RecordsButton({ game, level }: { game: GameDefinition; level: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  return (
    <>
      <button
        type="button"
        class="btn small records-btn"
        title={`${game.name}: tüm zamanların rekorları`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        🏆
      </button>
      {open &&
        createPortal(
          <div class="howto-backdrop" onClick={() => setOpen(false)}>
            <div
              class="card howto-modal"
              role="dialog"
              aria-modal="true"
              aria-label={`${game.name}: rekorlar`}
              onClick={(e) => e.stopPropagation()}
            >
              <h3>
                {game.icon} {game.name} <small class="muted">Rekorlar</small>
              </h3>
              <RecordsBoard game={game} level={level} />
              <button class="btn primary" type="button" onClick={() => setOpen(false)} autoFocus>
                Kapat
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * End-of-round records: saves this player's score (or win) once, then shows
 * whether it is a new personal best and the all-time table of the level.
 */
export function ResultRecords({
  room,
  state,
  round,
  game,
}: {
  room: RoomController;
  state: RoomState;
  round: Round;
  game: GameDefinition;
}) {
  const myName = state.players.find((p) => p.id === room.selfId)?.name;
  const level = levelFor(game, round.level);
  const [outcome, setOutcome] = useState<SubmitOutcome | null>(null);
  const [place, setPlace] = useState(0);

  useEffect(() => {
    const sub = submissionFor(game, round, room.selfId, myName);
    if (!sub) return;
    let alive = true;
    const store = getRecords();
    const roundKey = `${state.code}:${round.id}:${round.seed}`;
    store
      .submit(game, sub, roundKey)
      .then(async (o) => {
        if (!o) return;
        if (alive) setOutcome(o);
        const board = await store.board(game, level);
        const at = placeOf(board.entries.slice(0, BOARD_SIZE), sub.player);
        noteRecord(roundKey, sub.kind === 'score' && o.improved, board.source === 'online' ? at : 0);
        if (alive) setPlace(at);
      })
      .catch(() => {
        /* records are a bonus: a failure never blocks the results screen */
      });
    return () => {
      alive = false;
    };
  }, [round.id, round.seed]);

  const wins = recordKind(game) === 'win';
  const unit = unitOf(game);
  return (
    <details class="result-records" open={!state.tournament}>
      <summary>
        🏆 Rekorlar{game.levels ? ` · ${LEVEL_NAMES[level]}` : ''}
        {outcome && !wins && outcome.improved && <span class="record-flash"> Yeni kişisel rekor: {outcome.personal} {unit}!</span>}
        {outcome && wins && <span class="record-flash"> Toplam {outcome.personal} galibiyet</span>}
        {place > 0 && <span class="record-flash"> · Tüm zamanlarda {place}. sıradasın!</span>}
      </summary>
      <RecordsBoard game={game} level={level} highlight={myName} compact={!!state.tournament} />
    </details>
  );
}
