import type { VersusGame } from '../../core/types';
import { act, drop, initPairs, initTeams, privateView, publicView, restore, result, tick, type BatakAction, type BatakState } from '../batak/logic';
import { BatakView } from '../batak/View';

/** Batak for two partner teams: same rules and table as Batak, tricks counted per team. */
export const esliBatak: VersusGame<BatakState, BatakAction> = {
  kind: 'versus',
  id: 'eslibatak',
  name: 'Eşli Batak',
  icon: '🤝',
  tagline: 'Batak, 2’ye 2: karşındaki ortağın, ihaleyi takımca tutturun!',
  rules:
    'İhaleli Batak’ın eşli hali. 4 kişi iki takım olur ve ortaklar karşılıklı oturur. Herkese 13 kart dağıtılır. Sırayla ihale verilir: takımınızın kaç el alacağını söylersin (en az 7) ya da pas geçersin; en yüksek ihaleyi veren kozu seçer ve ilk kartı atar. Oyun kuralları Batak ile aynı: yerdeki rengi at, varsa büyüğünü at; o renk yoksa koz at, koz atılmışsa daha büyüğünü at; koz kırılmadan kozla el açılmaz. El sonunda ortakların aldığı eller toplanır: ihaleyi alan takım toplam ihale kadar el aldıysa aldığı el kadar puan alır, alamadıysa ihale kadar puan kaybeder. Diğer takım aldığı el kadar puan alır. Çaylak seviyesinde büyüğünü atma zorunluluğu yoktur; Efsane seviyesinde hiç el alamayan takım da ihale kadar kaybeder. Ayrılan oyuncunun kartlarını otomatik oyuncu oynar.',
  howTo: {
    goal: 'Ortağınla birlikte elleri toplayıp takımca en çok puanı yapmak.',
    steps: [
      'Takımınızın kaç el alacağını söyle (en az 7) ya da pas geç; en yüksek ihale kozu seçer.',
      'Yerdeki rengi at, varsa daha büyüğünü at; o renk yoksa koz atmak zorundasın.',
      'Ortağının aldığı el de takımına sayılır: ortağın eli alıyorsa büyük kartını harcama.',
    ],
    win: 'İhaleyi tutturan takım aldığı el kadar puan alır, tutturamayan batar. Son elden sonra puanı yüksek takım kazanır.',
    tip: 'Ortağının ihalesine güçlü bir renkle destek ol, gereksiz yere üstüne çıkma.',
  },
  minPlayers: 4,
  maxPlayers: 4,
  teams: { min: 2, max: 2 },
  tags: ['Takım', 'Kart', 'Geleneksel', 'Gizli el'],
  difficulty: 'orta',
  minutes: 14,
  levels: [
    '2 el, büyüğünü atma zorunluluğu yok',
    '3 el, klasik kurallar',
    '4 el, klasik kurallar ve el alamayan takım da batar',
  ],
  init: (participants, rng, level, now) => initPairs(participants, rng, level, now),
  initTeams: (teams, rng, level, now) => initTeams(teams, rng, level, now),
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore: (s) => restore(s) },
  View: BatakView,
};
