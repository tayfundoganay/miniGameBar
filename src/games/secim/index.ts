import type { VersusGame } from '../../core/types';
import { secimBot } from './bot';
import { BUDGET, MIN_PLAYERS, act, drop, init, publicView, restore, result, tick, type SecimAction, type SecimState } from './logic';
import { SecimView } from './View';

export const secim: VersusGame<SecimState, SecimAction> = {
  kind: 'versus',
  id: 'secim',
  name: 'Seçim Gecesi',
  icon: '🗳️',
  tagline: 'Kampanya bütçeni şehirlere gizlice dağıt. Her şehri en çok harcayan alır.',
  rules:
    `Her tur her aday ${BUDGET} altınlık kampanya bütçesini şehirlere gizlice dağıtır. Herkes hazır olunca (ya da süre bitince) planlar açılır: her şehri orada en çok harcayan kazanır ve şehrin oy değeri kadar puan alır. Eşitlikte şehri elinde tutan aday kazanır, kimse tutmuyorsa şehir boşa gider. Efsane seviyesinde harcanmayan para sonraki tura kalır. Son turdan sonra en çok oyu olan kazanır.`,
  howTo: {
    goal: 'Şehirleri kazanıp en çok oyu toplamak.',
    steps: [
      'Bütçeni + ve − ile şehirlere dağıt.',
      '"Kampanyayı gönder" de; planın gizli kalır.',
      'Planlar açılınca her şehri en çok harcayan alır.',
    ],
    win: 'Son turdan sonra en çok oyu olan aday kazanır.',
    tip: 'Herkes büyük şehre yığılırsa küçük şehirleri ucuza toplayabilirsin.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 6,
  tags: ['Yeni', 'Strateji', 'Eş zamanlı', 'Blöf'],
  difficulty: 'orta',
  levels: ['5 şehir, 3 tur', '7 şehir, 3 tur', '9 şehir, 4 tur, para birikir'],
  minutes: 5,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  bot: secimBot,
  View: SecimView,
};
