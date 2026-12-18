import type { GameDefinition } from '../core/types';
import { batak } from './batak';
import { besle } from './besle';
import { bilgiLigi } from './bilgiligi';
import { bomba } from './bomba';
import { buzKaydirak } from './buzkaydirak';
import { denizSavasi } from './denizsavasi';
import { dortle } from './dortle';
import { gizliTeklif } from './gizliteklif';
import { hafizaZinciri } from './hafizazinciri';
import { hedef } from './hedef';
import { hizHesap } from './hizhesap';
import { karala } from './karala';
import { isimSehir } from './isimsehir';
import { kaos } from './kaos';
import { kervan } from './kervan';
import { kopru } from './kopru';
import { kostebek } from './kostebek';
import { kule } from './kule';
import { kutu } from './kutu';
import { mayin } from './mayin';
import { mangala } from './mangala';
import { ortalama } from './ortalama';
import { pisYedili } from './pisyedili';
import { refleks } from './refleks';
import { robot } from './robot';
import { renkSeli } from './renkseli';
import { renkTuzagi } from './renktuzagi';
import { sefer } from './sefer';
import { sifre } from './sifre';
import { soygun } from './soygun';
import { superXox } from './superxox';
import { tersYuz } from './tersyuz';
import { uydurmaca } from './uydurmaca';
import { yalanciZar } from './yalancizar';
import { yilan } from './yilan';
import { yirmiBir } from './yirmibir';
import { halat } from './halat';
import { ayniKafa } from './aynikafa';
import { yasak } from './yasak';
import { esliBatak } from './eslibatak';
import { bayrakYarisi } from './bayrakyarisi';
import { bayrak } from './bayrak';
import { topSavasi } from './top';

/** Every playable game. Add a new game by appending its definition here. */
export const GAMES: GameDefinition[] = [
  dortle,
  kutu,
  mangala,
  gizliTeklif,
  ortalama,
  superXox,
  denizSavasi,
  tersYuz,
  besle,
  kopru,
  renkSeli,
  kaos,
  bomba,
  bayrak,
  yalanciZar,
  robot,
  topSavasi,
  pisYedili,
  batak,
  esliBatak,
  yirmiBir,
  karala,
  kostebek,
  uydurmaca,
  isimSehir,
  bilgiLigi,
  halat,
  ayniKafa,
  bayrakYarisi,
  yasak,
  kervan,
  sefer,
  soygun,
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
];

export function findGame(id: string | undefined): GameDefinition | undefined {
  return GAMES.find((g) => g.id === id);
}
