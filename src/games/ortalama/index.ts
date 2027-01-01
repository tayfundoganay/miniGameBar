import type { VersusGame } from '../../core/types';
import { ortalamaBot } from './bot';
import { MIN_PLAYERS, act, drop, init, publicView, restore, result, tick, type OrtalamaAction, type OrtalamaState } from './logic';
import { OrtalamaView } from './View';

export const ortalama: VersusGame<OrtalamaState, OrtalamaAction> = {
  kind: 'versus',
  id: 'ortalama',
  name: 'Ortalama Avı',
  icon: '🎯',
  tagline: 'Herkes gizlice 0-100 arası sayı seçer: ortalamanın 2/3\'üne en yakın olan kazanır.',
  rules:
    'Her tur herkes aynı anda, gizlice 0 ile 100 arasında bir tam sayı seçer. Seçimler açılınca hedef hesaplanır: tüm sayıların ortalaması × turun çarpanı (ör. 2/3). Hedefe en yakın olan 3 puan, ikinci en yakın 1 puan alır; tam isabet +2 bonus. Usta ve Efsane seviyelerinde çarpan her tur değişir (1/2, 3/4, 5/4…). Efsane seviyesinde aynı sayıyı seçen oyuncular elenir. Son turdan sonra en çok puanı olan kazanır.',
  howTo: {
    goal: 'Arkadaşlarının ne seçeceğini tahmin edip hedef sayıya en yakın sayıyı seçmek.',
    steps: [
      'Turun çarpanına bak: hedef, herkesin ortalaması × çarpan olacak.',
      '0-100 arası bir sayı seç ve gizlice gönder; açılana kadar değiştirebilirsin.',
      'Herkes seçince sayılar ve hedef sayı doğrusunda gösterilir.',
    ],
    win: 'En yakın 3, ikinci en yakın 1 puan alır. Son turdan sonra en çok puanı olan kazanır.',
    tip: 'Herkes 2/3 düşünürse hedef küçülür; peki onlar da bunu düşünürse?',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 12,
  tags: ['Yenilikçi', 'Parti', 'Eş zamanlı', 'Blöf'],
  difficulty: 'kolay',
  levels: ['5 tur, hep 2/3', '7 tur, çarpan değişir', '9 tur, aynı sayıyı seçen elenir'],
  minutes: 4,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  bot: ortalamaBot,
  View: OrtalamaView,
};
