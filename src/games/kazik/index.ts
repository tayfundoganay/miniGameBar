import type { VersusGame } from '../../core/types';
import { kazikBot } from './bot';
import { LEVELS, LOYAL_BONUS, MAX_PLAYERS, MIN_PLAYERS, SHIELD_FINE, START_GOLD, act, drop, init, privateView, publicView, restore, result, tick, type KazikAction, type KazikState } from './logic';
import { KazikView } from './View';

const U = LEVELS[1];

export const kazik: VersusGame<KazikState, KazikAction> = {
  kind: 'versus',
  id: 'kazik',
  name: 'Dost Kazığı',
  icon: '🗡️',
  tagline: 'Her tur bir sandık altın. El sıkış, ortak ol… sonra paylaş, kalkan kaldır ya da sırtından bıçakla.',
  rules: `Herkes ${START_GOLD} altınla başlar. Her tur ortaya bir sandık altın gelir (son turda iki kat). 1) Anlaşma: masada birine dokunup el uzatırsın; o da sana uzatırsa bu tur ortaksınız (el uzatmalar herkese açık, sohbette pazarlık serbest). 2) Gizli hamle: herkes gizlice bir kart seçer. 🤝 Paylaş: sandık paylaşanlara eşit bölünür, artan altın sonraki sandığa kalır; kimse paylaşmazsa sandığın tamamı devreder. 🔪 Kazıkla: bir oyuncu seç ve kesesinden altın çal (Usta: ${U.steal}). Seçtiğin kişi ortağınsa bu bir İHANET'tir ve çok daha fazla çalarsın (Usta: ${U.betray}), ama adının yanına herkesin göreceği bir 🐍 yazılır. 🛡️ Kalkan: o tur sandıktan pay almazsın, ama seni kazıklayan sana ${SHIELD_FINE} altın ceza öder; hakkın sınırlıdır (Usta: ${U.shields}). İki ortak da paylaşırsa ikisine +${LOYAL_BONUS} sadakat altını. İki kişi birbirini kazıklarsa bıçaklar çarpışır, kimse bir şey alamaz. 3) Açılış: kartlar açılır ve sırayla oynanır: önce paylaşım, sonra sadakat, çarpışma, kalkanlar ve kazıklar (önce ihanetler). Son turdan sonra en çok altını olan kazanır.`,
  howTo: {
    goal: 'Son turda en dolu keseye sahip olmak: dost kal ya da tam zamanında kazıkla.',
    steps: [
      'Anlaşma: birine el uzat; o da uzatırsa bu tur ortaksınız.',
      'Gizlice kart seç: 🤝 Paylaş, 🔪 Kazıkla ya da 🛡️ Kalkan.',
      'Ortağını kazıklamak çok kazandırır ama herkes 🐍 görür.',
      'Kartlar açılınca bıçaklar uçar, altınlar el değiştirir.',
    ],
    win: 'Son turdan sonra en çok altını olan kazanır. Son turun sandığı iki kat!',
    tip: 'Kalkan, kazıklanacağını sezdiğin tur içindir. Son turda kimseye güvenme…',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Parti', 'İhanet', 'Blöf', 'Eş zamanlı'],
  difficulty: 'kolay',
  levels: [
    `${LEVELS[0].rounds} tur, ${LEVELS[0].shields} kalkan, ihanet ${LEVELS[0].betray} altın`,
    `${LEVELS[1].rounds} tur, ${LEVELS[1].shields} kalkan, ihanet ${LEVELS[1].betray} altın`,
    `${LEVELS[2].rounds} tur, ${LEVELS[2].shields} kalkan, ihanet ${LEVELS[2].betray} altın`,
  ],
  minutes: 7,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  bot: kazikBot,
  View: KazikView,
};
