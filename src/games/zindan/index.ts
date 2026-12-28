import type { RaceGame } from '../../core/types';
import { DURATION } from './logic';
import { ZindanView } from './View';

export const zindan: RaceGame = {
  kind: 'race',
  id: 'zindan',
  name: 'Zindan',
  icon: '🗡️',
  tagline: 'Dokuz kart, tek can. Her adım hem hamle hem kader.',
  rules:
    'Kahramanın yanındaki dört karttan birine geçer ve o kartı oynarsın. 👹 Canavar: kılıcın gücü kadarını kılıç karşılar (ve o kadar aşınır), kalanı canından gider; canavarın sayısı kadar altın kalır. 🗡️ Kılıç: elindekinden güçlüyse alırsın. 🧪 İksir can verir, 🪙 altın puandır. 💣 Bombanın fitili 3 adımda biter: yanındaki canavarları altına çevirir ama sen de yanındaysan sana da vurur. Her 25 kartta bir 🐲 ejderha gelir ve iki kat altın bırakır. Arkandaki kartlar yürüdüğün yöne kayar ve boşluğa "Sıradaki" kart gelir. Canın biterse oyun biter, altınların sayılır. Deste herkes için aynıdır.',
  howTo: {
    goal: 'Kart kart ilerleyip ölmeden önce en çok altını toplamak.',
    steps: [
      'Kahramanın yanındaki bir karta dokun (ya da ok tuşları).',
      'Canavarın gücü kılıcından fazlaysa farkı canından gider.',
      '💣 3 adımda patlar: uzaklaş, yanındaki canavarlar altın olsun.',
    ],
    win: 'Topladığın altın puanındır. Canın ya da süre bitince oyun biter.',
    tip: 'Kılıcını küçük canavarda harcama. İki adım sonrasını düşün.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Tek başına da', 'Strateji'],
  difficulty: 'zor',
  levels: ['14 can, yavaş büyüyen canavarlar', '12 can', '10 can, hızla büyüyen canavarlar'],
  durationSec: DURATION,
  scoreUnit: 'altın',
  maxScore: () => 2500,
  View: ZindanView,
};
