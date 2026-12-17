import type { RaceGame } from '../../core/types';
import { RenkTuzagiView } from './View';

export const renkTuzagi: RaceGame = {
  kind: 'race',
  id: 'renktuzagi',
  name: 'Renk Tuzağı',
  icon: '🎨',
  tagline: 'Gözün mü hızlı, beynin mi? Yazıya kanma, rengi seç.',
  rules:
    'Ekranda bir renk adı, başka bir renge boyanmış olarak çıkar. Kartın üstünde "RENGİNE bak" yazıyorsa yazının boyandığı rengi, "YAZIYI oku" yazıyorsa yazının söylediği rengi seç. Doğru cevap +1 puan; arka arkaya her 5 doğru, cevap başına bir puan daha ekler (en fazla +4). Yanlış cevap 1 puan götürür ve seriyi bozar. Herkes aynı kartları görür.',
  howTo: {
    goal: 'Kurala göre doğru rengi şaşırmadan seçmek.',
    steps: [
      'Kartta "RENGİNE bak" yazıyorsa yazının boyandığı rengi seç.',
      '"YAZIYI oku" yazıyorsa yazının söylediği rengi seç.',
      'Art arda doğrular seri bonusu verir; yanlış 1 puan götürür.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
    tip: 'Kural değişebilir; her kartta üstteki yazıya bak.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Refleks'],
  difficulty: 'orta',
  levels: ['Kural geç ve seyrek değişir, 4-5 renk', 'Kural 8. karttan sonra değişir', 'Kural hemen değişir, 5-6 renk'],
  durationSec: 40,
  scoreUnit: 'puan',
  // At most 4 points an answer and ~4 answers a second.
  maxScore: () => 40 * 4 * 4,
  View: RenkTuzagiView,
};
