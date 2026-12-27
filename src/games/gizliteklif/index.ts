import type { VersusGame } from '../../core/types';
import { act, init, publicView, restore, result, tick, type GizliTeklifAction, type GizliTeklifState } from './logic';
import { GizliTeklifView } from './View';

export const gizliTeklif: VersusGame<GizliTeklifState, GizliTeklifAction> = {
  kind: 'versus',
  id: 'gizliteklif',
  name: 'Gizli Teklif',
  icon: '💎',
  tagline: 'Herkes aynı anda gizlice teklif verir, en yüksek tek teklif kazanır.',
  rules:
    'Herkesin elinde 1-10 arası teklif kartları var. Her turda bir ödül açılır ve herkes gizlice bir kart seçer. Kartlar aynı anda açılır: kimsenin eşlemediği en yüksek teklif ödülü alır. Aynı kartı oynayanlar birbirini iptal eder; kimse tek kalmazsa ödül bir sonraki tura devreder. Oynanan kart geri gelmez. 10 turun sonunda en çok puanı toplayan kazanır.',
  howTo: {
    goal: 'Açılan ödülleri kapıp en çok puanı toplamak.',
    steps: [
      'Her turda bir ödül açılır; elindeki 1-10 kartlarından birini gizlice seç.',
      'Kartlar aynı anda açılır. Aynı kartı oynayanlar birbirini iptal eder.',
      'Kimsenin eşlemediği en yüksek kart ödülü alır. Kullandığın kart geri gelmez.',
    ],
    win: '10 tur sonunda en çok puanı olan kazanır.',
    tip: 'Herkes 10\'unu büyük ödüle saklar; bazen orta bir kart daha güvenlidir.',
  },
  minPlayers: 2,
  maxPlayers: 8,
  tags: ['Yeni', 'Eş zamanlı', 'Blöf', 'Strateji'],
  difficulty: 'orta',
  minutes: 6,
  init,
  act,
  tick,
  result,
  // The last turn has its own timer (`until`).
  waitingOn: (s) => (s.prize === null || s.until !== null ? [] : s.players.filter((p) => !s.ready.includes(p))),
  hidden: { publicView, restore },
  View: GizliTeklifView,
};
