import type { VersusGame } from '../../core/types';
import { dortleBot } from './bot';
import { act, init, result, type DortleAction, type DortleState } from './logic';
import { DortleView } from './View';

export const dortle: VersusGame<DortleState, DortleAction> = {
  kind: 'versus',
  id: 'dortle',
  name: 'Dörtle',
  icon: '🔴',
  tagline: 'Taşları düşür, dördü yan yana getiren kazanır.',
  rules:
    'Sırayla bir sütuna taş bırakırsınız; taş en alttaki boş yere düşer. Yatay, dikey ya da çapraz dört taşı ilk dizen kazanır. Tahta dolarsa berabere.',
  howTo: {
    goal: 'Yatay, dikey ya da çapraz dört taşını yan yana dizmek.',
    steps: [
      'Sıran gelince bir sütuna tıkla; taş en alttaki boş yere düşer.',
      'Rakip üçlü dizdiyse dördüncü yeri hemen kapat.',
    ],
    win: 'Dörtlüyü ilk dizen kazanır. Tahta dolarsa berabere.',
    tip: 'Ortadaki sütunlar daha çok dörtlüye katılır; oyuna ortadan başla.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Klasik', 'Kafa kafaya', 'Sıra tabanlı'],
  difficulty: 'orta',
  minutes: 4,
  init: (participants) => init(participants),
  act,
  result,
  waitingOn: (s) => (s.winner === null && !s.draw ? [s.seats[s.turn]] : []),
  bot: dortleBot,
  View: DortleView,
};
