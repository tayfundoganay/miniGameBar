import type { VersusGame } from '../../core/types';
import { MIN_PLAYERS, act, drop, init, privateView, publicView, restore, result, tick, type KaptanAction, type KaptanState } from './logic';
import { KorKaptanView } from './View';

export const korKaptan: VersusGame<KaptanState, KaptanAction> = {
  kind: 'versus',
  id: 'korkaptan',
  name: 'Kör Kaptan',
  icon: '🧭',
  tagline: 'Takım oyunu: kaptan haritayı görür ama dümen tutamaz, tayfa kürek çeker ama denizi göremez.',
  rules:
    'Takım halinde oynanır. Her seferde biri kaptan olur ve haritayı (kayalar, hazineler, Efsane\'de girdaplar) sadece o görür; gemiyi süremez. Diğerleri tayfadır: denizi göremez, sadece gemiyi ve çarptıkları kayaları görürler. Dört yön tayfaya paylaştırılır (tek tayfa varsa hepsi onda); her basış gemiyi bir kare götürür. Kaptan hazır komut düğmeleriyle (Kuzey, Dur!, Dikkat!…) ya da sohbetten yönlendirir. Kayaya çarpmak bir can götürür, üç çarpmada gemi batar. Her hazine takıma 3 puan; hepsini toplarsanız kalan can ve her 10 saniye bonus. Kaptanlık sırayla döner, takımın puanı herkese yazılır.',
  howTo: {
    goal: 'Takımca kayalara çarpmadan bütün hazineleri toplamak.',
    steps: [
      'Kaptan haritayı görür ve komut düğmeleriyle yön verir.',
      'Tayfa kendi yönünün küreğini çeker (düğme ya da ok tuşu).',
      'Kayaya üç kez çarparsanız gemi batar.',
    ],
    win: 'Her hazine takıma 3 puan. Takımın puanı herkese yazılır.',
    tip: 'Kaptan: "2 Doğu, sonra Dur!" gibi kısa ve net komutlar verin.',
  },
  minPlayers: MIN_PLAYERS,
  maxPlayers: 6,
  tags: ['Yeni', 'Takım', 'Gizli bilgi', 'Eş zamanlı'],
  difficulty: 'orta',
  levels: ['8×8, 3 hazine', '9×9, 4 hazine', '10×10, 5 hazine, girdaplar'],
  minutes: 8,
  init,
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore },
  View: KorKaptanView,
};
