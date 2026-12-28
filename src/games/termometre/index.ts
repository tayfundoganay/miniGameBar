import type { VersusGame } from '../../core/types';
import { MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type TermoAction, type TermoState } from './logic';
import { TermometreView } from './View';

export const termometre: VersusGame<TermoState, TermoAction> = {
  kind: 'versus',
  id: 'termometre',
  name: 'Termometre',
  icon: '🌡️',
  tagline: 'Takım oyunu: herkesin gizli bir sayısı var. Sayıyı söylemeden ipucu yaz, birlikte sıraya dizin.',
  rules:
    'Takım halinde oynanır. Her tur bir ölçek çıkar (ör. Korku: 1 hiç korkutmaz, 100 kâbus) ve herkese 1-100 arası gizli bir sayı gelir. Ölçekte sayın kadar olan bir şey yazarsın (ör. 90 için "gece yarısı çalan kapı"). Sayı söylemek yasak. Sonra takım ipuçlarını ▲▼ ile en düşükten en yükseğe dizer, sohbetten tartışabilirsiniz. Herkes "Sıralama tamam" deyince (ya da süre bitince) sayılar açılır. Doğru sıradaki her komşu çifti herkese 1 puan getirir, kartı tam doğru yerde olan +1 alır. Efsane seviyesinde ipucu en çok 3 kelime. Tablo puanı takımın başarısına göredir: ne kadar çok komşu doğruysa herkes o kadar çok alır, en iyi oyuncu +1.',
  howTo: {
    goal: 'Takımca ipuçlarını gizli sayılara göre doğru sıraya dizmek.',
    steps: [
      'Gizli sayına bak, ölçekte o kadar olan bir şey yaz.',
      'Takımla ipuçlarını en düşükten en yükseğe diz.',
      'Herkes "Sıralama tamam" deyince sayılar açılır.',
    ],
    win: 'Her doğru komşu çifti herkese 1 puan. Takım birlikte kazanır, tam yerini bulan +1 alır.',
    tip: 'Sayın uçlardaysa (5 ya da 95) çok net bir ipucu yaz; ortadakiler en zorudur.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 10,
  tags: ['Yeni', 'Takım', 'Parti', 'Kelime'],
  difficulty: 'kolay',
  levels: ['2 tur, bol süre', '3 tur', '3 tur, en çok 3 kelime'],
  minutes: 7,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: TermometreView,
};
