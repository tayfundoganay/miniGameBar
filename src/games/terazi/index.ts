import type { VersusGame } from '../../core/types';
import { teraziBot } from './bot';
import { SAFE_BONUS, act, drop, init, result, tick, type TeraziAction, type TeraziState } from './logic';
import { TeraziView } from './View';

export const terazi: VersusGame<TeraziState, TeraziAction> = {
  kind: 'versus',
  id: 'terazi',
  name: 'Terazi',
  icon: '⚖️',
  tagline: 'Sırayla teraziye ağırlık koy. Uzağa koyan çok kazanır, deviren her şeyi kaybeder.',
  rules:
    `Terazinin iki yanında 4'er yer var. Herkesin elinde 1-5 kg ağırlıklar olur. Sıran gelince bir ağırlığını bir yere koyarsın: ağırlık × merkeze uzaklık kadar puan biriktirirsin. Terazinin dengesi sınırı aşarsa (Çaylak 14, Usta 10, Efsane 8) terazi devrilir: deviren bu turda biriktirdiği puanı kaybeder, diğerleri puanlarını kasaya koyar ve tur biter. Tüm ağırlıklar konup terazi ayakta kalırsa herkes +${SAFE_BONUS} alır. Pas geçmek yok, süre biterse en hafif ağırlığın en güvenli yere konur. Efsane seviyesinde her tur terazide bir ağırlıkla başlar. Son turdan sonra en çok puanı olan kazanır.`,
  howTo: {
    goal: 'Teraziyi devirmeden en çok puanı toplamak.',
    steps: [
      'Sıran gelince bir ağırlık seç.',
      'Koyacağın yeri seç: uzak yer çok puan verir ama dengeyi çok bozar.',
      '💥 işaretli yerler teraziyi devirir.',
    ],
    win: 'Son turdan sonra en çok puanı olan kazanır.',
    tip: 'Dengeyi bir yana yatırıp ağır ağırlıkları rakiplerine bırak: sonunda koyacak güvenli yer bulamazlar.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Yeni', 'Kafa kafaya', 'Sıra tabanlı', 'Risk'],
  difficulty: 'kolay',
  levels: ['2 tur, geniş denge', '3 tur', '3 tur, dar denge, başlangıç ağırlığı'],
  minutes: 5,
  init,
  act,
  result,
  tick,
  drop,
  bot: teraziBot,
  View: TeraziView,
};
