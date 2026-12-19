import type { RaceGame } from '../../core/types';
import { SayiAviView } from './View';

export const sayiAvi: RaceGame = {
  kind: 'race',
  id: 'sayiavi',
  name: 'Sayı Avı',
  icon: '🔢',
  tagline: 'Karışık tablodaki sayılara 1’den başlayıp sırayla en hızlı sen dokun.',
  rules:
    'Herkes aynı karışık sayı tablosunu görür. 1’den başlayıp sayılara sırayla dokun; her doğru sayı 1 puan, tabloyu bitirmek +5 bonus verir ve yeni tablo gelir. Yanlış sayıya dokunursan kısa bir süre donarsın. Efsane’de her dokunuşta kalan sayıların yeri değişir.',
  howTo: {
    goal: 'Tablodaki sayıları 1’den başlayarak sırayla bulmak.',
    steps: [
      'Sıradaki sayıyı bul ve dokun; her doğru sayı 1 puan.',
      'Tabloyu bitirince +5 bonus alırsın, yeni tablo gelir.',
      'Yanlış sayıya dokunursan bir an donarsın.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
    tip: 'Gözünü tablonun ortasında tut, kenarları göz ucuyla tara.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Dikkat'],
  difficulty: 'kolay',
  levels: ['4×4 tablo', '5×5 tablo', '5×5, her dokunuşta karışır'],
  durationSec: 45,
  scoreUnit: 'puan',
  // About 5 taps a second at most, plus the bonus of every cleared board.
  maxScore: () => 400,
  View: SayiAviView,
};
