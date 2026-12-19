import type { RaceGame } from '../../core/types';
import { maxPipes } from './logic';
import { KanatView } from './View';

export const kanat: RaceGame = {
  kind: 'race',
  id: 'kanat',
  name: 'Kanat Çırp',
  icon: '🐤',
  tagline: 'Kanat çırp, borulara çarpmadan en uzağa sen uç.',
  rules:
    'Herkesin önüne aynı borular aynı yüksekliklerde çıkar. Dokununca kuş kanat çırpıp yükselir, bırakınca düşer. Geçtiğin her boru 1 puan. 3 canın var: çarpınca kuş bir sonraki boşlukta hayalet olarak döner ve kısa süre borulardan geçer.',
  howTo: {
    goal: 'Borulara çarpmadan olabildiğince çok borudan geçmek.',
    steps: [
      'Dokun, tıkla ya da Boşluk’a bas: kuş kanat çırpıp yükselir.',
      'Boruların arasındaki boşluktan geç, her boru 1 puan.',
      '3 canın var; çarpınca kuş kısa süre hayalet olur.',
    ],
    win: 'Süre bitince en çok borudan geçen kazanır.',
    tip: 'Seri çırpma; kısa ve düzenli dokunuşlarla yüksekliğini koru.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Zamanlama'],
  difficulty: 'orta',
  levels: ['Geniş boşluklar, yavaş', 'Normal', 'Dar boşluklar, hızlı'],
  durationSec: 60,
  scoreUnit: 'boru',
  maxScore: (level) => maxPipes(60, level),
  View: KanatView,
};
