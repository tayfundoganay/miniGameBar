import type { VersusGame } from '../../core/types';
import { act, drop, init, privateView, publicView, restore, result, tick, type IsimAction, type IsimState } from './logic';
import { IsimSehirView } from './View';

export const isimSehir: VersusGame<IsimState, IsimAction> = {
  kind: 'versus',
  id: 'isimsehir',
  name: 'İsim Şehir',
  icon: '✏️',
  tagline: 'Harf çıkar, her kategoriye o harfle bir kelime yaz. Herkesten önce bitirip "Dur!" de.',
  rules:
    'Her tur bir harf çekilir. İsim, Şehir, Hayvan, Eşya (Usta: + Bitki, Efsane: + Ülke ve Meslek) için o harfle başlayan birer kelime yazarsın. Hepsini dolduran "Dur!" diyebilir: diğerlerine 5 saniye kalır. Sonra herkesin cevapları açılır; yanlış bulduğun cevaba dokunup itiraz edersin, diğer oyuncuların yarısından fazlası itiraz ederse o cevap puan almaz. İtirazda süre yoktur: herkes "Kontrol tamam" deyince geçilir, oyuncuların yarısından fazlası hazır olunca 15 saniyelik geri sayım başlar. Harfle başlamayan ya da boş cevap zaten sayılmaz. Puan: o kategoride geçerli tek cevap 20, kimsenin yazmadığı cevap 10, başkasının da yazdığı cevap 5. Aynı kelimenin farklı yazılışları (Irak / Iraq, Ahmet / Ahmed) aynı cevap sayılır. Turlar sonunda en çok puanı toplayan kazanır.',
  howTo: {
    goal: 'Çekilen harfle her kategoriye en özgün kelimeyi yazıp en çok puanı toplamak.',
    steps: [
      'Harf çıkınca her kutuya o harfle başlayan bir kelime yaz.',
      'Hepsini doldurduysan "Dur!" de: diğerlerine 5 saniye kalır.',
      'Cevaplar açılınca yanlış bulduğuna dokunup itiraz et.',
    ],
    win: 'Tek geçerli cevap 20, özgün cevap 10, aynı cevap 5 puan. En çok puan kazanır.',
    tip: 'Herkesin aklına gelen kelime 5 puan getirir; az bilinen bir şehir 10.',
  },
  minPlayers: 3,
  maxPlayers: 10,
  tags: ['Parti', 'Kelime', 'Klasik', 'Eş zamanlı'],
  difficulty: 'kolay',
  minutes: 8,
  levels: ['4 kategori, kolay harfler, 3 tur', '5 kategori, tüm harfler, 4 tur', '7 kategori, tüm harfler, 4 tur'],
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: IsimSehirView,
};
