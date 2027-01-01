import type { VersusGame } from '../../core/types';
import { pisYediliBot } from './bot';
import { act, drop, init, privateView, publicView, restore, result, tick, type PisAction, type PisState } from './logic';
import { PisYediliView } from './View';

export const pisYedili: VersusGame<PisState, PisAction> = {
  kind: 'versus',
  id: 'pisyedili',
  name: 'Pis Yedili',
  icon: '🃏',
  tagline: 'Renge ya da sayıya uyan kartı at, 7 ile çektir, Vale ile rengi değiştir. İlk biten kazanır!',
  rules:
    'Herkese 7 kart dağıtılır, ortaya bir kart açılır. Sıran gelince yerdeki kartla aynı renkte ya da aynı sayıda bir kart atarsın. 7: sıradaki 3 kart çeker; o da 7 atarsa ceza birikir ve bir sonrakine geçer. 8: sıradaki oyuncu atlanır. 10: oyun yönü değişir. Vale (J): her kartın üstüne atılır ve rengi sen seçersin. Atacak kartın yoksa desteden bir kart çekersin; uyuyorsa atabilir, uymuyorsa pas geçersin. Elini ilk bitiren eli kazanır; diğerleri elinde kalan kartlar kadar ceza puanı yer (Vale 20, As 11, Papaz/Kız 10, diğerleri üstündeki sayı). Seviyeye göre 1-3 el oynanır, en az cezası olan kazanır. Tablo puanı cezaya göredir: her el 100 skorla başlar, ceza bundan düşülür, yani az farkla kaybeden çok farkla kaybedenden fazla alır. Süre dolarsa uygun bir kart kendiliğinden atılır ya da kart çekilir.',
  howTo: {
    goal: 'Elindeki kartları herkesten önce bitirmek, ceza puanını az tutmak.',
    steps: [
      'Yerdeki kartla aynı renkte ya da aynı sayıda bir kart at.',
      '7 sıradakine 3 kart çektirir, 8 onu atlar, 10 yönü çevirir.',
      'Vale her şeyin üstüne gider, rengi sen seçersin. Atacak yoksa kart çek.',
    ],
    win: 'Elini bitiren eli kazanır, kalanlar kartları kadar ceza alır. En az ceza kazanır.',
    tip: 'Valeyi sona sakla: 20 puanlık ceza ama her şeye uyar.',
  },
  minPlayers: 3,
  maxPlayers: 5,
  tags: ['Kart', 'Geleneksel', 'Gizli el', 'Sıra tabanlı'],
  difficulty: 'kolay',
  minutes: 8,
  levels: ['1 el', '2 el', '3 el'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  bot: pisYediliBot,
  View: PisYediliView,
};
