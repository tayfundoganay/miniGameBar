import type { RaceGame } from '../../core/types';
import { DURATION } from './logic';
import { TaclarView } from './View';

export const taclar: RaceGame = {
  kind: 'race',
  id: 'taclar',
  name: 'Taçlar',
  icon: '👑',
  tagline: 'Her satıra, sütuna ve renge bir taç. Tahmin yok, sadece mantık!',
  rules:
    'Her satırda, her sütunda ve her renkli bölgede tam bir taç olmalı. İki taç yan yana ya da çapraz komşu olamaz. Bir kareye ilk dokunuş ✕ koyar (burada taç olamaz), ikinci dokunuş 👑, üçüncüsü siler. Parmağını sürükleyerek birçok ✕ birden koyabilirsin. Kuralı bozan taçlar kırmızı yanar. Her tahtanın tek çözümü vardır. Çözülen tahta kenar uzunluğu kadar puan verir (6×6 tahta 6 puan); her ipucu doğru bir taç koyar ve o tahtanın puanını 3 azaltır. Her iki tahtada bir tahta büyür. Tahtalar herkes için aynıdır.',
  howTo: {
    goal: 'Her satıra, her sütuna ve her renge tam bir taç yerleştirmek.',
    steps: [
      'Dokun: ✕ (olamaz). Bir daha dokun: 👑. Bir daha dokun: boş.',
      'Taçlar birbirine değemez, çaprazdan bile.',
      'Sürükleyerek birçok ✕ birden koy. Takılırsan 💡 ipucu al.',
    ],
    win: 'Büyük tahta daha çok puan verir. Süre bitince en çok puanı olan kazanır.',
    tip: 'En küçük renkten başla: tacın yeri orada en az seçeneklidir.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Tek başına da', 'Mantık'],
  difficulty: 'zor',
  levels: ['5×5’ten 7×7’ye', '6×6’dan 8×8’e', '7×7’den 9×9’a'],
  durationSec: DURATION,
  scoreUnit: 'puan',
  // A board every six seconds, all of them the biggest size.
  maxScore: (level) => 40 * (7 + level),
  View: TaclarView,
};
