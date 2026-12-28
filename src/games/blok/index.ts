import type { RaceGame } from '../../core/types';
import { BlokView } from './View';

export const blok: RaceGame = {
  kind: 'race',
  id: 'blok',
  name: 'Blok Patlat',
  icon: '🟦',
  tagline: 'Blokları sürükle, satır ve sütunları doldur, arka arkaya patlat!',
  rules:
    '8×8 tahtaya elindeki üç bloğu istediğin sırayla sürükleyip bırakırsın; üçü de bitince yenileri gelir. Dolan satır ve sütunlar patlar. Her kare 1 puan; tek çizgi 10, aynı anda iki çizgi 30, üç çizgi 60 puan. Arka arkaya her blokta çizgi patlatırsan kombo ×5\'e kadar artar. Hiçbir blok sığmazsa tahta 2,5 saniye bekletip temizlenir ve kombon sıfırlanır. Herkese aynı bloklar aynı sırayla gelir. Efsane\'de tahta moloz kareleriyle başlar ve temizlenmez: hiçbir blok sığmazsa turun biter, puanın kalır.',
  howTo: {
    goal: 'Blokları yerleştirip satır ve sütunları patlatarak en çok puanı toplamak.',
    steps: [
      'Alttaki üç bloktan birini tahtaya sürükle ve bırak.',
      'Bir satır ya da sütun dolunca patlar; ikisi birden daha çok puan.',
      'Her blokta çizgi patlatmaya devam et: kombo ×5’e kadar çıkar.',
    ],
    win: 'Süre bitince en çok puanı olan kazanır.',
    tip: 'Büyük kareye her zaman 3×3 boş yer bırak.',
  },
  minPlayers: 1,
  maxPlayers: 16,
  tags: ['Yeni', 'Rekor yarışı', 'Eş zamanlı', 'Bulmaca'],
  difficulty: 'kolay',
  levels: ['Küçük bloklar', 'Karışık bloklar', 'Büyük bloklar ve moloz'],
  durationSec: 100,
  scoreUnit: 'puan',
  maxScore: () => 5000,
  View: BlokView,
};
