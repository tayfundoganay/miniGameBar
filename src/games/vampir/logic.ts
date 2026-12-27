import { createRng, pick, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Vampir Köylü: the classic hidden-role party game. At night the vampires
 * choose a victim, the doctor protects someone and the seer looks at one
 * identity; by day the village talks and votes somebody out. Everybody taps a
 * name at night (villagers name a suspect), so nobody is given away by being
 * busy, and the villagers' favourite suspect becomes the morning's gossip.
 */

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 12;
export const ROLES_MS = 15_000;
export const NIGHT_MS = 30_000;
export const DAWN_MS = 9_000;
export const VOTE_MS = 30_000;
export const VERDICT_MS = 10_000;
/** Discussion time per level. */
export const DAY_MS = [120_000, 100_000, 80_000];

export type Role = 'vampir' | 'doktor' | 'gozcu' | 'koylu' | 'soytari';
export type Side = 'koy' | 'vampir' | 'soytari';

export const ROLE: Record<Role, { icon: string; name: string; side: Side; job: string }> = {
  vampir: { icon: '🧛', name: 'Vampir', side: 'vampir', job: 'Her gece birini ısır, gündüz masum görün. Köylülerle sayınız eşitlenince kazanırsınız.' },
  doktor: { icon: '🩺', name: 'Doktor', side: 'koy', job: 'Her gece birini koru; ısırılırsa kurtulur. Aynı kişiyi iki gece üst üste koruyamazsın.' },
  gozcu: { icon: '🔮', name: 'Gözcü', side: 'koy', job: 'Her gece birinin vampir olup olmadığını öğren. Bildiğini söylerken dikkat et!' },
  koylu: { icon: '🧑‍🌾', name: 'Köylü', side: 'koy', job: 'Gece kimden şüphelendiğini fısılda, gündüz konuş ve vampiri oyla.' },
  soytari: { icon: '🤡', name: 'Soytarı', side: 'soytari', job: 'Tek derdin oylamayla köyden atılmak. Kendini belli etmeden şüphe çek!' },
};

export interface Death {
  p: PlayerId;
  how: 'isirik' | 'oy' | 'cikti';
  day: number;
}

export interface VampirState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  dead: Death[];
  day: number;
  phase: 'roles' | 'night' | 'dawn' | 'day' | 'vote' | 'verdict' | 'over';
  phaseEnd: number;
  /** Null in the public copy until the game is over. */
  roles: Record<PlayerId, Role> | null;
  /** Roles everybody knows (the dead, except at Efsane). */
  known: Record<PlayerId, Role>;
  vampires: number;
  jester: boolean;
  /** Night choices or sealed votes ('' = nobody). Null in the public copy. */
  picks: Record<PlayerId, PlayerId> | null;
  picked: PlayerId[];
  /** What the seer has learned. Null in the public copy. */
  seen: { p: PlayerId; vampir: boolean }[] | null;
  /** Whom the doctor protected last night. Null in the public copy. */
  guarded: PlayerId | null;
  /** This morning: the victim (null when nobody died), whether the doctor saved someone, and the villagers' suspect. */
  morning: { victim: PlayerId | null; saved: boolean; gossip: PlayerId | null } | null;
  verdict: { votes: Record<PlayerId, PlayerId>; out: PlayerId | null } | null;
  ready: PlayerId[];
  winner: Side | null;
  /** True after a new host had to deal the roles again. */
  again: boolean;
}

export type VampirAction = { t: 'pick'; p: PlayerId | ''; d: number } | { t: 'ready' };

export const isDead = (s: VampirState, p: PlayerId) => s.dead.some((d) => d.p === p);
export const alive = (s: VampirState) => s.players.filter((p) => !isDead(s, p));

export const vampireCount = (n: number) => (n <= 6 ? 1 : n <= 9 ? 2 : 3);

export function rolesFor(n: number, level: number): Role[] {
  const out: Role[] = [...Array<Role>(vampireCount(n)).fill('vampir'), 'doktor', 'gozcu'];
  if (level >= 1 && n >= 6) out.push('soytari');
  while (out.length < n) out.push('koylu');
  return out;
}

function deal(s: VampirState, now: number): VampirState {
  const live = s.players.filter((p) => !s.gone.includes(p));
  const list = shuffle(createRng(secretSeed()), rolesFor(live.length, s.level));
  return {
    ...s,
    dead: s.gone.map((p) => ({ p, how: 'cikti', day: 0 })),
    day: 1,
    phase: 'roles',
    phaseEnd: now ? now + ROLES_MS : 0,
    roles: Object.fromEntries(live.map((p, i) => [p, list[i]])),
    known: {},
    vampires: vampireCount(live.length),
    jester: list.includes('soytari'),
    picks: {},
    picked: [],
    seen: [],
    guarded: null,
    morning: null,
    verdict: null,
    ready: [],
    winner: null,
  };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0): VampirState {
  const base = { level: DAY_MS[level] ? level : 1, players: players.slice(), gone: [], again: false } as unknown as VampirState;
  return deal(base, now);
}

