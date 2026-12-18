import type { RaceGame } from '../../core/types';
import { DURATIONS, PATTERNS, PATTERN_MAX } from './logic';
import { RitimView } from './View';

export const ritim: RaceGame = {
  kind: 'race',
  id: 'ritim',
  name: 'Ritim Taklidi',
  icon: '🥁',
  tagline: 'Ritmi izle, dinle, aynısını vur. Ritim uzadıkça kulak yanılır.',
  rules:
    `${PATTERNS} ritim çalınır, herkes aynılarını duyar. Her ritimde ışıklar yanıp söner (ses açıksa bip de çalar), sonra sıra sana gelir: aynı aralıklarla dokun ya da Boşluk tuşuna bas. Başlama anı serbest, sadece vuruşlar arasındaki aralıklar karşılaştırılır. Her ritim en fazla ${PATTERN_MAX} puan; eksik vuruş tamamen yanlış sayılır. Seviye yükseldikçe ritim uzar, hızlanır ve puanlama sıkılaşır.`,
  howTo: {
    goal: 'Duyduğun ritmi aynı aralıklarla geri vurmak.',
    steps: ['Işıkları izle ve sesi dinle.', '"Sıra sende!" yazınca aynı ritimle dokun.', 'Tüm vuruşları bitirince puanın çıkar.'],
    win: `${PATTERNS} ritmin sonunda en çok puanı toplayan kazanır.`,
    tip: 'Ritmi içinden "ta, ta-ta, taaa" diye söylemek ezberlemeyi kolaylaştırır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Ritim'],
  difficulty: 'orta',
  levels: ['4-5 vuruş, yavaş', '5-7 vuruş', '6-8 vuruş, hızlı ve sıkı'],
  durationSec: DURATIONS[1],
  durationFor: (level) => DURATIONS[level] ?? DURATIONS[1],
  scoreUnit: 'puan',
  maxScore: () => PATTERNS * PATTERN_MAX,
  View: RitimView,
};
