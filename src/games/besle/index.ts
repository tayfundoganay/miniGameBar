import type { VersusGame } from '../../core/types';
import { besleBot } from './bot';
import { act, init, result, type BesleAction, type BesleState } from './logic';
import { BesleView } from './View';

export const besle: VersusGame<BesleState, BesleAction> = {
  kind: 'versus',
  id: 'besle',
  name: 'Beşle',
  icon: '⚪',
  tagline: 'Geniş tahtada sırayla taş koy, beşini ilk dizen kazanır.',
  rules:
    'İki oyuncu sırayla boş bir kesişime taş koyar. Yatay, dikey ya da çapraz beş taşı yan yana ilk dizen kazanır. Efsane seviyesinde tam beş gerekir: altı ya da daha uzun dizi saymaz. Tahta dolarsa berabere.',
  howTo: {
    goal: 'Beş taşını yatay, dikey ya da çapraz yan yana dizmek.',
    steps: [
      'Sıran gelince boş bir noktaya dokun, taşın oraya konur.',
      'Rakibin açık dörtlüsünü ya da iki ucu açık üçlüsünü hemen kapat.',
      'Aynı anda iki tehdit kurarsan rakip ikisini birden kapatamaz.',
    ],
    win: 'Beşi ilk dizen kazanır. Tahta dolarsa berabere.',
    tip: 'Taşlarını birbirine yakın oyna; dağınık taşlar tehdit kurmaz.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Klasik', 'Kafa kafaya', 'Sıra tabanlı'],
  difficulty: 'orta',
  levels: ['11×11 tahta', '15×15 tahta', '15×15, tam beş kuralı'],
  minutes: 6,
  init: (participants, _rng, level) => init(participants, level),
  act,
  result,
  waitingOn: (s) => (s.winner === null && !s.draw ? [s.seats[s.turn]] : []),
  bot: besleBot,
  View: BesleView,
};
