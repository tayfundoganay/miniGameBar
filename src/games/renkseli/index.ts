import type { VersusGame } from '../../core/types';
import { renkSeliBot } from './bot';
import { act, init, result, type SelAction, type SelState } from './logic';
import { RenkSeliView } from './View';

export const renkSeli: VersusGame<SelState, SelAction> = {
  kind: 'versus',
  id: 'renkseli',
  name: 'Renk Seli',
  icon: '🌊',
  tagline: 'Köşenden renk dalgaları yay, tahtanın en büyük parçasını kap.',
  rules:
    'Herkes bir köşeden başlar. Sıran gelince bir renk seçersin: bütün bölgen o renge boyanır ve o renkteki boş komşu kareleri yutar. Rakiplerin o anki rengini seçemezsin, bu yüzden bazen onların yolunu kesmek için renk seçmek gerekir. Tahta dolunca en çok kareye sahip olan kazanır.',
  howTo: {
    goal: 'Tahtadaki en çok kareyi kendi bölgene katmak.',
    steps: [
      'Herkes bir köşeden başlar.',
      'Sıran gelince bir renk seç: bölgen o renge boyanır ve o renkteki komşu kareleri yutar.',
      'Rakiplerinin o anki rengini seçemezsin.',
    ],
    win: 'Tahta dolunca en çok karesi olan kazanır.',
    tip: 'Rakibin büyümek istediği rengi sen alıp yolunu kes.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Yenilikçi', 'Kafa kafaya', 'Bölge'],
  difficulty: 'kolay',
  minutes: 5,
  levels: ['Küçük tahta 10×10', 'Orta tahta 13×13', 'Büyük tahta 16×16'],
  init,
  act,
  result,
  waitingOn: (s) => (s.over ? [] : [s.seats[s.turn]]),
  bot: renkSeliBot,
  View: RenkSeliView,
};
