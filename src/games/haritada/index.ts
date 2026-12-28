import type { VersusGame } from '../../core/types';
import { CLOSEST_BONUS, HIT_KM, MAX_PLAYERS, MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type HaritaAction, type HaritaState } from './logic';
import { HaritaView } from './View';

export const haritada: VersusGame<HaritaState, HaritaAction> = {
  kind: 'versus',
  id: 'haritada',
  name: 'Haritada Bul',
  icon: '📍',
  tagline: 'Sivas nerede? Boş Türkiye haritasına iğneni batır, en yakın olan güler.',
  rules: `Her turda bir yer adı yazar, haritada ise sadece Türkiye'nin sınırları vardır. Herkes aynı anda haritaya dokunup iğnesini koyar; tur bitene kadar yerini değiştirebilirsin. Süre dolunca ya da herkes "Eminim" deyince doğru yer ve bütün iğneler açılır. ${HIT_KM} km'den yakın iğne 100 puandır, uzaklaştıkça puan düşer: 120 km sapma yaklaşık 50, 300 km sapma yaklaşık 15 puan. Turun en yakın iğnesi ${CLOSEST_BONUS} puan daha alır. Çaylak'ta büyük şehirler, Usta'da 81 il, Efsane'de tarihi yerler, tatil beldeleri, dağlar ve göller sorulur.`,
  howTo: {
    goal: 'Adı yazan yeri boş Türkiye haritasında olabildiğince yakın işaretlemek.',
    steps: ['Haritaya dokunup iğneni koy; istersen yerini değiştir.', 'Hazırsan "Eminim" de.', 'Doğru yer ve herkesin iğnesi birlikte açılır.'],
    win: `Ne kadar yakınsan o kadar puan, en yakına ${CLOSEST_BONUS} bonus. Toplamda en çok puan alan kazanır.`,
    tip: 'Önce deniz kıyısını ve bildiğin komşu şehirleri düşün, sonra iğneyi kaydır.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Bilgi', 'Eş zamanlı', 'Parti'],
  difficulty: 'kolay',
  levels: ['8 büyük şehir', '10 tur, 81 il', '10 tur, gezilecek yerler, dağlar, göller'],
  minutes: 5,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: HaritaView,
};
