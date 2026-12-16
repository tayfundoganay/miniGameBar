const ALPHABET = 'ABCDEFGHJKLMNPRSTUVYZ'; // no look-alikes (I/O/Q/W/X)

export function newRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return code;
}

export function normalizeCode(input: string): string {
  return input
    .toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I')
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

/** Per-tab player id: reloading keeps your seat, a second tab is a second player. */
export function playerId(): string {
  let id = sessionStorage.getItem('mgb.id');
  if (!id) {
    id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    sessionStorage.setItem('mgb.id', id);
  }
  return id;
}

export function savedName(): string {
  return localStorage.getItem('mgb.name') ?? '';
}

export function saveName(name: string): void {
  localStorage.setItem('mgb.name', name);
}

export function cleanName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, 16);
}

export function codeFromHash(): string {
  return normalizeCode(location.hash.replace(/^#\/?/, ''));
}

export function inviteLink(code: string): string {
  return `${location.origin}${location.pathname}#/${code}`;
}
