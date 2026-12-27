import { useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { Cube, Head, pc, useBeat, usePeople } from '../parti/kit';
import { ROLE, alive, canPick, isDead, readyNeeded, type Role, type VampirAction, type VampirSecret, type VampirState } from './logic';
import './style.css';

const NIGHT_TASK: Record<Role, string> = {
  vampir: 'Bu gece kimi ısırıyorsunuz?',
  doktor: 'Bu gece kimi koruyorsun?',
  gozcu: 'Kimin gerçek yüzünü görmek istiyorsun?',
  koylu: 'Kimden şüpheleniyorsun? Fısılda, sabah dedikodu olsun.',
  soytari: 'Kimden şüpheleniyormuş gibi yapacaksın?',
};

export function VampirView({ state, me, players, send, live, now, secret }: VersusViewProps<VampirState, VampirAction>) {
  useBeat();
  const people = usePeople(players, me);
  const [hide, setHide] = useState(false);
  const mine = secret as VampirSecret | null;
  const seated = state.players.includes(me);
  const dead = isDead(state, me);
  const playing = live && seated && !dead;
  const role = mine?.role;
  const mates = mine?.mates ?? [];
  const live_ = alive(state);
  const picking = state.phase === 'night' || state.phase === 'vote';
  const pick = mine?.pick ?? null;
  const night = state.phase === 'night' || state.phase === 'roles';
  const all = state.phase === 'over' ? state.roles : (mine?.all ?? null);

  const title = {
    roles: '🎭 Roller dağıtıldı',
    night: `🌙 ${state.day}. gece`,
    dawn: `🌅 ${state.day}. sabah`,
    day: `☀️ ${state.day}. gün: konuşun!`,
    vote: '🗳️ Oylama',
    verdict: '⚖️ Köyün kararı',
    over: '🏁 Oyun bitti',
  }[state.phase];

  const tag = (p: PlayerId) => {
    const r = all?.[p] ?? state.known[p] ?? (p === me && !hide ? role : undefined);
    const d = state.dead.find((x) => x.p === p);
    const seen = mine?.seen.filter((x) => x.p === p).pop();
    const mate = mates.find((m) => m.p === p);
    if (d) return `${{ isirik: '🩸 ısırıldı', oy: '🗳️ atıldı', cikti: '🚪 ayrıldı' }[d.how]}${r ? ` · ${ROLE[r].icon} ${ROLE[r].name}` : ''}`;
    if (r) return `${ROLE[r].icon} ${ROLE[r].name}`;
    if (hide) return '';
    if (mate) return '🧛 Vampir dostun';
    if (seen) return seen.vampir ? '🔮 VAMPİR!' : '🔮 vampir değil';
    return '';
  };

  const row = (p: PlayerId) => {
    const can = playing && picking && !!role && canPick(state, me, p, role, mates.map((m) => m.p), mine?.guarded ?? null);
    const voters = state.phase === 'verdict' && state.verdict ? Object.keys(state.verdict.votes).filter((v) => state.verdict!.votes[v] === p) : [];
    const matePick = !hide ? mates.filter((m) => m.pick === p) : [];
    return (
      <button key={p} type="button" class={`prt-person ${pick === p && !(hide && night) ? 'on' : ''} ${isDead(state, p) && !(state.phase === 'verdict' && state.verdict?.out === p) ? 'out' : ''}`} style={pc(people.color(p))} disabled={!can} aria-pressed={pick === p} onClick={() => send({ t: 'pick', p, d: state.day })}>
        <Cube id={p} people={people} icon={isDead(state, p) ? '💀' : undefined} />
        <span>
          <b>{people.name(p)}</b>
          <small>{tag(p) || (picking ? (state.picked.includes(p) ? '✔ seçti' : 'düşünüyor…') : ' ')}</small>
          {matePick.length > 0 && <small>🧛 {matePick.map((m) => people.real(m.p)).join(', ')} bunu istiyor</small>}
          {voters.length > 0 && <small class="vk-votes">🗳️ {voters.map(people.name).join(', ')}</small>}
        </span>
      </button>
    );
  };

  const morning = state.morning;
  const out = state.verdict?.out;

  return (
    <div class={`prt vk ${night ? 'night' : ''}`}>
      <Head title={title} note={`${live_.length} kişi hayatta · başta ${state.vampires} vampir${state.jester ? ', 1 soytarı' : ''}`} end={state.phaseEnd} now={now()} />

      {state.again && state.phase === 'roles' && <p class="note">Oda sahibi değişti, roller yeniden dağıtıldı.</p>}

      {role && state.phase !== 'over' && (
        <div class={`vk-role ${ROLE[role].side}`}>
          {hide ? (
            <b>🂠 Rolün gizli</b>
          ) : (
            <>
              <span class="vk-icon">{ROLE[role].icon}</span>
              <span>
                <b>Rolün: {ROLE[role].name}</b>
                {(state.phase === 'roles' || state.phase === 'night') && <small>{ROLE[role].job}</small>}
              </span>
            </>
          )}
          <button type="button" class="btn small" onClick={() => setHide(!hide)}>
            {hide ? '👁️ Göster' : '🙈 Gizle'}
          </button>
        </div>
      )}

      {state.phase === 'dawn' && morning && (
        <div class="prt-panel center">
          <p class="prt-big">{morning.victim ? `🩸 ${people.real(morning.victim)} bu gece ısırıldı.` : morning.saved ? '🩺 Doktor yetişti, bu gece kimse ölmedi!' : 'Sessiz bir gece.'}</p>
          {morning.victim && state.known[morning.victim] && (
            <p>
              Rolü: {ROLE[state.known[morning.victim]].icon} <b>{ROLE[state.known[morning.victim]].name}</b>
            </p>
          )}
        </div>
      )}
      {(state.phase === 'dawn' || state.phase === 'day') && morning?.gossip && (
        <p class="status">
          🗣️ Köyün dedikodusu: en çok <b>{people.real(morning.gossip)}</b> konuşuluyor.
        </p>
      )}
      {state.phase === 'verdict' && (
        <div class="prt-panel center">
          <p class="prt-big">{out ? `🚪 ${people.real(out)} köyden atıldı.` : '🤷 Köy karar veremedi, kimse gitmedi.'}</p>
          {out && (state.known[out] ? <p>Rolü: {ROLE[state.known[out]].icon} <b>{ROLE[state.known[out]].name}</b></p> : <p class="muted">Rolü gizli kaldı.</p>)}
        </div>
      )}
      {state.phase === 'over' && state.winner && (
        <div class="prt-panel center">
          <p class="prt-big">{{ koy: '🌞 Köy kazandı!', vampir: '🧛 Vampirler kazandı!', soytari: '🤡 Soytarı kazandı!' }[state.winner]}</p>
        </div>
      )}

      {picking && (
        <p class={`status ${playing && pick === null ? 'mine' : ''}`}>
          {!playing
            ? dead && live
              ? 'Elendin, artık herkesin rolünü görüyorsun. İpucu verme! 🤫'
              : 'İzliyorsun.'
            : state.phase === 'vote'
              ? 'Kim köyden atılsın? Oylar birlikte açılacak.'
              : hide
                ? 'Bir isme dokun.'
                : NIGHT_TASK[role ?? 'koylu']}
        </p>
      )}

      <div class="prt-people">{state.players.map(row)}</div>

      {state.phase === 'vote' && playing && (
        <button type="button" class={`btn prt-ready ${pick === '' ? 'primary' : ''}`} onClick={() => send({ t: 'pick', p: '', d: state.day })}>
          🤐 Çekimser kal
        </button>
      )}
      {(state.phase === 'day' || state.phase === 'roles') && playing && (
        <button type="button" class="btn primary prt-ready" disabled={state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
          {state.ready.includes(me) ? `Bekleniyor (${state.ready.length}/${readyNeeded(state)})` : state.phase === 'day' ? `Oylamaya geçelim (${state.ready.length}/${readyNeeded(state)})` : 'Rolümü gördüm ▶'}
        </button>
      )}
      {state.phase === 'day' && dead && live && <p class="status">Elendin. Konuşmayı izle ama ipucu verme! 🤫</p>}
    </div>
  );
}
