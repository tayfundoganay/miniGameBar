import type { VersusGame } from '../../core/types';
import { FIRST_BONUS, MAX_STROKES, act, drop, init, result, tick, type GolfAction, type GolfState } from './logic';
import { GolfView } from './View';

export const miniGolf: VersusGame<GolfState, GolfAction> = {
  kind: 'versus',
  id: 'minigolf',
  name: 'Mini Golf',
  icon: '⛳',
  tagline: 'Aynı parkurda aynı anda vurun: az vuruşla deliğe sok, ilk sokan ol!',
  rules:
    `Herkes aynı deliği aynı anda, kendi topuyla oynar; toplar birbirinin içinden geçer ve arkadaşlarının vuruşlarını canlı görürsün. Sapan gibi geri çekip bırakınca top gider. Tek vuruşta sokmak 10 puan, iki vuruş 7, üç 5, dört 4, beş 3, altı 2, yedi 1 puan. Deliğe ilk sokan +${FIRST_BONUS} puan alır. 🟦 Suya düşen top eski yerine döner ve 1 ceza vuruşu yazılır, 🟨 kum topu yavaşlatır, oklu şerit hızlandırır, pembe tamponlar sektirir. Çok hızlı giden top deliğin üstünden atlar. Her delik için 75 saniye ve en çok ${MAX_STROKES} vuruş hakkı var.`,
  howTo: {
    goal: 'Topu en az vuruşla ve herkesten önce deliğe sokmak.',
    steps: [
      'Parkurun herhangi bir yerine bas, geri çek ve bırak: ne kadar çekersen o kadar sert.',
      'Duvarlardan ve tamponlardan sektirerek kestirme bul.',
      'Su 1 ceza vuruşu, kum yavaşlatır, oklu şerit hızlandırır.',
    ],
    win: 'Tek vuruş 10, iki 7, üç 5 puan… İlk sokan +1. En çok puanı toplayan kazanır.',
    tip: 'Çok hızlı top deliğin üstünden atlar, son vuruşu yumuşak yap.',
  },
  minPlayers: 2,
  maxPlayers: 8,
  tags: ['Yeni', 'Parti', 'Eş zamanlı', 'Fizik'],
  difficulty: 'kolay',
  minutes: 4,
  levels: ['4 kolay delik', '5 karışık delik', '6 zor delik'],
  init,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: GolfView,
};
