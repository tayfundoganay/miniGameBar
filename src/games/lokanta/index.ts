import type { VersusGame } from '../../core/types';
import { act, drop, init, result, tick, type LokantaAction, type LokantaState } from './logic';
import { LokantaView } from './View';

export const lokanta: VersusGame<LokantaState, LokantaAction> = {
  kind: 'versus',
  id: 'lokanta',
  name: 'Lokanta',
  icon: '🍳',
  tagline: 'Aynı mutfakta tek takımsınız. Siparişler yağarken doğra, pişir, tabakla, servis et; ocağı unutma!',
  rules:
    'Herkes aynı takımdadır. Bir yere dokunursun, aşçın oraya yürür ve elindekine göre işi yapar: kasadan malzeme alır, 🔪 tahtada doğrar (yaklaşık 2 saniye başında durur, ayrılırsan iş yarım kalır), 🔥 ocağa koyar, tabağa ekler ya da servis eder. Et ve pişecek domates önce doğranır. Ocak kendi kendine 6 saniyede pişirir; zamanında alınmazsa yanar ve çöpe gider. Yemek 🍽️ tabağa konup 🛎️ servise götürülür. Tezgâha her şey bırakılabilir, böylece arkadaşına uzatırsın; ada tezgâhının iki yanından da alınır. Bir siparişin malzemesi arttıkça puanı artar (15-25), süresinin ilk yarısında yetişirse 5 bahşiş gelir. Yetişmeyen sipariş 5 puan götürür. Takımın puanı hedefe göre 0-3 yıldız getirir ve tablo puanını belirler; mutfakta en çok iş yapan 1 puan fazla alır.',
  howTo: {
    goal: 'Takımca, süre bitmeden olabildiğince çok sipariş yetiştirmek.',
    steps: [
      'Kasaya, tahtaya, ocağa ya da tezgâha dokun: aşçın gider ve işi yapar.',
      '🔪 işaretli malzemeyi doğra. Pişecek olanı önce doğra, sonra ocağa koy.',
      '🍽️ tabak al, malzemelerin üstüne git, tabağa eklensin.',
      'Hazır tabağı 🛎️ servise götür. Ocakta unutulan yemek yanar!',
    ],
    win: 'Takım birlikte puan ve yıldız toplar. En çok iş yapan aşçı 1 puan fazla alır.',
    tip: 'İş bölümü yapın: biri doğrasın, biri ocağa baksın. Tezgâhtan birbirinize uzatın.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Yeni', 'Takım', 'Aksiyon', 'Eş zamanlı'],
  difficulty: 'orta',
  minutes: 3,
  levels: ['2,5 dk, 3 yemek, açık mutfak', '3 dk, 4 yemek, bölünmüş mutfak', '3,5 dk, 5 yemek, malzemeler iki ayrı yanda'],
  init,
  act,
  result,
  tick,
  drop,
  View: LokantaView,
};
