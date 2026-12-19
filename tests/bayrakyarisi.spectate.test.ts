import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIRROR_MAX_DEPTH, MIRROR_MAX_NODES, MIRROR_MAX_TEXT, capture, clean, type DomLike } from '../src/core/mirror';
import { RoomController, STREAM_MAX_CHARS } from '../src/core/room';
import { readFrame } from '../src/games/bayrakyarisi/View';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

/** A tiny stand-in for DOM nodes. */
const text = (s: string): DomLike => ({ nodeType: 3, textContent: s });
function el(tag: string, attrs: Record<string, string> = {}, ...kids: DomLike[]): DomLike {
  return {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    textContent: null,
    childNodes: kids,
    getAttribute: (n) => attrs[n] ?? null,
    hasAttribute: (n) => n in attrs,
  };
}

describe('screen mirroring', () => {
  it('captures layout, classes, styles and text of a game view', () => {
    const root = el(
      'div',
      {},
      el('div', { class: 'hedef' }, el('div', { class: 'hh-score' }, el('span', {}, text('12')), text(' puan'))),
      el('div', { class: 'hd-target', style: 'left: 40%; top: 20%; --r: 0.6' }),
      el('button', { class: 'hh-key', disabled: '' }, text('7')),
    );
    expect(capture(root)).toEqual([
      { t: 'div', c: 'hedef', k: [{ t: 'div', c: 'hh-score', k: [{ t: 'span', k: ['12'] }, ' puan'] }] },
      { t: 'div', c: 'hd-target', s: 'left: 40%; top: 20%; --r: 0.6' },
      { t: 'button', c: 'hh-key', d: 1, k: ['7'] },
    ]);
  });

  it('leaves out anything that could load or run something', () => {
    const root = el(
      'div',
      {},
      el('script', {}, text('alert(1)')),
      el('img', { src: 'x' }),
      el('a', { href: 'javascript:alert(1)' }, text('link')),
      el('div', { style: 'background: url(https://evil.example/x.png)', class: 'ok"><img' }, text('safe')),
    );
    expect(capture(root)).toEqual([{ t: 'div', k: ['safe'] }]);
  });

  it('rebuilds a received frame with allowed content only', () => {
    const evil = [
      { t: 'div', c: 'hedef', onclick: 'alert(1)', k: ['hi', { t: 'img', s: 'x' }, { t: 'span', s: 'color: red' }] },
      { t: 'iframe', k: ['x'] },
      { t: 'div', s: 'background-image: URL ("x")' },
      { t: 'div', s: 'width: expression(alert(1))' },
      { t: 'div', s: 'content: "\\61"' },
      { t: 'button', d: true, k: [42, null, ['nested'], 'ok'] },
      'x'.repeat(MIRROR_MAX_TEXT + 50),
      { t: { toString: () => 'div' } },
    ];
    expect(clean(evil)).toEqual([
      { t: 'div', c: 'hedef', k: ['hi', { t: 'span', s: 'color: red' }] },
      { t: 'div' },
      { t: 'div' },
      { t: 'div' },
      { t: 'button', k: ['ok'] },
      'x'.repeat(MIRROR_MAX_TEXT),
    ]);
    expect(clean('<div>')).toBeNull();
    expect(clean({ t: 'div' })).toBeNull();
  });

  it('caps size and depth', () => {
    const many = Array.from({ length: MIRROR_MAX_NODES * 3 }, () => ({ t: 'span', k: ['a'] }));
    const count = (ns: any[]): number => ns.reduce((n, x) => n + 1 + (typeof x === 'string' ? 0 : count(x.k ?? [])), 0);
    expect(count(clean(many)!)).toBeLessThanOrEqual(MIRROR_MAX_NODES + 1);
    let deep: any = 'bottom';
    for (let i = 0; i < MIRROR_MAX_DEPTH * 3; i++) deep = { t: 'div', k: [deep] };
    const depth = (n: any): number => (typeof n === 'string' || !n.k ? 1 : 1 + depth(n.k[0]));
    expect(depth(clean([deep])![0])).toBeLessThanOrEqual(MIRROR_MAX_DEPTH);
  });

  it('accepts relay frames only with a leg number and a valid tree', () => {
    expect(readFrame({ leg: 2, f: [{ t: 'div', k: ['3'] }] })).toEqual({ leg: 2, f: [{ t: 'div', k: ['3'] }] });
    expect(readFrame({ leg: '2', f: [] })).toBeNull();
    expect(readFrame({ leg: 1.5, f: [] })).toBeNull();
    expect(readFrame({ leg: 1, f: 'x' })).toBeNull();
    expect(readFrame(null)).toBeNull();
  });
});

describe('live frames in a room', () => {
  let transport: MemoryTransport;
  let clock = 1_000_000;
  async function join(id: string) {
    clock += 10;
    const me = { id, name: id.toUpperCase(), joinedAt: clock };
    const link = await transport.connect('ABCD', me);
    return new RoomController(link, me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
  }
  const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);

  beforeEach(() => {
    vi.useFakeTimers();
    transport = new MemoryTransport();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reach the other players of the round, peer to peer, and only from its participants', async () => {
    const rooms: Record<string, RoomController> = {};
    for (const id of ['a', 'b', 'c', 'd']) {
      rooms[id] = await join(id);
      await settle();
    }
    rooms.a.selectGame('bayrakyarisi');
    rooms.a.start();
    await settle(500);
    expect(rooms.c.getState()!.phase).toBe('playing');
    // Someone who came in after the start watches but is not a participant.
    rooms.e = await join('e');
    await settle();

    const got: Record<string, [string, unknown][]> = {};
    for (const [id, r] of Object.entries(rooms)) r.onStream((from, data) => (got[id] ??= []).push([from, data]));

    const frame = { leg: 0, f: [{ t: 'div', k: ['5'] }] };
    rooms.b.sendStream(frame);
    rooms.e.sendStream({ leg: 0, f: ['fake'] });
    rooms.c.sendStream({ leg: 0, f: ['x'.repeat(STREAM_MAX_CHARS)] });
    await settle();

    for (const id of ['a', 'c', 'd', 'e']) expect(got[id]).toEqual([['b', frame]]);
    expect(got.b).toBeUndefined();
    // Frames are not part of the shared state.
    expect(JSON.stringify(rooms.d.getState())).not.toContain('"5"');

    // After the round is over (back in the lobby) frames are ignored.
    rooms.a.backToLobby();
    await settle();
    rooms.b.sendStream(frame);
    await settle();
    expect(got.c).toHaveLength(1);
  });
});
