import type { VersusGame } from '../../core/types';
import { FIRST, MAX_PLAYERS, MIN_PLAYERS, STEP, STREAK, TURNS, act, drop, init, privateView, publicView, restore, result, tick, type KimimAction, type KimimState } from './logic';
import { BenKimimView } from './View';

export const benKimim: VersusGame<KimimState, KimimAction> = {
  kind: 'versus',
  id: 'benkimim',
  name: 'Ben Kimim?',
  icon: '🤔',
  tagline: 'Alnında bir isim yazıyor, senden başka herkes görüyor. Evet-hayır sorularıyla kendini bul!',
  rules: `Herkese gizli bir kimlik verilir: kendi adını göremezsin, diğerlerininkini görürsün. Sıran gelince kendin hakkında cevabı evet ya da hayır olan bir soru sorarsın; yazabilir ya da sesli sorup "Sesli sordum" diyebilirsin. Diğerleri Evet, Kısmen ya da Hayır der, çoğunluğun cevabı geçer. Cevap hayır değilse aynı turda ${STREAK} soruya kadar devam edersin. Sorunun yerine tahminini yazabilirsin: doğruysa oyunu bitirirsin, yanlışsa sıran geçer. Küçük yazım hataları kabul edilir. İlk turunda bulmak ${FIRST} puan, geçen her tur ${STEP} puan azaltır. Herkes kendini bulunca ya da ${TURNS} tur bitince oyun biter. Pes eden 0 puan alır ama başkalarına cevap vermeye devam eder.`,
  howTo: {
    goal: 'Alnındaki gizli kimliği herkesten az turda bulmak.',
    steps: ['Sıranda kendin hakkında evet-hayır sorusu sor: “Canlı mıyım?”', 'Diğerleri cevaplar. Hayır gelmedikçe sormaya devam edersin.', 'Bulduğunu düşünüyorsan tahminini yaz; yanlışsa sıran geçer.'],
    win: `Ne kadar erken bulursan o kadar puan: ilk turda ${FIRST}, sonra her tur ${STEP} eksik.`,
    tip: 'Genelden özele git: canlı mı, gerçek mi, büyük mü… Eski cevapların altta yazar.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Parti', 'Klasik', 'Tahmin'],
  difficulty: 'kolay',
  levels: ['Hayvanlar, eşyalar, yiyecekler, meslekler', 'Masal, film ve çizgi film kahramanları', 'Tarihten kişiler, ünlü yerler ve eserler'],
  minutes: 12,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: BenKimimView,
};
