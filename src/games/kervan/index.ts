import type { VersusGame } from '../../core/types';
import { act, drop, init, publicView, restore, result, tick, type KervanAction, type KervanState } from './logic';
import { KervanView } from './View';

export const kervan: VersusGame<KervanState, KervanAction> = {
  kind: 'versus',
  id: 'kervan',
  name: 'Kervan Pazarı',
  icon: '🐫',
  tagline: 'Mal üret, pazarlık et, siparişleri kap: turun sonunda en zengin tüccar sen ol.',
  rules:
    'Her tüccarın bir uzmanlığı vardır: o maldan iki atölyesi her tur 2 mal üretir, üstüne 2 rastgele mal gelir. Tur boyunca herkes aynı anda oynar: tek kişiye ya da herkese takas teklifi ver (mal ve altın), açık siparişleri teslim edip altın kazan, limanda mal sat (1) ya da al (3), 8 altına yeni atölye kur. Çeşitli mallardan oluşan siparişler daha çok öder. Her turun bir olayı vardır (fırtına, bereket, talep artışı…). Son turun sonunda en çok altını olan kazanır.',
  howTo: {
    goal: 'Ticaret yapıp oyun sonunda en çok altına sahip olmak.',
    steps: [
      'Her tur atölyelerin mal üretir; herkes aynı anda oynar.',
      'Siparişleri teslim edip altın kazan; çeşitli mallı siparişler daha çok öder.',
      'Eksik malları takas teklifiyle ya da limandan alarak bul.',
      '8 altınla yeni atölye kurup üretimini artır.',
    ],
    win: 'Son tur bitince en çok altını olan kazanır.',
    tip: 'Turun olayına (fırtına, talep artışı…) bak, planını ona göre yap.',
  },
  minPlayers: 2,
  maxPlayers: 6,
  tags: ['Strateji', 'Ticaret', 'Pazarlık', 'Uzun oyun'],
  difficulty: 'zor',
  minutes: 15,
  levels: ['6 tur, 100 sn, küçük siparişler', '8 tur, 85 sn', '10 tur, 70 sn, büyük siparişler'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  View: KervanView,
};
