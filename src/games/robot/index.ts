import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type RobotAction, type RobotState } from './logic';
import { RobotView } from './View';

export const robot: VersusGame<RobotState, RobotAction> = {
  kind: 'versus',
  id: 'robot',
  name: 'Robot Programı',
  icon: '🤖',
  tagline: 'Robotuna gizlice 5 hamle yaz, hepsi aynı anda oynasın: it, lazerle vur, çukura düşür!',
  rules:
    'Herkes küçük bir arenada bir robot yönetir, ama doğrudan değil: her turda robotuna gizlice bir program yazarsın (Çaylak 3, Usta ve Efsane 5 komut). Komutlar: ⬆ İleri, ⏫ 2 İleri, ⬇ Geri, ↺ Sola dön, ↻ Sağa dön, 🔄 Geri dön, 🔫 Lazer (programda en fazla 2), ⏸ Bekle. Herkes hazır olunca (ya da süre bitince) programlar açılır ve adım adım aynı anda çalışır: her adımda robotlar sırayla oynar, ilk oynayan her tur değişir. Önüne çıkan robotu (ve arkasındakileri) bir kare itersin; taş bütün sırayı durdurur. Tahtadan ya da çukura düşen robot 2 💎 kaybeder, onu iten 2 💎 kazanır; düşen robot turun sonunda başlangıcına döner. Lazer düz gider, ilk vurduğu robottan 1 💎 çalar. 💎 1, çift turlarda ortada çıkan 🌟 3 değerindedir. 6 turun sonunda en çok 💎 toplayan kazanır. Süre bitince programını yazmayanın robotu bekler.',
  howTo: {
    goal: '6 tur sonunda en çok 💎 toplamak.',
    steps: [
      'Her turda robotuna gizlice komut dizisi yaz: ilerle, dön, lazer at.',
      'Herkes hazır olunca programlar aynı anda adım adım çalışır.',
      'Önündeki robotu itersin; tahtadan ya da çukura düşüren 2 💎 kazanır.',
      'Lazer ilk vurduğu robottan 1 💎 çalar.',
    ],
    win: '6 turun sonunda en çok 💎 olan kazanır. 🌟 yıldız 3 değerindedir.',
    tip: 'Diğerlerinin nereye gideceğini tahmin et: herkes yıldıza koşarken kenarda bekleyip itmek kazandırır.',
  },
  minPlayers: 3,
  maxPlayers: 8,
  tags: ['Yeni', 'Strateji', 'Eş zamanlı', 'Engelle'],
  difficulty: 'zor',
  minutes: 7,
  levels: ['3 komut, 60 sn', '5 komut, 45 sn', '5 komut, 30 sn, çok çukur'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: RobotView,
};
