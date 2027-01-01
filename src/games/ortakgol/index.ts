import type { VersusGame } from '../../core/types';
import { ortakGolBot } from './bot';
import { MAX_CATCH, MIN_PLAYERS, act, drop, init, publicView, restore, result, tick, type GolAction, type GolState } from './logic';
import { OrtakGolView } from './View';

export const ortakGol: VersusGame<GolState, GolAction> = {
  kind: 'versus',
  id: 'ortakgol',
  name: 'Ortak Göl',
  icon: '🐟',
  tagline: 'Herkes aynı gölde balık tutar. Açgözlü olan kazanır, ama göl biterse herkes kaybeder.',
  rules:
    `Herkes aynı gölde balık tutar. Her tur herkes gizlice 0-${MAX_CATCH} arası kaç balık tutacağını seçer. Seçimler açılınca toplam av gölden düşülür, kalan balıklar çoğalır (Çaylak ×1,6, Usta ×1,5, Efsane ×1,4; gölün bir sınırı var). Toplam av göldeki balığa eşit ya da fazlaysa göl kurur: kalan balıklar istenen oranda paylaşılır, oyun hemen biter ve herkesin topladığı balık yarıya iner. Efsane seviyesinde kimin ne kadar tuttuğu gizli kalır, sadece toplam görünür. Son turdan sonra en çok balığı olan kazanır.`,
  howTo: {
    goal: 'En çok balığı toplamak, ama gölü kurutmadan.',
    steps: [
      'Her tur gizlice kaç balık tutacağını seç (0-8).',
      'Kalan balık her tur çoğalır; az avlanırsan göl büyür.',
      'Toplam av gölü boşaltırsa oyun biter, herkesin balığı yarıya iner.',
    ],
    win: 'Son turdan sonra en çok balığı olan kazanır.',
    tip: 'Herkes azar azar tutarsa göl dolar. Son turda ise kimse geleceği düşünmez…',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 8,
  tags: ['Yeni', 'Strateji', 'Eş zamanlı', 'Sosyal ikilem'],
  difficulty: 'orta',
  levels: ['7 tur, hızlı çoğalır', '9 tur', '10 tur, yavaş çoğalır, avlar gizli'],
  minutes: 5,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  bot: ortakGolBot,
  View: OrtakGolView,
};
