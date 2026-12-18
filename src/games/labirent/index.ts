import type { VersusGame } from '../../core/types';
import { act, init, privateView, publicView, restore, result, tick, type LabAction, type LabState } from './logic';
import { LabirentView } from './View';

export const labirent: VersusGame<LabState, LabAction> = {
  kind: 'versus',
  id: 'labirent',
  name: 'Gizli Labirent',
  icon: '🧱',
  tagline: 'Rakibine gizli bir labirent kur, sonra onunkinde körlemesine yol ara.',
  rules:
    'İki kişilik. Önce ikiniz de gizlice rakibiniz için bir labirent kurarsınız: ızgaradaki çizgilere dokunarak duvar koyarsın (Çaylak 10, Usta 16, Efsane 24 duvara kadar), ama sol üstteki girişten sağ alttaki çıkışa bir yol hep açık kalmalı. Sonra ikiniz aynı anda rakibin labirentine girersiniz ve duvarları görmezsiniz. Her hamle bir adım sayılır; duvara çarparsan duvar görünür ve o adım boşa gider (Efsane\'de girişe geri dönersin). Çıkışa daha az adımda ulaşan kazanır, eşitlikte önce çıkan. Rakibinin senin labirentinde nasıl dolaştığını canlı izlersin.',
  howTo: {
    goal: 'Rakibinin labirentinden daha az adımda çıkmak.',
    steps: [
      'Çizgilere dokunarak rakibine gizli duvarlar kur, sonra "hazır" de.',
      'Rakibin labirentinde ok tuşlarıyla ilerle; çarptığın duvar görünür.',
      'Sağ alttaki 🏁 çıkışa ulaş.',
    ],
    win: 'Daha az adımda çıkan kazanır.',
    tip: 'Uzun çıkmaz sokaklar çok adım yedirir; çıkışa giden yolu kıvrımlı yap.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Yeni', 'Kafa kafaya', 'Gizli bilgi', 'Eş zamanlı'],
  difficulty: 'orta',
  levels: ['5×5, 10 duvar', '6×6, 16 duvar', '7×7, 24 duvar, çarpınca başa dön'],
  minutes: 5,
  init,
  act,
  result,
  tick,
  hidden: { publicView, privateView, restore },
  View: LabirentView,
};
