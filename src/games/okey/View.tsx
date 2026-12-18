import { useEffect, useMemo, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf as playerColor } from '../../ui/colors';
import { COLORS, colorOf, isFalse, isOkey, numOf, type Face, type Tile } from './tiles';
import { BIG_WIN, WIN, active, feeder, type OkeyAction, type OkeyState } from './logic';
import './style.css';

function TileFace({ tile, okey, mark, selected, small, onClick, title }: { tile: Tile; okey: Face; mark: boolean; selected?: boolean; small?: boolean; onClick?: () => void; title?: string }) {
  const wild = isOkey(tile, okey);
  const fake = isFalse(tile);
  const hex = fake ? COLORS[okey.color].hex : COLORS[colorOf(tile)].hex;
  const label = fake ? `Sahte okey (${COLORS[okey.color].name} ${okey.num})` : `${COLORS[colorOf(tile)].name} ${numOf(tile)}${wild ? ' (okey)' : ''}`;
  const cls = `ok-tile ${small ? 'small' : ''} ${selected ? 'sel' : ''} ${wild && mark ? 'wild' : ''} ${onClick ? 'button' : ''}`;
  const body = (
    <>
      <b style={{ color: hex }}>{fake ? '✿' : numOf(tile)}</b>
      <i style={{ background: hex }} />
      {wild && mark && <span class="ok-star">★</span>}
    </>
  );
  return onClick ? (
    <button type="button" class={cls} onClick={onClick} title={title ?? label} aria-label={label} aria-pressed={selected}>
      {body}
    </button>
  ) : (
    <span class={cls} title={title ?? label} aria-label={label}>
      {body}
    </span>
  );
}

/** Keep the player's own arrangement: drop tiles that left, add new ones at the end. */
function merge(prev: Tile[], hand: Tile[]): Tile[] {
  const kept = prev.filter((t) => hand.includes(t));
  return [...kept, ...hand.filter((t) => !kept.includes(t))];
}

const byRuns = (okey: Face) => (a: Tile, b: Tile) => {
  const k = (t: Tile) => (isOkey(t, okey) ? 999 : isFalse(t) ? okey.color * 20 + okey.num : colorOf(t) * 20 + numOf(t));
  return k(a) - k(b);
};
const byNumbers = (okey: Face) => (a: Tile, b: Tile) => {
  const k = (t: Tile) => (isOkey(t, okey) ? 999 : isFalse(t) ? okey.num * 10 + okey.color : numOf(t) * 10 + colorOf(t));
  return k(a) - k(b);
};

