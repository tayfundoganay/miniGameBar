import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import '../arena/kit.css';
import { arrow, burst, capture, clampVec, disc, drawSparks, emojiFont, useCanvas, worldPoint, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { H, W } from './courses';
import { THEMES, drawBall, drawFlag, drawFog, drawMoving, drawStatic } from './draw';
import {
  ITEM_INFO,
  MAX_STROKES,
  SKINS,
  active,
  awards,
  canCurse,
  currentCourse,
  effectsOf,
  finished,
  isCurse,
  isLast,
  pathMs,
  type CurseId,
  type DeluxeAction,
  type DeluxeState,
  type Help,
  type Item,
} from './logic';
import { BALL_R, FPS, GIANT_R, MAX_FRAMES, MAX_V, holeAt, simulate, type Effect, type Path } from './physics';
import './style.css';

/** Pulling back this far gives full power. */
const PULL = 55;
/** Frames of the path shown while aiming, per level. */
const PREVIEW = [40, 28, 18];

interface Roll {
  hole: number;
  n: number;
  at: number;
  fx: Effect[];
  path: Path;
  /** Page clock when this screen started showing it. */
  start: number;
  /** Last frame shown, to fire effects once. */
  seen: number;
  done: boolean;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  size: number;
  life: number;
}

const SHOT_NAMES = ['', 'TEK VURUŞ!', 'Harika!', 'Güzel!', 'İyi!'];

export function DeluxeView({ state, me, players, send, live, now }: VersusViewProps<DeluxeState, DeluxeAction>) {
  const [, setT] = useState(0);
  const redraw = () => setT((x) => x + 1);
  useEffect(() => {
    const t = setInterval(redraw, 250);
    return () => clearInterval(t);
  }, []);
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));

  const course = currentCourse(state);
  const ball = state.balls[me];
  const seated = !!ball && !state.gone.includes(me);
  const rolls = useRef<Record<PlayerId, Roll>>({});
  const drag = useRef<{ from: [number, number]; v: [number, number] } | null>(null);
  const sparks = useRef<Spark[]>([]);
  const popups = useRef<Popup[]>([]);
  const picture = useRef<{ key: string; cv: HTMLCanvasElement } | null>(null);
  /** Host clock minus page clock, eased so moving obstacles never jump. */
  const offset = useRef<number | null>(null);
  const [armed, setArmed] = useState<Help | null>(null);
  const [aiming, setAiming] = useState<CurseId | null>(null);

  const clock = () => performance.now() + (offset.current ?? now() - performance.now());

  // Start the roll of every new shot; my own already started when I let go.
  for (const p of state.players) {
    const b = state.balls[p];
    if (!b?.shots) continue;
    const old = rolls.current[p];
    const same = old?.hole === state.hole;
    // My screen may be one shot ahead of the host for a moment.
    if (same && old.n > b.shots) continue;
    if (same && old.n === b.shots && old.at === b.at && old.fx.join() === b.fx.join()) continue;
    const path = simulate(course, b.from, b.v, (b.at - state.openAt) / 1000, b.fx);
    const done = now() > b.restAt + 300;
    rolls.current[p] = { hole: state.hole, n: b.shots, at: b.at, fx: b.fx, path, start: performance.now(), seen: 0, done };
  }
  const myRoll = rolls.current[me]?.hole === state.hole ? rolls.current[me] : undefined;
  const pending = !!myRoll && !!ball && myRoll.n > ball.shots;
  const rolling = !!myRoll && !myRoll.done;
  const canShoot = live && state.phase === 'play' && seated && !finished(ball) && !rolling && !pending;
  if (!canShoot) drag.current = null;

  // Items just picked up show once the ball has stopped.
  const mine = seated ? state.items[me] : [];
  const items = rolling && ball ? mine.slice(0, mine.length - ball.got.length) : mine;
  const help = armed && items.includes(armed) ? armed : null;
  const curse = seated ? state.curses[me] : undefined;
  const targets = aiming && items.includes(aiming) ? active(state).filter((p) => p !== me) : [];

  // The host refused a shot (e.g. the bell rang first): put the ball back.
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => {
      delete rolls.current[me];
      redraw();
    }, pathMs(myRoll!.path) + 4_000);
    return () => clearTimeout(t);
  }, [pending, myRoll?.at]);
  useEffect(() => setAiming(null), [state.hole, state.phase]);

  const pop = (x: number, y: number, text: string, size = 5) => popups.current.push({ x: Math.max(14, Math.min(W - 14, x)), y, text, size, life: 1.5 });

  const canvas = useCanvas(W, H, (ctx, t, dt) => {
    const target = now() - performance.now();
    const off = offset.current;
    offset.current = off === null || Math.abs(target - off) > 1_500 ? target : off + (target - off) * Math.min(1, dt * 2);
    const at = performance.now() + offset.current;
    const time = (at - state.openAt) / 1000;

    // Fixed parts are painted once per hole and size.
    const px = ctx.canvas.width;
    const key = `${state.hole}:${course.name}:${course.start[0]}:${px}`;
    if (picture.current?.key !== key) {
      const cv = document.createElement('canvas');
      cv.width = px;
      cv.height = ctx.canvas.height;
      const g = cv.getContext('2d')!;
      g.setTransform(px / W, 0, 0, px / W, 0, 0);
      drawStatic(g, course);
      picture.current = { key, cv };
    }
    ctx.drawImage(picture.current.cv, 0, 0, W, H);

    const passed = (list: [number, number][] | undefined, i: number) => !!list?.some(([j, f]) => j === i && f <= (myRoll?.seen ?? 0));
    drawMoving(
      ctx,
      course,
      time,
      (i) => !(state.gems[i] && at >= state.gems[i]!.at) && !passed(myRoll?.path.gems, i),
      (i) => !seated || !(passed(myRoll?.path.boxes, i) || (state.opened[me].includes(i) && !myRoll?.path.boxes.some(([j]) => j === i))),
    );

    const flag = holeAt(course, time);
    let flagUp = true;
    const order = state.players.filter((p) => !state.gone.includes(p) && p !== me);
    if (seated) order.push(me);
    for (const p of order) {
      const b = state.balls[p];
      const roll = rolls.current[p]?.hole === state.hole ? rolls.current[p] : undefined;
      const isMe = p === me;
      let { x, y } = b;
      let z = 0;
      let hidden = b.in;
      let fx: Effect[] = [];
      let spin = b.shots * 2;
      if (roll && (!roll.done || (isMe && pending))) {
        const { frames } = roll.path;
        const n = frames.length - 1;
        // A shot arrives a little late: play it faster until it is level with the obstacles.
        const f = Math.max(0, (Math.min(at - roll.at, (t - roll.start) * (isMe ? 5 : 1.8)) / 1000) * FPS);
        const i = Math.min(n, Math.floor(f));
        const a = frames[i];
        const q = frames[Math.min(n, i + 1)];
        // No gliding through a portal jump.
        const k = Math.hypot(q[0] - a[0], q[1] - a[1]) > 8 ? 0 : Math.min(1, f - i);
        x = a[0] + (q[0] - a[0]) * k;
        y = a[1] + (q[1] - a[1]) * k;
        z = a[2] + (q[2] - a[2]) * k;
        fx = roll.fx;
        spin += i * 0.12;
        hidden = false;
        // Trail.
        for (let j = Math.max(1, i - 14); j < i; j++) {
          ctx.globalAlpha = ((j - i + 15) / 15) * (isMe ? 0.45 : 0.25);
          disc(ctx, frames[j][0], frames[j][1], BALL_R * 0.75);
          ctx.fillStyle = color(p);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        const crossed = (g: number) => g > roll.seen && g <= i;
        for (const g of roll.path.portals) if (crossed(g)) burst(sparks.current, frames[g][0], frames[g][1], '#9fe6ff', 12, 45);
        for (const g of roll.path.bounces) if (crossed(g) && isMe) burst(sparks.current, frames[g][0], frames[g][1], '#ffffff', 5, 30);
        for (const [j, g] of roll.path.gems) {
          const owner = state.gems[j]?.by;
          if (crossed(g) && (owner === p || (isMe && !owner))) {
            burst(sparks.current, frames[g][0], frames[g][1], '#7fe3ff', 14, 50);
            pop(frames[g][0], frames[g][1] - 6, '💎 +1');
          }
        }
        for (const [j, g] of roll.path.boxes) if (crossed(g) && isMe && !(b.shots > roll.n) && course.boxes[j]) burst(sparks.current, frames[g][0], frames[g][1], '#ffd34d', 14, 50);
        roll.seen = Math.max(roll.seen, i);
        if (Math.hypot(x - flag[0], y - flag[1]) < 14) flagUp = false;
        if (f >= n && !roll.done) {
          if (roll.path.in) {
            const strokes = isMe && pending ? b.strokes + 1 : b.strokes;
            burst(sparks.current, x, y, color(p), 22, 60);
            if (strokes === 1) for (const cl of ['#ffd34d', '#ff5d73', '#35c8ff', '#7dff6b']) burst(sparks.current, x, y, cl, 16, 95);
            if (isMe) pop(W / 2, 60, SHOT_NAMES[strokes] ?? 'Sonunda!', strokes === 1 ? 12 : 8);
            else if (strokes === 1) pop(W / 2, 76, `${name(p)} tek attı! 🤩`, 6);
          }
          if (roll.path.water) {
            burst(sparks.current, x, y, course.theme === 'lav' ? '#ffb02e' : course.theme === 'uzay' ? '#b58bff' : '#dff3ff', 18, 50);
            if (isMe) pop(x, y - 5, '+1 ceza', 5);
          }
          if (isMe && b.shots === roll.n && b.got.length) pop(x, y - 9, b.got.map((g) => `${ITEM_INFO[g].icon} ${ITEM_INFO[g].name}`).join('  '), 5.4);
          roll.done = true;
          redraw();
        }
        if (roll.done && roll.path.in) hidden = true;
        if (roll.done && roll.path.water) [x, y] = frames[0];
      }
      if (hidden) continue;
      const hexed = state.curses[p];
      const giant = fx.includes('giant') || (!roll?.path || roll.done ? hexed?.k === 'giant' : false);
      const r = giant ? GIANT_R : BALL_R;
      const ghost = fx.includes('ghost') || (isMe && canShoot && help === 'ghost');

      if (isMe && canShoot) {
        const d = drag.current;
        const power = d ? Math.hypot(d.v[0], d.v[1]) / MAX_V : 0;
        if (d && power > 0.05) {
          if (curse?.k !== 'fog') {
            const all = help === 'aim';
            const p2 = simulate(course, [ball.x, ball.y], d.v, time, effectsOf(help, curse?.k), all ? MAX_FRAMES : PREVIEW[state.level]);
            const m = p2.frames.length;
            for (let i = 3; i < m; i += 3) {
              ctx.globalAlpha = all ? 0.85 : 0.9 * (1 - i / m) + 0.1;
              disc(ctx, p2.frames[i][0], p2.frames[i][1], 0.75);
              ctx.fillStyle = all ? '#ffe27a' : '#fff';
              ctx.fill();
            }
            ctx.globalAlpha = 1;
          }
          arrow(ctx, x, y, (d.v[0] / MAX_V) * 30, (d.v[1] / MAX_V) * 30, `hsl(${130 - power * 130} 90% 60%)`, 1.8);
        } else {
          disc(ctx, x, y, r + 2 + Math.sin(t / 200) * 0.7);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = isMe ? 1 : 0.7;
      drawBall(ctx, x, y, z, { r, color: color(p), skin: SKINS[state.skins[p]] ?? '', mine: isMe, ghost, spin });
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      if (hexed && (!roll || roll.done)) {
        ctx.font = emojiFont(5);
        ctx.fillText(ITEM_INFO[hexed.k].icon, x + r + 3, y - r - 1);
      }
      // At the tee all balls lie on one spot: names would only pile up.
      if (!isMe && b.shots > 0) {
        ctx.font = '700 3.8px system-ui, sans-serif';
        ctx.fillText(name(p).slice(0, 10), x, y - r - 2.6);
      }
      ctx.globalAlpha = 1;
    }
    if (flagUp) drawFlag(ctx, flag, time, isLast(state));
    if (curse?.k === 'fog' && canShoot) drawFog(ctx, ball.x, ball.y, time);
    drawSparks(ctx, sparks.current, dt, 0.8);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    popups.current = popups.current.filter((p) => (p.life -= dt) > 0);
    for (const p of popups.current) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.font = `800 ${emojiFont(p.size)}`;
      ctx.lineWidth = p.size * 0.22;
      ctx.strokeStyle = '#000a';
      ctx.fillStyle = '#fff';
      const y = Math.max(6, p.y - (1.5 - p.life) * 7);
      ctx.strokeText(p.text, p.x, y);
      ctx.fillText(p.text, p.x, y);
    }
    ctx.globalAlpha = 1;

    // Hole intro.
    if (state.phase === 'play' && time < 2.6 && !ball?.shots && !drag.current) {
      ctx.globalAlpha = Math.max(0, Math.min(1, (2.6 - time) * 2));
      ctx.fillStyle = '#000b';
      ctx.fillRect(0, 56, W, 28);
      ctx.fillStyle = isLast(state) ? '#ffd34d' : '#fff';
      ctx.font = `800 ${emojiFont(8)}`;
      ctx.fillText(course.name, W / 2, 66);
      ctx.font = `600 ${emojiFont(4.6)}`;
      ctx.fillText(isLast(state) ? '✨ ALTIN DELİK: puanlar 2 kat ✨' : `${THEMES[course.theme].name} · Par ${course.par}`, W / 2, 76);
      ctx.globalAlpha = 1;
    }

    if (state.phase !== 'play') {
      ctx.fillStyle = '#0d1220dd';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = '800 7px system-ui, sans-serif';
      ctx.fillText(`${state.hole + 1}. delik bitti`, W / 2, 18);
      if (isLast(state)) {
        ctx.font = `700 ${emojiFont(4.4)}`;
        ctx.fillStyle = '#ffd34d';
        ctx.fillText('✨ Altın delik: 2 kat puan', W / 2, 26);
      }
      const ranked = active(state).sort((a, b) => (state.gained[b] ?? 0) - (state.gained[a] ?? 0));
      ranked.forEach((p, i) => {
        const y = 38 + i * 12;
        const n = state.cards[p][state.hole] ?? 0;
        const gems = state.gems.filter((g) => g?.by === p).length;
        ctx.textAlign = 'left';
        disc(ctx, 9, y, 2.4);
        ctx.fillStyle = color(p);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '700 5px system-ui, sans-serif';
        ctx.fillText(name(p).slice(0, 10), 14, y);
        ctx.font = emojiFont(4.4);
        ctx.fillText(n === 1 ? '🤩 tek!' : n ? `${n} vuruş` : 'olmadı', 45, y);
        if (gems) ctx.fillText(`💎${gems}`, 66, y);
        ctx.textAlign = 'right';
        ctx.font = `800 ${emojiFont(5.4)}`;
        ctx.fillText(`+${state.gained[p] ?? 0}${state.first === p ? '⚡' : ''}`, 95, y);
      });
    }
  });

  const onDown = (e: PointerEvent) => {
    if (!canShoot) return;
    e.preventDefault();
    capture(e);
    drag.current = { from: worldPoint(e, e.currentTarget as HTMLElement, W, H), v: [0, 0] };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = worldPoint(e, e.currentTarget as HTMLElement, W, H);
    d.v = clampVec(((d.from[0] - x) / PULL) * MAX_V, ((d.from[1] - y) / PULL) * MAX_V, MAX_V);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !canShoot || Math.hypot(d.v[0], d.v[1]) < MAX_V * 0.05) return;
    const n = ball.shots + 1;
    const at = Math.round(clock());
    const fx = effectsOf(help, curse?.k);
    const path = simulate(course, [ball.x, ball.y], d.v, (at - state.openAt) / 1000, fx);
    rolls.current[me] = { hole: state.hole, n, at, fx, path, start: performance.now(), seen: 0, done: false };
    send({ t: 'shot', h: state.hole, n, v: d.v, at, use: help, curse: curse?.k ?? null });
    setArmed(null);
    redraw();
  };

  const throwAt = (k: CurseId, to: PlayerId) => {
    send({ t: 'curse', k, to });
    setAiming(null);
  };
  const tapItem = (k: Item) => {
    if (!isCurse(k)) {
      setAiming(null);
      setArmed(help === k ? null : k);
      return;
    }
    const rivals = active(state).filter((p) => p !== me);
    if (rivals.length === 1 && canCurse(state, me, rivals[0])) throwAt(k, rivals[0]);
    else setAiming(aiming === k ? null : k);
  };

  const left = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  let status: string;
  if (state.phase === 'over') status = 'Parkur bitti!';
  else if (state.phase === 'score') status = `${state.hole + 2 === state.courses.length ? '✨ Altın delik' : 'Sıradaki delik'} ${left ?? ''} sn sonra`;
  else if (!seated) status = 'İzliyorsun';
  else if (targets.length) status = `${ITEM_INFO[aiming!].icon} ${ITEM_INFO[aiming!].name} kime gitsin?`;
  else if (canShoot && curse) status = `${ITEM_INFO[curse.k].icon} ${name(curse.by)} sana ${ITEM_INFO[curse.k].name} attı! Bu vuruşa dikkat`;
  else if (canShoot && help) status = `${ITEM_INFO[help].icon} ${ITEM_INFO[help].name} hazır: vur!`;
  else if (canShoot && state.gift === me && !ball.shots) status = '🎁 Sonuncu olduğun için hediye eşya aldın!';
  else if (canShoot) status = ball.shots ? 'Vuruş sırası sende' : `${course.name}: geri çek ve bırak!`;
  else if (rolling || pending) status = '…';
  else if (ball.in) status = `⛳ ${ball.strokes} vuruşta soktun! Diğerleri oynuyor`;
  else status = 'Vuruş hakkın bitti. Diğerleri oynuyor';

  const skin = seated ? state.skins[me] : 0;
  const order = state.players.slice().sort((a, b) => state.points[b] - state.points[a]);
  return (
    <div class="sh gd">
      <div class="ar-head">
        <div class={`ar-timer ${state.phase === 'play' && left !== null && left <= 10 ? 'low' : ''}`}>
          {isLast(state) ? '✨' : '⛳'} {state.hole + 1}/{state.courses.length} · ⏱ {left ?? '…'}
        </div>
        <div class="ar-scores">
          {order.map((p) => (
            <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="ar-chip" /> {name(p)} <b>{state.points[p]}</b>
            </span>
          ))}
        </div>
      </div>
      <p class={`status ${canShoot ? 'mine' : ''}`}>{status}</p>
      <canvas ref={canvas} data-fit class="sh-canvas gd-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />
      {seated && live && state.phase !== 'over' && (
        <div class="gd-bar" data-fit-end>
          {targets.length ? (
            <>
              {targets.map((p) => (
                <button key={p} type="button" class="btn gd-target" style={{ '--pc': color(p) } as any} disabled={!canCurse(state, me, p)} onClick={() => throwAt(aiming!, p)}>
                  <span class="ar-chip" /> {name(p)}
                </button>
              ))}
              <button type="button" class="btn" aria-label="Vazgeç" onClick={() => setAiming(null)}>
                ✕
              </button>
            </>
          ) : (
            <>
              {items.map((k, i) => (
                <button
                  key={`${k}${i}`}
                  type="button"
                  class={`btn gd-item ${isCurse(k) ? 'bad' : ''} ${help === k && items.indexOf(k) === i ? 'on' : ''}`}
                  title={ITEM_INFO[k].text}
                  aria-pressed={isCurse(k) ? undefined : help === k}
                  disabled={state.phase !== 'play' || (isCurse(k) ? !active(state).some((p) => canCurse(state, me, p)) : finished(ball))}
                  onClick={() => tapItem(k)}
                >
                  <span>{ITEM_INFO[k].icon}</span> {ITEM_INFO[k].name}
                </button>
              ))}
              {!items.length && <span class="gd-none">Eşyan yok, ❓ kutulardan geç</span>}
              <button type="button" class="btn gd-skin" title="Topunu değiştir" aria-label="Topunu değiştir" onClick={() => send({ t: 'skin', i: (skin + 1) % SKINS.length })}>
                {SKINS[skin] || <span class="gd-plain" style={{ background: color(me) }} />} ↻
              </button>
            </>
          )}
        </div>
      )}
      {state.phase === 'over' && (
        <div class="gd-end">
          <div class="gd-scroll">
            <table class="gd-card">
              <thead>
                <tr>
                  <th />
                  {state.courses.map((_, i) => (
                    <th key={i}>{i === state.courses.length - 1 ? '✨' : i + 1}</th>
                  ))}
                  <th>Puan</th>
                </tr>
              </thead>
              <tbody>
                {order.map((p) => (
                  <tr key={p} class={p === me ? 'me' : ''}>
                    <td>
                      <span class="ar-chip" style={{ '--pc': color(p) } as any} /> {name(p)}
                    </td>
                    {state.courses.map((_, i) => (
                      <td key={i} class={state.cards[p][i] === 1 ? 'ace' : ''}>
                        {state.cards[p][i] || '–'}
                      </td>
                    ))}
                    <td>
                      <b>{state.points[p]}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div class="gd-awards">
            {awards(state).map((a) => (
              <span key={a.title} class="ar-score">
                {a.icon} {a.title}: <b>{a.who.map(name).join(', ')}</b> ({a.n})
              </span>
            ))}
          </div>
        </div>
      )}
      <p class="hint">
        {seated && state.phase === 'play' && `Vuruş: ${ball.strokes}/${MAX_STROKES} · Par ${course.par}. `}
        {help || (items[0] && state.phase === 'play') ? `${ITEM_INFO[help ?? items[0]].icon} ${ITEM_INFO[help ?? items[0]].text}.` : 'Az vuruş çok puan, ilk sokan +1, 💎 +1.'}
      </p>
    </div>
  );
}
