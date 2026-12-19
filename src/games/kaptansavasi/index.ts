import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, privateView, publicView, restore, result, tick, type SavasAction, type SavasState } from './logic';
import { KaptanSavasiView } from './View';

export const kaptanSavasi: VersusGame<SavasState, SavasAction> = {
  kind: 'versus',
  id: 'kaptansavasi',
  name: 'Kaptanlar Savaşı',
  icon: '🏴‍☠️',
  tagline: 'Kör Kaptan takım savaşı: iki gemi aynı denizde, hazineyi ilk kapan alır. Aşama aşama zorlaşır!',
  rules:
    'İki takım aynı denizde, karşı köşelerdeki limanlardan aynı anda yola çıkar (harita simetrik, iki taraf eşit). Her takımda biri kaptandır: haritayı (kayalar, hazineler, girdaplar) sadece kaptanlar görür ama dümen tutamaz. Takımın diğerleri tayfadır: denizi göremez, dört yön tayfaya paylaştırılır, her basış gemiyi bir kare götürür. Hazineyi ilk ulaşan takım alır. Oyun aşamalardan oluşur: 🏝️ Koy → 🌊 Açık Deniz → ⛈️ Fırtına (Efsane\'de 🐙 Kraken Körfezi de var). Her aşamada deniz büyür, kayalar ve girdaplar artar, hazine değeri aşama numarası kadar olur (ortadaki 💎 üç katı). Açık Deniz\'den itibaren kaptanların topu var: 2 kare yakındaki rakip gemiye ateş edip can götürebilir (8 sn dolum). Kayaya çarpmak ya da top yemek bir can götürür, üç canı biten gemi o aşamada batar ve rakip bonus alır. Aşamada daha çok puan toplayan takım aşama bonusu alır. Kaptanlık her aşamada takım içinde sırayla döner. Son aşamadan sonra toplam puanı yüksek olan takım kazanır.',
  howTo: {
    goal: 'Aşamalar boyunca rakip takımdan önce hazineleri kapıp daha çok puan toplamak.',
    steps: [
      'Kaptansan haritayı görürsün: komut düğmeleriyle (ya da sesli) tayfanı yönlendir.',
      'Tayfaysan kendi yönünün küreğini çek (düğme ya da ok tuşu).',
      'Açık Deniz\'den itibaren kaptan, rakip 2 kare yakındayken 💣 ile ateş eder (F tuşu).',
    ],
    win: 'Son aşamadan sonra toplam puanı yüksek olan takım kazanır. Son aşamalar daha çok puan verir: geride kalan geri dönebilir.',
    tip: 'Rakip ortadaki 💎\'ye gidiyorsa yarışmak yerine yakındaki hazineleri toplamak daha kârlı olabilir.',
  },
  minPlayers: 4,
  maxPlayers: 10,
  teams: { min: 2, max: 5 },
  tags: ['Yeni', 'Takım', 'Gizli bilgi', 'Eş zamanlı', 'Aşamalı'],
  difficulty: 'orta',
  levels: ['3 aşama, az kaya, bol süre', '3 aşama: Koy, Açık Deniz, Fırtına', '4 aşama, kayalık deniz, Kraken Körfezi finali'],
  minutes: 7,
  init,
  initTeams: (teams, rng, level, now) => initTeams(teams, rng, level, now),
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: KaptanSavasiView,
};
