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
    'Her soruda önce sadece kategori görünür ve herkes gizlice ×1, ×1,5 ya da ×2 bahis koyar (final sorusunda ×2,5 de açılır). Sonra soru ve 4 şık açılır. Doğru cevap bahis × 100 puan ve hızına göre 50 puana kadar bonus getirir. Yanlış ya da boş cevap ×1\'de ceza getirmez, ×1,5\'te 50, ×2\'de 125, ×2,5\'te 250 puan kaybettirir; puanın 0\'ın altına inebilir. Cevabını soru kapanana kadar değiştirebilirsin, hız bonusu son seçtiğin ana göre hesaplanır. Herkes cevaplayınca son değişiklik için 3 saniye kalır. Cevaplar sonuç anına kadar gizlidir. 10-15 soru sonunda en çok puanı toplayan şampiyon olur.',
  howTo: {
    goal: 'Soruları bilip akıllıca bahis yaparak en çok puanı toplamak.',
    steps: [
      'Önce sadece kategori görünür: ×1, ×1,5 ya da ×2 bahsini gizlice seç.',
      'Soru ve 4 şık açılınca cevabını seç; süre bitene kadar değiştirebilirsin, hızlı cevap bonus getirir.',
      'Yanlış cevapta yüksek bahis puan kaybettirir, puanın eksiye düşebilir.',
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
