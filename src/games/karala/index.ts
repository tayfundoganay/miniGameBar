import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type KaralaAction, type KaralaState } from './logic';
import { KaralaView } from './View';

export const karala: VersusGame<KaralaState, KaralaAction> = {
  kind: 'versus',
  id: 'karala',
  name: 'Karala Bul',
  icon: '🖍️',
  tagline: 'Sıran gelince gizli kelimeyi çiz, diğerleri sohbetten tahmin etsin.',
  rules:
    'Sırası gelen oyuncu 3 kelimeden birini seçip çizer; harf yazmak yasak. Diğerleri sohbet kutusuna tahminlerini yazar. Ne kadar erken bilirsen o kadar çok puan alırsın, ilk bilen ek puan kazanır. Çizen, bilenlerin aldığı puanın yarısını kazanır. Süre ilerledikçe harf ipuçları açılır. Herkes 2 kez çizer (2-3 kişiyle 3 kez); en çok puanı toplayan kazanır.',
  howTo: {
    goal: 'Çizilen kelimeyi hızlı bilmek ve kendi çizimini bildirmek.',
    steps: [
      'Sıra sendeyse 3 kelimeden birini seç ve çiz; harf yazmak yasak.',
      'Sıra başkasındaysa tahminini sohbet kutusuna yaz.',
      'Süre ilerledikçe kelimenin harfleri ipucu olarak açılır.',
    ],
    win: 'Erken bilen çok puan alır, çizen de bilenlerin puanının yarısını kazanır. Sonunda en çok puanı olan kazanır.',
  },
  minPlayers: 2,
  maxPlayers: 10,
  tags: ['Parti', 'Çizim', 'Sohbet', 'Uzun oyun'],
  ownChat: true,
  difficulty: 'orta',
  minutes: 15,
  levels: ['Kolay kelimeler, 90 sn, 3 ipucu', 'Karışık kelimeler, 80 sn, 2 ipucu', 'Zor kelimeler, 70 sn, 1 ipucu'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: KaralaView,
};
