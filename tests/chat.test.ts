import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_KEEP, CHAT_MAX_LEN, RateLimiter, mergeChat, parseChat, type ChatMessage } from '../src/core/chat';
import { RoomController } from '../src/core/room';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

describe('chat helpers', () => {
  it('rate limiter enforces gap and burst', () => {
    const r = new RateLimiter(3, 10_000, 500);
    expect(r.take(0)).toBe(0);
    expect(r.take(100)).toBe(400);
    expect(r.take(600)).toBe(0);
    expect(r.take(1200)).toBe(0);
    expect(r.take(2000)).toBe(8000);
    expect(r.take(10_001)).toBe(0);
  });

  it('parses and cleans incoming lines', () => {
    expect(parseChat('a', { n: 1, name: 'A', text: '  selam   millet ', at: 5 })).toEqual({ id: 'a:1', from: 'a', name: 'A', text: 'selam millet', at: 5 });
    expect(parseChat('a', { n: 1, name: 'A', text: 'x'.repeat(500), at: 5 })?.text.length).toBe(CHAT_MAX_LEN);
    expect(parseChat('a', { n: 1, text: '   ' })).toBeNull();
    expect(parseChat('a', { text: 'hi' })).toBeNull();
    expect(parseChat('a', 'hi')).toBeNull();
  });

  it('merges without duplicates, in time order, capped', () => {
    const m = (id: string, at: number): ChatMessage => ({ id, from: 'a', name: 'A', text: id, at });
    let list = mergeChat([], [m('1', 10), m('2', 20)]);
    list = mergeChat(list, [m('2', 20), m('0', 5)]);
    expect(list.map((x) => x.id)).toEqual(['0', '1', '2']);
    const same = mergeChat(list, [m('1', 10)]);
    expect(same).toBe(list);
    const many = Array.from({ length: CHAT_KEEP + 20 }, (_, i) => m(`k${i}`, 100 + i));
    const capped = mergeChat(list, many);
    expect(capped.length).toBe(CHAT_KEEP);
    expect(capped[capped.length - 1].id).toBe(`k${CHAT_KEEP + 19}`);
  });
});

describe('room chat', () => {
  let transport: MemoryTransport;
  let clock = 1_000_000;
  const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
  async function join(id: string) {
    clock += 10;
    const me = { id, name: id.toUpperCase(), joinedAt: clock };
    const link = await transport.connect('CHAT', me);
    return new RoomController(link, me, 'CHAT', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
  }
  beforeEach(() => {
    vi.useFakeTimers();
    transport = new MemoryTransport();
  });
  afterEach(() => vi.useRealTimers());

  it('delivers lines to everyone and gives newcomers recent history', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    expect(b.sendChat('  merhaba  ').ok).toBe(true);
    await settle(1000);
    expect(a.sendChat('selam').ok).toBe(true);
    await settle();
    expect(a.snapshot().chat.map((m) => m.text)).toEqual(['merhaba', 'selam']);
    expect(b.snapshot().chat.map((m) => m.text)).toEqual(['merhaba', 'selam']);
    const c = await join('c');
    await settle();
    expect(c.snapshot().chat.map((m) => `${m.from}:${m.text}`)).toEqual(['b:merhaba', 'a:selam']);
  });

  it('rejects empty and too-fast lines', async () => {
    const a = await join('a');
    await settle();
    expect(a.sendChat('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(a.sendChat('1').ok).toBe(true);
    const fast = a.sendChat('2');
    expect(fast.ok).toBe(false);
    expect(!fast.ok && fast.reason).toBe('slow');
  });

  it('drops spam from a peer that skips the client limit', async () => {
    const a = await join('a');
    await settle();
    const me = { id: 'x', name: 'X', joinedAt: ++clock };
    const raw = await transport.connect('CHAT', me);
    await settle();
    for (let n = 1; n <= 30; n++) raw.send('chat', { n, name: 'X', text: `spam ${n}`, at: Date.now() });
    await settle();
    expect(a.snapshot().chat.length).toBe(8);
  });

  it('pauses room chat while a game with its own chat is played', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.selectGame('karala');
    a.start();
    await settle();
    expect(a.getState()?.phase).toBe('playing');
    expect(b.sendChat('cevap elma')).toEqual({ ok: false, reason: 'paused' });
    a.backToLobby();
    await settle();
    expect(b.sendChat('tamam').ok).toBe(true);
  });
});
