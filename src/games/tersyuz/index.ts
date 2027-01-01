import type { VersusGame } from '../../core/types';
import { tersYuzBot } from './bot';
import { act, init, result, type TersYuzAction, type TersYuzState } from './logic';
import { TersYuzView } from './View';

export const tersYuz: VersusGame<TersYuzState, TersYuzAction> = {
  kind: 'versus',
  id: 'tersyuz',
  name: 'Ters Yüz',
  icon: '⚫',
  tagline: 'Rakibin taşlarını kıskaca al, tahtayı kendi rengine çevir.',
  rules:
    'Sırayla taş koyarsınız. Koyduğun taş ile kendi taşlarından biri arasında düz bir çizgide (yatay, dikey ya da çapraz) kalan rakip taşları senin rengine döner; en az bir taş çevirmeyen hamle yapılamaz. Oynayacak yeri olmayanın sırası geçer. Kimse oynayamayınca tahtada en çok taşı olan kazanır.',
  howTo: {
    goal: 'Oyun bittiğinde tahtada rakipten çok taşa sahip olmak.',
    steps: [
      'Sıran gelince taşını, arada rakip taşı kalacak şekilde kendi taşının hizasına koy.',
      'Arada kalan rakip taşlar (yatay, dikey, çapraz) senin rengine döner.',
      'Oynayacak yerin yoksa sıran geçer.',
    ],
    win: 'Kimse oynayamayınca tahtada en çok taşı olan kazanır.',
    tip: 'Köşedeki taşlar bir daha çevrilemez; köşeleri kapmaya çalış.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Klasik', 'Kafa kafaya', 'Strateji'],
  difficulty: 'zor',
  minutes: 8,
  levels: ['6×6 tahta, kısa oyun', '8×8 tahta, klasik', '10×10 tahta, uzun oyun'],
  init: (participants, _rng, level) => init(participants, level),
  act,
  result,
  waitingOn: (s) => (s.over ? [] : [s.seats[s.turn]]),
  bot: tersYuzBot,
  View: TersYuzView,
};
