import type { RaceGame } from '../../core/types';
import { maxScore } from './logic';
import { SalincakView } from './View';

export const salincak: RaceGame = {
  kind: 'race',
  id: 'salincak',
  name: 'Salıncak',
  icon: '🐒',
  tagline: 'Basılı tut sallan, bırak uç! Kancadan kancaya en uzağa sen git.',
  rules:
    'Tek düğmeyle oynanır: basılı tutunca maymun işaretli kancaya ip atar ve sallanır, bırakınca uçar. Doğru anda bırakırsan hızlanıp uzağa gidersin. Her metre 1 puan, her muz 5 puan. Aşağı düşersen 3 canından biri gider ve son geldiğin kancanın yanında geri başlarsın. Kancalar ve muzlar herkes için aynı yerdedir. Efsane\'de ipler 1,8 saniyede kopar.',
  howTo: {
    goal: 'Kancadan kancaya sallanıp düşmeden en uzağa gitmek.',
    steps: [
      'Ekrana, fareye ya da Boşluk’a basılı tut: işaretli kancaya tutunursun.',
      'Öne doğru yükselirken bırak: maymun ileri fırlar.',
      'Muzlar 5 puan. 3 canın var.',
    ],
    win: 'Her metre 1, her muz 5 puan. Süre bitince en çok puanı olan kazanır.',
    tip: 'Erken bırakan hızlanır ama düşebilir; geç bırakan güvende kalır ama yavaşlar.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Zamanlama'],
  difficulty: 'orta',
  levels: ['Kancalar sık', 'Normal', 'Kancalar seyrek, ip kopar'],
  durationSec: 60,
  scoreUnit: 'puan',
  maxScore: (level) => maxScore(60, level),
  View: SalincakView,
};
