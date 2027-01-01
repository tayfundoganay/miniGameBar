import type { VersusGame } from '../../core/types';
import { kutuBot } from './bot';
import { act, init, isOver, result, type KutuAction, type KutuState } from './logic';
import { KutuView } from './View';

export const kutu: VersusGame<KutuState, KutuAction> = {
  kind: 'versus',
  id: 'kutu',
  name: 'Kutu Kapmaca',
  icon: '🟪',
  tagline: 'Sırayla çizgi çek, kutunun son kenarını kapatan kutuyu alır.',
  rules:
    'Sırayla iki nokta arasına bir çizgi çizersiniz. Bir kutunun dördüncü kenarını çizen kutuyu kazanır ve bir hamle daha yapar. Tüm kutular kapandığında en çok kutusu olan kazanır. Üçüncü kenarı çizmeden önce iki kez düşün!',
  howTo: {
    goal: 'Noktaları birleştirip en çok kutuyu kapatmak.',
    steps: [
      'Sıran gelince iki komşu nokta arasına bir çizgi çiz.',
      'Bir kutunun 4. kenarını çizersen kutu senin olur ve bir hamle daha yaparsın.',
    ],
    win: 'Bütün kutular kapanınca en çok kutusu olan kazanır.',
    tip: 'Bir kutunun 3. kenarını çizme; kutuyu rakibe hediye edersin.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Klasik', 'Kafa kafaya', 'Strateji'],
  difficulty: 'orta',
  minutes: 6,
  levels: ['Küçük tahta: 3×3 (3-4 kişide 4×4)', 'Normal tahta: 4×4 (3-4 kişide 5×5)', 'Büyük tahta: 5×5 (3-4 kişide 6×6)'],
  init: (participants, _rng, level) => init(participants, level),
  act,
  result,
  waitingOn: (s) => (isOver(s) ? [] : [s.seats[s.turn]]),
  bot: kutuBot,
  View: KutuView,
};
