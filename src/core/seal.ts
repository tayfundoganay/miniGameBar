/**
 * End-to-end sealing of private game info (a player's cards, their secret
 * word or role).
 *
 * Realtime broadcast reaches everyone in the room, so a message "for player X"
 * used to be readable by anyone who opened the browser console. Now each page
 * makes an ECDH key pair when it joins and puts the public half in presence.
 * The host derives a shared AES-GCM key with each player and seals that
 * player's private info with it; only that player can open it.
 *
 * The host itself still knows every secret (it runs the game), so this stops
 * other players from peeking, not the host.
 */

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;

/** A sealed message: base64 IV and ciphertext. */
export interface SealedBox {
  iv: string;
  ct: string;
}

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** WebCrypto is only there on https (and localhost); plain-http LAN testing falls back to unsealed. */
export function canSeal(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle;
}

export class Sealer {
  private shared = new Map<string, Promise<CryptoKey>>();

  private constructor(
    private priv: CryptoKey,
    /** Our public key (base64, raw P-256 point), shared through presence. */
    readonly publicKey: string,
  ) {}

  static async create(): Promise<Sealer> {
    const pair = await crypto.subtle.generateKey(ECDH, false, ['deriveKey']);
    const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
    return new Sealer(pair.privateKey, toB64(raw));
  }

  /** The AES key shared with the owner of `theirKey` (cached). */
  private keyFor(theirKey: string): Promise<CryptoKey> {
    let k = this.shared.get(theirKey);
    if (!k) {
      k = crypto.subtle
        .importKey('raw', fromB64(theirKey), ECDH, false, [])
        .then((pub) => crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, this.priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
      k.catch(() => this.shared.delete(theirKey));
      this.shared.set(theirKey, k);
    }
    return k;
  }

  /** Seals `data` (JSON) for the owner of `theirKey`. `aad` binds it to its context (recipient, round). */
  async seal(theirKey: string, data: unknown, aad: string): Promise<SealedBox> {
    const key = await this.keyFor(theirKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(data ?? null));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) }, key, plain);
    return { iv: toB64(iv), ct: toB64(ct) };
  }

  /** Opens a box sealed by the owner of `theirKey`. Throws if it was not sealed for us or was changed. */
  async open(theirKey: string, box: SealedBox, aad: string): Promise<unknown> {
    const key = await this.keyFor(theirKey);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64(box.iv), additionalData: new TextEncoder().encode(aad) },
      key,
      fromB64(box.ct),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  }
}
