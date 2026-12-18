import type { VersusGame } from '../../core/types';
import { MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type KulaktanAction, type KulaktanState } from './logic';
import { KulaktanView } from './View';

export const kulaktan: VersusGame<KulaktanState, KulaktanAction> = {
  kind: 'versus',
  id: 'kulaktan',
  name: 'Kulaktan Kulağa Çizim',
  icon: '📝',
  tagline: 'Cümle yaz, sonraki çizsin, sonraki çizimi anlatsın… Sonunda zincirin nasıl bozulduğuna gül.',
  rules:
    'Herkes aynı anda oynar. İlk adımda herkes saçma bir cümle yazar. Sonraki adımda herkes başka birinin cümlesini çizer, ondan sonraki adımda başka birinin çizimini tek cümleyle anlatır; böyle yazı ve çizim sırayla değişir. Her zincir herkesten bir kez geçer (Çaylak en çok 5 adım). Bitince zincirler sırayla gösterilir: her zincirde en komik bulduğun adıma 👍 verirsin (kendi adımına veremezsin). En çok beğeni toplayan kazanır.',
  howTo: {
    goal: 'Komik cümleler ve çizimlerle en çok beğeniyi toplamak.',
    steps: [
      'Önce bir cümle yaz.',
      'Sonra sana gelen cümleyi çiz ya da gelen çizimi anlat.',
      'Sonunda zincirleri izle ve en komik adıma 👍 ver.',
    ],
    win: 'En çok beğeni toplayan kazanır.',
    tip: 'Çizimde yazı yazma, şekillerle anlat. Bozulma ne kadar büyükse o kadar komik.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 8,
  tags: ['Yeni', 'Parti', 'Çizim', 'Eş zamanlı'],
  difficulty: 'kolay',
  levels: ['En çok 5 adım, bol süre', 'Herkesten geçer', 'Herkesten geçer, kısa süre'],
  minutes: 9,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: KulaktanView,
};
