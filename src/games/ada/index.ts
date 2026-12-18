import type { VersusGame } from '../../core/types';
import { MAX_PLAYERS, MIN_PLAYERS, RESCUE_BONUS, act, drop, init, privateView, publicView, restore, result, tick, type AdaAction, type AdaState } from './logic';
import { AdaView } from './View';

export const ada: VersusGame<AdaState, AdaAction> = {
  kind: 'versus',
  id: 'ada',
  name: 'Issız Ada',
  icon: '🏝️',
  tagline: 'Üç aşamalı hayatta kalma macerası: batan gemiden kap, adada yaşa, kurtarma gemisine bin.',
  rules: `Birbirine bağlı üç aşamadan oluşan tek bir oyun. 1) Batan gemi: üç dalga halinde sandıklar yüzer; herkes gizlice birini kapar, iki kişinin kaptığı sandık batar. Erzak (her gün 1 yenir), ip (mağarada korur), bıçak (ormanda korur), ilaç (bir yarayı önler), sandık (hazine). 2) Ada: her gün gizlice bir iş seçilir: odun (işaret ateşine +1), orman (+2 erzak, bıçaksız yaralanma riski), mağara (hazine, gidenler bölüşür; ipsiz yaralanma riski), dinlen (+1 can). Erzak yoksa aç kalınır: −1 can. Canı biten sadece dinlenir. 3) Kurtarma: ateş ne kadar büyükse gemide o kadar koltuk olur; herkes gizlice erzak teklif eder, en çok veren biner (eşitlikte çok odun taşıyan). Puan = hazine + kalan erzak; kurtulana +${RESCUE_BONUS}, adada kalan hazinesinin yarısını kaybeder.`,
  howTo: {
    goal: 'Batan gemiden eşya kapıp adada hayatta kalmak ve kurtarma gemisine binmek.',
    steps: [
      'Gemi batarken gizlice bir sandık kap; aynı sandığı kapan olursa sandık batar.',
      'Adada her gün gizlice iş seç: odun, orman, mağara ya da dinlenmek.',
      'Herkesin topladığı odun işaret ateşini büyütür; ateş kadar koltuk gelir.',
      'Son aşamada koltuk için gizlice erzak teklif et; en çok veren biner.',
    ],
    win: `Puan = hazine + kalan erzak, kurtulana +${RESCUE_BONUS}. En yüksek puan kazanır.`,
    tip: 'Herkes mağaraya koşarsa ateş söner ve koltuk kalmaz; biraz odun taşımak sıra önceliği de verir.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Kampanya', 'Yenilikçi', 'Strateji', 'Uzun oyun'],
  difficulty: 'orta',
  minutes: 10,
  levels: ['3 gün, az kaza', '4 gün', '5 gün, sert ada'],
  init: (p, rng, level, now) => init(p, rng, level, now),
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore: (pub) => restore(pub) },
  View: AdaView,
};
