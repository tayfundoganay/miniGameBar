import type { VersusGame } from '../../core/types';
import { MAX_PLAYERS, MIN_PLAYERS, POINTS, act, drop, init, privateView, publicView, restore, result, tick, type RenkAction, type RenkState } from './logic';
import { RenkTarifiView } from './View';

export const renkTarifi: VersusGame<RenkState, RenkAction> = {
  kind: 'versus',
  id: 'renktarifi',
  name: 'Renk Tarifi',
  icon: '🎨',
  tagline: 'Tek bir rengi, renk adı söylemeden anlat: “limon” mu, “eski kot” mu, “Boğaz’da akşam” mı?',
  rules: `Sırayla herkes tarifçi olur. Tarifçi büyük renk tablosunda tek bir kareyi gizlice görür ve onu renk adı kullanmadan anlatır. İlk ipucu tek kelimedir; herkes düşündüğü kareyi gizlice işaretler, sonra işaretler açılır. İkinci ipucu en fazla üç kelimedir ve herkes bir kez daha işaretler (Efsane'de sadece tek ipucu vardır). Sonunda doğru kare açılır: tam isabet ${POINTS[0]} puan, bir kare uzak ${POINTS[1]}, iki kare ${POINTS[2]}, üç kare ${POINTS[3]} puan; iki işaretin puanı toplanır. Tarifçi, diğerlerinin ortalaması kadar puan alır, yani iyi anlatmak herkese yarar. Renk adları (kırmızı, mavi, bordo…), "açık", "koyu" ve sayılar yasaktır.`,
  howTo: {
    goal: 'Tarifçinin aklındaki rengi tabloda bulmak; tarifçiysen onu iyi anlatmak.',
    steps: ['Tarifçi gizli karesini renk adı kullanmadan tek kelimeyle anlatır.', 'Herkes tabloda bir kareyi işaretler, işaretler açılır.', 'İkinci ipucuyla bir kez daha işaretlenir, sonra doğru kare açılır.'],
    win: 'Doğru kareye ne kadar yakınsan o kadar puan. Tarifçi diğerlerinin ortalamasını alır.',
    tip: 'Herkesin aklında aynı şeyi canlandıran nesneler seç: “nane”, “tuğla”, “gece”.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Parti', 'İpucu', 'Yaratıcı'],
  difficulty: 'kolay',
  levels: ['96 renk, 2 ipucu', '160 renk, 2 ipucu', '240 renk, tek ipucu'],
  minutes: 9,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: RenkTarifiView,
};
