import type { VersusGame } from '../../core/types';
import { gizliTeklifBot } from './bot';
import { act, init, publicView, restore, result, tick, type GizliTeklifAction, type GizliTeklifState } from './logic';
import { GizliTeklifView } from './View';

export const gizliTeklif: VersusGame<GizliTeklifState, GizliTeklifAction> = {
  kind: 'versus',
  id: 'gizliteklif',
  name: 'Gizli Teklif',
  icon: '💎',
  tagline: 'Herkes aynı anda gizlice teklif verir, en yüksek tek teklif kazanır.',
  rules:
    'Herkesin elinde 1-10 arası teklif kartları var. Her turda bir taş açılır ve herkes gizlice bir kart seçer. Kartlar tek tek açılır: kimsenin eşlemediği en yüksek teklif ödülü alır. Aynı kartı oynayanlar çakışır ve iptal olur; kimse alamazsa taş bir sonraki tura devreder. Oynanan kart geri gelmez. Usta ve Efsane seviyesinde lanetli (eksi) taşlar da çıkar: onu en DÜŞÜK tek teklif alır. Devreden taşla toplam eksiyse tur lanetli sayılır. Bu seviyelerde herkesin bir kez kullanacağı güçler var ve kartla birlikte gizlice oynanır. Çifte: ödülü alırsan iki katı sayılır, alamazsan boşa gider. Kalkan (Efsane): teklifin çakışmaz ve lanet sana gelmez; iki kalkanlı aynı kart yine çakışır. 10 turun sonunda en çok puanı toplayan kazanır.',
  howTo: {
    goal: 'Ödülleri kapıp lanetlerden kaçarak en çok puanı toplamak.',
    steps: [
      'Her turda elindeki 1-10 kartlarından birini gizlice seç. Oynadığın kart geri gelmez.',
      'En yüksek tek teklif ödülü alır. Aynı kartı oynayanlar çakışır, iptal olur.',
      'Lanetli 💀 taşı ise en düşük tek teklif alır ve puan kaybeder (Usta, Efsane).',
      'Bir kez kullanılan güçler: ×2 Çifte ödülü ikiye katlar, 🛡️ Kalkan teklifini korur (Efsane).',
    ],
    win: '10 tur sonunda en çok puanı olan kazanır.',
    tip: 'Üstünde "çakışmaz" yazan kart rakiplerde kalmadı: onu kimse iptal edemez.',
  },
  minPlayers: 2,
  maxPlayers: 8,
  tags: ['Yeni', 'Eş zamanlı', 'Blöf', 'Strateji'],
  difficulty: 'orta',
  minutes: 7,
  levels: ['Klasik: lanet ve güç yok', '2 lanetli taş ve Çifte gücü', '3 lanetli taş, Çifte ve Kalkan'],
  init,
  act,
  tick,
  result,
  // The last turn has its own timer (`until`).
  waitingOn: (s) => (s.prize === null || s.until !== null ? [] : s.players.filter((p) => !s.ready.includes(p))),
  hidden: { publicView, restore },
  bot: gizliTeklifBot,
  View: GizliTeklifView,
};
