import type { VersusGame } from '../../core/types';
import { dolmusBot } from './bot';
import { MAX_PLAYERS, MIN_PLAYERS, PURSE, act, drop, init, privateView, publicView, restore, result, tick, type DolmusAction, type DolmusState } from './logic';
import { DolmusView } from './View';

export const dolmus: VersusGame<DolmusState, DolmusAction> = {
  kind: 'versus',
  id: 'dolmus',
  name: 'Dolmuş',
  icon: '🚐',
  tagline: 'Yolcunu gizlice seç, dolmuşlara sırayla binsinler. Altıncı yolcuyu getiren herkesin parasını öder!',
  rules: `Dört dolmuş var, her birinde beş koltuk. Herkes ${PURSE} ₺ ile başlar ve elinde 10 numaralı yolcu olur. Her turda herkes gizlice bir yolcu seçer, hepsi aynı anda açılır ve en küçük numaradan başlayarak biner. Yolcu, son yolcusunun numarası kendisinden küçük olan dolmuşlardan numarası en yakın olana biner. O dolmuşta beş koltuk da doluysa yolcuyu getiren, içeridekilerin ücretini öder; dolmuş boşalır ve onun yolcusu ilk koltuğa oturur. Yolcunun numarası bütün dolmuşların sonundan küçükse sahibi bir dolmuş seçip ücretini öder ve o dolmuşu baştan başlatır. Ücretler yolcunun üstünde yazar: çoğu 1 ₺, 5 ile bitenler 2, 10'un katları 3, 11'in katları 5, 55 numara 7 ₺. Süre dolarsa en yakın yere oturan yolcu kendiliğinden oynanır. Efsane'de sadece dağıtılan numaralar destededir, dikkat eden her yolcuyu hesaplar.`,
  howTo: {
    goal: 'Cebindeki parayı korumak: dolu dolmuşa altıncı yolcuyu getirme.',
    steps: [
      'Elindeki yolculardan birini gizlice seç; herkesinki aynı anda açılır.',
      'Yolcular küçükten büyüğe, numarası en yakın küçük olanın arkasına oturur.',
      'Altıncı yolcuyu getiren içeridekilerin parasını öder, dolmuş boşalır.',
      'Yolcun hepsinden küçükse bir dolmuş seçip ücretini ödersin.',
    ],
    win: 'Eller bitince cebinde en çok para kalan kazanır.',
    tip: 'Son yolcuya çok yakın numaralar güvenlidir. Küçük numaranı ucuz bir dolmuş varken oyna.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  tags: ['Yeni', 'Kart', 'Eş zamanlı', 'Parti'],
  difficulty: 'kolay',
  levels: ['1 el, 104 yolcu', '2 el, 104 yolcu', '3 el, sadece dağıtılan numaralar destede'],
  minutes: 7,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  bot: dolmusBot,
  View: DolmusView,
};
