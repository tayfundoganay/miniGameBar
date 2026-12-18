import type { VersusGame } from '../../core/types';
import { act, drop, init, publicView, restore, result, tick, type BombaAction, type BombaState } from './logic';
import { BombaView } from './View';

export const bomba: VersusGame<BombaState, BombaAction> = {
  kind: 'versus',
  id: 'bomba',
  name: 'Sıcak Bomba',
  icon: '💣',
  tagline: 'Bomba sendeyse birine çarp ve kurtul; değilse kaç, duvar ör, şokla!',
  rules:
    'Herkes aynı arenada kendi karakterini yönetir. Bir oyuncunun elinde fitili yanan bir bomba var. Bombayı taşıyan biri birine çarpınca (onun karesine yürüyünce ya da biri ona yürüyünce) bomba o kişiye geçer; az önce veren 1,5 sn geri alamaz. Fitilin ne zaman biteceğini kimse bilmez: patladığında elinde tutan elenir ve kalanlardan rastgele birine yeni bomba verilir. 🧱 Duvar arkana geçici bir duvar örer, bombacının yolunu keser. ⚡ Şok yanındakileri bir an dondurur: bombacı kaçanı yakalamak, kaçan da kurtulmak için kullanır. Masada son kalan kazanır. Seviye fitil süresini belirler. Arenada arada bir güç kartı çıkar: 👟 Hız 5 sn iki kat hızlı yürütür, 🛡️ Kalkan 6 sn şoktan korur ve bomba sana geçmez, 🔀 Ters 5 sn boyunca kalkanı olmayan herkesin yön tuşlarını ters çevirir.',
  howTo: {
    goal: 'Bomba patladığında elinde olmamak ve son kalan olmak.',
    steps: [
      'Ok tuşları / WASD ya da kaydırarak karakterini yönet.',
      'Bomba sendeyse birine çarp: bomba ona geçer.',
      '🧱 Duvar (boşluk) ile yolu kes, ⚡ Şok (E) ile yanındakileri dondur.',
      'Güç kartlarını kap: 👟 hız, 🛡️ kalkan, 🔀 rakiplerin yön tuşlarını ters çevirir.',
    ],
    win: 'Patlayan elenir; en son ayakta kalan kazanır.',
    tip: 'Bomba hızlı tık tık ediyorsa fitil bitmek üzere olabilir: hemen birine çarp!',
  },
  minPlayers: 3,
  maxPlayers: 10,
  tags: ['Aksiyon', 'Karakter', 'Parti', 'Kaos'],
  difficulty: 'kolay',
  minutes: 4,
  levels: ['Uzun fitil (20-30 sn)', 'Orta fitil (14-24 sn)', 'Kısa fitil (10-18 sn)'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  View: BombaView,
};
