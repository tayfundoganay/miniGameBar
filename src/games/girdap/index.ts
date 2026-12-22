import type { RaceGame } from '../../core/types';
import { DURATION, maxScore } from './logic';
import { GirdapView } from './View';

export const girdap: RaceGame = {
  kind: 'race',
  id: 'girdap',
  name: 'Girdap',
  icon: '🌀',
  tagline: 'Duvarlar üstüne kapanıyor! Dön, boşluğu bul, sıyrıl.',
  rules:
    'Merkezin çevresinde dönersin; duvarlar altı yönden üstüne kapanır. Her duvarda en az bir açık kenar vardır: duvar sana ulaşmadan açıklığa geç. Geçtiğin her duvar 1 puan. Duvara çarparsan 3 canından biri gider, kısa süre hayalet olursun ve o sırada geçtiğin duvarlar puan vermez. İki duvarın arasındayken yandan sürtmek can yakmaz. Hız sürekli artar, ekran da döner. Duvarlar herkes için aynıdır ve her biri zamanında geçilebilir.',
  howTo: {
    goal: 'Üstüne kapanan duvarların açık kenarından geçip en uzun dayanmak.',
    steps: [
      'Ekranın soluna basılı tut: sola dön. Sağına basılı tut: sağa dön.',
      'Bilgisayarda ← → ya da A D tuşlarını kullan.',
      'Duvar gelmeden açık kenarın önüne geç. 3 canın var.',
    ],
    win: 'Geçtiğin her duvar 1 puan. En çok duvar geçen kazanır.',
    tip: 'Okuna değil, bir sonraki duvarın boşluğuna bak.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Tek başına da', 'Refleks'],
  difficulty: 'zor',
  levels: ['Yavaş başlar', 'Hızlı, uzak boşluklar', 'Çok hızlı, sık duvarlar'],
  durationSec: DURATION,
  scoreUnit: 'duvar',
  maxScore,
  View: GirdapView,
};
