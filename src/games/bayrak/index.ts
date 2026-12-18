import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, result, tick, type BayrakAction, type BayrakState } from './logic';
import { BayrakView } from './View';

export const bayrak: VersusGame<BayrakState, BayrakAction> = {
  kind: 'versus',
  id: 'bayrak',
  name: 'Bayrak Kapmaca',
  icon: '🚩',
  tagline: 'Rakibin bayrağını kap, kendi üssüne getir; kendi yarında rakibe değ, yakala!',
  rules:
    'İki takım küçük bir sahada aynı anda oynar. Sahanın sol yarısı Kırmızı, sağ yarısı Mavi takımındır; ortadaki sütun tarafsızdır. Karakterin seçtiğin yöne engele kadar yürür. Rakibin 🚩 bayrağının üstüne bas, bayrağı al ve kendi kenarındaki üsse (en dıştaki iki sütun) getir: takımına 1 bayrak. Kendi yarında bekçisin: yanına (üst, alt, sol, sağ) gelen rakip yakalanır, kendi üssüne döner, bir an donar ve taşıdığı bayrak yerine uçar. Kimse kendi bayrağının üstünde duramaz. 🧱 Duvar arkana birkaç saniyelik bir duvar örer (3 sn bekleme). Seviyeye göre 2 ya da 3 bayrak alan takım hemen kazanır; süre biterse çok bayrak alan kazanır. Efsane seviyesinde bayrak taşıyan yarı hızda yürür. Bilgisayarda ok tuşları / WASD, boşluk = duvar, X = dur; telefonda kaydır ya da yön tuşlarını kullan.',
  howTo: {
    goal: 'Rakibin bayrağını kapıp kendi üssünüze getirmek.',
    steps: [
      'Ok tuşları / WASD ya da kaydırarak yön seç; karakterin engele kadar yürür.',
      'Rakip bayrağın üstüne bas, al ve kendi kenarındaki üsse getir.',
      'Kendi yarında yanına gelen rakibi yakalarsın; rakip yarıda sen yakalanırsın.',
      '🧱 Duvar (boşluk): arkana duvar ör, peşindekinin yolunu kes.',
    ],
    win: 'Gereken bayrak sayısına ilk ulaşan takım kazanır; süre biterse çok bayrak alan kazanır.',
    tip: 'Biri bekçi kalsın, diğerleri hücum etsin: hep birlikte saldıran takım bayrağını kaptırır.',
  },
  minPlayers: 4,
  maxPlayers: 10,
  teams: { min: 2, max: 5 },
  tags: ['Takım', 'Aksiyon', 'Karakter', 'Eş zamanlı'],
  difficulty: 'orta',
  levels: ['2 dk, 2 bayrak kazanır', '3 dk, 3 bayrak kazanır', '4 dk, 3 bayrak, taşıyan yavaş'],
  minutes: 3,
  init,
  initTeams,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: BayrakView,
};
