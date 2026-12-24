import type { RaceGame } from '../../core/types';
import { DURATIONS, TASKS, TASK_MAX } from './logic';
import { GozKarariView } from './View';

export const gozKarari: RaceGame = {
  kind: 'race',
  id: 'gozkarari',
  name: 'Göz Kararı',
  icon: '📐',
  tagline: 'Cetvel yok: çizgiyi böl, açıyı tuttur, kare kur, aynada yansıt, elle düz çizgi ve kusursuz daire çiz.',
  rules:
    `${TASKS} görev var, herkes aynı görevleri alır. Görevler her oyunda 10 türden karışık seçilir: çizginin ortasını, 1/3'ünü ya da yazan kesrini bul, yayın ait olduğu dairenin merkezini bul, verilen açıyı tamamla, bir uzunluğu başka yere kopyala, üçgenin ağırlık merkezini bul, verilen kenarın üstüne kare kur, noktanın aynadaki yansımasını bul ve bir an görünüp kaybolan noktanın yerini hatırla. Ayrıca her oyunda bir kez iki noktayı elle düz çizgiyle birleştirir, bir kez de parmağını kaldırmadan daire çizersin. Her görev hatana göre 0-${TASK_MAX} puan; görevden sonra ne kadar saptığın yazar. Seviye yükseldikçe aynı hata daha çok puan götürür ve hafıza noktası daha kısa görünür. Kâbus seviyesinde her şekil 1,5 saniye görünüp kaybolur; cevabı aklında kalana göre verirsin. Süre biterse kalan görevler 0 sayılır.`,
  howTo: {
    goal: 'Ölçmeden, sadece göz kararıyla en doğru noktaya dokunmak.',
    steps: ['Üstteki görevi oku: her oyunda görevler farklı karışır.', 'Doğru olduğunu düşündüğün yere bir kez dokun.', 'Çizim görevlerinde parmağını kaldırmadan tek hamlede çiz.'],
    win: 'En çok puanı toplayan kazanır. Kusursuz görev 100 puan.',
    tip: 'Hafıza görevinde noktayı görünce gözünü ondan ayırma; daireyi yavaş çiz, başladığın yerde bitir.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Hassasiyet'],
  difficulty: 'orta',
  levels: ['Hoşgörülü puanlama, hafıza noktası 1,5 sn', 'Normal puanlama, hafıza noktası 1 sn', 'Acımasız puanlama, hafıza noktası 0,6 sn', 'Şekil 1,5 saniye görünüp kaybolur, sonra dokunursun'],
  durationSec: DURATIONS[1],
  durationFor: (level) => DURATIONS[level] ?? DURATIONS[1],
  scoreUnit: 'puan',
  maxScore: () => TASKS * TASK_MAX,
  View: GozKarariView,
};
