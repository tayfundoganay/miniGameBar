import type { VersusGame } from '../../core/types';
import { act, drop, init, publicView, restore, result, tick, type KelimeAction, type KelimeState } from './logic';
import { KelimeView } from './View';

export const kelime: VersusGame<KelimeState, KelimeAction> = {
  kind: 'versus',
  id: 'kelime',
  name: 'Kelime Bulmaca',
  icon: '🔤',
  tagline: 'Çemberdeki harfleri birleştir, ortak bulmacadaki kelimeleri arkadaşlarından önce kap!',
  rules:
    'Herkes aynı bulmacayı ve aynı harf çemberini görür. Parmağını harflerin üstünde kaydırarak kelime yaz ve bırak (ya da harflere tek tek dokunup ✓ de; bilgisayarda klavyeyle yazıp Enter’a bas). Kelime bulmacada varsa yerine senin renginle yerleşir ve puanı senin olur: harf sayısı kadar puan, çemberin bütün harflerini kullanan kelime 3 puan fazla. Her kelimeyi sadece ilk bulan alır. Bulmacada olmayan ama sözlükte olan kelimeler ek puan getirir: 3-4 harf 1, 5 harf 2, 6 harf 3, 7 harf 4 puan. Kelimeler sözlükteki hâliyle geçerlidir (elma, gelmek, gelme); çekimli hâller (elmalar, geldi) sayılmaz. Yanlış kelimenin cezası yok. Bir süre kimse kelime bulamazsa bir harf açılır. Herkes 🏳️ derse bulmaca geçilir, bulunamayan kelimeler gösterilir. Üç bulmacanın sonunda en çok puanı olan kazanır.',
  howTo: {
    goal: 'Ortak bulmacadaki kelimeleri herkesten önce bulup en çok puanı toplamak.',
    steps: [
      'Harflerin üstünde parmağını kaydır, kelimeyi yazınca bırak (bilgisayarda klavyeyle yaz, Enter).',
      'Bulmacadaki kelime senin renginle yerleşir: ilk bulan harf sayısı kadar puan alır.',
      'Bulmacada olmayan gerçek kelimeler de ek puan getirir.',
    ],
    win: 'Üç bulmacanın sonunda en çok puanı olan kazanır.',
    tip: 'Tıkandıysan 🔀 ile harfleri karıştır; bütün harfleri kullanan kelime 3 puan fazla.',
  },
  minPlayers: 2,
  maxPlayers: 8,
  tags: ['Parti', 'Kelime', 'Bulmaca', 'Eş zamanlı'],
  difficulty: 'kolay',
  minutes: 5,
  levels: ['5-6 harf, ipuçları sık', '5, 6 ve 7 harf', '6-7 harf, en az 4 harfli kelimeler, ipuçları seyrek'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  View: KelimeView,
};
