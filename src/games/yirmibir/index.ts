import type { VersusGame } from '../../core/types';
import { yirmiBirBot } from './bot';
import { act, drop, init, publicView, restore, result, tick, type YirmiBirAction, type YirmiBirState } from './logic';
import { YirmiBirView } from './View';

export const yirmiBir: VersusGame<YirmiBirState, YirmiBirAction> = {
  kind: 'versus',
  id: 'yirmibir',
  name: 'Yirmi Bir',
  icon: '🃏',
  tagline: 'Krupiyeye karşı 21\'e yaklaş ama geçme. Fişleri en çok büyüten kazanır.',
  rules:
    'Blackjack tarzı: herkes 100 fişle başlar ve kendi eliyle krupiyeye karşı oynar. Her elde önce bahis verilir (en az 10 fiş). Herkese iki açık kart, krupiyeye bir açık bir kapalı kart gelir. Sayılar kendi değerinde, J/Q/K 10, As 1 ya da 11 sayılır. Herkes aynı anda oynar: kart çek, dur ya da (ilk iki kartta) bahsi ikiye katlayıp tek kart al. İlk iki kartın değeri aynıysa (ör. 8-8, K-10) aynı bahsi bir daha koyup iki ayrı ele bölebilirsin; en fazla 4 el. Bölünen Aslar birer kart alıp durur, bölünmüş elde 21 blackjack sayılmaz. Böldükten sonra iki kat yapılabilir. 21\'i geçen kaybeder. Sonra krupiye kartını açar ve 17 olana kadar çeker. Krupiyeden yüksek olan bahsi kadar kazanır, eşitlikte bahis geri döner; ilk iki kartla 21 (blackjack) 3:2 öder. Sigorta yok. Süre dolarsa bahis vermeyen en küçük bahsi verir, karar vermeyen durur. Son elden sonra en çok fişi olan kazanır.',
  howTo: {
    goal: 'Krupiyeyi yenerek fişlerini en çok büyüten olmak.',
    steps: [
      'Bahsini seç; herkese iki açık kart, krupiyeye bir açık bir kapalı kart gelir.',
      'Kart çek ya da dur: 21\'e yaklaş ama geçme. İlk iki kartta bahsi "İki kat" ile katlayabilirsin.',
      'İki kartın değeri aynıysa "Böl" ile iki ayrı el oyna (aynı bahis yeniden konur).',
      'Krupiye 17 olana kadar çeker; 21\'i geçmeden ondan yüksek olan bahsi kadar kazanır.',
    ],
    win: 'Son elden sonra en çok fişi olan kazanır. İlk iki kartla 21 (blackjack) bahsin 1,5 katını öder.',
    tip: '12-16 arası elde krupiyenin açık kartı küçükse (2-6) durmak genelde iyidir.',
  },
  minPlayers: 2,
  maxPlayers: 7,
  tags: ['Kart', 'Klasik', 'Krupiyeye karşı', 'Fiş'],
  difficulty: 'kolay',
  minutes: 7,
  levels: [
    '1 deste, 6 el, her hamlede öneri gösterilir',
    '2 deste, 8 el',
    '4 deste, 10 el, krupiye yumuşak 17\'de de çeker',
  ],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  bot: yirmiBirBot,
  View: YirmiBirView,
};
