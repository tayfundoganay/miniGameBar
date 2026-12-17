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
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yenilikçi', 'Rekor yarışı', 'Zamanlama'],
  difficulty: 'kolay',
  levels: ['Yavaş blok', 'Normal hız', 'Çok hızlı'],
  durationSec: 60,
  scoreUnit: 'puan',
  View: KuleView,
};
