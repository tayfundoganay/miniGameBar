import type { RaceGame } from '../../core/types';
import { HizHesapView } from './View';

export const hizHesap: RaceGame = {
  kind: 'race',
  id: 'hizhesap',
  name: 'Hız Hesap',
  icon: '🧮',
  tagline: '45 saniyede en çok işlemi çözen kazanır.',
  rules:
    'Herkes aynı soruları aynı anda çözer. Cevabı yazdığın an doğruysa sonraki soruya geçersin; yanlışsa soru kısa bir cezayla atlanır. Sorular giderek zorlaşır.',
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Hız'],
  difficulty: 'kolay',
  levels: ['Toplama, çıkarma ve kolay çarpım', 'Dört işlem, giderek zorlaşır', 'Büyük sayılarla dört işlem'],
  durationSec: 45,
  scoreUnit: 'doğru',
  View: HizHesapView,
};
