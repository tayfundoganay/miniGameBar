import { describe, expect, it } from 'vitest';

const sheets = import.meta.glob('../src/games/*/style.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('game style sheets', () => {
  // All styles are loaded together, so a shared name lets one game reshape another game's board.
  it('never share a canvas class', () => {
    const owner: Record<string, string> = {};
    expect(Object.keys(sheets).length).toBeGreaterThan(50);
    for (const [file, css] of Object.entries(sheets))
      for (const [name] of css.matchAll(/\.[\w-]+-canvas\b/g)) {
        expect(owner[name] ?? file, name).toBe(file);
        owner[name] = file;
      }
  });
});
