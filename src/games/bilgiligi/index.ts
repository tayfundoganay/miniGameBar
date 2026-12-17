import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type BilgiAction, type BilgiState } from './logic';
import { BilgiLigiView } from './View';

export const bilgiLigi: VersusGame<BilgiState, BilgiAction> = {
  kind: 'versus',
  id: 'bilgiligi',
  name: 'Bilgi Ligi',
  icon: '🏆',
  tagline: 'Kategoriye göre bahsini koy, soruyu en hızlı sen bil, finalde her şeyi riske at.',
  rules:
    'Her soruda önce sadece kategori görünür ve herkes gizlice ×1, ×2 ya da ×3 bahis koyar (final sorusunda ×5\'e kadar). Sonra soru ve 4 şık açılır. Doğru cevap bahis × 100 puan ve hızına göre 50 puana kadar bonus getirir; yanlış ya da boş cevap ×1 dışında (bahis − 1) × 50 puan kaybettirir. Cevaplar sonuç anına kadar gizlidir. 10-15 soru sonunda en çok puanı toplayan şampiyon olur.',
  howTo: {
    goal: 'Soruları bilip akıllıca bahis yaparak en çok puanı toplamak.',
    steps: [
      'Önce sadece kategori görünür: ×1, ×2 ya da ×3 bahsini gizlice seç.',
      'Soru ve 4 şık açılınca cevabını seç; hızlı cevap bonus getirir.',
      'Yanlış cevapta yüksek bahis puan kaybettirir.',
    ],
    win: 'Son sorudan sonra en çok puanı olan şampiyon olur.',
    tip: 'İyi bildiğin kategoride bahsi yükselt, emin değilsen ×1 oyna.',
  },
  minPlayers: 2,
  maxPlayers: 12,
  tags: ['Bilgi yarışması', 'Bahis', 'Uzun oyun'],
  difficulty: 'orta',
  minutes: 10,
  levels: ['10 kolay soru', '12 karışık soru', '15 zor soru'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: BilgiLigiView,
};
