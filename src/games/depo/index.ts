import type { RaceGame } from '../../core/types';
import { DURATION } from './logic';
import { DepoView } from './View';

export const depo: RaceGame = {
  kind: 'race',
  id: 'depo',
  name: 'Depo',
  icon: '📦',
  tagline: 'Kutuları işaretlere it. Yanlış köşeye itersen geri dönüş yok!',
  rules:
    'Depocuyu yürüt, bütün kutuları işaretli yerlere it. Kutular çekilemez, sadece itilir ve aynı anda tek kutu itilebilir. Köşeye sıkışan kutu kırmızı yanar: ↩ Geri al ile düzelt. Çözülen her oda kutu başına 4 puan verir; en az itişle çözersen +4, ona yakın çözersen +2 ya da +1. Yürümek itiş sayılmaz. Odalar gittikçe zorlaşır, hepsi çözülebilir ve herkes için aynıdır.',
  howTo: {
    goal: 'Bütün kutuları işaretlerin üstüne itmek.',
    steps: [
      'Kaydır, ok tuşlarını kullan ya da gitmek istediğin kareye dokun.',
      'Kutuya doğru yürürsen onu itersin. Kutular çekilemez.',
      'Hata yaptıysan ↩ Geri al (Z) ile istediğin kadar geri dön.',
    ],
    win: 'Kutu başına 4 puan, az itişe +4’e kadar bonus. En çok puanı olan kazanır.',
    tip: 'Sondan başa düşün: en dipteki işarete hangi kutu, hangi yönden girebilir?',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Tek başına da', 'Bulmaca'],
  difficulty: 'zor',
  levels: ['Küçük odalar, 2-3 kutu', 'Büyük odalar, 2-3 kutu', '3 kutu, uzun çözümler'],
  durationSec: DURATION,
  scoreUnit: 'puan',
  // A perfect three-box room every six seconds.
  maxScore: () => 640,
  View: DepoView,
};
