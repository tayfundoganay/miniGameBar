import type { VersusGame } from '../../core/types';
import { MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type SeferAction, type SeferState } from './logic';
import { SeferView } from './View';

export const sefer: VersusGame<SeferState, SeferAction> = {
  kind: 'versus',
  id: 'sefer',
  name: 'Kayıp Vadi Seferi',
  icon: '🧭',
  tagline: 'Üç aşamalı tek macera: çarşıda donan, kanyonu geç, tapınağı kaz.',
  rules:
    'Birbirine bağlı üç aşamadan oluşan tek bir oyun. 1) Çarşı: iki tezgâh açılır; herkes gizlice altın teklif eder, en yüksek teklif veren önce seçer ve teklifini öder. Eşyalar: erzak (+3), halat (bir tehlikeden korur), harita (tehlikeli yolu gösterir), fener (tapınakta taşların altına bakar), deve (ganimeti artırır), kese (+4 altın). 2) Kanyon: her geçitte üç yol vardır; herkes gizlice yol seçer ya da kamp kurar. Aynı yolu seçenler ganimeti böler, tehlikeli yolu seçen ganimet kaybeder. İlerlemek 1 erzak yer. 3) Tapınak: kanyonda en derine inen ilk kazar, sıra her turda tersine döner; taşların altında eserler, tuzaklar ve +10 değerinde Altın Put vardır. Puan = kalan altın + kanyon ganimeti + tapınak hazinesi.',
  howTo: {
    goal: 'Üç aşamada en çok altın, ganimet ve hazineyle seferi bitirmek.',
    steps: [
      'Çarşı: gizli teklif ver; en yüksek teklif veren eşyasını önce seçer.',
      'Kanyon: her geçitte gizlice bir yol seç; kalabalık yolda ganimet bölünür.',
      'Tapınak: sıran gelince bir taş kaz; en derine inen ilk kazar.',
      'Çarşıdaki eşyalar kanyonda, kanyondaki derinlik tapınakta işe yarar.',
    ],
    win: 'Puan = kalan altın + kanyon ganimeti + tapınak hazinesi. En yüksek puan kazanır.',
    tip: 'Altını saklamak da puandır: her eşyaya teklif verme, işine yarayanı kolla.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 6,
  tags: ['Kampanya', 'Yenilikçi', 'Strateji', 'Uzun oyun'],
  difficulty: 'orta',
  minutes: 12,
  levels: ['4 geçit, az tuzak', '5 geçit', '6 geçit, sert tuzaklar'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: SeferView,
};
