import type { RaceGame } from '../../core/types';
import { KuleView } from './View';

export const kule: RaceGame = {
  kind: 'race',
  id: 'kule',
  name: 'Kule',
  icon: '🏗️',
  tagline: 'Kayan blokları üst üste diz, en yüksek kuleyi sen kur.',
  rules:
    'Blok sağa sola kayar; doğru anda bırakıp kulenin üstüne oturt. Taşan kısım kesilir ve blok daralır. Tam üstüne bırakırsan kusursuz sayılır: art arda kusursuzlar bonus puan verir ve bloğu biraz genişletir. Bloğu tamamen ıskalarsan kulen biter.',
  howTo: {
    goal: 'Blokları üst üste dizip en yüksek kuleyi kurmak.',
    steps: [
      'Blok sağa sola kayar; doğru anda dokun ya da Boşluk tuşuna bas.',
      'Kulenin dışına taşan kısım kesilir ve blok daralır.',
      'Tam üstüne bırakırsan kusursuz sayılır ve bonus alırsın.',
    ],
    win: 'Bloğu tamamen ıskalarsan kulen biter. Süre bitince en çok puanı olan kazanır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yenilikçi', 'Rekor yarışı', 'Zamanlama'],
  difficulty: 'kolay',
  levels: ['Yavaş blok', 'Normal hız', 'Çok hızlı'],
  durationSec: 60,
  scoreUnit: 'puan',
  // At most 5 points a block and ~3 blocks a second.
  maxScore: () => 60 * 3 * 5,
  View: KuleView,
};
