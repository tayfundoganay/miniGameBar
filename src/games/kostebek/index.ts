import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type KostebekAction, type KostebekState } from './logic';
import { KostebekView } from './View';

export const kostebek: VersusGame<KostebekState, KostebekAction> = {
  kind: 'versus',
  id: 'kostebek',
  name: 'Köstebek',
  icon: '🕵️',
  tagline: 'Herkes gizli kelimeyi biliyor, biri hariç. Köstebeği bul ya da köstebek sen ol.',
  rules:
    'Her elde biri gizlice köstebek seçilir; diğerleri aynı gizli kelimeyi görür. Sırayla iki tur kısa ipucu yazarsınız: kelimeyi bildiğini göstermeli ama köstebeğe ele vermemelisin. Sonra tartışıp oylarsınız. Köstebek kaçarsa 4 puan alır. Yakalanırsa 12 kelimelik listeden doğru kelimeyi seçerek 2 puanla kurtulabilir; bilemezse diğer herkes 2 puan alır. Köstebeğe oy veren herkes ayrıca 1 puan kazanır. 3-4 el, en çok puan kazanır.',
  howTo: {
    goal: 'Köstebeği yakalamak; köstebeksen yakalanmamak.',
    steps: [
      'Herkes aynı gizli kelimeyi görür; köstebek görmez ya da benzer bir kelime görür.',
      'Sırayla kısa ipuçları yaz: kelimeyi bildiğini göster ama ele verme.',
      'Tartışın ve köstebek olduğunu düşündüğün kişiye oy ver.',
    ],
    win: 'Köstebeği doğru oylayan puan alır. Köstebek kaçarsa ya da yakalanıp kelimeyi bilirse puan onundur. En çok puanı olan kazanır.',
    tip: 'Köstebeksen başkalarının ipuçlarından kelimeyi tahmin etmeye çalış.',
  },
  minPlayers: 3,
  maxPlayers: 10,
  tags: ['Parti', 'Gizli rol', 'Blöf', 'Uzun oyun'],
  ownChat: true,
  difficulty: 'orta',
  minutes: 12,
  levels: [
    'Kategori herkese açık, köstebek bilir',
    'Kategori gizli, köstebek bilir',
    'Köstebek benzer bir kelime görür ve köstebek olduğunu bilmez',
  ],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: KostebekView,
};
