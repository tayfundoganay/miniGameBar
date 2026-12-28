import type { VersusGame } from '../../core/types';
import { act, drop, init, result, tick, type KaosAction, type KaosState } from './logic';
import { KaosView } from './View';

export const kaos: VersusGame<KaosState, KaosAction> = {
  kind: 'versus',
  id: 'kaos',
  name: 'Kaos Meydanı',
  icon: '🌀',
  tagline: 'Karakterini yönet, taşları kap, arkana duvar ör, yanındakini şokla!',
  rules:
    'Herkes aynı anda kendi karakterini küçük bir arenada yönetir. Karakter seçtiğin yöne bir engele çarpana kadar yürür. Haritadaki 💎 taşlar 1, ortada arada bir çıkan 🌟 yıldız 3 puandır. 🧱 Duvar: az önce çıktığın kareye bir duvar örer, peşindekinin yolunu keser (duvar birkaç saniye sonra yıkılır, 2,5 sn bekleme). ⚡ Şok: yanındaki (çapraz dahil) herkesi bir an dondurur ve birer taşını yere düşürtür (5 sn bekleme). Aynı kareye aynı anda yürüyen iki karakter çarpışır ve ikisi de yerinde kalır. Süre bitince en çok taşı olan kazanır. Bilgisayarda ok tuşları / WASD, boşluk = duvar, E = şok, X = dur; telefonda kaydır ya da yön tuşlarını kullan. Arenada arada bir güç kartı çıkar: 👟 Hız 5 sn iki kat hızlı yürütür, 🛡️ Kalkan 6 sn şoktan korur, 🔀 Ters 5 sn boyunca kalkanı olmayan herkesin yön tuşlarını ters çevirir. Kâbus seviyesinde meydanın dış halkası üç kez çöker: önce kırmızı yanıp söner, içinde kalan ortaya savrulur, bir an donar ve bir taşını kaybeder.',
  howTo: {
    goal: 'Süre bitene kadar arenadan en çok taşı toplamak.',
    steps: [
      'Ok tuşları / WASD ya da kaydırarak yön seç; karakterin engele kadar yürür.',
      '🧱 Duvar (boşluk): arkana duvar ör, peşindekinin yolunu kes.',
      '⚡ Şok (E): yanındakileri dondur, birer taşlarını düşürt ve kap.',
      'Güç kartlarını kap: 👟 hız, 🛡️ kalkan, 🔀 rakiplerin yön tuşlarını ters çevirir.',
    ],
    win: 'Süre bitince en çok taşı olan kazanır. 🌟 yıldız 3 taş değerindedir.',
    tip: 'Yıldız çıkınca herkes ortaya koşar: oraya şokun dolu gir.',
  },
  minPlayers: 2,
  maxPlayers: 6,
  tags: ['Aksiyon', 'Karakter', 'Engelle', 'Eş zamanlı'],
  difficulty: 'kolay',
  minutes: 2,
  levels: ['60 saniye', '90 saniye', '120 saniye', '90 saniye, meydan üç kez daralır'],
  init,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: KaosView,
};
