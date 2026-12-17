import type { VersusGame } from '../../core/types';
import { act, init, publicView, restore, result, type GizliTeklifAction, type GizliTeklifState } from './logic';
import { GizliTeklifView } from './View';

export const gizliTeklif: VersusGame<GizliTeklifState, GizliTeklifAction> = {
  kind: 'versus',
  id: 'gizliteklif',
  name: 'Gizli Teklif',
  icon: '💎',
  tagline: 'Herkes aynı anda gizlice teklif verir, en yüksek tek teklif kazanır.',
  rules:
    'Herkesin elinde 1-10 arası teklif kartları var. Her turda bir ödül açılır ve herkes gizlice bir kart seçer. Kartlar aynı anda açılır: kimsenin eşlemediği en yüksek teklif ödülü alır. Aynı kartı oynayanlar birbirini iptal eder; kimse tek kalmazsa ödül bir sonraki tura devreder. Oynanan kart geri gelmez. 10 turun sonunda en çok puanı toplayan kazanır.',
  minPlayers: 2,
  maxPlayers: 8,
  tags: ['Yeni', 'Eş zamanlı', 'Blöf', 'Strateji'],
  difficulty: 'orta',
  minutes: 6,
  init,
  act,
  result,
  hidden: { publicView, restore },
  View: GizliTeklifView,
};
