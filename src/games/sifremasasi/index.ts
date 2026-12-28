import type { VersusGame } from '../../core/types';
import { MAX_TURNS, act, drop, init, initTeams, privateView, publicView, restore, result, tick, type MasaAction, type MasaState } from './logic';
import { SifreMasasiView } from './View';

export const sifreMasasi: VersusGame<MasaState, MasaAction> = {
  kind: 'versus',
  id: 'sifremasasi',
  name: 'Şifre Masası',
  icon: '🗂️',
  tagline: 'Kaptan tek kelimeyle birkaç kelimeyi birden anlatır. Kendi kelimelerinizi bulun, bombaya dokunmayın!',
  rules: `Masada kelimeler vardır; bazıları kırmızı, bazıları mavi takımın, bazıları boş, biri de bombadır. Hangisinin ne olduğunu sadece iki kaptan görür. Sırası gelen kaptan tek kelimelik bir ipucu ve bir sayı verir: “deniz 3”, denizle ilgili üç kelimemiz var demektir. Masada kapalı duran bir kelimeyi ya da ona çok benzeyenini söyleyemez. Takım arkadaşları kelimelere dokunarak işaret eder; yarıdan fazlası aynı kelimede buluşunca kelime açılır. Kendi kelimenizse devam edersiniz (söylenen sayıdan bir fazlasına kadar), boş ya da rakibin kelimesiyse sıra geçer, bombaysa oyunu hemen kaybedersiniz. En az bir kelime açtıysanız "Yeter" diyebilirsiniz. Bütün kelimelerini ilk açan takım kazanır; başlayan takımın bir kelimesi fazladır. ${MAX_TURNS} sıra sonunda bitmediyse az kelimesi kalan kazanır. Çaylak'ta bomba yoktur, Efsane'de üç bomba vardır.`,
  howTo: {
    goal: 'Takımının bütün kelimelerini rakipten önce açmak.',
    steps: [
      'Kaptan renkleri görür; tek kelime ve bir sayı söyler: “deniz 3”.',
      'Takım arkadaşları kelimelere dokunur, çoğunluk anlaşınca kelime açılır.',
      'Doğruysa devam, yanlışsa sıra rakibe geçer.',
    ],
    win: 'Kelimelerini ilk bitiren takım kazanır. Bombayı açan takım hemen kaybeder!',
    tip: 'Kaptan: rakibin kelimelerini ya da bombayı çağrıştıran ipuçlarından kaçın.',
  },
  minPlayers: 4,
  maxPlayers: 10,
  teams: { min: 2, max: 5 },
  tags: ['Yeni', 'Takım', 'Kelime', 'İpucu', 'Gizli bilgi'],
  difficulty: 'orta',
  levels: ['20 kelime, bomba yok', '25 kelime, 1 bomba', '25 kelime, 3 bomba, süre kısa'],
  minutes: 12,
  init,
  initTeams,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: SifreMasasiView,
};
