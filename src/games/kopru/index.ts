import type { VersusGame } from '../../core/types';
import { kopruBot } from './bot';
import { act, init, result, type KopruAction, type KopruState } from './logic';
import { KopruView } from './View';

export const kopru: VersusGame<KopruState, KopruAction> = {
  kind: 'versus',
  id: 'kopru',
  name: 'Köprü Kur',
  icon: '🔷',
  tagline: 'Altıgen tahtada kendi iki kenarını kesintisiz birleştir.',
  rules:
    'Sırayla boş bir altıgene taş koyarsınız. Birinci oyuncu üst ve alt kenarı, ikinci oyuncu sol ve sağ kenarı birbirine bağlamaya çalışır. Taşlar komşu altıgenler üzerinden zincir oluşturur; kendi kenarlarını ilk bağlayan kazanır. Beraberlik olmaz. Başlayanın avantajını dengelemek için ikinci oyuncu ilk hamlesinde rakibin açılış taşını takasla alabilir.',
  howTo: {
    goal: 'Kendi iki kenarını kesintisiz bir taş zinciriyle birleştirmek.',
    steps: [
      'Birinci oyuncu üst ile alt, ikinci oyuncu sol ile sağ kenarı birleştirmeye çalışır.',
      'Sırayla boş bir altıgene taş koyun; yan yana taşlar zincir olur.',
      'İkinci oyuncu ilk hamlesinde rakibin açılış taşını takasla alabilir.',
    ],
    win: 'Kenarlarını ilk bağlayan kazanır; beraberlik yoktur.',
    tip: 'Aralarında iki boş altıgen olan çapraz taşlar kesilmesi zor bir köprü kurar.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Kafa kafaya', 'Sıra tabanlı', 'Strateji'],
  difficulty: 'zor',
  minutes: 8,
  levels: ['7×7 tahta', '9×9 tahta', '11×11 tahta'],
  init: (participants, _rng, level) => init(participants, level),
  act,
  result,
  waitingOn: (s) => (s.winner === null ? [s.seats[s.turn]] : []),
  bot: kopruBot,
  View: KopruView,
};
