import type { GameDefinition } from '../core/types';
import { batak } from './batak';
import { dolmus } from './dolmus';
import { besle } from './besle';
import { bilgiLigi } from './bilgiligi';
import { bomba } from './bomba';
import { buzKaydirak } from './buzkaydirak';
import { denizSavasi } from './denizsavasi';
import { almayayim } from './almayayim';
import { dortle } from './dortle';
import { gizliTeklif } from './gizliteklif';
import { hafizaZinciri } from './hafizazinciri';
import { hedef } from './hedef';
import { hizHesap } from './hizhesap';
import { icSaat } from './icsaat';
import { ikiDogru } from './ikidogru';
import { gozKarari } from './gozkarari';
import { gozSavasi } from './gozsavasi';
import { ritim } from './ritim';
import { ortakGol } from './ortakgol';
import { secim } from './secim';
import { terazi } from './terazi';
import { bahce } from './bahce';
import { termometre } from './termometre';
import { emojiFilm } from './emojifilm';
import { mahkeme } from './mahkeme';
import { kulaktan } from './kulaktan';
import { labirent } from './labirent';
import { laf } from './laf';
import { korKaptan } from './korkaptan';
import { lokanta } from './lokanta';
import { kaptanSavasi } from './kaptansavasi';
import { miknatis } from './miknatis';
import { gecmis } from './gecmis';
import { karanlik } from './karanlik';
import { kalabalik } from './kalabalik';
import { pisti } from './pisti';
import { okey } from './okey';
import { ada } from './ada';
import { karala } from './karala';
import { kelime } from './kelime';
import { isimSehir } from './isimsehir';
import { kaos } from './kaos';
import { kazik } from './kazik';
import { kervan } from './kervan';
import { kopru } from './kopru';
import { kostebek } from './kostebek';
import { vampir } from './vampir';
import { kule } from './kule';
import { kutu } from './kutu';
import { mayin } from './mayin';
import { mangala } from './mangala';
import { ortalama } from './ortalama';
import { haritada } from './haritada';
import { pisYedili } from './pisyedili';
import { refleks } from './refleks';
import { robot } from './robot';
import { renkSeli } from './renkseli';
import { renkTarifi } from './renktarifi';
import { renkTuzagi } from './renktuzagi';
import { sefer } from './sefer';
import { sifre } from './sifre';
import { soygun } from './soygun';
import { superXox } from './superxox';
import { tersYuz } from './tersyuz';
import { uydurmaca } from './uydurmaca';
import { yalanciZar } from './yalancizar';
import { yilan } from './yilan';
import { benKimim } from './benkimim';
import { yirmiBir } from './yirmibir';
import { saray } from './saray';
import { halat } from './halat';
import { sifreMasasi } from './sifremasasi';
import { ayniKafa } from './aynikafa';
import { yasak } from './yasak';
import { esliBatak } from './eslibatak';
import { bayrakYarisi } from './bayrakyarisi';
import { bayrak } from './bayrak';
import { topSavasi } from './top';
import { topDeluxe } from './topdeluxe';
import { sayiAvi } from './sayiavi';
import { tokmak } from './tokmak';
import { esiniBul } from './esinibul';
import { kanat } from './kanat';
import { buzTokusu } from './buztokusu';
import { miniGolf } from './minigolf';
import { golfDeluxe } from './golfdeluxe';
import { aramizda } from './aramizda';
import { cakmak } from './cakmak';
import { meyve } from './meyve';
import { salincak } from './salincak';
import { blok } from './blok';
import { girdap } from './girdap';
import { ucluAv } from './ucluav';
import { direksiyon } from './direksiyon';
import { taclar } from './taclar';
import { depo } from './depo';
import { zindan } from './zindan';

/** Every playable game. Add a new game by appending its definition here. */
export const GAMES: GameDefinition[] = [
  dortle,
  kutu,
  dolmus,
  mangala,
  gizliTeklif,
  ortalama,
  superXox,
  denizSavasi,
  tersYuz,
  almayayim,
  besle,
  kopru,
  renkSeli,
  buzTokusu,
  miniGolf,
  golfDeluxe,
  aramizda,
  cakmak,
  benKimim,
  kalabalik,
  kaos,
  bomba,
  kazik,
  bayrak,
  yalanciZar,
  saray,
  robot,
  topSavasi,
  topDeluxe,
  pisYedili,
  batak,
  esliBatak,
  yirmiBir,
  karala,
  renkTarifi,
  kostebek,
  uydurmaca,
  vampir,
  isimSehir,
  kelime,
  bilgiLigi,
  haritada,
  halat,
  sifreMasasi,
  ayniKafa,
  bayrakYarisi,
  yasak,
  kervan,
  sefer,
  soygun,
  girdap,
  direksiyon,
  taclar,
  depo,
  zindan,
  meyve,
  salincak,
  blok,
  ucluAv,
  hizHesap,
  refleks,
  hedef,
  renkTuzagi,
  hafizaZinciri,
  yilan,
  sifre,
  mayin,
  kule,
  buzKaydirak,
  sayiAvi,
  tokmak,
  esiniBul,
  kanat,
  icSaat,
  gozKarari,
  gozSavasi,
  ritim,
  ortakGol,
  secim,
  terazi,
  bahce,
  termometre,
  ikiDogru,
  emojiFilm,
  mahkeme,
  laf,
  kulaktan,
  labirent,
  lokanta,
  korKaptan,
  kaptanSavasi,
  miknatis,
  gecmis,
  karanlik,
  pisti,
  okey,
  ada,
];

export function findGame(id: string | undefined): GameDefinition | undefined {
  return GAMES.find((g) => g.id === id);
}
