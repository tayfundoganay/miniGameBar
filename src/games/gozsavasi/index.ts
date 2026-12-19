import type { VersusGame } from '../../core/types';
import { BONUS, act, drop, init, initTeams, publicView, restore, result, tick, type GozSavasAction, type GozSavasState } from './logic';
import { GozSavasiView } from './View';

export const gozSavasi: VersusGame<GozSavasState, GozSavasAction> = {
  kind: 'versus',
  id: 'gozsavasi',
  name: 'Göz Kararı Takım Savaşı',
  icon: '🎯',
  tagline: 'Göz Kararı iki takımla: herkes gizlice dokunur, takımın ortalaması puan alır!',
  rules: `Göz Kararı'nın 2 takımlı hâli. İki takım aynı görevleri aynı anda görür (çizgiyi böl, açıyı tamamla, kare kur, aynada yansıt, hafıza noktası, elle düz çizgi ve daire…). Herkes gizlice tek bir cevap verir; rakip de takım arkadaşın da göremez. Herkes cevaplayınca ya da süre bitince cevaplar birlikte açılır. Dokunma görevlerinde takımın dokunduğu yerlerin ortası takım işareti olur ve puanı o işaret alır: hatalar birbirini götürebilir ama tek bir uçuk dokunuş da takımı aşağı çeker. Çizim görevlerinde takım puanı üyelerin puan ortalamasıdır. Cevap vermeyen üye ıska sayılır. Her görevde en isabetli oyuncu takımına +${BONUS} 🎯 keskin göz bonusu kazandırır; oyun sonunda en çok keskin göz alan 🏅 MVP olur. Ortalama kullanıldığı için 2'ye 3 gibi eşit olmayan takımlar da adil oynar. Son görevden sonra toplam puanı yüksek olan takım kazanır.`,
  howTo: {
    goal: 'Takımınla göz kararı görevlerinde rakip takımdan daha isabetli olmak.',
    steps: [
      'Görevi oku ve doğru yere bir kez dokun (çizim görevinde tek hamlede çiz).',
      'Cevaplar gizli: herkes cevaplayınca birlikte açılır.',
      'Takımının dokunduğu yerlerin ortası takım işareti olur ve puanı o alır.',
    ],
    win: 'Son görevden sonra toplam puanı yüksek olan takım kazanır. En isabetli oyuncu takımına bonus getirir.',
    tip: 'Takım arkadaşının hatasını tahmin edip ters yöne oynamak yerine kendi en iyi tahminini yap.',
  },
  minPlayers: 4,
  maxPlayers: 10,
  teams: { min: 2, max: 5 },
  tags: ['Yeni', 'Takım', 'Eş zamanlı', 'Hassasiyet', 'Gizli cevap'],
  difficulty: 'orta',
  levels: ['8 görev, 20 sn, hoşgörülü puanlama', '10 görev, 15 sn, normal puanlama', '12 görev, 12 sn, acımasız puanlama'],
  minutes: 4,
  init,
  initTeams,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, restore },
  View: GozSavasiView,
};
