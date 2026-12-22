import type { RaceGame } from '../../core/types';
import { DURATION, maxScore } from './logic';
import { DireksiyonView } from './View';

export const direksiyon: RaceGame = {
  kind: 'race',
  id: 'direksiyon',
  name: 'Çift Direksiyon',
  icon: '🚗',
  tagline: 'İki araba, iki el, tek beyin. İkisini aynı anda sürebilir misin?',
  rules:
    'İki arabayı aynı anda sürersin. Her arabanın iki şeridi var; dokununca şerit değiştirir. Yıldızları topla, varillerden kaç. Yıldız 1 puan; üst üste her 10 yıldızda çarpan artar, en çok ×5. Yıldız kaçırırsan çarpan sıfırlanır. Varile çarparsan 3 canından biri de gider. Usta ve Efsane\'de oklu olanlar yolda şerit değiştirir: ok nereye gideceğini gösterir. Yol herkes için aynıdır ve hatasız sürmek her zaman mümkündür.',
  howTo: {
    goal: 'İki arabayı aynı anda sürüp yıldızları toplamak, varillerden kaçmak.',
    steps: [
      'Sol yarıya dokun: pembe araba şerit değiştirir. Sağ yarı: mavi araba.',
      'Bilgisayarda ← ve → (ya da A ve D) tuşları.',
      'Yıldız kaçırma: üst üste 10 yıldızda çarpan artar, en çok ×5.',
    ],
    win: 'Süre bitince ya da 3 canın gidince en çok puanı olan kazanır.',
    tip: 'Arabalara değil, ekranın ortasına ve biraz yukarısına bak.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Tek başına da', 'Koordinasyon'],
  difficulty: 'zor',
  levels: ['Sakin yol', 'Hızlı, bazıları şerit değiştirir', 'Çok hızlı, çoğu şaşırtır'],
  durationSec: DURATION,
  scoreUnit: 'puan',
  maxScore,
  View: DireksiyonView,
};
