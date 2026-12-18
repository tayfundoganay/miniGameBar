import type { VersusGame } from '../../core/types';
import { FALL_COST, KO_POINTS, act, drop, init, result, tick, type MiknatisAction, type MiknatisState } from './logic';
import { MiknatisView } from './View';

export const miknatis: VersusGame<MiknatisState, MiknatisAction> = {
  kind: 'versus',
  id: 'miknatis',
  name: 'Mıknatıs Arenası',
  icon: '🧲',
  tagline: 'Herkes bir mıknatıs. Kutbunu çevir, rakiplerini itip suya düşür!',
  rules:
    `Herkes küçük bir adada bir mıknatısı yönetir. Ok tuşları ya da kaydırmayla yürürsün (kendi kendine suya yürüyemezsin, kıyıda durursun), tek tuşla (Boşluk) kutbunu N ↔ S çevirirsin. Yakınındaki (3 kare) mıknatıslardan aynı kutuptakiler seni iter, zıt kutuptakiler çeker; ne kadar yakınsa o kadar güçlü. Kenardan ya da çukurdan suya düşen ${FALL_COST} puan kaybeder ve 2 saniye sonra adaya geri çıkar; onu son itip çeken ${KO_POINTS} puan alır. Usta'da adada çukurlar var, Efsane'de ada her 20 saniyede küçülür. Süre bitince en çok puanı olan kazanır.`,
  howTo: {
    goal: 'Kutbunu doğru anda çevirip rakiplerini suya düşürmek.',
    steps: [
      'Ok tuşları / WASD ya da kaydırarak yürü.',
      'Boşluk ile kutbunu çevir: aynı kutup iter, zıt kutup çeker.',
      'Rakibi kenara sıkıştır ve iterek suya at.',
    ],
    win: 'Suya düşürmek 2 puan, düşmek −1. Süre bitince en çok puanı olan kazanır.',
    tip: 'Zıt kutupla rakibi kendine çek, yanına gelince kutbunu çevir: fırlar!',
  },
  minPlayers: 2,
  maxPlayers: 6,
  tags: ['Yeni', 'Aksiyon', 'Karakter', 'Eş zamanlı'],
  difficulty: 'kolay',
  minutes: 2,
  levels: ['60 sn, düz ada', '90 sn, çukurlar', '90 sn, ada küçülür'],
  init,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: MiknatisView,
};
