import type { RaceGame } from '../../core/types';
import { DURATION_SEC } from './logic';
import { TokmakView } from './View';

export const tokmak: RaceGame = {
  kind: 'race',
  id: 'tokmak',
  name: 'Tokmak',
  icon: '🔨',
  tagline: 'Deliklerden çıkan köstebekleri tokmakla, bombalara dokunma.',
  rules:
    'Herkesin tahtasında köstebekler aynı anda, aynı deliklerden çıkar. Köstebek 1, altın köstebek 3 puan; bombaya vurursan 3 puan gider. Tur ilerledikçe köstebekler daha sık çıkar ve daha çabuk saklanır. Kâbus seviyesinde bombalar köstebek kılığına girer; onları sadece başlarındaki 🧨 fitil ele verir.',
  howTo: {
    goal: 'Saklanmadan önce olabildiğince çok köstebeği vurmak.',
    steps: [
      'Delikten çıkan köstebeğe dokun: 🐹 1 puan, 🌟 altın köstebek 3 puan.',
      '💣 bombaya dokunma: 3 puanın gider.',
      'Klavyede 1-9 tuşları delikleri vurur (numpad düzeninde).',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Refleks'],
  difficulty: 'kolay',
  levels: ['Yavaş köstebekler, az bomba', 'Hızlanan köstebekler', 'Çok hızlı, bol bomba', 'Bombalar köstebek kılığında: fitiline bak'],
  durationSec: DURATION_SEC,
  scoreUnit: 'puan',
  // Every mole of the busiest schedule hit, gold ones included (~140 pops).
  maxScore: () => 450,
  View: TokmakView,
};
