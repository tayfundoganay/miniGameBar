import { useState } from 'preact/hooks';

/** Sends a result to friends: the phone's share sheet (WhatsApp…), or the clipboard on a computer. */
export function ShareButton({ text }: { text: string }) {
  const [note, setNote] = useState('');
  const share = async () => {
    const url = location.origin + location.pathname;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ text: `${text}\n\nSen de oyna: ${url}` });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n\nSen de oyna: ${url}`);
      setNote('Kopyalandı ✓');
    } catch {
      setNote('Kopyalanamadı');
    }
    setTimeout(() => setNote(''), 1800);
  };
  return (
    <button class="btn small ghost share-btn" type="button" onClick={share}>
      {note || '📤 Sonucu paylaş'}
    </button>
  );
}
