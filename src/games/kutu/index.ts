import type { VersusGame } from '../../core/types';
import { act, init, result, type KutuAction, type KutuState } from './logic';
import { KutuView } from './View';

export const kutu: VersusGame<KutuState, KutuAction> = {
  kind: 'versus',
  id: 'kutu',
  name: 'Kutu Kapmaca',
  icon: '🟪',
  tagline: 'Sırayla çizgi çek, kutunun son kenarını kapatan kutuyu alır.',
  rules:
    'Sırayla iki nokta arasına bir çizgi çizersiniz. Bir kutunun dördüncü kenarını çizen kutuyu kazanır ve bir hamle daha yapar. Tüm kutular kapandığında en çok kutusu olan kazanır. Üçüncü kenarı çizmeden önce iki kez düşün!',
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Klasik', 'Kafa kafaya', 'Strateji'],
  difficulty: 'orta',
  minutes: 6,
  levels: ['Küçük tahta: 3×3 (3-4 kişide 4×4)', 'Normal tahta: 4×4 (3-4 kişide 5×5)', 'Büyük tahta: 5×5 (3-4 kişide 6×6)'],
  init: (participants, _rng, level) => init(participants, level),
  act,
  result,
  View: KutuView,
};
