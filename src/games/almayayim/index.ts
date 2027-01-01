import type { VersusGame } from '../../core/types';
import { almayayimBot } from './bot';
import { MAX_PLAYERS, MIN_PLAYERS, ROOM, act, drop, init, publicView, restore, result, tick, type AlmaAction, type AlmaState } from './logic';
import { AlmaView } from './View';

export const almayayim: VersusGame<AlmaState, AlmaAction> = {
  kind: 'versus',
  id: 'almayayim',
  name: 'Yok, Almayayım',
  icon: '🍰',
  tagline: 'Teyze tabakla dolaşıyor. Reddetmek bir bahane ister, bahanen biterse yemek zorundasın!',
  rules: `Teyze sırayla herkese bir tabak uzatır. Tabakların kalorisi 3 ile 35 arasıdır ve her tabaktan bir tane vardır. Sıra sendeyken ya tabağı alırsın ya da bir bahane harcayıp reddedersin; harcanan bahane tabağın üstünde kalır ve tabak yanındakine geçer. Tabağı alan üstündeki bütün bahaneleri de alır ve sıradaki tabak önce ona gelir. Bahanesi kalmayan tabağı almak zorundadır. Yemek ${ROOM} puanla başlar: aldığın tabakların kalorisi puanından düşer, elinde kalan her bahane 1 puan ekler. Art arda gelen tabaklar (ör. 12-13-14) tek sayılır ve sadece en küçüğünün kalorisi düşer. Birkaç tabak hiç mutfaktan çıkmaz, yani beklediğin tabak gelmeyebilir. Süre dolarsa bahanesi olan reddeder; bahanesi yoksa ya da tabakta kalorinin yarısı kadar bahane birikmişse alır.`,
  howTo: {
    goal: 'Sofradan en hafif kalkan sen ol: az kalori al, bahanelerini koru.',
    steps: [
      'Sıra sana gelince tabağı al ya da 1 bahane harcayıp yanındakine gönder.',
      'Tabağı alan, üstünde biriken bahaneleri de alır.',
      'Art arda sayılar (12-13-14) tek tabak sayılır, sadece en küçüğü yazılır.',
      'Bahanen kalmadıysa tabağı almak zorundasın.',
    ],
    win: `Her yemek ${ROOM} puanla başlar, kaloriler düşer, kalan bahaneler eklenir. En çok puanı olan kazanır.`,
    tip: 'Sana yarayan ama kimsenin istemediği tabağı bir tur daha gezdir, üstünde bahane biriksin.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Kart', 'Sıra tabanlı', 'Parti'],
  difficulty: 'kolay',
  levels: ['1 yemek, bol bahane', '2 yemek, 9 tabak mutfakta kalır', '2 yemek, az bahane, 11 tabak mutfakta kalır'],
  minutes: 8,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  bot: almayayimBot,
  View: AlmaView,
};
