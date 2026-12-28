import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { teamOf } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamScore } from '../../ui/TeamBits';
import { press } from '../arena/kit';
import { burst, capture, drawSparks, emojiFont, useCanvas, worldPoint, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { drawBlocks, drawCannon, drawCrate, drawHealth, drawHole, drawMarks, drawPortals, drawSea, drawSky, drawVolcano, sy } from './draw';
import {
  AMMO,
  SPECIALS,
  STEP_MS,
  alive,
  crateIcon,
  crateName,
  flightMs,
  inGame,
  seatsPerSide,
  teamHpPct,
  world,
  type DeluxeAction,
  type DeluxeState,
  type Shot,
} from './logic';
import { cannonAt, makeMap } from './maps';
import { MODES, type ModeId } from './modes';
import { H, PATH_EVERY, W, clamp, fly, type AmmoId, type Flight } from './physics';
import './style.css';

/** Pulling back this far gives full power. */
const PULL = 60;
/** Steps of the aiming line, per level. */
const PREVIEW = [44, 28, 18];
/** Two path points further apart than this are the two ends of a portal. */
const JUMP = 25;

/** A shot being shown: the field stays as it was `before` until the last shell lands. */
interface Show {
  shot: Shot;
  before: DeluxeState;
  start: number;
  /** Flights whose explosion was already shown. */
  landed: Set<number>;
  done: boolean;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

/** Index in a flight's path after `ms`. */
const pointAt = (f: Flight, ms: number) => Math.min(f.path.length - 1, ms / STEP_MS / PATH_EVERY);

function blockPicture(mode: ModeId, cols: string[], px: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = px;
  cv.height = Math.round((px * H) / W);
  const g = cv.getContext('2d')!;
  g.setTransform(px / W, 0, 0, px / W, 0, 0);
  drawSky(g, mode);
  drawBlocks(g, mode, cols);
  return cv;
}

/** Small picture of a map on the voting card. */
function MapPicture({ mode, seed, seats }: { mode: ModeId; seed: number; seats: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const map = useMemo(() => makeMap(mode, seed, seats), [mode, seed, seats]);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext('2d');
    if (!cv || !g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(blockPicture(mode, map.cols, cv.width), 0, 0);
    g.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0);
    if (mode === 'adalar') drawSea(g, 0);
    if (mode === 'yanardag') drawVolcano(g, map.cols, 0, true);
    if (map.hole) drawHole(g, map.hole, 0);
    if (mode === 'portal')
      drawPortals(
        g,
        [
          [66, 76],
          [134, 76],
        ],
        0,
      );
    for (const x of map.xs) for (const t of [0, 1]) drawCannon(g, cannonAt(map.cols, t ? W - x : x, t, 1), 45, { me: false, turn: false, t: 0 });
  }, [map]);
  return <canvas ref={ref} width={480} height={240} aria-hidden="true" />;
}

export function TopDeluxeView(props: VersusViewProps<DeluxeState, DeluxeAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  return props.state.phase === 'vote' ? <Vote {...props} /> : props.state.chosen < 0 ? <p class="status">Savaş başlamadan bitti.</p> : <Battle {...props} />;
}

function Vote({ state, me, players, send, live, now }: VersusViewProps<DeluxeState, DeluxeAction>) {
  const left = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const voter = live && inGame(state).includes(me);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  return (
    <div class="tdx">
      <p class={`status ${voter && state.votes[me] === undefined ? 'mine' : ''}`}>
        {voter ? 'Hangi haritada savaşalım?' : 'Oyuncular harita seçiyor'} {left !== null && <b>⏱ {left}</b>}
      </p>
      <div class="tdx-maps">
        {state.options.map((o, i) => {
          const m = MODES[o.mode];
          const who = inGame(state).filter((p) => state.votes[p] === i);
          return (
            <button key={i} type="button" class={`tdx-map ${state.votes[me] === i ? 'on' : ''}`} aria-pressed={state.votes[me] === i} disabled={!voter} onClick={() => send({ t: 'vote', i })}>
              <MapPicture mode={o.mode} seed={o.seed} seats={seatsPerSide(state.teams)} />
              <span class="tdx-map-text">
                <b>
                  {m.icon} {m.name}
                </b>
                <span>{m.rule}</span>
                <small>{who.length ? `✔ ${who.map(name).join(', ')}` : 'Henüz oy yok'}</small>
              </span>
            </button>
          );
        })}
      </div>
      <p class="hint">Haritalar her oyunda rastgele üretilir. En çok oyu alan oynanır, eşitlikte kura çekilir.</p>
    </div>
  );
}

function Battle({ state, me, players, send, live, now }: VersusViewProps<DeluxeState, DeluxeAction>) {
  const [angle, setAngle] = useState(45);
  const [power, setPower] = useState(65);
  const [wanted, setWanted] = useState<AmmoId>('normal');
  const [, redraw] = useState(0);
  const drag = useRef<{ from: [number, number]; angle: number; power: number } | null>(null);
  const sparks = useRef<Spark[]>([]);
  const booms = useRef<{ x: number; y: number; r: number; life: number }[]>([]);
  const popups = useRef<Popup[]>([]);
  const picture = useRef<{ mode: ModeId; cols: string[]; px: number; cv: HTMLCanvasElement } | null>(null);
  const shake = useRef(0);
  const mounted = useRef(performance.now());
  /** My previous shot, drawn faintly to correct the next one. */
  const mine = useRef<Shot | null>(state.last?.by === me ? state.last : null);

  // Notice a new shot while rendering: the last state we saw is the field before it.
  const seen = useRef(state);
  const show = useRef<Show | null>(null);
  if (state.last && state.last.id !== (seen.current.last?.id ?? 0)) {
    show.current = { shot: state.last, before: seen.current, start: performance.now(), landed: new Set(), done: false };
    if (state.last.by === me) mine.current = state.last;
  }
  seen.current = state;

  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const playing = !!show.current && !show.current.done;
  const shown = playing ? show.current!.before : state;
  const mode = MODES[state.mode];
  const myTurn = live && state.phase === 'aim' && state.turn === me && alive(state, me) && !playing;
  const ammo: AmmoId = wanted !== 'normal' && (state.bag[me]?.[wanted] ?? 0) > 0 ? wanted : 'normal';
  const dir = teamOf(state.teams, me) === 1 ? -1 : 1;
  if (!myTurn) drag.current = null;

  const fire = () => {
    if (!myTurn) return;
    send({ t: 'fire', angle, power, ammo });
    setWanted('normal');
  };

  const canvas = useCanvas(W, H, (ctx, t, dt) => {
    const s = show.current;
    // A frame's time can lie just before the shot was noticed.
    const elapsed = s ? Math.max(0, t - s.start) : 0;
    // Landings: explosion, debris and shaking.
    if (s && !s.done) {
      s.shot.flights.forEach((f, i) => {
        if (s.landed.has(i) || elapsed < f.steps * STEP_MS) return;
        s.landed.add(i);
        const [x, y] = f.path[f.path.length - 1];
        if (f.end === 'boom') {
          const size = s.shot.ammo === 'lava' ? 11 : AMMO[s.shot.ammo].blast;
          booms.current.push({ x, y, r: size, life: 1 });
          burst(sparks.current, x, sy(y), '#ffb347', 16, 45 + size);
          burst(sparks.current, x, sy(y), s.shot.ammo === 'lava' ? '#ff5a28' : '#fff2c0', 10, 60);
          shake.current = Math.max(shake.current, size / 12);
        } else if (f.end === 'splash') burst(sparks.current, x, sy(y), '#dff3ff', 16, 45);
        else if (f.end === 'hole') burst(sparks.current, x, sy(y), '#c06bff', 16, 30);
        else if (s.shot.by) popups.current.push({ x: clamp(x, 26, W - 26), y: 50, text: 'Sahadan çıktı', color: '#fff', life: 1.6 });
      });
      if (elapsed >= flightMs(s.shot)) {
        s.done = true;
        for (const [p, n] of Object.entries(s.shot.damage)) {
          const c = s.before.cannons[p];
          const lost = s.shot.lost.includes(p);
          const text = lost ? (state.mode === 'adalar' ? '🌊 Battı!' : '🕳️ Düştü!') : state.cannons[p].hp <= 0 ? '💥 Elendi!' : `-${n}`;
          popups.current.push({ x: c.x, y: c.y + 20, text, color: '#ff8b98', life: 2 });
          if (state.cannons[p].hp <= 0) burst(sparks.current, c.x, sy(c.y + 2), '#ff5d73', 24, 70);
        }
        const by = s.shot.by && s.before.cannons[s.shot.by];
        if (by) s.shot.got.forEach((k, i) => popups.current.push({ x: clamp(by.x, 24, W - 24), y: by.y + 27 + i * 7, text: `${crateIcon(k)} ${crateName(k)}`, color: '#ffe27a', life: 2.2 }));
        redraw((n) => n + 1);
      }
    }
    const field = s && !s.done ? s.before : state;

    const px = ctx.canvas.width;
    const pic = picture.current;
    if (!pic || pic.cols !== field.cols || pic.px !== px || pic.mode !== field.mode) picture.current = { mode: field.mode, cols: field.cols, px, cv: blockPicture(field.mode, field.cols, px) };
    ctx.save();
    shake.current = Math.max(0, shake.current - dt * 3);
    if (shake.current > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) ctx.translate(Math.sin(t / 17) * shake.current, Math.cos(t / 13) * shake.current);
    ctx.drawImage(picture.current!.cv, 0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (field.mode === 'yanardag') drawVolcano(ctx, field.cols, t, field.marks.length > 0 || s?.shot.by === null);
    if (field.hole) drawHole(ctx, field.hole, t);
    if (field.portals) drawPortals(ctx, field.portals, t);
    for (const c of field.crates) drawCrate(ctx, c.x, c.y, crateIcon(c.k));
    if (field.phase === 'aim') drawMarks(ctx, field.cols, field.marks, t);

    const line = (f: Flight, from: number, to: number, step: number, size: number) => {
      for (let i = from; i <= to; i += step) ctx.fillRect(f.path[i][0] - size / 2, sy(f.path[i][1]) - size / 2, size, size);
    };
    if (myTurn) {
      if (mine.current) {
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = '#ffe27a';
        for (const f of mine.current.flights) line(f, 0, f.path.length - 1, 3, 0.8);
        ctx.globalAlpha = 1;
      }
      const w = world(state);
      for (const a of ammo === 'uclu' ? [angle - 5, angle, angle + 5] : [angle]) {
        const f = fly(w, me, a, power, { ammo, maxSteps: PREVIEW[state.level] });
        ctx.fillStyle = '#000a';
        line(f, 1, f.path.length - 1, 2, 1.9);
        ctx.fillStyle = '#fff';
        line(f, 1, f.path.length - 1, 2, 1.2);
      }
    }

    const order = field.teams.flat().filter((p) => alive(field, p));
    const xs = order.map((p) => field.cannons[p].x);
    for (const p of order) {
      const a = p === me && myTurn ? angle : s?.shot.by === p ? s.shot.angle : 45;
      drawCannon(ctx, field.cannons[p], a, { me: p === me, turn: field.phase === 'aim' && field.turn === p && (!s || s.done), t });
    }
    if (field.mode === 'adalar') drawSea(ctx, t);
    for (const p of order) {
      const c = field.cannons[p];
      // Names of close neighbours sit on two lines.
      const up = xs.filter((x) => x < c.x && c.x - x < 24).length % 2 === 1;
      drawHealth(ctx, c, c.hp, name(p).slice(0, 8), { mine: p === me, up });
    }

    // Shells in the air.
    if (s && !s.done) {
      const by = s.shot.by ? s.before.cannons[s.shot.by] : null;
      s.shot.flights.forEach((f, i) => {
        if (s.landed.has(i)) return;
        const at = pointAt(f, elapsed);
        const k = Math.floor(at);
        const a = f.path[k];
        const b = f.path[Math.min(k + 1, f.path.length - 1)];
        const u = Math.hypot(b[0] - a[0], b[1] - a[1]) > JUMP ? 0 : at - k;
        const x = a[0] + (b[0] - a[0]) * u;
        const y = a[1] + (b[1] - a[1]) * u;
        ctx.fillStyle = s.shot.ammo === 'lava' ? '#ff7a2a' : '#fff2c0';
        for (let j = Math.max(0, k - 12); j <= k; j++) {
          ctx.globalAlpha = ((j - k + 13) / 13) * 0.6;
          const z = 0.6 + ((j - k + 13) / 13) * 0.9;
          ctx.fillRect(f.path[j][0] - z / 2, sy(f.path[j][1]) - z / 2, z, z);
        }
        ctx.globalAlpha = 1;
        if (y > H) {
          // Above the picture: an arrow keeps showing where it is.
          ctx.fillStyle = '#ffcf5e';
          ctx.beginPath();
          ctx.moveTo(x, 1);
          ctx.lineTo(x + 2.4, 5);
          ctx.lineTo(x - 2.4, 5);
          ctx.fill();
          return;
        }
        const size = s.shot.ammo === 'dev' ? 4.4 : s.shot.ammo === 'uclu' ? 2.2 : 3;
        ctx.save();
        ctx.translate(x, sy(y));
        ctx.rotate(elapsed / 120);
        ctx.fillStyle = '#0009';
        ctx.fillRect(-size / 2 - 0.5, -size / 2 - 0.5, size + 1, size + 1);
        ctx.fillStyle = s.shot.ammo === 'lava' ? '#ff5a28' : s.shot.ammo === 'seken' ? '#ff9d2e' : by?.team === 1 ? '#c7f1ff' : '#ffd3d9';
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      });
    }

    booms.current = booms.current.filter((b) => (b.life -= dt * 2.4) > 0);
    for (const b of booms.current) {
      const r = b.r * (1.1 - b.life * 0.7);
      ctx.globalAlpha = b.life;
      ctx.fillStyle = '#ff8a2a';
      ctx.fillRect(b.x - r, sy(b.y) - r, r * 2, r * 2);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(b.x - r * 0.55, sy(b.y) - r * 0.55, r * 1.1, r * 1.1);
    }
    ctx.globalAlpha = 1;
    drawSparks(ctx, sparks.current, dt, 1);
    popups.current = popups.current.filter((p) => (p.life -= dt) > 0);
    ctx.lineJoin = 'round';
    for (const p of popups.current) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.font = `800 ${emojiFont(6.5)}`;
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#000b';
      ctx.fillStyle = p.color;
      const y = clamp(sy(p.y) - (2 - p.life) * 4, 6, H - 6);
      ctx.strokeText(p.text, p.x, y);
      ctx.fillText(p.text, p.x, y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // The map introduces itself.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const age = (t - mounted.current) / 1000;
    if (age < 3.4 && state.turns === 0 && !s) {
      ctx.globalAlpha = clamp((3.4 - age) * 2, 0, 1);
      ctx.fillStyle = '#12141bd9';
      ctx.fillRect(0, 30, W, 32);
      ctx.fillStyle = '#ffcf5e';
      ctx.font = `800 ${emojiFont(11)}`;
      ctx.fillText(`${mode.icon} ${mode.name}`, W / 2, 41);
      ctx.fillStyle = '#fff';
      ctx.font = `600 ${emojiFont(5.6)}`;
      ctx.fillText(mode.rule, W / 2, 54, W - 8);
      ctx.globalAlpha = 1;
    }
  });

  const onDown = (e: PointerEvent) => {
    if (!myTurn) return;
    e.preventDefault();
    capture(e);
    drag.current = { from: worldPoint(e, e.currentTarget as HTMLElement, W, H), angle, power };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = worldPoint(e, e.currentTarget as HTMLElement, W, H);
    // Pull back like a slingshot: the shell flies the other way.
    const dx = (d.from[0] - x) * dir;
    const dy = y - d.from[1];
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    setAngle(clamp(Math.round((Math.atan2(Math.max(0, dy), dx) * 180) / Math.PI), 5, 85));
    setPower(clamp(Math.round((len / PULL) * 100), 10, 100));
  };

  const onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (!myTurn || el?.closest?.('input, textarea, [role=dialog]')) return;
    if (e.key === 'ArrowLeft') setAngle((a) => clamp(a + dir, 5, 85));
    else if (e.key === 'ArrowRight') setAngle((a) => clamp(a - dir, 5, 85));
    else if (e.key === 'ArrowUp') setPower((p) => clamp(p + 1, 10, 100));
    else if (e.key === 'ArrowDown') setPower((p) => clamp(p - 1, 10, 100));
    else if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !el?.closest?.('button')) fire();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const left = state.phase === 'aim' && state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const hp = [0, 1].map((t) => Math.ceil(teamHpPct(shown, t)));
  let status = '';
  if (playing) status = show.current!.shot.by ? (show.current!.shot.by === me ? 'Ateş ettin!' : `${name(show.current!.shot.by)} ateş etti!`) : '🌋 Yanardağ patladı!';
  else if (state.phase === 'over') status = 'Savaş bitti!';
  else if (myTurn) status = state.marks.length ? '🌋 Bu atıştan sonra yanardağ patlayacak! Sıra sende' : 'Sıra sende: geri çek, nişan al, ateş!';
  else if (state.phase === 'aim' && state.turn !== me) status = `${name(state.turn)} nişan alıyor…`;
  const windText = state.wind ? `💨 ${state.wind > 0 ? '→' : '←'} ${Math.abs(state.wind)}` : '💨 yok';
  const seated = teamOf(state.teams, me) >= 0 && !state.gone.includes(me);

  const slider = (label: string, value: number, unit: string, min: number, max: number, set: (n: number) => void) => (
    <div class="tdx-slider">
      <span>
        {label} <b>{value}{unit}</b>
      </span>
      <button type="button" class="btn" aria-label={`${label} azalt`} disabled={!myTurn} {...press(() => set(clamp(value - 1, min, max)))}>
        −
      </button>
      <input type="range" aria-label={label} min={min} max={max} value={value} disabled={!myTurn} onInput={(e) => set(Number((e.target as HTMLInputElement).value))} />
      <button type="button" class="btn" aria-label={`${label} artır`} disabled={!myTurn} {...press(() => set(clamp(value + 1, min, max)))}>
        +
      </button>
    </div>
  );

  return (
    <div class="tdx">
      <div class="tdx-head">
        <TeamScore teams={state.teams} score={hp} me={me} label="% can" />
        <span class="tdx-info">
          {mode.icon} {mode.name} · Atış {Math.min(state.maxTurns, state.turns + 1)}/{state.maxTurns} · <b class="tdx-wind">{windText}</b>
          {left !== null && <b class={left <= 5 ? 'low' : ''}> · ⏱ {left}</b>}
        </span>
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <canvas ref={canvas} data-fit class="sh-canvas tdx-field" role="img" aria-label="Savaş alanı" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} />
      {seated && live && state.phase !== 'over' && (
        <div class="tdx-controls" data-fit-end>
          {slider('Açı', angle, '°', 5, 85, setAngle)}
          {slider('Güç', power, '', 10, 100, setPower)}
          <div class="tdx-ammo" role="group" aria-label="Mermi">
            {(['normal', ...SPECIALS] as AmmoId[]).map((k) => {
              const n = k === 'normal' ? Infinity : (state.bag[me]?.[k] ?? 0);
              return (
                <button key={k} type="button" class={`btn ${ammo === k ? 'on' : ''}`} aria-pressed={ammo === k} aria-label={AMMO[k].name} title={`${AMMO[k].name}: ${AMMO[k].text}`} disabled={!n || !alive(state, me)} onClick={() => setWanted(k)}>
                  {AMMO[k].icon}
                  <small>{n === Infinity ? '∞' : n}</small>
                </button>
              );
            })}
          </div>
          <button type="button" class="btn primary tdx-fire" disabled={!myTurn} onClick={fire}>
            💥 Ateş!
          </button>
        </div>
      )}
      {state.phase === 'over' && !playing && (
        <p class="tdx-best">
          🎯 Verilen hasar:{' '}
          {state.teams
            .flat()
            .sort((a, b) => state.cannons[b].dealt - state.cannons[a].dealt)
            .map((p) => `${name(p)} ${state.cannons[p].dealt}`)
            .join(' · ')}
        </p>
      )}
      <p class="hint">
        {AMMO[ammo].icon} <b>{AMMO[ammo].name}</b>: {AMMO[ammo].text}. {mode.icon} {mode.rule} Sandığı vuran içindekini alır.
      </p>
    </div>
  );
}