export function OkeyView({ state, me, players, send, live, now, secret }: VersusViewProps<OkeyState, OkeyAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const sec = secret as { hand?: Tile[]; win?: Tile | null } | null;
  const hand = sec?.hand ?? [];
  const [rack, setRack] = useState<Tile[]>([]);
  const [sel, setSel] = useState<Tile | null>(null);
  const handKey = hand.slice().sort((a, b) => a - b).join(',');
  useEffect(() => {
    setRack((r) => merge(r, hand));
    setSel((s) => (s !== null && hand.includes(s) ? s : null));
  }, [handKey]);
  const shown = useMemo(() => merge(rack, hand), [rack, handKey]);

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => playerColor(players.find((p) => p.id === id)?.color);
  const seated = active(state).includes(me);
  const myTurn = live && state.phase === 'play' && state.turn === me;
  const mark = state.level < 2;
  const left = state.turnEnd && state.phase === 'play' ? Math.max(0, Math.ceil((state.turnEnd - now()) / 1000)) : null;
  const nextIn = state.phase === 'handEnd' && state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const src = seated ? feeder(state, me) : null;
  const srcPile = src && src !== me ? (state.discards[src] ?? []) : [];
  const srcTop = srcPile.length ? srcPile[srcPile.length - 1] : null;
  const win = sec?.win ?? null;

  const pick = (t: Tile) => {
    if (sel === null) return setSel(t);
    if (sel === t) return setSel(null);
    // Move the selected tile to where the clicked one is.
    const r = shown.filter((x) => x !== sel);
    r.splice(shown.indexOf(t), 0, sel);
    setRack(r);
    setSel(null);
  };
  const nudge = (d: -1 | 1) => {
    if (sel === null) return;
    const i = shown.indexOf(sel);
    const j = i + d;
    if (j < 0 || j >= shown.length) return;
    const r = shown.slice();
    [r[i], r[j]] = [r[j], r[i]];
    setRack(r);
  };

  let status: string;
  if (state.phase === 'over') status = '🏁 Oyun bitti';
  else if (state.phase === 'handEnd') status = `${state.deal + 1}. el bitti`;
  else if (myTurn) status = state.drawn ? 'Bir taş at (ya da bitir)' : 'Ortadan ya da soldan taş çek';
  else status = `${name(state.turn ?? '')} oynuyor…`;

  const end = state.end;
  return (
    <div class="ok">
      <div class="py-head">
        <span>
          El {Math.min(state.deal + 1, state.deals)}/{state.deals}
        </span>
        <span class={`py-clock ${left !== null && left <= 5 ? 'low' : ''}`}>
          {status}
          {left !== null ? ` · ${left} sn` : ''}
        </span>
      </div>

      <div class="py-others">
        {state.order.map((p) => {
          const pile = state.discards[p] ?? [];
          return (
            <div key={p} class={`py-opp ${state.turn === p ? 'turn' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b>
              <small>{state.counts[p] ?? 0} taş</small>
              {pile.length > 0 && <TileFace tile={pile[pile.length - 1]} okey={state.okey} mark={mark} small title={`${name(p)} attı`} />}
              <b class="ok-score">{state.scores[p]}</b>
            </div>
          );
        })}
      </div>

      <div class="py-table ok-table">
        <div class="ok-spot">
          <TileFace tile={state.indicator} okey={state.okey} mark={false} />
          <small>Gösterge</small>
        </div>
        <div class="ok-spot">
          <span class="ok-tile ok-okey">
            <b style={{ color: COLORS[state.okey.color].hex }}>{state.okey.num}</b>
            <i style={{ background: COLORS[state.okey.color].hex }} />
          </span>
          <small>Okey</small>
        </div>
        <div class="ok-spot">
          <button type="button" class="ok-stack" disabled={!myTurn || state.drawn} onClick={() => send({ t: 'draw', from: 'deck' })}>
            <span>{state.deckCount}</span>
          </button>
          <small>Ortadan çek</small>
        </div>
        {seated && src !== me && (
          <div class="ok-spot">
            {srcTop !== null ? (
              <TileFace tile={srcTop} okey={state.okey} mark={mark} onClick={myTurn && !state.drawn ? () => send({ t: 'draw', from: 'discard' }) : undefined} title="Soldakinin attığı taşı al" />
            ) : (
              <span class="ok-tile ok-empty" />
            )}
            <small>{name(src!)} attı</small>
          </div>
        )}
      </div>

      {state.last && state.phase === 'play' && state.last.by !== me && (
        <p class="py-last">
          <b style={{ color: color(state.last.by) }}>{name(state.last.by)}</b>{' '}
          {state.last.did === 'deck' ? 'ortadan çekti.' : state.last.did === 'discard' ? 'yerdeki taşı aldı.' : 'bir taş attı.'}
        </p>
      )}
      {state.note && <p class="py-last">{state.note}</p>}

      {state.phase !== 'play' && end && (
        <div class="py-summary">
          <h3>
            {end.by
              ? `${name(end.by)} bitirdi! +${end.points} (${end.how === 'pairs' ? 'çiftten' : end.how === 'okey' ? 'okey atarak' : 'seri ve perlerle'})`
              : 'Orta bitti, kimse bitiremedi.'}
          </h3>
          {end.tiles.length > 0 && (
            <div class="ok-rack ok-reveal">
              {end.tiles
                .slice()
                .sort(byRuns(state.okey))
                .map((t) => (
                  <TileFace key={t} tile={t} okey={state.okey} mark small />
                ))}
            </div>
          )}
          <p class="ok-totals">
            {state.order.map((p) => (
              <span key={p} class={p === me ? 'me' : ''}>
                <span class="dot" style={{ background: color(p) }} /> {name(p)} <b>{state.scores[p]}</b>
              </span>
            ))}
          </p>
        </div>
      )}

      {state.phase === 'handEnd' && seated && (
        <div class="py-actions">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
            {state.ready.includes(me) ? `Bekleniyor (${state.ready.length}/${active(state).length})` : 'Sonraki ele geç'}
          </button>
          {nextIn !== null && <small class="muted">{nextIn} sn içinde kendiliğinden geçer</small>}
        </div>
      )}

      {seated && state.phase === 'play' && (
        <>
          <div class="ok-rack" role="group" aria-label="Istakan">
            {shown.map((t) => (
              <TileFace key={t} tile={t} okey={state.okey} mark={mark} selected={sel === t} onClick={() => pick(t)} />
            ))}
          </div>
          <div class="py-actions">
            <button type="button" class="btn small ghost" onClick={() => setRack(shown.slice().sort(byRuns(state.okey)))}>
              Seri diz
            </button>
            <button type="button" class="btn small ghost" onClick={() => setRack(shown.slice().sort(byNumbers(state.okey)))}>
              Sayıya göre diz
            </button>
            <button type="button" class="btn small ghost" disabled={sel === null} onClick={() => nudge(-1)} aria-label="Seçili taşı sola kaydır">
              ◀
            </button>
            <button type="button" class="btn small ghost" disabled={sel === null} onClick={() => nudge(1)} aria-label="Seçili taşı sağa kaydır">
              ▶
            </button>
            <button type="button" class="btn small primary" disabled={!myTurn || !state.drawn || sel === null} onClick={() => sel !== null && send({ t: 'throw', tile: sel })}>
              Taşı at
            </button>
            <button type="button" class="btn small" disabled={!myTurn || !state.drawn || sel === null} onClick={() => sel !== null && send({ t: 'finish', tile: sel })} title="Seçili taşı atıp kalan 14 taşla bitir">
              Bitir
            </button>
          </div>
          {myTurn && win !== null && (
            <div class="ok-win">
              🎉 Bitirebilirsin!{' '}
              <button type="button" class="btn small primary" onClick={() => send({ t: 'finish', tile: win })}>
                <TileFace tile={win} okey={state.okey} mark={mark} small /> atıp bitir
              </button>
            </div>
          )}
          <p class="muted py-mine">
            Taşa dokun seç, başka taşa dokun oraya taşı. Seri: aynı renk sıralı (12-13-1 olur). Per: aynı sayı farklı renk. Bitiş {WIN} puan, çift ya da okey atarak {BIG_WIN}.
          </p>
        </>
      )}
      {!seated && state.phase === 'play' && <p class="muted py-mine">İzliyorsun: taşları sadece sahipleri görür.</p>}
    </div>
  );
}
