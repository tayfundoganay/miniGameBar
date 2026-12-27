import { useEffect, useRef, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { RACE_COUNTDOWN_MS, type Round, type RoomState } from '../core/roomState';
import { NIGHTMARE, levelFor, raceDuration, type RaceGame } from '../core/types';
import { KeeperContext, decodeKept, encodeKept, type Keeper } from '../games/kept';
import { getRecords } from '../net/records';
import { colorOf } from './colors';
import { loadPlay, savePlay } from './session';

/**
 * How often live scores go out. Each update is a realtime message for every
 * player in the room, so big rooms update less often (8 players: every 2 s).
 */
export function scoreEveryMs(players: number): number {
  return Math.max(1000, players * 250);
}

/** A returning player gets this long to find their feet before the game moves again. */
const RESUME_MS = 2500;
/** Our own progress is saved to the device this often. */
const SAVE_MS = 1000;
/** The host still shows an older score after this long: a message got lost, send it again. */
const RESEND_MS = 3000;

/** How this device enters the round: from the start, or where it left off (reload, closed tab). */
function openPlay(room: RoomController, code: string, round: Round) {
  const now = Date.now();
  const key = `${code}.${round.id}.${round.seed}`;
  const saved = loadPlay(room.selfId, key);
  // Nothing saved here (e.g. storage blocked): the round's clock still runs on.
  const late = Math.max(0, room.hostNow() - round.startedAt);
  const start = saved?.start ?? (late > 2000 ? now - late : now);
  const resumed = !!saved || late > RACE_COUNTDOWN_MS;
  let data: Record<string, unknown> = {};
  try {
    if (saved) data = decodeKept(saved.data) as Record<string, unknown>;
  } catch {
    /* unreadable: the view starts over */
  }
  const reads = new Map<string, () => unknown>();
  const keeper: Keeper = {
    get: (name) => data[name],
    bind: (name, read) => void reads.set(name, read),
    elapsed: resumed ? Math.max(0, now + RESUME_MS - start - RACE_COUNTDOWN_MS) : 0,
  };
  const save = (score: number, ended: boolean) =>
    savePlay(room.selfId, { at: Date.now(), key, start, score, ended, data: encodeKept(Object.fromEntries([...reads].map(([k, read]) => [k, read()]))) });
  return { start, saved, keeper, save, readyAt: resumed ? now + RESUME_MS : 0 };
}

interface Props {
  room: RoomController;
  state: RoomState;
  round: Round;
  game: RaceGame;
}

export function RaceRunner({ room, state, round, game }: Props) {
  const me = room.selfId;
  const playing = round.participants.includes(me);
  const [play] = useState(() => openPlay(room, state.code, round));
  const { start } = play;
  const [now, setNow] = useState(Date.now());
  const ended = useRef(play.saved?.ended ?? false);
  const lastSent = useRef({ at: 0, score: 0 });
  // Alone in the round: the run is scored against our own record on this device.
  const [best] = useState(() => (round.participants.length === 1 && playing ? getRecords().personal(game.id, levelFor(game, round.level)) : undefined));
  // Without saved progress the view starts at 0 again: what was already earned stays.
  const floor = useRef(play.saved ? 0 : (round.race?.[me]?.score ?? 0));
  const scoreRef = useRef(play.saved?.score ?? floor.current);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const level = levelFor(game, round.level);
  const durationSec = raceDuration(game, level);
  const goAt = start + RACE_COUNTDOWN_MS;
  const endAt = goAt + durationSec * 1000;
  const alreadyDone = round.race?.[me]?.done ?? false;
  const running = playing && !alreadyDone && !ended.current && now >= goAt && now >= play.readyAt && now < endAt;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => {
      clearInterval(t);
      clearTimeout(pending.current);
    };
  }, []);

  const flush = (done: boolean) => {
    clearTimeout(pending.current);
    pending.current = undefined;
    lastSent.current = { at: Date.now(), score: scoreRef.current };
    room.sendAction({ t: 'score', roundId: round.id, score: scoreRef.current, done, ...(best !== undefined ? { best } : {}) });
  };

  const reportScore = (score: number) => {
    if (ended.current) return;
    scoreRef.current = Math.max(floor.current, score);
    const wait = scoreEveryMs(round.participants.length) - (Date.now() - lastSent.current.at);
    if (wait <= 0) flush(false);
    else if (!pending.current) {
      pending.current = setTimeout(() => {
        pending.current = undefined;
        if (!ended.current) flush(false);
      }, wait);
    }
  };

  const finish = () => {
    if (ended.current || !playing) return;
    ended.current = true;
    flush(true);
  };

  useEffect(() => {
    if (playing && !alreadyDone && now >= endAt) finish();
    // The connection was down when we sent it: the host still has the old score.
    const known = round.race?.[me];
    const behind = !!known && !known.done && (ended.current || known.score !== scoreRef.current);
    if (playing && behind && !pending.current && now - lastSent.current.at > RESEND_MS) flush(ended.current);
  }, [now]);

  // Keep our progress on the device, so a reload or a closed tab goes on from here.
  useEffect(() => {
    if (!playing) return;
    const save = () => play.save(scoreRef.current, ended.current);
    save();
    const t = setInterval(save, SAVE_MS);
    window.addEventListener('pagehide', save);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  const countdown = Math.ceil((goAt - now) / 1000);
  const left = Math.max(0, Math.ceil((endAt - now) / 1000));
  const race = round.race ?? {};
  const standings = round.participants
    .map((id) => ({ id, p: state.players.find((x) => x.id === id), entry: race[id] }))
    .sort((a, b) => (b.entry?.score ?? 0) - (a.entry?.score ?? 0));

  const finished = playing && (alreadyDone || ended.current || now >= endAt);
  // Counted from what we know ourselves: the host's copy of our score may still be on its way.
  const waitingFor = standings.filter((x) => x.id !== me && !x.entry?.done && x.p?.connected).map((x) => x.p!.name);

  const rank = 1 + standings.filter((x) => (x.entry?.score ?? 0) > (race[me]?.score ?? 0)).length;

  return (
    <div class={`race ${playing ? '' : 'watching'}`}>
      <div class="race-main">
        <div class="race-bar">
          <span class={`timer ${left <= 5 && now >= goAt ? 'warn' : ''}`}>⏱ {now < goAt ? durationSec : left} sn</span>
          <div class="progress">
            <div style={{ width: `${Math.min(100, Math.max(0, ((now - goAt) / (endAt - goAt)) * 100))}%` }} />
          </div>
          {playing && round.participants.length > 1 && (
            <span class="race-rank" title="Şu anki sıran">
              🏅 {rank}/{round.participants.length}
            </span>
          )}
        </div>
        <div class={`race-stage ${finished ? 'finished' : ''}`}>
          {playing ? (
            <KeeperContext.Provider value={play.keeper}>
              <game.View seed={round.seed} level={level} running={running} reportScore={reportScore} finish={finish} />
            </KeeperContext.Provider>
          ) : (
            <p class="spectate">{state.tournament?.survival ? '🪓 Bu Son Kalan’da oynamıyorsun. Canlı sıralamadan kimin eleneceğini izle.' : 'Bu turu izliyorsun. Bir sonraki turda sıra sende.'}</p>
          )}
          {playing && now < goAt && (
            <div class="countdown">
              <span>{countdown}</span>
              <p class="countdown-goal">🎯 {game.howTo.goal}</p>
              {level === NIGHTMARE && <p class="countdown-goal kabus-rule">💀 {game.levels![NIGHTMARE]}</p>}
            </div>
          )}
          {playing && !alreadyDone && !ended.current && now >= goAt && now < play.readyAt && now < endAt && (
            <div class="countdown">
              <span>{Math.ceil((play.readyAt - now) / 1000)}</span>
              <p class="countdown-goal">↩ Kaldığın yerden devam ediyorsun</p>
            </div>
          )}
          {finished && (
            <div class="card race-wait" role="status">
              <h3>{now >= endAt ? 'Süre doldu!' : 'Bitirdin!'}</h3>
              <p>
                Skorun <b>{scoreRef.current}</b> {game.scoreUnit}
              </p>
              {standings.length > 1 && (
                <ol class="ranking">
                  {standings.map(({ id, p, entry }) => (
                    <li key={id} class={id === me ? 'me' : ''}>
                      <span class="dot" style={{ background: colorOf(p?.color) }} />
                      <span class="pname">{p?.name ?? '?'}</span>
                      <span class="muted">{id === me || entry?.done ? '✔' : p?.connected ? 'oynuyor…' : 'koptu'}</span>
                      <b>{id === me ? scoreRef.current : (entry?.score ?? 0)}</b>
                    </li>
                  ))}
                </ol>
              )}
              {waitingFor.length > 0 && now < endAt && (
                <p class="hint">
                  {waitingFor.length > 2 ? `${waitingFor.length} kişi` : waitingFor.join(' ve ')} hâlâ oynuyor, en çok {left} sn.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      <aside class="card live">
        <h3>Canlı sıralama</h3>
        <ol>
          {standings.map(({ id, p, entry }) => (
            <li key={id}>
              <span class="dot" style={{ background: colorOf(p?.color) }} />
              <span class="pname">
                {p?.name ?? '?'}
                {entry?.done && ' ✔'}
              </span>
              <b>{entry?.score ?? 0}</b>
            </li>
          ))}
        </ol>
        <small class="hint">{game.scoreUnit}</small>
        {best !== undefined && <p class="hint">🎯 Kendi rekorun: <b>{best}</b>. Geçersen tam puan!</p>}
      </aside>
    </div>
  );
}
