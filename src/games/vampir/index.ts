import type { VersusGame } from '../../core/types';
import { MAX_PLAYERS, MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type VampirAction, type VampirState } from './logic';
import { VampirView } from './View';

export const vampir: VersusGame<VampirState, VampirAction> = {
  kind: 'versus',
  id: 'vampir',
  name: 'Vampir Köylü',
  icon: '🧛',
  tagline: 'Gece vampirler ısırır, gündüz köy tartışır. Aranızdaki vampiri bulup oylayın!',
  rules:
    'Herkese gizli bir rol gelir. 5-6 kişide 1, 7-9 kişide 2, 10-12 kişide 3 vampir vardır; bir doktor ve bir gözcü her oyunda bulunur, Usta ve Efsane\'de 6 kişiden itibaren bir de soytarı. Gece: vampirler birlikte bir kurban seçer (anlaşamazlarsa en çok seçilen, eşitlikte rastgele biri), doktor birini korur (aynı kişiyi iki gece üst üste koruyamaz), gözcü birinin vampir olup olmadığını öğrenir, köylüler ve soytarı kimden şüphelendiğini fısıldar. Herkes gece birine dokunduğu için kimin ne yaptığı belli olmaz. Sabah: kurban açıklanır, korunduysa kimse ölmez; köyün en çok şüphelendiği kişi de dedikodu olarak yazılır. Gündüz: konuşun; oyunculardan üçte ikisi hazır deyince ya da süre bitince oylama başlar. Oylama gizlidir, sonra açılır: en çok oyu alan köyden atılır; eşitlikte ya da çekimserler daha çoksa kimse gitmez. Atılanın rolü açıklanır (Efsane\'de gizli kalır). Bütün vampirler giderse köy, vampirler diğerlerinin sayısına ulaşırsa vampirler kazanır. Soytarı oylamayla atılırsa tek başına kazanır. Elenenler de takımıyla kazanır.',
  howTo: {
    goal: 'Köylüysen vampirleri bulup oyla; vampirsen yakalanmadan köyü ele geçir.',
    steps: [
      'Gizli rolüne bak. Gece herkes bir isme dokunur, ne işe yaradığı rolüne bağlıdır.',
      'Sabah kimin ısırıldığını öğrenin, sohbette ya da sesli tartışın.',
      'Oylamada en çok oyu alan köyden atılır.',
    ],
    win: 'Vampir kalmazsa köy, vampirler diğerleriyle eşitlenirse vampirler kazanır. Elenenler de takımıyla kazanır.',
    tip: 'Sesli görüşmede oynamak en keyiflisi. Elendiysen ipucu verme!',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Parti', 'Gizli rol', 'Blöf', 'Klasik'],
  difficulty: 'orta',
  levels: ['Vampir, doktor, gözcü; 2 dk tartışma', 'Soytarı da var; 100 sn tartışma', 'Soytarı var, atılanın rolü açıklanmaz; 80 sn tartışma'],
  minutes: 12,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: VampirView,
};
