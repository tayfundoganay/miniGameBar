import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type KalabalikAction, type KalabalikState } from './logic';
import { KalabalikView } from './View';

export const kalabalik: VersusGame<KalabalikState, KalabalikAction> = {
  kind: 'versus',
  id: 'kalabalik',
  name: 'Kalabalıkta Saklan',
  icon: '🥸',
  tagline: 'Meydandaki kalabalığın birkaçı gerçek oyuncu. Görevlerini belli etmeden yap, diğerlerini bul ve yakala.',
  rules:
    'Meydan insan dolu. Çoğunu bilgisayar yürütür, birkaçı sizsiniz; hangisinin sen olduğunu sadece sen görürsün. Yürümek için meydana dokunursun, karakterin herkesle aynı biçimde yürür. Üç gizli görevin var: istenen yerin yanına git ve yaklaşık 3 saniye kıpırdamadan dur, 2 puan al; yerine yeni görev gelir. Görev bitince herkes nerede görev yapıldığını duyar, o yüzden yalnızken değil kalabalıkken yap. 🫳 Yakala ile 2 kare yakınındaki birini tutarsın. Gerçek oyuncuysa sen 3 puan alırsın, o 2 puan kaybeder ve ikiniz de yeni kılığa geçersiniz. Yanılırsan 1 puan kaybedersin ve 4 saniye boyunca herkes seni görür. Puan sıfırın altına inmez, her denemeden sonra 6 saniye beklenir. Çaylak\'ta kıyafetler çeşitlidir, Usta\'da dört renk vardır, Efsane\'de herkes aynı giyinir ve görevin yeri duyurulmaz. Süre bitince en çok puan alan kazanır.',
  howTo: {
    goal: 'Kalabalığa karışıp gizli görevlerini yapmak ve diğer oyuncuları yakalamak.',
    steps: [
      'Parlayan kişi sensin (sadece sen görürsün). Yürümek için meydana dokun.',
      'Görev yerinin yanına git, 3 saniye dur: +2 puan. Herkes bir görev yapıldığını duyar.',
      'Şüphelendiğine 2 kare yaklaş, 🫳 Yakala de ve ona dokun: +3 puan, o 2 kaybeder.',
      'Yanlış kişiyi tutarsan 1 puan gider ve herkes seni 4 saniye görür.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
    tip: 'Bilgisayar gibi davran: arada bir boş yere yürü, dur, sonra görevine git.',
  },
  minPlayers: 3,
  maxPlayers: 8,
  tags: ['Yeni', 'Aksiyon', 'Saklambaç', 'Blöf'],
  difficulty: 'orta',
  minutes: 3,
  levels: ['2,5 dk, kıyafetler çeşitli', '3 dk, daha kalabalık, 4 renk', '3 dk, herkes aynı giyinir, görev yeri duyurulmaz'],
  init: (players, rng, level, now) => init(players, rng, level, now),
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  hidden: { publicView, privateView, restore },
  View: KalabalikView,
};
