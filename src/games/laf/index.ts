import type { VersusGame } from '../../core/types';
import { MAX_PLAYERS, MIN_PLAYERS, POT, SWEEP, act, drop, init, privateView, publicView, restore, result, tick, type LafAction, type LafState } from './logic';
import { LafView } from './View';

export const laf: VersusGame<LafState, LafAction> = {
  kind: 'versus',
  id: 'laf',
  name: 'Laf Cambazı',
  icon: '🎤',
  tagline: 'Aynı soruya iki komik cevap sahneye çıkar, isimler gizli. En çok güldüren oyları toplar!',
  rules: `Her turda herkese iki cümle ya da soru gelir ve her birine komik bir cevap yazar. Her soru gizlice iki kişiye verilir. Sonra sorular tek tek sahneye çıkar: iki cevap isimsiz görünür, cevabı yazmayan herkes beğendiğine oy verir. ${POT} puan oylara göre paylaşılır (ör. 4 oydan 3'ü 75 puan). En az iki oyun hepsini alan ${SWEEP} puan daha kazanır. Rakibi cevap yazmadıysa yazan ${POT} puanı oylamasız alır. Birden çok tur varsa son turun puanı iki kattır. Sonunda gecenin en çok beğenilen lafları gösterilir.`,
  howTo: {
    goal: 'Aynı soruya rakibinden daha komik cevap yazıp oyları toplamak.',
    steps: ['Sana gelen iki soruya kısa ve komik cevaplar yaz.', 'Cevaplar ikişer ikişer, isimsiz sahneye çıkar.', 'Sen yazmadıysan beğendiğin cevaba oy ver.'],
    win: `Her düelloda ${POT} puan oylara göre paylaşılır, bütün oylar ${SWEEP} bonus getirir. En çok puan kazanır.`,
    tip: 'Kısa cevap daha çok güldürür. Odadakilere özel espriler altın değerinde.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Parti', 'Komik', 'Yazma', 'Oylama'],
  difficulty: 'kolay',
  levels: ['1 tur', '2 tur, son tur 2 kat puan', '3 tur, son tur 2 kat puan'],
  minutes: 9,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: LafView,
};
