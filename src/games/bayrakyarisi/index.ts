import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, result, tick, type RelayAction, type RelayState } from './logic';
import { RelayView } from './View';

export const bayrakYarisi: VersusGame<RelayState, RelayAction> = {
  kind: 'versus',
  id: 'bayrakyarisi',
  name: 'Takım Bayrak Yarışı',
  icon: '🏃',
  tagline: 'Sitenin rekor yarışlarıyla bayrak yarışı: her ayakta iki takımdan birer koşucu kapışır.',
  rules:
    'Takımlar bayrak yarışı yapar. Her ayakta iki takımdan birer oyuncu aynı anda aynı kısa yarışı oynar (Hız Hesap, Hedef Avı, Renk Tuzağı, Kule, Yılan Koşusu, Hafıza Zinciri ya da Refleks; ikisine de aynı bulmacalar gelir). Sırası gelmeyenler iki koşucunun skorunu ve ekranını canlı izler; kimi izleyeceğini seçebilirsin. Yüksek skoru yapan ayağı takımına kazandırır. Koşucular sırayla değişir, herkes koşar. Son ayaktan sonra en çok ayak kazanan takım kazanır; ayak sayısı eşitse skorlara göre daha yakın kalan takım kazanır. Seviye ayak sayısını ve yarışların zorluğunu belirler: 3, 4 ya da 5 ayak.',
  howTo: {
    goal: 'Ayakları kazanıp takımına bayrak yarışını kazandırmak.',
    steps: [
      'Her ayakta iki takımdan birer kişi aynı yarışı aynı anda oynar.',
      'Sıra sende değilse takım arkadaşının ekranını canlı izle; istersen rakibe geç.',
      'Yüksek skoru yapan ayağı kazanır; koşucular her ayakta değişir.',
    ],
    win: 'En çok ayak kazanan takım kazanır; eşitlikte skorlara göre daha yakın kalan kazanır.',
    tip: 'Ayak başlamadan oyunun amacını oku: her ayak farklı bir oyun.',
  },
  minPlayers: 4,
  maxPlayers: 8,
  teams: { min: 2, max: 4 },
  tags: ['Takım', 'Bayrak yarışı', 'Karışık'],
  difficulty: 'kolay',
  levels: ['3 ayak', '4 ayak', '5 ayak'],
  minutes: 4,
  init,
  initTeams,
  act,
  result,
  tick,
  drop,
  View: RelayView,
};
