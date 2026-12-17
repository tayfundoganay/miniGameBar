import type { RaceGame } from '../../core/types';
import { CLEAR_BONUS, sizeOf } from './logic';
import { MayinView } from './View';

export const mayin: RaceGame = {
  kind: 'race',
  id: 'mayin',
  name: 'Mayın Avı',
  icon: '💣',
  tagline: 'Aynı mayın tarlası herkese: en çok güvenli kareyi açan kazanır.',
  rules:
    'Herkes aynı tarlayı görür ve ortası açık başlar. Sayılar, o karenin çevresindeki 8 karede kaç mayın olduğunu söyler. Açtığın her güvenli kare 1 puan, tarlayı bitirmek +15 bonus; sonra yeni tarla gelir. Mayına basarsan bir can gider; 3 can bitince oyunun biter. Basılı tutarak ya da sağ tıkla bayrak koyabilirsin.',
  howTo: {
    goal: 'Mayınlara basmadan en çok güvenli kareyi açmak.',
    steps: [
      'Bir kareye dokunup aç. Sayı, çevresindeki 8 karede kaç mayın olduğunu söyler.',
      'Mayın sandığın kareye bayrak koy (basılı tut ya da sağ tıkla).',
      'Mayına basarsan bir can gider; 3 can bitince oyunun biter.',
    ],
    win: 'Her güvenli kare 1 puan, tarlayı bitirmek +15. Süre bitince en çok puanı olan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Klasik', 'Rekor yarışı', 'Eş zamanlı', 'Mantık'],
  difficulty: 'orta',
  levels: ['8×8 tarla, 9 mayın', '10×10 tarla, 17 mayın', '12×12 tarla, 30 mayın'],
  durationSec: 120,
  scoreUnit: 'puan',
  // A whole board (cells + bonus) every 8 seconds.
  maxScore: (level) => {
    const s = sizeOf(level);
    return Math.round((120 / 8) * (s.w * s.h + CLEAR_BONUS));
  },
  View: MayinView,
};
