import type { VersusGame } from '../../core/types';
import { MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type SoygunAction, type SoygunState } from './logic';
import { SoygunView } from './View';

export const soygun: VersusGame<SoygunState, SoygunAction> = {
  kind: 'versus',
  id: 'soygun',
  name: 'Gece Soygunu',
  icon: '🎭',
  tagline: 'Üç aşamalı soygun: kilidi kır, kasaları boşalt, kaçışta ekibe güven ya da ihanet et.',
  rules:
    'Birbirine bağlı üç aşamadan oluşan tek bir oyun. 1) Kilit: herkes kendi gizli şifresini çözer (🟢 doğru yer, 🟡 yanlış yer). Kilidi ilk açan 3, ikinci 2, sonra açanlar 1 sessiz alet kazanır. 2) Kasa dairesi: her tur değeri belli bir kasa çıkar. İçerideki herkes gizlice seçer: kasayı aç (değeri çantana girer, alarm yükselir; aletin varsa sessiz açarsın) ya da çantanla çık. Her açılış ortak kasaya 1 altın ekler. Alarm sınırı aşılırsa içeride kalan herkes çantasının yarısını kaybeder. 3) Kaçış: herkes gizlice sadık kalır ya da kasayla kaçar. Herkes sadıksa ortak kasa eşit bölünür; kaçaklar ekibin yarısı ya da daha azıysa kasayı onlar alır; daha fazlaysa polis kaçakları yakalar (çantalarının üçte biri gider) ve kasa sadıklara kalır. Puan = çanta + kasa payı.',
  howTo: {
    goal: 'Üç aşamalı soygunun sonunda en dolu çantayla kaçmak.',
    steps: [
      'Kilit: şifreni hızlı çöz, ne kadar erken açarsan o kadar çok sessiz alet alırsın.',
      'Kasa dairesi: her tur gizlice kasayı aç ya da çantanla çık; alarm çalmadan çık.',
      'Kaçış: ortak kasa için gizlice sadık kal ya da kasayla kaç.',
      'Aletler kasa dairesinde, açılan kasalar kaçışta işe yarar.',
    ],
    win: 'Puan = çanta + ortak kasa payı. En yüksek puan kazanır.',
    tip: 'Alarm sınırına yaklaşınca çıkmak çoğu zaman bir kasa daha açmaktan iyidir.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 8,
  tags: ['Kampanya', 'Yenilikçi', 'Blöf', 'Uzun oyun'],
  difficulty: 'orta',
  minutes: 10,
  levels: ['3 haneli şifre, geç çalan alarm', '4 haneli şifre', '4 haneli şifre, hassas alarm'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: SoygunView,
};
