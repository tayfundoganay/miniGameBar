import type { RaceGame } from '../../core/types';
import { MeyveView } from './View';

export const meyve: RaceGame = {
  kind: 'race',
  id: 'meyve',
  name: 'Meyve Kasası',
  icon: '🍉',
  tagline: 'Aynı meyveleri değdir, büyüsünler. Zincir kur, karpuza ulaş!',
  rules:
    'Meyveleri kasanın üstünden bırakırsın. Değen iki aynı meyve birleşip bir büyüğüne dönüşür: 🍒 → 🍓 → 🍇 → 🍋 → 🍊 → 🍎 → 🍐 → 🍑 → 🍍 → 🍈 → 🍉. Meyve büyüdükçe birleşme puanı artar; arka arkaya gelen birleşmeler zincir olur ve puanı 3 katına kadar çıkarır. Meyveler kırmızı çizginin üstünde kalırsa kasa taşar ve oyunun erken biter (puanın kalır). Herkese aynı meyveler aynı sırayla gelir.',
  howTo: {
    goal: 'Aynı meyveleri birleştirip kasa taşmadan en çok puanı toplamak.',
    steps: [
      'Parmağını ya da fareyi kaydırarak yeri seç, bırakınca meyve düşer.',
      'İki aynı meyve değince bir büyüğüne dönüşür.',
      'Arka arkaya birleşmeler zincir yapar: 3 kata kadar puan.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır. Çizgiyi aşarsan oyunun erken biter.',
    tip: 'Büyükleri bir köşede topla, küçükleri yanlarına sırala.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Fizik'],
  difficulty: 'kolay',
  levels: ['Geniş kasa', 'Normal kasa', 'Dar kasa'],
  durationSec: 100,
  scoreUnit: 'puan',
  maxScore: () => 5000,
  View: MeyveView,
};
