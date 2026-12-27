import type { VersusGame } from '../../core/types';
import { BET_LOSS, BET_WIN, MIN_PLAYERS, TOP_POINTS, UNANIMOUS_BONUS, act, drop, privateView, publicView, result, tick, type AramizdaAction, type AramizdaState } from '../aramizda/logic';
import { init, restore } from './logic';
import { CakmakView } from './View';

export const cakmak: VersusGame<AramizdaState, AramizdaAction> = {
  kind: 'versus',
  id: 'cakmak',
  name: 'Çakmak',
  icon: '🔥',
  tagline: '+18 · Aramızda Kim’in cesur hâli: flört, sır, ihanet. Sorular gittikçe ısınır.',
  rules:
    `Yetişkin arkadaş grupları içindir. Kurallar Aramızda Kim ile aynı, sorular çok daha cesur: 10 soru vardır ve her turda biraz daha ısınır. Herkes gizlice soruya en çok uyan oyuncuyu seçer (kendini de seçebilirsin). Oylar açılınca en çok oy alan “seçilen” olur; onu gösteren herkes ${TOP_POINTS} puan alır, herkes aynı kişiyi gösterdiyse +${UNANIMOUS_BONUS} bonus gelir. Berabere kalanların hepsi seçilmiş sayılır; kimse en az 2 oy almadıysa seçilen yoktur. “🙋 Kesin beni seçecekler” iddiasını açarsan ve seçilirsen +${BET_WIN}, seçilmezsen −${BET_LOSS} puan. Son sorudan sonra en çok puanı olan kazanır.`,
  howTo: {
    goal: 'Cesur sorularda grubun kimi göstereceğini tahmin etmek.',
    steps: [
      'Soruyu oku ve gizlice birini seç (kendin de olabilirsin).',
      'Herkesin seni göstereceğinden eminsen 🙋 iddiasını aç.',
      'Oylar açılır: kim kimi göstermiş herkes görür!',
    ],
    win: 'En çok oy alanı gösteren 2 puan, tutan iddia 3 puan alır. En çok puan kazanır.',
    tip: 'Oylar açık açılır. Alınmak yok, savunma yapmak serbest!',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 10,
  tags: ['Yeni', '+18', 'Parti', 'Eş zamanlı', 'Sohbet'],
  difficulty: 'kolay',
  minutes: 5,
  adult: true,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: CakmakView,
};
