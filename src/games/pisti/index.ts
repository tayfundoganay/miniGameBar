import type { VersusGame } from '../../core/types';
import { pistiBot } from './bot';
import { JACK_PISTI, MOST_CARDS, PISTI, act, drop, init, privateView, publicView, restore, result, tick, type PistiAction, type PistiState } from './logic';
import { PistiView } from './View';

export const pisti: VersusGame<PistiState, PistiAction> = {
  kind: 'versus',
  id: 'pisti',
  name: 'Pişti',
  icon: '🂡',
  tagline: 'Klasik Pişti: aynı sayıyla ya da Vale ile masayı topla, tek kartı yakala, pişti yap!',
  rules:
    `2-4 kişi, herkes kendi için. Masaya 4 kart (üstteki açık), herkese 4 kart dağıtılır. Sırayla bir kart atarsın: masadaki üst kartla aynı sayıysa ya da Vale (J) ise bütün masayı alırsın. Masada tek kart varken aynı sayıyla alırsan PİŞTİ: ${PISTI} puan, Vale ile Vale'yi alırsan ${JACK_PISTI} puan. Eller bitince herkese 4 kart daha dağıtılır; deste bitince masada kalanları son alan toplar. Puanlar: her As ve Vale 1, sinek ikili 2, karo onlu 3, en çok kart toplayan ${MOST_CARDS}. Çaylak 1, Usta 2, Efsane 3 el oynanır; toplamda en çok puanı olan kazanır.`,
  howTo: {
    goal: 'Masadaki kartları toplayıp en çok puanı almak.',
    steps: [
      'Sıran gelince elinden bir kart at.',
      'Üst kartla aynı sayıyı ya da Vale\'yi atarsan masayı alırsın.',
      'Masada tek kart varken aynı sayıyla alırsan pişti: 10 puan.',
    ],
    win: 'Eller bitince en çok puanı olan kazanır.',
    tip: 'Vale\'yi masa kalabalıkken kullan; tek karta Vale atmak çoğu zaman israf.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Kart', 'Geleneksel', 'Gizli el', 'Sıra tabanlı'],
  difficulty: 'kolay',
  levels: ['1 el', '2 el', '3 el'],
  minutes: 6,
  init: (p, rng, level, now) => init(p, rng, level, now),
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore: (pub) => restore(pub) },
  bot: pistiBot,
  View: PistiView,
};
