import type { RaceGame } from '../../core/types';
import { DURATIONS } from './logic';
import { SifreView } from './View';

export const sifre: RaceGame = {
  kind: 'race',
  id: 'sifre',
  name: 'Şifre Kırıcı',
  icon: '🔐',
  tagline: 'İpuçlarından gizli sayıyı çöz, en çok şifreyi kıran kazanır.',
  rules:
    'Herkes aynı gizli şifreleri aynı sırayla çözer. Şifre birbirinden farklı rakamlardan oluşur. Her tahminden sonra 🟢 kaç rakamın doğru yerde, 🟡 kaç rakamın şifrede olup yanlış yerde olduğunu görürsün. Ne kadar az tahminde kırarsan o kadar çok puan alırsın (12 puana kadar). 10 hakta kıramazsan şifre açılır ve sonrakine geçersin. ✏️ Not modu ile rakamları "yok" ya da "var" diye işaretleyebilirsin.',
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Rekor yarışı', 'Eş zamanlı', 'Mantık'],
  difficulty: 'orta',
  levels: ['3 haneli şifre, 90 sn', '4 haneli şifre, 120 sn', '5 haneli şifre, 150 sn'],
  durationSec: 120,
  durationFor: (level) => DURATIONS[level] ?? 120,
  scoreUnit: 'puan',
  View: SifreView,
};
