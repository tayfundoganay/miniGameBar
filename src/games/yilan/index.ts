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
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Klasik', 'Rekor yarışı', 'Eş zamanlı'],
  difficulty: 'kolay',
  levels: ['Yavaş yılan', 'Normal hız, yedikçe hızlanır', 'Hızlı başlar, çok hızlanır'],
  durationSec: 60,
  scoreUnit: 'yem',
  View: YilanView,
};
