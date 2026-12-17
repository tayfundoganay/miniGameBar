import type { RaceGame } from '../../core/types';
import { MIN_HUMAN_MS, TRIALS, scoringWindow } from './logic';
import { RefleksView } from './View';

export const refleks: RaceGame = {
  kind: 'race',
  id: 'refleks',
  name: 'Refleks',
  icon: '⚡',
  tagline: 'Yeşil yandığı an bas. En hızlı el kazanır.',
  rules:
    '6 deneme var. Alan kırmızıyken bekle, yeşile döndüğü an dokun ya da Boşluk tuşuna bas. Ne kadar hızlıysan o kadar çok puan alırsın (seviyeye göre 900, 700 ya da 500 ms üstü puan getirmez). Erken basarsan o deneme 0 puan.',
  howTo: {
    goal: 'Alan yeşile döndüğü an herkesten hızlı dokunmak.',
    steps: [
      'Alan kırmızıyken bekle.',
      'Yeşile döndüğü an dokun ya da Boşluk tuşuna bas.',
      'Erken basarsan o deneme 0 puan olur.',
    ],
    win: '6 denemenin sonunda en çok puanı toplayan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Refleks'],
  difficulty: 'kolay',
  levels: ['Rahat bekleme, 900 ms altı puan', 'Normal, 700 ms altı puan', 'Ani sinyaller, 500 ms altı puan'],
  durationSec: 40,
  scoreUnit: 'puan',
  // Exact bound: every trial at the fastest human reaction.
  maxScore: (level) => TRIALS * (scoringWindow(level) - MIN_HUMAN_MS),
  View: RefleksView,
};