/** Who may be tapped by `by` in the current phase. */
export function canPick(s: VampirState, by: PlayerId, target: PlayerId, role: Role | undefined, mates: PlayerId[], guarded: PlayerId | null): boolean {
  if (isDead(s, by) || isDead(s, target) || !s.players.includes(target)) return false;
  if (s.phase === 'vote') return target !== by;
  if (s.phase !== 'night') return false;
  if (role === 'doktor') return target !== guarded;
  if (role === 'vampir') return target !== by && !mates.includes(target);
  return target !== by;
}

/** The most named player; ties are broken by `rng`, or give null without one. */
function favourite(names: PlayerId[], rng?: Rng): PlayerId | null {
  const tally = new Map<PlayerId, number>();
  for (const n of names) if (n) tally.set(n, (tally.get(n) ?? 0) + 1);
  const most = Math.max(0, ...tally.values());
  const top = [...tally.keys()].filter((k) => tally.get(k) === most);
  if (!top.length) return null;
  return top.length === 1 ? top[0] : rng ? pick(rng, top) : null;
}

function kill(s: VampirState, p: PlayerId, how: Death['how']): VampirState {
  const role = s.roles?.[p];
  return {
    ...s,
    dead: [...s.dead, { p, how, day: s.day }],
    known: role && s.level < 2 ? { ...s.known, [p]: role } : s.known,
  };
}

function over(s: VampirState, winner: Side): VampirState {
  return { ...s, phase: 'over', phaseEnd: 0, winner, known: { ...s.roles } };
}

function winnerOf(s: VampirState): Side | null {
  const live = alive(s);
  const v = live.filter((p) => s.roles![p] === 'vampir').length;
  if (v === 0) return 'koy';
  return v >= live.length - v ? 'vampir' : null;
}

function startNight(s: VampirState, now: number): VampirState {
  return { ...s, phase: 'night', phaseEnd: now + NIGHT_MS, picks: {}, picked: [], ready: [], morning: null, verdict: null };
}

function endNight(s: VampirState, now: number): VampirState {
  const rng = createRng(secretSeed());
  const roles = s.roles!;
  const live = alive(s);
  const of = (r: Role) => live.filter((p) => roles[p] === r);
  const picks = s.picks ?? {};
  // Vampires who overslept still get hungry.
  const target = favourite(of('vampir').map((p) => picks[p]), rng) ?? pick(rng, live.filter((p) => roles[p] !== 'vampir'));
  const guarded = of('doktor').map((p) => picks[p]).find(Boolean) ?? null;
  const looked = of('gozcu').map((p) => picks[p]).find(Boolean);
  const gossip = favourite([...of('koylu'), ...of('soytari')].map((p) => picks[p]));
  const saved = guarded === target;
  let t: VampirState = {
    ...s,
    guarded,
    seen: looked ? [...(s.seen ?? []), { p: looked, vampir: roles[looked] === 'vampir' }] : s.seen,
    morning: { victim: saved ? null : target, saved, gossip },
    picks: {},
    picked: [],
    phase: 'dawn',
    phaseEnd: now + DAWN_MS,
  };
  if (!saved) t = kill(t, target, 'isirik');
  return t;
}

function endVote(s: VampirState, now: number): VampirState {
  const votes = Object.fromEntries(alive(s).map((p) => [p, s.picks?.[p] ?? '']));
  const out = favourite(Object.values(votes));
  const n = Object.values(votes).filter((v) => v === out).length;
  const blank = Object.values(votes).filter((v) => !v).length;
  const gone = out && n > blank ? out : null;
  const t: VampirState = { ...s, verdict: { votes, out: gone }, picks: {}, picked: [], phase: 'verdict', phaseEnd: now + VERDICT_MS };
  return gone ? kill(t, gone, 'oy') : t;
}

function next(s: VampirState, now: number): VampirState {
  switch (s.phase) {
    case 'roles':
      return startNight(s, now);
    case 'night':
      return endNight(s, now);
    case 'dawn': {
      const w = winnerOf(s);
      return w ? over(s, w) : { ...s, phase: 'day', phaseEnd: now + DAY_MS[s.level], ready: [] };
    }
    case 'day':
      return { ...s, phase: 'vote', phaseEnd: now + VOTE_MS, picks: {}, picked: [], ready: [] };
    case 'vote':
      return endVote(s, now);
    case 'verdict': {
      const out = s.verdict?.out;
      if (out && s.roles![out] === 'soytari') return over(s, 'soytari');
      const w = winnerOf(s);
      return w ? over(s, w) : startNight({ ...s, day: s.day + 1 }, now);
    }
    default:
      return s;
  }
}

