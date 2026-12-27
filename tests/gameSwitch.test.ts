import { describe, expect, it } from 'vitest';
import { GAMES } from '../src/games/registry';
import { GameSwitches, activeGames, tournamentGames, tournamentKey, type RemoteSwitches } from '../src/net/gameSwitch';
import sql from '../supabase/game_switches.sql?raw';

function memoryKV() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

function fakeRemote(password = 'gizli123') {
  const off = new Set<string>();
  let fail = false;
  const remote: RemoteSwitches = {
    async disabled() {
      if (fail) throw new Error('down');
      return [...off];
    },
    async checkPassword(pw) {
      return pw === password;
    },
    async set(pw, id, enabled) {
      if (pw !== password) throw new Error('Yönetim şifresi yanlış');
      if (enabled) off.delete(id);
      else off.add(id);
    },
  };
  return { remote, off, setFail: (v: boolean) => (fail = v) };
}

describe('activeGames', () => {
  it('drops switched-off games and keeps the order', () => {
    const off = new Set([GAMES[0].id, GAMES[2].id]);
    const out = activeGames(GAMES, off);
    expect(out).toHaveLength(GAMES.length - 2);
    expect(out[0]).toBe(GAMES[1]);
    expect(out.some((g) => off.has(g.id))).toBe(false);
  });
});

describe('GameSwitches', () => {
  it('loads the list from the server and caches it on the device', async () => {
    const { remote, off } = fakeRemote();
    off.add('dortle');
    const kv = memoryKV();
    const sw = new GameSwitches(remote, kv);
    let calls = 0;
    sw.subscribe(() => calls++);
    await sw.refresh();
    expect(sw.isEnabled('dortle')).toBe(false);
    expect(sw.isEnabled('kule')).toBe(true);
    expect(calls).toBe(1);
    // A new page starts from the cached list before the server answers.
    expect(new GameSwitches(remote, kv).isEnabled('dortle')).toBe(false);
  });

  it('keeps the cached list when the server is down', async () => {
    const { remote, setFail } = fakeRemote();
    const kv = memoryKV();
    kv.setItem('mgb.disabledGames', JSON.stringify(['kule']));
    setFail(true);
    const sw = new GameSwitches(remote, kv);
    await sw.refresh();
    expect(sw.isEnabled('kule')).toBe(false);
  });

  it('only changes with the right password', async () => {
    const { remote, off } = fakeRemote();
    const sw = new GameSwitches(remote, memoryKV());
    expect(await sw.checkPassword('yanlis')).toBe(false);
    await expect(sw.set('yanlis', 'kule', false)).rejects.toThrow();
    expect(sw.isEnabled('kule')).toBe(true);
    await sw.set('gizli123', 'kule', false);
    expect(off.has('kule')).toBe(true);
    expect(sw.isEnabled('kule')).toBe(false);
    await sw.set('gizli123', 'kule', true);
    expect(sw.isEnabled('kule')).toBe(true);
  });

  it('refreshes at most once a minute unless forced', async () => {
    const { remote, off } = fakeRemote();
    let now = 0;
    const sw = new GameSwitches(remote, memoryKV(), () => now);
    await sw.refresh();
    off.add('mayin');
    await sw.refresh();
    expect(sw.isEnabled('mayin')).toBe(true);
    await sw.refresh(true);
    expect(sw.isEnabled('mayin')).toBe(false);
    off.delete('mayin');
    now = 61_000;
    await sw.refresh();
    expect(sw.isEnabled('mayin')).toBe(true);
  });

  it('without a server the list is kept on this device and needs no password', async () => {
    const kv = memoryKV();
    const sw = new GameSwitches(null, kv);
    expect(sw.hasServer).toBe(false);
    expect(await sw.checkPassword('')).toBe(true);
    await sw.set('', 'yilan', false);
    expect(new GameSwitches(null, kv).isEnabled('yilan')).toBe(false);
  });
});

describe('tournament games', () => {
  it('leaves out switched-off, taken-out and adults-only games', () => {
    const [a, b, c, d] = GAMES;
    const off = new Set([a.id, tournamentKey(b.id)]);
    expect(tournamentGames([a, b, { ...c, adult: true }, d], off)).toEqual([d]);
    // Taking a game out of tournaments does not switch it off.
    expect(activeGames([a, b, c, d], off)).toEqual([b, c, d]);
  });

  it('takes many games out and puts them back, with the right password only', async () => {
    const { remote, off } = fakeRemote();
    const sw = new GameSwitches(remote, memoryKV());
    const games = GAMES.filter((g) => !g.adult);
    const ids = games.map((g) => g.id);
    await expect(sw.setTournament('yanlis', ids, false)).rejects.toThrow();
    expect(tournamentGames(GAMES, sw.disabled)).toHaveLength(games.length);
    await sw.setTournament('gizli123', ids, false);
    expect(off.size).toBe(ids.length);
    expect(tournamentGames(GAMES, sw.disabled)).toEqual([]);
    expect(sw.isEnabled(ids[0])).toBe(true);
    await sw.setTournament('gizli123', [ids[0]], true);
    expect(tournamentGames(GAMES, sw.disabled)).toEqual([games[0]]);
  });

  it('keeps the changes that were saved when one fails', async () => {
    const { remote } = fakeRemote();
    const flaky: RemoteSwitches = {
      ...remote,
      set: (pw, id, on) => (id === tournamentKey('kule') ? Promise.reject(new Error('down')) : remote.set(pw, id, on)),
    };
    const sw = new GameSwitches(flaky, memoryKV());
    await expect(sw.setTournament('gizli123', ['dortle', 'kule'], false)).rejects.toThrow('down');
    expect([...sw.disabled]).toEqual([tournamentKey('dortle')]);
  });
});

describe('game_switches.sql', () => {
  it('anyone reads, only the password functions write', () => {
    expect(sql).toMatch(/grant select on public\.game_switches to anon/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*game_switches/);
    expect(sql).toMatch(/revoke all on public\.admin_secret from anon/);
    expect(sql).toMatch(/security definer/);
  });
  it('never holds a real password (it is set in the Supabase SQL Editor only)', () => {
    expect(sql).toMatch(/pw text := 'SIFRENI_YAZ';/);
  });
  it('every game id fits the id check', () => {
    for (const g of GAMES) {
      expect(g.id).toMatch(/^[a-z0-9_-]{1,32}$/);
      expect(tournamentKey(g.id)).toMatch(/^[a-z0-9_-]{1,32}$/);
    }
  });
});
