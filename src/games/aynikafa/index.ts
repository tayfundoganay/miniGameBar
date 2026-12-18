import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, publicView, restore, result, tick, type AyniAction, type AyniState } from './logic';
import { AyniView } from './View';

export const ayniKafa: VersusGame<AyniState, AyniAction> = {
  kind: 'versus',
  id: 'aynikafa',
  name: 'Aynı Kafa',
  icon: '🧠',
  tagline: 'Herkese aynı soru: takım arkadaşlarınla aynı cevabı yazarsan puan!',
  rules:
    'Her turda herkese aynı soru gelir (ör. "Kahvaltıda olmazsa olmaz bir şey"). Herkes gizlice tek bir cevap yazar; herkes yazınca ya da süre bitince cevaplar açılır. Takımın hepsi aynı cevabı yazdıysa takım 3, en az iki kişi aynı yazdıysa 1 puan alır. Küçük yazım farkları, Türkçe harf farkı ve ekler aynı sayılır ("simit", "simitler", "smit"). Efsane seviyesinde iki takımın ortak cevabı da aynıysa iki takımın puanı da yanar. Son sorudan sonra en çok puanı olan takım kazanır.',
  howTo: {
    goal: 'Takım arkadaşlarınla aynı cevabı yazıp en çok puanı toplamak.',
    steps: [
      'Soruyu oku ve aklına gelen ilk cevabı değil, takımının yazacağını yaz.',
      'Cevaplar herkes yazınca birlikte açılır.',
      'Takımın hepsi aynı yazarsa +3, en az iki kişi aynı yazarsa +1.',
    ],
    win: 'Son sorudan sonra en çok puanı olan takım kazanır.',
    tip: 'En sıradan cevap genelde en çok puan getirir.',
  },
  minPlayers: 4,
  maxPlayers: 8,
  teams: { min: 2, max: 4 },
  tags: ['Takım', 'Parti', 'Eş zamanlı', 'Kelime'],
  difficulty: 'kolay',
  levels: ['5 soru, 40 sn', '7 soru, 30 sn', '9 soru, 25 sn, rakiple aynı cevap puan yakar'],
  minutes: 5,
  init,
  initTeams,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  View: AyniView,
};
