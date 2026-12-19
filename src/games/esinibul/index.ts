import type { RaceGame } from '../../core/types';
import { EsiniBulView } from './View';

export const esiniBul: RaceGame = {
  kind: 'race',
  id: 'esinibul',
  name: 'Eşini Bul',
  icon: '🃏',
  tagline: 'Kartları çevir, eşleri bul, tabloyu herkesten önce temizle.',
  rules:
    'Herkes aynı kapalı kartları aynı dizilişte görür. İki kart çevir: aynıysa açık kalır ve 2 puan alırsın, değilse kısa süre sonra geri kapanır. Tabloyu bitirmek +5 bonus verir ve yeni tablo gelir.',
  howTo: {
    goal: 'Kapalı kartların eşlerini hafızanla bulmak.',
    steps: [
      'İki kart çevir; aynıysa açık kalır ve 2 puan alırsın.',
      'Eşleşmeyen kartlar kısa süre sonra kapanır, yerlerini aklında tut.',
      'Tabloyu bitirince +5 bonus ve yeni tablo gelir.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Klasik', 'Rekor yarışı', 'Eş zamanlı', 'Hafıza'],
  difficulty: 'kolay',
  levels: ['12 kart', '16 kart', '20 kart'],
  durationSec: 60,
  scoreUnit: 'puan',
  // Even a lucky player turns about 3 cards a second: at most ~1.5 pairs a second plus bonuses.
  maxScore: () => 300,
  View: EsiniBulView,
};
