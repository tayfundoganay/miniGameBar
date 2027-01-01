import type { VersusGame } from '../../core/types';
import { sarayBot } from './bot';
import { KILL_COST, LEVELS, MAX_PLAYERS, MIN_PLAYERS, MUST_COUP, act, drop, init, privateView, publicView, restore, result, tick, type SarayAction, type SarayState } from './logic';
import { SarayView } from './View';

export const saray: VersusGame<SarayState, SarayAction> = {
  kind: 'versus',
  id: 'saray',
  name: 'Saray Entrikası',
  icon: '👑',
  tagline: 'Sarayda iki gizli adamın var ama istediğini "benim" diyebilirsin. Yakalanana kadar…',
  rules: `Sarayda beş kişi var, her birinden üç tane: 💰 Defterdar, 🗡️ Suikastçı, 🏴‍☠️ Korsan, 📜 Elçi, 👸 Valide. Herkese ikisi gizlice dağıtılır. Sıra sendeyken bir hamle yaparsın. Harçlık: 1 altın, kimse karışamaz. İhsan: 2 altın, Defterdar engeller. Darbe: ${LEVELS[1].coup} altın öde (Efsane'de ${LEVELS[2].coup}), seçtiğin kişi bir adamını kaybeder, engellenemez. Vergi (Defterdar): 3 altın. Yağma (Korsan): birinden 2 altın, Korsan ya da Elçi engeller. Suikast (Suikastçı): ${KILL_COST} altın öde, birinin adamını düşür, Valide engeller. Değişim (Elçi): desteden iki kişiye bak, istediklerini tut. Bir adamın gücünü kullanmak ya da engellemek için onun sende olması gerekmez, blöf yapabilirsin. Ama herkes "Yalan!" diyebilir: o adam sende yoksa birini kaybedersin ve hamle geri alınır; varsa gösterirsin, "Yalan!" diyen birini kaybeder ve gösterdiğin adam desteden yenisiyle değişir. ${MUST_COUP} altını olan darbe yapmak zorundadır. İki adamını da kaybeden elenir. Süre dolarsa sırası gelen harçlık alır, cevap vermeyen karışmamış sayılır.`,
  howTo: {
    goal: 'Sarayda adamı kalan son kişi ol.',
    steps: [
      'Sıranda bir hamle seç: altın topla, yağmala, suikast ya da darbe yap.',
      'Hamlenin gerektirdiği adam sende olmasa da varmış gibi yapabilirsin.',
      'Başkasına inanmıyorsan "Yalan!" de. Haksız çıkan bir adamını kaybeder.',
    ],
    win: 'İki adamını da kaybeden elenir. En sona kalan kazanır.',
    tip: 'Açılmış adamları say: üçü de açıksa "o bende" diyen kesin yalan söylüyor.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Blöf', 'Kart', 'Sıra tabanlı', 'Gizli bilgi'],
  difficulty: 'orta',
  levels: ['3 altınla başla, bol süre', '2 altınla başla', '1 altınla başla, darbe 6 altın, süre kısa'],
  minutes: 9,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  bot: sarayBot,
  View: SarayView,
};
