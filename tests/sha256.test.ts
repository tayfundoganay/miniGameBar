import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/core/sha256';

async function reference(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

describe('sha256', () => {
  it('matches WebCrypto for various lengths and unicode', async () => {
    for (const s of ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'x'.repeat(1000), 'Şiğüçö ⚓ 🚢']) {
      expect(sha256(s)).toBe(await reference(s));
    }
  });
});
