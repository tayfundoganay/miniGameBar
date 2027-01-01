import type { VersusGame } from '../../core/types';
import { bahceBot } from './bot';
import { act, drop, init, result, tick, type BahceAction, type BahceState } from './logic';
import { BahceView } from './View';

export const bahce: VersusGame<BahceState, BahceAction> = {
  kind: 'versus',
  id: 'bahce',
  name: 'Bahçe Savaşı',
  icon: '🌻',
  tagline: 'Sırayla tohum ek, bahçe kendi kendine büyüsün. Komşu parselleri ele geçir.',
  rules:
    'Herkes sırayla boş bir parsele bir tohum eker. Herkes ekince bahçe büyür, tüm parseller aynı anda değişir: boş bir parselin yanında (sağ, sol, üst, alt) aynı oyuncunun en az 2 bitkisi varsa ve kimse eşit değilse orası o oyuncu için filizlenir. Bir bitkinin 3 komşusu aynı rakibe aitse bitki o rakibe geçer. Halkalı parseller bir sonraki büyümede değişecek yerleri gösterir. Son turdan sonra ya da bahçe dolunca en çok parseli olan kazanır. Efsane seviyesinde tahtada kayalar var. Süre bitince tohum kendi bitkilerinin yanına ekilir.',
  howTo: {
    goal: 'Tur sonunda bahçenin en çok parselini kaplamak.',
    steps: [
      'Sıran gelince boş bir parsele dokun ve tohum ek.',
      'Herkes ekince bahçe büyür: 2 komşun olan boş yer senin olur.',
      'Rakibin bitkisini 3 yandan sararsan sana geçer.',
    ],
    win: 'Son turdan sonra en çok parseli olan kazanır.',
    tip: 'Tohumları bir boşluk arayla ek: aradaki parsel büyümede senin olur.',
  },
  minPlayers: 2,
  maxPlayers: 4,
  tags: ['Yeni', 'Kafa kafaya', 'Sıra tabanlı', 'Bölge'],
  difficulty: 'orta',
  levels: ['6×6, 8 tur', '7×7, 10 tur', '8×8, 12 tur, kayalar'],
  minutes: 6,
  init,
  act,
  result,
  tick,
  drop,
  bot: bahceBot,
  View: BahceView,
};