/** How many "hazır" it takes to end the talk early. */
export const readyNeeded = (s: VampirState) => (s.phase === 'day' ? Math.ceil((alive(s).length * 2) / 3) : alive(s).length);

function advance(s: VampirState, now: number): VampirState {
  if ((s.phase === 'night' || s.phase === 'vote') && s.picks && alive(s).every((p) => s.picked.includes(p))) return next(s, now);
  if ((s.phase === 'roles' || s.phase === 'day') && s.ready.length >= readyNeeded(s)) return next(s, now);
  return s;
}

export function act(s: VampirState, by: PlayerId, a: VampirAction, now = 0): VampirState | null {
  if (!a || !s.roles || isDead(s, by) || !s.players.includes(by)) return null;
  if (a.t === 'ready') {
    if ((s.phase !== 'roles' && s.phase !== 'day') || s.ready.includes(by)) return null;
    return advance({ ...s, ready: [...s.ready, by] }, now);
  }
  if (a.t === 'pick') {
    if ((s.phase !== 'night' && s.phase !== 'vote') || !s.picks || a.d !== s.day) return null;
    if (a.p === '') {
      if (s.phase !== 'vote') return null;
    } else {
      const mates = s.players.filter((p) => s.roles![p] === 'vampir');
      if (!canPick(s, by, a.p, s.roles[by], mates, s.guarded)) return null;
    }
    const picked = s.picked.includes(by) ? s.picked : [...s.picked, by];
    return advance({ ...s, picks: { ...s.picks, [by]: a.p }, picked }, now);
  }
  return null;
}

export function tick(s: VampirState, now: number): VampirState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + ROLES_MS };
  return now < s.phaseEnd ? s : next(s, now);
}

export function drop(s: VampirState, id: PlayerId, now: number): VampirState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const not = (p: PlayerId) => p !== id;
  let t: VampirState = { ...s, gone: [...s.gone, id], ready: s.ready.filter(not) };
  if (t.phase === 'over' || isDead(s, id)) return t;
  t = kill(t, id, 'cikti');
  if (t.picks) {
    // Whoever had tapped the leaver chooses again.
    const picks = Object.fromEntries(Object.entries(t.picks).filter(([p, v]) => p !== id && v !== id));
    t = { ...t, picks, picked: t.picked.filter((p) => p in picks) };
  }
  const w = t.roles ? winnerOf(t) : null;
  return w ? over(t, w) : advance(t, now);
}

export function result(s: VampirState): GameResult | null {
  if (s.phase !== 'over' || !s.winner || !s.roles) return null;
  const stay = s.players.filter((p) => !s.gone.includes(p));
  const won = stay.filter((p) => ROLE[s.roles![p]].side === s.winner);
  const lost = stay.filter((p) => !won.includes(p));
  const summary = { koy: '🌞 Köy kurtuldu, vampir kalmadı!', vampir: '🧛 Gece vampirlerin: köy düştü!', soytari: '🤡 Soytarı herkesi kandırdı!' }[s.winner];
  return { ranking: [won, lost, s.gone.slice()].filter((g) => g.length), summary };
}

export const publicView = (s: VampirState): VampirState => (s.phase === 'over' ? { ...s, picks: null } : { ...s, roles: null, picks: null, seen: null, guarded: null });

export interface VampirSecret {
  role: Role;
  pick: PlayerId | '' | null;
  /** Vampires: the other vampires and whom they tapped. */
  mates: { p: PlayerId; pick: PlayerId | null }[];
  seen: { p: PlayerId; vampir: boolean }[];
  guarded: PlayerId | null;
  /** The dead watch with all cards open. */
  all: Record<PlayerId, Role> | null;
}

export function privateView(s: VampirState, id: PlayerId): VampirSecret | null {
  const role = s.roles?.[id];
  if (!s.roles || !role) return null;
  const roles = s.roles;
  return {
    role,
    pick: s.picks?.[id] ?? null,
    mates: role === 'vampir' ? s.players.filter((p) => p !== id && roles[p] === 'vampir').map((p) => ({ p, pick: s.phase === 'night' ? (s.picks?.[p] ?? null) : null })) : [],
    seen: role === 'gozcu' ? (s.seen ?? []) : [],
    guarded: role === 'doktor' ? s.guarded : null,
    all: isDead(s, id) ? roles : null,
  };
}

/** Roles left with the old host: everybody still here gets a new one and the first night starts over. */
export function restore(pub: VampirState): VampirState {
  if (pub.roles || pub.phase === 'over') return pub;
  return { ...deal(pub, 0), again: true };
}
