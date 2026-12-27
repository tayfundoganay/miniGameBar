import type { VersusGame } from '../../core/types';
import { FOOLED, FOUND, MASTER, MAX_PLAYERS, MIN_PLAYERS, SURE, act, drop, init, privateView, publicView, restore, result, tick, type IkiAction, type IkiState } from './logic';
import { IkiDogruView } from './View';

export const ikiDogru: VersusGame<IkiState, IkiAction> = {
  kind: 'versus',
  id: 'ikidogru',
  name: 'İki Doğru Bir Yalan',
  icon: '🤥',
  tagline: 'Kendin hakkında iki gerçek, bir yalan yaz. Bakalım arkadaşların seni ne kadar tanıyor?',
  rules: `Herkes aynı anda kendisi hakkında iki doğru ve bir yalan cümle yazar. Sonra sırayla sahneye çıkarsınız: üç cümle karışık sırayla görünür, diğerleri hangisinin yalan olduğunu gizlice seçer. Yalanı bulan ${FOUND} puan alır. Usta ve Efsane'de "Eminim" diyebilirsin: bilirsen ${SURE} puan daha kazanır, yanılırsan ${SURE} puan kaybedersin. Sahnedeki oyuncu kandırdığı her kişi için ${FOOLED}, herkesi kandırırsa ${MASTER} puan daha alır. Süresinde yazmayan o tur sahneye çıkmaz ama oy verebilir. Efsane'de iki tur oynanır.`,
  howTo: {
    goal: 'Arkadaşlarının yalanını bulmak, kendi yalanını yutturmak.',
    steps: ['Kendin hakkında iki doğru, bir yalan yaz.', 'Sırayla sahneye çıkılır, üç cümle karışık görünür.', 'Yalan hangisi? Gizlice seç. Çok eminsen bunu da söyle.'],
    win: `Yalanı bulmak ${FOUND}, birini kandırmak ${FOOLED} puan. En çok puan toplayan kazanır.`,
    tip: 'En iyi yalan gerçeğe yakın olandır. Garip ama doğru şeylerle kafa karıştır.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Parti', 'Blöf', 'Tanışma', 'Yazma'],
  difficulty: 'kolay',
  levels: ['1 tur', '1 tur, "Eminim" bahsi var', '2 tur, "Eminim" bahsi var'],
  minutes: 8,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: IkiDogruView,
};
