import type { VersusGame } from '../../core/types';
import { act, init, result, type SeaAction, type SeaState } from './logic';
import { DenizSavasiView } from './View';

export const denizSavasi: VersusGame<SeaState, SeaAction> = {
  kind: 'versus',
  id: 'denizsavasi',
  name: 'Deniz Savaşı',
  icon: '⚓',
  tagline: 'Gizli filonu yerleştir, rakibin gemilerini önce sen batır.',
  rules:
    '8x8 denize 5 gemi (4, 3, 3, 2, 2) yerleştirirsin; gemilerin sadece senin cihazında kalır. Sırayla rakip denize ateş edersiniz, isabet ettiren bir atış daha yapar. Bir filonun tamamı batınca iki taraf da gemilerini açar; cevaplar doğrulanır, tutarsız cevap veren kaybeder.',
  howTo: {
    goal: 'Rakibin bütün gemilerini ondan önce batırmak.',
    steps: [
      'Önce 5 gemini 8×8 denize yerleştir; gemiler yalnız senin cihazında kalır.',
      'Sırayla rakibin denizinde bir kareye ateş edin.',
      'İsabet ettirirsen bir atış daha yaparsın.',
    ],
    win: 'Rakibin filosunu ilk batıran kazanır.',
    tip: 'İsabet aldığın karenin dört yanını dene; gemiler düz durur.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Klasik', 'Kafa kafaya', 'Gizli bilgi'],
  difficulty: 'orta',
  minutes: 8,
  init,
  act,
  result,
  waitingOn: (s) => {
    if (s.phase === 'setup') return s.seats.filter((_, i) => !s.commits[i]);
    if (s.phase === 'battle') return [s.seats[s.pending ? 1 - s.pending.by : s.turn]];
    if (s.phase === 'reveal') return s.seats.filter((_, i) => !s.reveals[i]);
    return [];
  },
  View: DenizSavasiView,
};
