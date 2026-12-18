import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, result, tick, type HalatAction, type HalatState } from './logic';
import { HalatView } from './View';

export const halat: VersusGame<HalatState, HalatAction> = {
  kind: 'versus',
  id: 'halat',
  name: 'Halat Çekme',
  icon: '🪢',
  tagline: 'Takımınla hızlı işlem çöz: her doğru cevap halatı sizin tarafa çeker!',
  rules:
    'İki takım tek bir halatı çeker. Herkes aynı anda kendi sorularını çözer: ekrana bir işlem ve dört şık gelir. Her doğru cevap halatı bir çentik kendi takımına çeker; yanlış cevap seni 1,2 saniye durdurur. Halat bir takımın çizgisine ulaşırsa oyun hemen biter; ulaşmazsa süre bitince düğüm hangi taraftaysa o takım kazanır. Takımlar eşit değilse (2’ye 3) küçük takımın her doğrusu daha çok çeker. Çaylak: toplama ve çıkarma. Usta: çarpma da gelir. Efsane: bölme ve iki adımlı işlemler.',
  howTo: {
    goal: 'Takımınla birlikte halatı kendi çizginize çekmek.',
    steps: [
      'Ekrandaki işlemin cevabını dört şıktan seç (bilgisayarda 1-4 tuşları).',
      'Her doğru cevap halatı sizin tarafa çeker; yanlışta bir an beklersin.',
      'Herkes aynı anda oynar: hızlı ama dikkatli ol.',
    ],
    win: 'Halat sizin çizginize ulaşırsa hemen kazanırsınız; yoksa süre bitince düğüm hangi taraftaysa o takım kazanır.',
    tip: 'Yanlış cevap halatı geri götürmez ama seni durdurur: emin değilsen bir saniye düşün.',
  },
  minPlayers: 4,
  maxPlayers: 8,
  teams: { min: 2, max: 4 },
  tags: ['Takım', 'Eş zamanlı', 'Hız'],
  difficulty: 'kolay',
  levels: ['60 sn, toplama ve çıkarma', '75 sn, çarpma da var', '90 sn, bölme ve iki adımlı işlemler'],
  minutes: 2,
  init,
  initTeams,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: HalatView,
};
