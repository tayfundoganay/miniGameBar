import type { VersusGame } from '../../core/types';
import { LOSS, act, drop, init, result, tick, type GecmisAction, type GecmisState } from './logic';
import { GecmisView } from './View';

export const gecmis: VersusGame<GecmisState, GecmisAction> = {
  kind: 'versus',
  id: 'gecmis',
  name: 'Geçmişin Peşinde',
  icon: '👻',
  tagline: 'Para topla, ama attığın her adım birkaç saniye sonra hayalet olarak peşinden gelir.',
  rules:
    `Herkes aynı arenada karakterini yönetir ve 🪙 para toplar (🌟 3 değerinde). Ama her oyuncunun yolu birkaç saniye sonra 👻 hayalet olarak aynen tekrar yürünür: Çaylak'ta 6 saniye geriden 1 hayalet, Usta'da 2, Efsane'de 3 hayalet. Uzun süre durursan kendi hayaletin sana yetişir. Herhangi bir hayalete (kendininki dahil) çarparsan ${LOSS} paran yere saçılır ve bir an sersemlersin. Süre bitince en çok parası olan kazanır.`,
  howTo: {
    goal: 'Hayaletlere çarpmadan en çok parayı toplamak.',
    steps: [
      'Ok tuşları / WASD ya da kaydırarak yürü.',
      'Geçtiğin yol birkaç saniye sonra hayalet olur: kendi izine de dikkat!',
      'Hayalete çarparsan 2 paran saçılır.',
    ],
    win: 'Süre bitince en çok parası olan kazanır.',
    tip: 'Durma ve aynı yerde dönüp durma: kendi hayaletin seni yakalar. Geniş daireler çiz.',
  },
  minPlayers: 2,
  maxPlayers: 6,
  tags: ['Yeni', 'Aksiyon', 'Karakter', 'Eş zamanlı'],
  difficulty: 'orta',
  minutes: 2,
  levels: ['60 sn, 1 hayalet', '75 sn, 2 hayalet', '90 sn, 3 hayalet'],
  init,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: GecmisView,
};
