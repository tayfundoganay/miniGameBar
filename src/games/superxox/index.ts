import type { VersusGame } from '../../core/types';
import { superXoxBot } from './bot';
import { act, init, result, type XoxAction, type XoxState } from './logic';
import { SuperXoxView } from './View';

export const superXox: VersusGame<XoxState, XoxAction> = {
  kind: 'versus',
  id: 'superxox',
  name: 'Süper XOX',
  icon: '#️⃣',
  tagline: 'Dokuz XOX tahtası tek oyunda: küçükleri kazan, büyüğü al.',
  rules:
    'Büyük tahtadaki her kare küçük bir XOX tahtasıdır. Küçük tahtada üçünü dizen o kareyi alır. Oynadığın kare, rakibinin hangi küçük tahtaya oynayacağını belirler (o tahta kapalıysa rakip istediği yere oynar). Büyük tahtada üç kareyi yan yana alan kazanır; hamle kalmazsa daha çok tahta alan kazanır.',
  howTo: {
    goal: 'Büyük tahtada üç küçük tahtayı yan yana kazanmak.',
    steps: [
      'Her büyük karenin içinde küçük bir XOX var; üçünü dizen o kareyi alır.',
      'Küçük tahtada oynadığın yer, rakibin hangi küçük tahtaya oynayacağını belirler.',
      'Gönderildiğin tahta kapalıysa istediğin yere oynayabilirsin.',
    ],
    win: 'Büyük tahtada üç kareyi dizen kazanır. Hamle kalmazsa daha çok küçük tahta alan kazanır.',
    tip: 'Rakibini işine yaramayan bir tahtaya göndermeye çalış.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Niş', 'Kafa kafaya', 'Strateji'],
  difficulty: 'zor',
  minutes: 10,
  init: (participants) => init(participants),
  act,
  result,
  waitingOn: (s) => (s.over ? [] : [s.seats[s.turn]]),
  bot: superXoxBot,
  View: SuperXoxView,
};
