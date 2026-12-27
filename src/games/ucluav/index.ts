import type { VersusGame } from '../../core/types';
import { MAX_PLAYERS, MIN_PLAYERS, WIN, act, drop, init, result, tick, type UcluAction, type UcluState } from './logic';
import { UcluAvView } from './View';

export const ucluAv: VersusGame<UcluState, UcluAction> = {
  kind: 'versus',
  id: 'ucluav',
  name: 'Üçlü Av',
  icon: '🔺',
  tagline: 'Herkes aynı masaya bakar, uyumlu üç kartı ilk gören kapar. Göz mü hızlı, parmak mı?',
  rules: `Kartlarda renk, sayı, şekil ve (Usta ile Efsane'de) dolgu farklıdır. Üç kart, her özellik için ya üçünde de aynı ya da üçünde de farklıysa bir üçlüdür. Örnek: üçü de mavi, üçü de top, ama bir, iki ve üç tane. Bir özellik iki kartta aynı, üçüncüde farklıysa üçlü olmaz. Herkes aynı masaya bakar; üç karta ilk dokunan üçlüyü alır ve ${WIN} puan kazanır, yerine yeni kartlar gelir. Yanlış üçlü puan götürür ve kısa süre bekletir. Masada her zaman en az bir üçlü vardır; uzun süre bulunamazsa bir kart parlar (Efsane'de ipucu yoktur ve her üçlüden sonra kartların yeri karışır).`,
  howTo: {
    goal: 'Ortak masadaki uyumlu üç kartı herkesten önce bulmak.',
    steps: ['Renk, sayı, şekil ve dolguya bak.', 'Her özellik üç kartta ya hep aynı ya hep farklı olmalı.', 'Üç karta dokun: doğruysa senin, yanlışsa puan kaybedip beklersin.'],
    win: `Her üçlü ${WIN} puan. Süre bitince en çok puanı olan kazanır.`,
    tip: 'İki kart seç, üçüncünün nasıl olması gerektiğini düşün ve onu ara.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Dikkat', 'Eş zamanlı', 'Refleks'],
  difficulty: 'orta',
  levels: ['3 özellik, 9 kart, 3 dk', '4 özellik, 12 kart, 3,5 dk', '4 özellik, ipucu yok, kartlar karışır'],
  minutes: 4,
  init,
  act,
  result,
  tick,
  drop,
  View: UcluAvView,
};
