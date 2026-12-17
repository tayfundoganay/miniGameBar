import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type UydurmacaAction, type UydurmacaState } from './logic';
import { UydurmacaView } from './View';

export const uydurmaca: VersusGame<UydurmacaState, UydurmacaAction> = {
  kind: 'versus',
  id: 'uydurmaca',
  name: 'Uydurmaca',
  icon: '📖',
  tagline: 'Az bilinen kelimeye sahte anlam uydur, gerçeğini bul, arkadaşlarını kandır.',
  rules:
    'Ekrana az bilinen gerçek bir Türkçe kelime gelir. Herkes sözlükte yazıyormuş gibi inandırıcı bir sahte anlam yazar. Sonra tüm anlamlar, gerçeği de araya karışmış şekilde, isimsiz olarak listelenir ve herkes gerçek olduğunu düşündüğüne oy verir. Gerçeği bulan 2 puan, uydurmasına kanan her oyuncu için yazan 1 puan alır. 5-7 kelime sonunda en çok puanı toplayan kazanır.',
  howTo: {
    goal: 'Gerçek anlamı bulmak ve uydurduğun anlamla başkalarını kandırmak.',
    steps: [
      'Ekrana az bilinen bir kelime gelir; ona inandırıcı bir sahte anlam yaz.',
      'Bütün anlamlar karışık listelenir; gerçek olduğunu düşündüğüne oy ver.',
    ],
    win: 'Gerçeği bulan 2 puan, uydurmana kanan her kişi için 1 puan alır. En çok puanı olan kazanır.',
    tip: 'Sözlük dilinde, kısa ve ciddi yaz.',
  },
  minPlayers: 3,
  maxPlayers: 10,
  tags: ['Parti', 'Blöf', 'Kelime', 'Uzun oyun'],
  difficulty: 'orta',
  minutes: 12,
  levels: ['5 kelime, ara sıra duyulanlar', '6 kelime, karışık', '7 kelime, en az bilinenler'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: UydurmacaView,
};
