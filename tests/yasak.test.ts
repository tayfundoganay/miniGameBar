import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { READY_MS, act, card, drop, guessed, initTeams, privateView, publicView, restore, result, saysForbidden, tick } from '../src/games/yasak/logic';
import { CARDS } from '../src/games/yasak/cards';

const T = 1_000_000;
const start = () => tick(tick(initTeams([['a', 'b'], ['c', 'd']], createRng(1), 1, T, 99), T), T + READY_MS);

describe('yasak kelime', () => {
  it('cards have five forbidden words', () => {
    expect(CARDS.length).toBeGreaterThanOrEqual(80);
    for (const [, taboo] of CARDS) expect(taboo.length).toBe(5);
  });

  it('spots forbidden words with endings and right guesses', () => {
    expect(saysForbidden('denizde yüzeriz', ['Plaj', 'deniz'])).toBe('deniz');
    expect(saysForbidden('kum ve güneş', ['Plaj', 'deniz'])).toBeNull();
    expect(saysForbidden('uyku tulumunu al', ['uyku tulumu'])).toBe('uyku tulumu');
    expect(guessed('kopekler', 'Köpek')).toBe(true);
    expect(guessed('kedi', 'Köpek')).toBe(false);
  });

  it('describer and rivals see the card, guessers do not', () => {
    const s = start();
    expect(s.phase).toBe('play');
    expect(s.describer).toBe('a');
    expect(privateView(s, 'a')).toEqual(card(s));
    expect(privateView(s, 'c')).toEqual(card(s));
    expect(privateView(s, 'b')).toBeNull();
    expect(publicView(s).deck).toEqual([]);
    expect(restore(publicView(s), 5).deck.length).toBe(CARDS.length);
  });

  it('a right guess scores, a forbidden clue or a buzz scores for the rivals', () => {
    let s = start();
    const word = card(s)!.word;
    expect(act(s, 'c', { t: 'guess', text: word }, T)).toBeNull();
    s = act(s, 'b', { t: 'guess', text: word }, T)!;
    expect(s.score).toEqual([1, 0]);
    s = act(s, 'a', { t: 'clue', text: `bu bir ${card(s)!.taboo[0]}` }, T)!;
    expect(s.score).toEqual([1, 1]);
    s = act(s, 'c', { t: 'buzz' }, T)!;
    expect(s.score).toEqual([1, 2]);
    s = act(s, 'a', { t: 'pass' }, T)!;
    expect(s.passes).toBe(2);
    expect(s.done.map((d) => d.kind)).toEqual(['ok', 'taboo', 'taboo', 'pass']);
  });

  it('turns alternate, everyone describes, then the game ends', () => {
    let s = start();
    const seen: string[] = [];
    let t = T + READY_MS;
    while (s.phase !== 'over') {
      if (s.phase === 'ready' || !seen.length || seen[seen.length - 1] !== s.describer) seen.push(s.describer!);
      s = tick(s, (t += 80_000));
    }
    expect(new Set(seen)).toEqual(new Set(['a', 'b', 'c', 'd']));
    expect(result(s)).not.toBeNull();
    expect(drop(drop(start(), 'c', T), 'd', T).phase).toBe('over');
  });
});
