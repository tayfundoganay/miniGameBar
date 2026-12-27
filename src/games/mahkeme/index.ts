import type { VersusGame } from '../../core/types';
import { CASE_POINTS, MIN_PLAYERS, act, drop, init, publicView, restore, result, tick, type MahkemeAction, type MahkemeState } from './logic';
import { MahkemeView } from './View';

export const mahkeme: VersusGame<MahkemeState, MahkemeAction> = {
  kind: 'versus',
  id: 'mahkeme',
  name: 'Mahkeme',
  icon: '🧑‍⚖️',
  tagline: 'Saçma bir suçla yargılanıyorsun. Savun kendini, jüriyi ikna et!',
  rules:
    `Her dava bir oyuncu sanık, bir oyuncu savcı olur; diğerleri jüridir. Sanığa saçma bir suç ve iki "delil" çıkar. Süre boyunca sanık savunmasını, savcı iddiasını yazar; jüri soru sorabilir. Süre bitince jüri gizlice "suçlu" ya da "suçsuz" der. Her dava ${CASE_POINTS} puandır: sanık suçsuz, savcı suçlu oylarının payı kadarını alır (jüri kalabalık olsa da dava aynı değerdedir). Çoğunlukla aynı oyu veren jüri üyeleri +1 alır. Herkes sırayla sanık olur (Çaylak en çok 4, Usta 6 dava); savcılık da sırayla döner, kalabalık odada sanık olmayacaklar önce savcı olur. Sonunda en çok puanı olan kazanır.`,
  howTo: {
    goal: 'Sanıkken jüriyi ikna etmek, savcıyken suçu kanıtlamak.',
    steps: [
      'Rolüne bak: sanık, savcı ya da jüri.',
      'Sanık ve savcı mahkeme kaydına yazarak tartışır, deliller hikâyeye katılabilir.',
      'Süre bitince jüri gizlice oy verir.',
    ],
    win: 'Davalar bitince en çok puanı olan kazanır.',
    tip: 'Delilleri hikâyene kat: "Lastik tavuk benim değil, kedinindi!"',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 10,
  tags: ['Yeni', 'Parti', 'Sohbet', 'Rol'],
  difficulty: 'kolay',
  levels: ['En çok 4 dava, uzun savunma', 'En çok 6 dava', 'Herkes sanık olur, kısa savunma'],
  minutes: 10,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  View: MahkemeView,
};
