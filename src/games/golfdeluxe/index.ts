import type { VersusGame } from '../../core/types';
import { FIRST_BONUS, GEM_POINTS, MAX_STROKES, act, drop, init, result, tick, type DeluxeAction, type DeluxeState } from './logic';
import { DeluxeView } from './View';

export const golfDeluxe: VersusGame<DeluxeState, DeluxeAction> = {
  kind: 'versus',
  id: 'golfdeluxe',
  name: 'Mini Golf Deluxe',
  icon: '🏌️',
  tagline: 'Dönen değirmenler, portallar, kara delikler ve rakibe sabotaj: golfün çılgın hâli!',
  rules:
    `Herkes aynı deliği aynı anda, kendi topuyla oynar. Engeller hareket eder: değirmen kolları ve sürgüler topu iter, 🌀 portal topu eşine ışınlar, rampa hızlı topu havaya fırlatır (suyun ve lavın üstünden geçer), buz kaydırır, kara delik topu kendine çeker, bazı delikler de yerinde durmaz. Su, lav ve kara delik topu eski yerine döndürür ve 1 ceza vuruşu yazar. Deliğe 1, 2, 3… vuruşta sokmak 12, 9, 7, 5, 4, 3, 2, 1 puan; ilk sokan +${FIRST_BONUS}. Parkurdaki her 💎 +${GEM_POINTS} puandır ve ilk ulaşanındır. ❓ kutulardan eşya çıkar (en çok 3 tane taşınır). Kendine: 👻 Hayalet duvarlardan geçirir, 🧲 Mıknatıs deliğe çeker, 🎯 Keskin Göz bütün yolu gösterir. Rakibe: 🐘 Dev Top, 🧊 Buz, ☁️ Sis; hepsi rakibin sonraki vuruşunu bozar. Son sıradaki oyuncu yeni deliğe hediye eşyayla başlar. Son delik ✨ altın deliktir: bütün puanlar 2 kat. Her delik için 80 saniye ve en çok ${MAX_STROKES} vuruş var.`,
  howTo: {
    goal: 'Hareketli engelleri aşıp topu en az vuruşla deliğe sokmak, yolda 💎 ve eşya toplamak.',
    steps: [
      'Parkurun herhangi bir yerine bas, geri çek ve bırak. Noktalar topun ilk yolunu gösterir.',
      'Değirmen ve sürgülerin açılmasını bekle; portal ışınlar, rampa hızlı topu uçurur.',
      '❓ kutudan eşya al: 👻🧲🎯 kendine, 🐘🧊☁️ rakibine. Kullanmak için alttaki düğmeye dokun.',
      'Su, lav ve kara delik 1 ceza vuruşu. 💎 ilk ulaşanındır, +1 puan.',
    ],
    win: 'Tek vuruş 12, iki 9, üç 7 puan… İlk sokan +1. Son delik 2 kat puan! En çok puan kazanır.',
    tip: 'Sabotajı lider için sakla: altın delikte bir ☁️ Sis çok şey değiştirir.',
  },
  minPlayers: 2,
  maxPlayers: 8,
  tags: ['Yeni', 'Parti', 'Eş zamanlı', 'Fizik'],
  difficulty: 'orta',
  minutes: 7,
  levels: ['4 kolay delik, uzun nişan çizgisi', '6 karışık delik', '7 zor delik, kısa nişan çizgisi'],
  init,
  act,
  result,
  tick,
  drop: (s, id) => drop(s, id),
  View: DeluxeView,
};
