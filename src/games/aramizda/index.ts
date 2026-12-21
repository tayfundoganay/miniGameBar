import type { VersusGame } from '../../core/types';
import { BET_LOSS, BET_WIN, MIN_PLAYERS, TOP_POINTS, UNANIMOUS_BONUS, act, drop, init, privateView, publicView, restore, result, tick, type AramizdaAction, type AramizdaState } from './logic';
import { AramizdaView } from './View';

export const aramizda: VersusGame<AramizdaState, AramizdaAction> = {
  kind: 'versus',
  id: 'aramizda',
  name: 'Aramızda Kim',
  icon: '🫵',
  tagline: '“Aramızda kim uçağı kaçırır?” Herkes gizlice birini gösterir, sonra kahkaha.',
  rules:
    `Her turda gruptan biri hakkında bir soru çıkar ve herkes gizlice bir oyuncuyu seçer (kendini de seçebilirsin). Oylar açılınca en çok oy alan “seçilen” olur; onu gösteren herkes ${TOP_POINTS} puan alır, herkes aynı kişiyi gösterdiyse +${UNANIMOUS_BONUS} bonus gelir. Berabere kalanların hepsi seçilmiş sayılır; kimse en az 2 oy almadıysa seçilen yoktur. “🙋 Kesin beni seçecekler” iddiasını açarsan ve seçilirsen +${BET_WIN}, seçilmezsen −${BET_LOSS} puan. Son sorudan sonra en çok puanı olan kazanır ve herkesin aldığı unvanlar listelenir.`,
  howTo: {
    goal: 'Grubun kimi göstereceğini tahmin edip çoğunlukla aynı kişiyi seçmek.',
    steps: [
      'Soruyu oku ve gizlice birini seç (kendin de olabilirsin).',
      'Herkesin seni göstereceğinden eminsen 🙋 iddiasını aç.',
      'Oylar açılır: kim kimi göstermiş herkes görür!',
    ],
    win: 'En çok oy alanı gösteren 2 puan, tutan iddia 3 puan alır. En çok puan kazanır.',
    tip: 'Kendi fikrini değil, grubun ne düşüneceğini seç.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 10,
  tags: ['Yeni', 'Parti', 'Eş zamanlı', 'Sohbet'],
  difficulty: 'kolay',
  minutes: 4,
  levels: ['6 soru, tatlı sorular', '8 soru, karışık', '10 soru, iğneleyici sorular'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: AramizdaView,
};
