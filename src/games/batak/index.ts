import type { VersusGame } from '../../core/types';
import { batakBot } from './bot';
import { act, drop, init, privateView, publicView, restore, result, tick, type BatakAction, type BatakState } from './logic';
import { BatakView } from './View';

export const batak: VersusGame<BatakState, BatakAction> = {
  kind: 'versus',
  id: 'batak',
  name: 'Batak',
  icon: '♠️',
  tagline: 'İhaleyi al, kozu sen seç, dediğin kadar eli topla. Tutturamazsan batarsın!',
  rules:
    'İhaleli Batak, herkes kendi için oynar. 4 kişide herkese 13, 3 kişide 17 kart dağıtılır (3 kişide sinek 2 çıkarılır). Sırayla ihale verilir: kaç el alacağını söylersin (4 kişide en az 5, 3 kişide en az 6) ya da pas geçersin; en yüksek ihaleyi veren kozu seçer ve ilk kartı atar. Yerden gelen rengi atmak zorundasın ve elinde varsa yerdekinden büyüğünü atmalısın. O renk yoksa koz atmak zorundasın; koz atılmışsa elinde varsa daha büyük koz atmalısın. Koz yere düşmeden (kırılmadan) kozla el açılamaz. Eli en büyük koz, koz yoksa açılan rengin en büyüğü alır. İhaleyi tutturan aldığı el kadar puan alır, tutturamayan ihale kadar puan kaybeder (batar). Diğerleri aldıkları el kadar puan alır. Çaylak seviyesinde büyüğünü atma zorunluluğu yoktur; Efsane seviyesinde hiç el alamayan da ihale kadar puan kaybeder. Süre dolarsa en küçük uygun kart kendiliğinden atılır; oyundan ayrılanın kartlarını otomatik oyuncu oynar.',
  howTo: {
    goal: 'Elleri (4 kartlık turları) toplayıp el sonunda en çok puanı yapmak.',
    steps: [
      'Kartlar dağıtılınca kaç el alacağını söyle (ihale) ya da pas geç; en yüksek ihale kozu seçer.',
      'Yerdeki rengi at, varsa daha büyüğünü at; o renk yoksa koz atmak zorundasın.',
      'Eli en büyük koz, koz yoksa açılan rengin en büyük kartı alır.',
    ],
    win: 'İhaleyi tutturan aldığı el kadar puan alır, tutturamayan batar. Son elden sonra en çok puanı olan kazanır.',
    tip: 'Uzun ve güçlü bir rengin (As, Papaz) varsa ihaleye gir ve onu koz seç.',
  },
  minPlayers: 3,
  maxPlayers: 4,
  tags: ['Kart', 'Geleneksel', 'Gizli el', 'Uzun oyun'],
  difficulty: 'orta',
  minutes: 14,
  levels: [
    '2 el, büyüğünü atma zorunluluğu yok',
    '3 el, klasik kurallar',
    '4 el, klasik kurallar ve el alamayan da batar',
  ],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  bot: batakBot,
  View: BatakView,
};
