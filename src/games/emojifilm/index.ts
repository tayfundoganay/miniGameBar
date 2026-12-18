import type { VersusGame } from '../../core/types';
import { MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type EmojiAction, type EmojiState } from './logic';
import { EmojiFilmView } from './View';

export const emojiFilm: VersusGame<EmojiState, EmojiAction> = {
  kind: 'versus',
  id: 'emojifilm',
  name: 'Emoji Film',
  icon: '🎬',
  tagline: 'Filmi, diziyi ya da atasözünü sadece emojiyle anlat. En hızlı bilen kazanır.',
  rules:
    'Herkes sırayla anlatıcı olur. Anlatıcı üç seçenekten birini seçer (film; Usta\'da dizi ve şarkı; Efsane\'de atasözü ve deyim de çıkar) ve onu sadece emojiyle anlatır, harf ve rakam yazamaz. Diğerleri kategoriyi ve kelime sayısını görür, tahminlerini yazar. İlk bilen 4, ikinci 3, sonrakiler 2 puan alır; anlatıcı her bilen için 2 puan alır. Küçük yazım hataları sayılmaz, "çok yaklaştı" uyarısı çıkar. Herkes anlattıktan sonra en çok puanı olan kazanır.',
  howTo: {
    goal: 'Emojilerle anlatılanı herkesten önce bilmek, sıran gelince iyi anlatmak.',
    steps: [
      'Anlatıcıysan bir seçenek seç ve emojileri sırayla ekle.',
      'Değilsen emojilere bak ve tahminini yaz.',
      'Kategori ve kelime sayısı ipucu olarak görünür.',
    ],
    win: 'Herkes bir kez anlattıktan sonra en çok puanı olan kazanır.',
    tip: 'Kelime kelime anlat: "Buz Devri" için 🧊 + 🦣 yeter.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 10,
  tags: ['Yeni', 'Parti', 'Tahmin', 'Sohbet'],
  difficulty: 'kolay',
  levels: ['Sadece filmler', 'Film, dizi, şarkı', 'Atasözü ve deyimler de var'],
  minutes: 8,
  ownChat: true,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: EmojiFilmView,
};
