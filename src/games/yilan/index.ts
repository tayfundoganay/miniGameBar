import type { RaceGame } from '../../core/types';
import { YilanView } from './View';

export const yilan: RaceGame = {
  kind: 'race',
  id: 'yilan',
  name: 'Yılan Koşusu',
  icon: '🐍',
  tagline: '60 saniyede en çok yemi yiyen yılan kazanır.',
  rules:
    'Herkesin yılanı aynı tahtada, aynı sırayla çıkan yemlerle başlar. Yemler yılanı uzatır ve hızlandırır. Duvara ya da kendine çarparsan tur senin için biter ama o ana kadar yediklerin sayılır.',
  howTo: {
    goal: 'Yem yiyerek yılanını büyütmek ve hayatta kalmak.',
    steps: [
      'Ok tuşları / WASD, ekranda kaydırma ya da butonlarla yön ver.',
      'Her yem yılanı uzatır ve hızlandırır.',
      'Duvara ya da kendine çarparsan oyunun biter.',
    ],
    win: 'Süre bitince en çok yemi yiyen kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Klasik', 'Rekor yarışı', 'Eş zamanlı'],
  difficulty: 'kolay',
  levels: ['Yavaş yılan', 'Normal hız, yedikçe hızlanır', 'Hızlı başlar, çok hızlanır'],
  durationSec: 60,
  scoreUnit: 'yem',
  // One food per two ticks at the fastest speed of the level (95/65/50 ms).
  maxScore: (level) => [320, 460, 600][level] ?? 460,
  View: YilanView,
};
