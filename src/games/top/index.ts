import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, result, tick, type TopAction, type TopState } from './logic';
import { TopView } from './View';

export const topSavasi: VersusGame<TopState, TopAction> = {
  kind: 'versus',
  id: 'topsavasi',
  name: 'Top Savaşı',
  icon: '💥',
  tagline: 'Sırayla açı ve güç ayarla, rüzgârı hesapla, rakip takımın toplarını vur!',
  rules:
    'Her oyuncunun tepelik bir sahada bir topu var: Kırmızı takım solda, Mavi takım sağda. Takımlar sırayla ateş eder. Sıran gelince açıyı ve gücü ayarlayıp ateş edersin; rüzgâr mermiyi iter (Çaylak seviyesinde rüzgâr yok). Mermi yere ya da bir topa çarpınca patlar: zeminde çukur açar ve yakındaki her topa hasar verir, kendi takımına da. Her topun 100 canı var. Bir takımın bütün topları vurulursa o takım kaybeder; son atıştan sonra canının daha büyük yüzdesi kalan takım kazanır (eşit olmayan takımlarda kalabalık olan avantajlı olmasın diye). Takımın skoru rakibe verdiği hasarın yüzdesidir: az farkla kaybeden de iyi puan alır. Sıranda 30 saniye içinde ateş etmezsen sıranı kaybedersin.',
  howTo: {
    goal: 'Rakip takımın toplarını vurup savaşı kazanmak.',
    steps: [
      'Sıran gelince açıyı ve gücü ayarla; kesikli çizgi atışın başını gösterir.',
      'Rüzgârın yönüne ve gücüne bak, ona göre biraz sapma ver.',
      'Patlama yakındaki her topa hasar verir: kendi takımının yanına atma!',
    ],
    win: 'Rakibin bütün topları vurulursa ya da son atıştan sonra canınızın daha büyük yüzdesi kaldıysa kazanırsınız.',
    tip: 'Önceki atışını hatırla: ıskaladıysan aynı açıyla gücü biraz değiştir.',
  },
  minPlayers: 4,
  maxPlayers: 8,
  teams: { min: 2, max: 4 },
  tags: ['Takım', 'Strateji', 'Sıra tabanlı', 'Nişan'],
  difficulty: 'orta',
  levels: ['3 atış, rüzgâr yok', '4 atış, hafif rüzgâr', '5 atış, sert rüzgâr'],
  minutes: 6,
  init,
  initTeams,
  act,
  result,
  tick,
  drop,
  View: TopView,
};
