import { describe, expect, it } from 'vitest';
import { codeFromText } from '../src/ui/session';

describe('room code box', () => {
  it('takes a typed code', () => {
    expect(codeFromText('nzr')).toBe('NZR');
    expect(codeFromText(' nz-rc ')).toBe('NZRC');
  });

  it('takes the code out of a pasted invite link', () => {
    expect(codeFromText('https://tayfundoganay.github.io/miniGameBar/#/NZRC')).toBe('NZRC');
    expect(codeFromText('Oda NZRC – gel, oynayalım! https://ornek.com/#/nzrc')).toBe('NZRC');
  });
});
