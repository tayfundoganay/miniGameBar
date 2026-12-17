import type { VersusGame } from '../../core/types';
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
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Niş', 'Kafa kafaya', 'Strateji'],
  difficulty: 'zor',
  minutes: 10,
  init: (participants) => init(participants),
  act,
  result,
  View: SuperXoxView,
};
