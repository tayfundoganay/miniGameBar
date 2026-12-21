import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type BuzAction, type BuzState } from './logic';
import { BuzView } from './View';

export const buzTokusu: VersusGame<BuzState, BuzAction> = {
  kind: 'versus',
  id: 'buztokusu',
  name: 'Buz Tokuşu',
  icon: '🧊',
  tagline: 'Penguenlerini gizlice nişanla, hepsi aynı anda kaysın: rakipleri denize dök!',
  rules:
    'Herkesin yuvarlak bir buzun üstünde birkaç pengueni var (2 kişide 4, 3-4 kişide 3, daha kalabalıkta 2). Her tur herkes aynı anda ve gizlice penguenlerini sapan gibi geri çekip nişan alır. Herkes hazır olunca ya da 20 saniye dolunca oklar açılır ve bütün penguenler aynı anda kayar, birbirine çarpar. Buzdan çıkan denize düşer. Her turun sonunda buzun kenarı erir: kesikli çizginin dışında duranlar da düşer. Usta\'da ortada zıplatan bir tampon, Efsane\'de üç tampon ve daha hızlı eriyen buz var. Buzda son kalan kazanır; aynı turda düşenlerde daha çok penguen deviren öne geçer.',
  howTo: {
    goal: 'Rakip penguenleri denize dökmek ve buzda son kalan olmak.',
    steps: [
      'Penguenine bas, sapan gibi geri çek ve bırak: ok nereye kadar kayacağını gösterir.',
      'Bütün penguenlerini nişanla, sonra “Hazırım”a bas.',
      'Oklar açılır, herkes aynı anda kayar. Kesikli çizginin dışı erir!',
    ],
    win: 'Buzda pengueni kalan son oyuncu kazanır.',
    tip: 'Rakibin nereye kaçacağını düşün: bazen en iyi hamle yerinde durmaktır.',
  },
  minPlayers: 2,
  maxPlayers: 6,
  tags: ['Yeni', 'Parti', 'Eş zamanlı', 'Fizik'],
  difficulty: 'kolay',
  minutes: 3,
  levels: ['Boş buz', 'Ortada tampon', 'Üç tampon, buz hızlı erir'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: BuzView,
};
