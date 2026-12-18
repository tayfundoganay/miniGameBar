import type { RaceGame } from '../../core/types';
import { DURATIONS, TRIALS, TRIAL_MAX } from './logic';
import { IcSaatView } from './View';

export const icSaat: RaceGame = {
  kind: 'race',
  id: 'icsaat',
  name: 'İç Saat',
  icon: '⏱️',
  tagline: 'Ekran kararır, "7,3 saniye" der. Saymadan bas, en yakın tahmin kazanır.',
  rules:
    `${TRIALS} deneme var. Her denemede bir hedef süre çıkar (ör. 7,3 sn). Bir kez bas, ekran kararır ve sayaç görünmez; süre doldu sandığın an tekrar bas. Hedefe ne kadar yakınsan o kadar puan: tam isabet ${TRIAL_MAX}, seviyeye göre 1,2 / 0,9 / 0,7 saniyeden fazla sapma 0 puan. Efsane seviyesinde süreler uzar ve ekran arada titreyip ritmini bozar.`,
  howTo: {
    goal: 'Hedef süreyi saat görmeden en doğru şekilde saymak.',
    steps: ['Hedef süreye bak ve bir kez bas.', 'Ekran kararınca aklından say.', 'Süre doldu sandığın an tekrar bas.'],
    win: `${TRIALS} denemenin sonunda en çok puanı toplayan kazanır.`,
    tip: 'Bin bir, bin iki diye saymak çoğu insanı biraz hızlandırır.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Zamanlama'],
  difficulty: 'kolay',
  levels: ['2-5 sn hedefler', '3-8 sn hedefler', '5-12 sn, ekran titrer'],
  durationSec: DURATIONS[1],
  durationFor: (level) => DURATIONS[level] ?? DURATIONS[1],
  scoreUnit: 'puan',
  maxScore: () => TRIALS * TRIAL_MAX,
  View: IcSaatView,
};
