import type { RaceGame } from '../../core/types';
import { HizHesapView } from './View';

export const hizHesap: RaceGame = {
  kind: 'race',
  id: 'hizhesap',
  name: 'Hız Hesap',
  icon: '🧮',
  tagline: '45 saniyede en çok işlemi çözen kazanır.',
  rules:
    'Herkes aynı soruları aynı anda çözer. Cevabı yazdığın an doğruysa sonraki soruya geçersin; yanlışsa soru kısa bir cezayla atlanır. Sorular giderek zorlaşır. Kâbus seviyesinde sonuç verilir, işlemdeki sayılardan biri gizlenir; onu bulursun.',
  howTo: {
    goal: 'Süre bitmeden en çok işlemi doğru çözmek.',
    steps: [
      'Cevabı ekrandaki tuşlarla ya da klavyeyle yaz.',
      'Doğruysa hemen sonraki soru gelir; yanlışsa soru kısa bir cezayla atlanır.',
      'Sorular giderek zorlaşır.',
    ],
    win: 'Süre bitince en çok doğru cevabı olan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Hız'],
  difficulty: 'kolay',
  levels: ['Toplama, çıkarma ve kolay çarpım', 'Dört işlem, giderek zorlaşır', 'Büyük sayılarla dört işlem', 'İşlemdeki gizli sayıyı bul: 7 × ? = 56'],
  durationSec: 45,
  scoreUnit: 'doğru',
  // At most ~4 correct answers a second.
  maxScore: () => 45 * 4,
  View: HizHesapView,
};
