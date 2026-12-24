import type { RaceGame } from '../../core/types';
import { HedefView } from './View';

export const hedef: RaceGame = {
  kind: 'race',
  id: 'hedef',
  name: 'Hedef Avı',
  icon: '🎯',
  tagline: '30 saniye: çıkan hedeflere en hızlı sen dokun.',
  rules:
    'Herkes aynı yerlerde çıkan aynı hedefleri görür. Hedefe ne kadar çabuk dokunursan o kadar çok puan (3/2/1) alırsın. Hedefler her vuruşta biraz küçülür. Kâbus seviyesinde hedefler yerinde durmaz: kenarlardan sekerek kaçar ve giderek hızlanır.',
  howTo: {
    goal: 'Çıkan hedefleri olabildiğince hızlı vurmak.',
    steps: [
      'Hedef çıkınca üstüne dokun ya da tıkla.',
      'Ne kadar çabuk vurursan o kadar çok puan alırsın (3/2/1).',
      'Hedefler her vuruşta biraz küçülür.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Nişan'],
  difficulty: 'kolay',
  levels: ['Büyük hedefler, yavaş küçülür', 'Hedefler giderek küçülür', 'Küçük hedeflerle başlar', 'Hedefler durmaz, senden kaçar'],
  durationSec: 30,
  scoreUnit: 'puan',
  // At most 3 points a hit and ~5 hits a second.
  maxScore: () => 30 * 5 * 3,
  View: HedefView,
};
