import type { VersusGame } from '../../core/types';
import { act, drop, init, result, tick, type KaranlikAction, type KaranlikState } from './logic';
import { KaranlikView } from './View';

export const karanlik: VersusGame<KaranlikState, KaranlikAction> = {
  kind: 'versus',
  id: 'karanlik',
  name: 'Karanlık Labirent',
  icon: '🔦',
  tagline: 'Zifiri karanlık labirentte 💎 topla. Fenerini açarsan görürsün, ama herkes de seni görür.',
  rules:
    'Herkes karanlık bir labirentte karakterini yönetir ve 💎 toplar. Fener kapalıyken sadece yanındaki kareleri görürsün ve başkaları seni göremez. Fener açıkken (Boşluk) uzağı görürsün ama herkes seni haritada görür; fenerin pili açıkken azalır, kapalıyken dolar. Birinin üstüne yürürsen onun bir 💎\'ını kaparsın ve o bir an sersemler. Çaylak\'ta labirentin duvarları hep soluk görünür; Usta ve Efsane\'de sadece gördüğün yerleri hatırlarsın. Süre bitince en çok 💎 toplayan kazanır.',
  howTo: {
    goal: 'Karanlıkta en çok 💎 toplamak.',
    steps: [
      'Ok tuşları / WASD ya da kaydırarak yürü.',
      'Boşluk ile feneri aç-kapat: açıkken uzağı görürsün ama görünür olursun.',
      'Birinin üstüne yürürsen bir 💎 kaparsın.',
    ],
    win: 'Süre bitince en çok 💎 olan kazanır.',
    tip: 'Fenerini kısa yak: etrafa bak, söndür, sonra karanlıkta topla.',
  },
  minPlayers: 2,
  maxPlayers: 6,
  tags: ['Yeni', 'Aksiyon', 'Karakter', 'Saklambaç'],
  difficulty: 'orta',
  minutes: 2,
  levels: ['75 sn, labirent soluk görünür', '90 sn, sadece hatırladığın', '105 sn, kısa fener'],
  init,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: KaranlikView,
};
