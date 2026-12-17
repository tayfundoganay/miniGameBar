import type { RaceGame } from '../../core/types';
import { BuzKaydirakView } from './View';

export const buzKaydirak: RaceGame = {
  kind: 'race',
  id: 'buzkaydirak',
  name: 'Buz Kaydırak',
  icon: '🐧',
  tagline: 'Penguen buzda durmadan kayar: balığın tam üstünde durdur.',
  rules:
    'Herkes aynı buz bulmacalarını aynı anda çözer. Penguen seçtiğin yönde bir kayaya ya da kenara çarpana kadar kayar; yarıda duramaz. Balığın tam üstünde durursan bulmaca çözülür. En az hamleyle çözmek 3, en aza 2 hamle yakın çözmek 2, daha uzun çözmek 1 puan. Takılırsan başa dönebilir ya da bulmacayı puansız atlayabilirsin.',
  howTo: {
    goal: 'Süre bitmeden penguenle en çok balığa en az hamleyle ulaşmak.',
    steps: [
      'Ok tuşları, WASD, ekrandaki oklar ya da kaydırmayla bir yön seç.',
      'Penguen kayaya ya da kenara çarpana kadar kayar; tam balıkta durmalı.',
      'Takılırsan başa dön ya da bulmacayı atla.',
    ],
    win: 'En az hamle 3, yakın çözüm 2, uzun çözüm 1 puan. Süre bitince en çok puanı olan kazanır.',
    tip: 'Geriye doğru düşün: penguen balıkta durabilmek için hangi kayaya çarpmalı?',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yenilikçi', 'Rekor yarışı', 'Bulmaca'],
  difficulty: 'orta',
  levels: ['7×7, 3-5 hamlelik', '8×8, 5-7 hamlelik', '9×9, 7-11 hamlelik'],
  durationSec: 90,
  scoreUnit: 'puan',
  // At most 3 points a puzzle and one puzzle a second.
  maxScore: () => 90 * 3,
  View: BuzKaydirakView,
};
