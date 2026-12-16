import type { RaceGame } from '../../core/types';
import { HafizaZinciriView } from './View';

export const hafizaZinciri: RaceGame = {
  kind: 'race',
  id: 'hafizazinciri',
  name: 'Hafıza Zinciri',
  icon: '🧠',
  tagline: 'Yanan kareleri ezberle, zinciri en uzağa taşıyan kazanır.',
  rules:
    'Kareler sırayla yanar; sen de aynı sırayla dokun. Her tur zincire bir halka eklenir ve gösterim hızlanır. Doğru dokunduğun her yeni halka 1 puan. Yanlış dokunuşta bir can gider ve aynı zincir yeniden gösterilir; 3 can bitince oyunun biter. Herkes aynı zinciri görür, süre dolana kadar en çok halkayı toplayan kazanır.',
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Hafıza'],
  difficulty: 'orta',
  levels: ['Yavaş gösterim', 'Normal hız, giderek hızlanır', 'Çok hızlı gösterim'],
  durationSec: 60,
  scoreUnit: 'halka',
  View: HafizaZinciriView,
};
