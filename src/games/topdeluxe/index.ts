import type { VersusGame } from '../../core/types';
import { ERUPT_EVERY, HEAL, act, drop, init, initTeams, result, tick, type DeluxeAction, type DeluxeState } from './logic';
import { MODES, MODE_IDS } from './modes';
import { TopDeluxeView } from './View';

export const topDeluxe: VersusGame<DeluxeState, DeluxeAction> = {
  kind: 'versus',
  id: 'topdeluxe',
  name: 'Top Savaşı Deluxe',
  icon: '🧨',
  tagline: 'Sekiz harita modu, her oyunda rastgele harita: batan adalar, patlayan yanardağ, portallar, kara delik!',
  rules:
    `Kırmızı takım solda, Mavi takım sağda; 1'e 1'den 4'e 4'e kadar oynanır. Önce üç rastgele haritadan birine oy verilir. Sonra takımlar sırayla ateş eder: açıyı, gücü ve mermiyi seç, rüzgârı hesaba kat. Patlama blokları yıkar ve yakındaki her topa hasar verir, kendi takımına da. Yüksekten düşen top da hasar alır. Harita modları: ${MODE_IDS.map((id) => `${MODES[id].icon} ${MODES[id].name}: ${MODES[id].rule}`).join(' ')} Yanardağ ${ERUPT_EVERY} atışta bir patlar. Özel mermiler: 💣 Dev Bomba büyük patlar, 🔱 Üçlü üç mermi atar, 🔩 Delici duvarı deler, 🏀 Seken iki kez seker. Herkes aynı iki özel mermiyle başlar; sahadaki sandıkları vuran içindeki mermiyi ya da 🔧 ${HEAL} canlık tamiri alır. Eksik takımın topları daha dayanıklıdır. Bütün topları vurulan takım kaybeder; son atıştan sonra canının daha büyük yüzdesi kalan kazanır. Takımın skoru rakibe verdiği hasarın yüzdesidir: az farkla kaybeden de iyi puan alır. 35 saniye içinde ateş etmezsen sıran geçer.`,
  howTo: {
    goal: 'Rastgele bir haritada rakip takımın toplarını vurup savaşı kazanmak.',
    steps: [
      'Üç haritadan birine oy ver; her haritanın kendi kuralı var.',
      'Sıran gelince sahada parmağını geri çek ya da açı ve gücü ayarla, sonra Ateş!',
      'Sandıkları vur: 💣 🔱 🔩 🏀 özel mermi ya da 🔧 tamir çıkar.',
    ],
    win: 'Rakibin bütün topları yok olursa ya da son atıştan sonra canınızın daha büyük yüzdesi kaldıysa kazanırsınız.',
    tip: 'Sarı izler önceki atışını gösterir: gücü biraz değiştirip düzelt.',
  },
  minPlayers: 2,
  maxPlayers: 8,
  teams: { min: 1, max: 4 },
  tags: ['Yeni', 'Takım', 'Strateji', 'Sıra tabanlı', 'Nişan'],
  difficulty: 'orta',
  levels: ["3 atış (1'e 1: 6), rüzgâr yok, uzun nişan çizgisi", "4 atış (1'e 1: 7), hafif rüzgâr", "5 atış (1'e 1: 8), sert rüzgâr, kısa nişan çizgisi"],
  minutes: 7,
  init,
  initTeams,
  act,
  result,
  tick,
  drop,
  View: TopDeluxeView,
};
