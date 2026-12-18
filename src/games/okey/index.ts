import type { VersusGame } from '../../core/types';
import { BIG_WIN, WIN, act, drop, init, privateView, publicView, restore, result, tick, type OkeyAction, type OkeyState } from './logic';
import { OkeyView } from './View';

export const okey: VersusGame<OkeyState, OkeyAction> = {
  kind: 'versus',
  id: 'okey',
  name: 'Okey',
  icon: '🀄',
  tagline: 'Istakanı diz, seri ve perleri tamamla, okeyi akıllıca kullan, ilk bitiren kazansın!',
  rules:
    `2-4 kişi, herkes kendi için. 106 taş: 4 renkte 1-13, her taştan iki tane, bir de 2 sahte okey. Gösterge taşının bir üstü (aynı renk) okeydir ve her taşın yerine geçer; sahte okey o okeyin yerine sayılır. Başlayan 15, diğerleri 14 taş alır. Sıran gelince ortadan ya da solundakinin attığı taşı çeker, bir taş atarsın. Seri: aynı renk sıralı en az 3 taş (12-13-1 olur, 13-1-2 olmaz). Per: aynı sayı farklı renk 3-4 taş. 14 taşın tamamı seri ve perlere ya da 7 çifte ayrılınca son taşı atıp bitirirsin: ${WIN} puan, çiftten ya da okey atarak ${BIG_WIN} puan. Orta biterse el berabere. Çaylak 1, Usta 2, Efsane 3 el; Efsane'de okey işaretlenmez, bitiş ipucu da yoktur.`,
  howTo: {
    goal: 'Istakandaki 14 taşı seri ve perlere ayırıp ilk bitiren olmak.',
    steps: [
      'Sıran gelince ortadan ya da soldakinin attığı taşı çek.',
      'Taşlarını diz: aynı renk sıralı (seri) ya da aynı sayı farklı renk (per).',
      'İşine yaramayan bir taşı at; sıra sağdakine geçer.',
      'Hepsi seri ve perlere ayrılınca son taşı seçip Bitir\'e bas.',
    ],
    win: `Bitiren ${WIN} puan alır (çift ya da okey atarak ${BIG_WIN}); ellerin sonunda en çok puanı olan kazanır.`,
    tip: 'Okeyi erken harcama; iki taşlık boşlukları kapatmak için sakla.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Kart', 'Geleneksel', 'Gizli el', 'Sıra tabanlı'],
  difficulty: 'orta',
  levels: ['1 el', '2 el', '3 el'],
  minutes: 10,
  init: (p, rng, level, now) => init(p, rng, level, now),
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore: (pub) => restore(pub) },
  View: OkeyView,
};
