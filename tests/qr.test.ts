import { describe, expect, it } from 'vitest';
import { qrCode } from '../src/core/qr';

/** One number per row, base 36. Read back correctly with a real decoder (jsQR), as were codes of every size. */
const LINK_CODE = '3wyur27.20oo7cx.2va96ql.2vau9nh.2vqg7dp.20d08ch.3xbl6yn.8orgg.2mlwgsy.o22n7.3tiv6p3.28h8emo.1rh4lai.2v0xozx.1gzoedb.3exjko2.3jo7em8.2h0peg3.34t7utj.1qu3k1d.3as47gq.1qrpw1z.2otaorn.1qobhqb.22z5vjl.hjvvf.3x85jrp.206fgup.2vnupyy.2vetr19.2vj5rfh.20c5gnm.3xehiqf';

describe('qrCode', () => {
  it('still draws the invite link the way a decoder read it', () => {
    const rows = qrCode('https://tayfundoganay.github.io/miniGameBar/#/ABCD')!;
    expect(rows.map((r) => parseInt(r.map((x) => (x ? 1 : 0)).join(''), 2).toString(36)).join('.')).toBe(LINK_CODE);
  });

  it('grows with the text and gives up when it does not fit', () => {
    expect(qrCode('a')).toHaveLength(21);
    expect(qrCode('a'.repeat(106))).toHaveLength(41);
    expect(qrCode('a'.repeat(107))).toBeNull();
  });
});
