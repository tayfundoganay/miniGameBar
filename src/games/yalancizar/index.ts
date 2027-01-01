import type { VersusGame } from '../../core/types';
import { yalanciZarBot } from './bot';
import { act, drop, init, privateView, publicView, restore, result, tick, type YalanciZarAction, type YalanciZarState } from './logic';
import { YalanciZarView } from './View';

export const yalanciZar: VersusGame<YalanciZarState, YalanciZarAction> = {
  kind: 'versus',
  id: 'yalancizar',
  name: 'Yalancı Zar',
  icon: '🎲',
  tagline: 'Zarlarını sadece sen görürsün. Teklifi artır ya da "Yalan!" de.',
  rules:
    'Herkes zarlarını atar ve sadece kendi zarlarını görür. Sırayla masadaki TÜM zarlar hakkında teklif verilir: "en az 4 tane beşli var" gibi. Sıradaki oyuncu ya teklifi artırır (daha çok zar, ya da aynı sayıda daha büyük yüz) ya da "Yalan!" der. "Yalan!" denince tüm zarlar açılır: teklif tutuyorsa yalan diyen, tutmuyorsa teklifi veren bir zar kaybeder ve yeni turu o başlatır. Zarı biten elenir, masada son kalan kazanır. Usta ve Efsane seviyesinde 1\'ler jokerdir (her yüz sayılır, 1 üzerine teklif verilmez). Efsane seviyesinde "Tam!" de denebilir: tam o kadar çıkarsa bir zar geri kazanırsın, çıkmazsa bir zar kaybedersin. Süre dolarsa ilk teklif kendiliğinden verilir ya da "Yalan!" denir.',
  howTo: {
    goal: 'Blöf yap, blöfü yakala ve zarları biten son kişi olma.',
    steps: [
      'Kendi zarlarına bak; masada toplam kaç tane aynı yüz olabileceğini tahmin et.',
      'Sıran gelince teklifi artır: daha çok zar ya da aynı sayıda daha büyük yüz.',
      'İnanmıyorsan "Yalan!" de: zarlar açılır, haksız çıkan bir zar kaybeder.',
    ],
    win: 'Zarı biten elenir; masada zarı kalan son oyuncu kazanır.',
    tip: 'Kendi elinde çok olan yüzü söyle; rakip yalan derse avantaj sende.',
  },
  minPlayers: 3,
  maxPlayers: 6,
  tags: ['Blöf', 'Zar', 'Gizli el', 'Sıra tabanlı'],
  difficulty: 'orta',
  minutes: 7,
  levels: ['2 zar, birler normal', '3 zar, birler joker', '4 zar, joker ve "Tam!" çağrısı'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  bot: yalanciZarBot,
  View: YalanciZarView,
};
