import type { RaceGame } from '../../core/types';
import { DURATIONS, TASKS, TASK_MAX } from './logic';
import { GozKarariView } from './View';

export const gozKarari: RaceGame = {
  kind: 'race',
  id: 'gozkarari',
  name: 'Göz Kararı',
  icon: '📐',
  tagline: 'Cetvel yok: çizgiyi ortadan böl, açıyı tuttur, elle kusursuz daire çiz.',
  rules:
    `${TASKS} görev var, herkes aynı görevleri alır: çizginin ortasını ya da 1/3'ünü bul, yayın ait olduğu dairenin merkezini bul, verilen açıyı tamamla, bir çizginin aynı uzunluğunu başka yere çiz ve iki kez parmağını kaldırmadan elle daire çiz. Her görev hatana göre 0-${TASK_MAX} puan. Seviye yükseldikçe aynı hata daha çok puan götürür. Süre biterse kalan görevler 0 sayılır.`,
  howTo: {
    goal: 'Ölçmeden, sadece göz kararıyla en doğru noktaya dokunmak.',
    steps: ['Üstteki görevi oku.', 'Doğru olduğunu düşündüğün yere bir kez dokun.', 'Daire görevinde parmağını kaldırmadan bir tur çiz.'],
    win: 'En çok puanı toplayan kazanır. Kusursuz görev 100 puan.',
    tip: 'Daireyi yavaş ve tek hamlede çiz, başladığın yerde bitir.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Hassasiyet'],
  difficulty: 'orta',
  levels: ['Hoşgörülü puanlama', 'Normal puanlama', 'Acımasız puanlama'],
  durationSec: DURATIONS[1],
  durationFor: (level) => DURATIONS[level] ?? DURATIONS[1],
  scoreUnit: 'puan',
  maxScore: () => TASKS * TASK_MAX,
  View: GozKarariView,
};
