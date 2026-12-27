import { describe, expect, it } from 'vitest';

/** Things that work elsewhere but break or annoy in Safari on iPhones. */

const files = import.meta.glob<string>('../src/**/*.{ts,tsx,css}', { query: '?raw', import: 'default', eager: true });
const lines = (ext: RegExp) =>
  Object.entries(files)
    .filter(([f]) => ext.test(f))
    .flatMap(([f, code]) => code.split('\n').map((text, i) => ({ at: `${f}:${i + 1}`, text })));

describe('Safari', () => {
  it('reads the sources', () => {
    expect(lines(/\.css$/).some((l) => l.text.includes(':hover'))).toBe(true);
    expect(lines(/games.*\.css$/).some((l) => l.text.includes('svh'))).toBe(true);
  });

  it('has no regex lookbehind: Safari before 16.4 cannot load the script at all', () => {
    expect(lines(/\.tsx?$/).filter((l) => /\(\?<[=!]/.test(l.text)).map((l) => l.at)).toEqual([]);
  });

  it('keeps :hover for devices that can hover: a tapped cell would stay lit', () => {
    expect(lines(/\.css$/).filter((l) => l.text.includes(':hover') && !l.text.includes('@media (hover: hover)')).map((l) => l.at)).toEqual([]);
  });

  it('sizes boards with svh, not vh, which is taller than the visible screen', () => {
    expect(lines(/games.*\.css$/).filter((l) => /\dvh\b/.test(l.text)).map((l) => l.at)).toEqual([]);
  });
});
