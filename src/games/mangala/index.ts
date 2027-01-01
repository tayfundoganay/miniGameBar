import type { VersusGame } from '../../core/types';
import { mangalaBot } from './bot';
import { act, init, result, type MangalaAction, type MangalaState } from './logic';
import { MangalaView } from './View';

export const mangala: VersusGame<MangalaState, MangalaAction> = {
  kind: 'versus',
  id: 'mangala',
  name: 'Mangala',
  icon: '🪨',
  tagline: 'Geleneksel taş dağıtma oyunu: hazinende en çok taşı topla.',
  rules:
    'Kendi tarafındaki bir kuyunun taşlarını al; ilkini aynı kuyuya bırakıp kalanları saat yönünün tersine birer birer dağıt (tek taş varsa yan kuyuya geçer). Son taş hazinene düşerse bir hamle daha. Son taş rakip kuyuyu çift yaparsa o kuyunun hepsini alırsın. Son taş kendi boş kuyuna düşerse karşısındaki taşlarla birlikte alırsın. Tarafı ilk boşalan, rakibin kuyularında kalan taşları da alır. En çok taş toplayan kazanır.',
  howTo: {
    goal: 'Hazinende (büyük kuyu) en çok taşı toplamak.',
    steps: [
      'Kendi tarafındaki bir kuyuya tıkla; taşlar saat yönünün tersine birer birer dağılır.',
      'Son taş hazinene düşerse bir hamle daha yaparsın.',
      'Son taş rakip kuyuyu çift yaparsa o kuyunun taşlarını alırsın.',
      'Son taş kendi boş kuyuna düşerse karşısındaki taşları da alırsın.',
    ],
    win: 'Bir taraf boşalınca oyun biter; en çok taşı toplayan kazanır.',
  },
  minPlayers: 2,
  maxPlayers: 2,
  tags: ['Geleneksel', 'Kafa kafaya', 'Strateji'],
  difficulty: 'zor',
  minutes: 8,
  init: (participants) => init(participants),
  act,
  result,
  waitingOn: (s) => (s.over ? [] : [s.seats[s.turn]]),
  bot: mangalaBot,
  View: MangalaView,
};
