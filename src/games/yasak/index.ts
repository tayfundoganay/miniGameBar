import type { VersusGame } from '../../core/types';
import { act, drop, init, initTeams, privateView, publicView, restore, result, tick, type YasakAction, type YasakState } from './logic';
import { YasakView } from './View';

export const yasak: VersusGame<YasakState, YasakAction> = {
  kind: 'versus',
  id: 'yasak',
  name: 'Yasak Kelime',
  icon: '🗣️',
  tagline: 'Gizli kelimeyi takımına anlat ama 5 yasak kelimeyi söyleme!',
  rules:
    'Takımlar sırayla anlatır. Sırası gelen oyuncu gizli kelimeyi ve 5 yasak kelimeyi görür; takım arkadaşları görmez, rakip takım görür. Anlatıcı kelimeyi ve yasak kelimeleri (ekleriyle birlikte, ör. "denizde") kullanmadan ipucu yazar; yazılan ipuçları kendiliğinden kontrol edilir. Takım arkadaşları tahminlerini yazar, doğru tahmin takıma +1 puan getirir ve yeni kart gelir. Sesli oynuyorsanız anlatıcı doğru tahmini "Bildi!" ile onaylar, rakip takım yasak kelime duyarsa "Dıt!" basar (turda 3 hak). Yasak kelime rakip takıma +1 puan verir. Anlatıcının turda 3 pas hakkı var. Herkes sırayla anlatır; son turdan sonra en çok puanı olan takım kazanır. Seviye tur süresini belirler: 75, 60 ya da 45 saniye.',
  howTo: {
    goal: 'Takımınla süre bitmeden en çok kelimeyi bilmek.',
    steps: [
      'Anlatıcıysan kelimeyi yasak kelimeleri kullanmadan anlat (yaz ya da sesli söyle).',
      'Takım arkadaşıysan tahminini yaz; doğru tahmin +1 puan.',
      'Rakip takımdaysan kartı görürsün: yasak kelime söylenirse "Dıt!" bas.',
    ],
    win: 'Herkes bir kez anlattıktan sonra en çok puanı olan takım kazanır.',
    tip: 'Zor bir kelimede vakit kaybetme: pas geç, yeni kart gelsin.',
  },
  minPlayers: 4,
  maxPlayers: 8,
  teams: { min: 2, max: 4 },
  ownChat: true,
  tags: ['Takım', 'Parti', 'Kelime', 'Anlatma'],
  difficulty: 'orta',
  levels: ['75 sn tur', '60 sn tur', '45 sn tur'],
  minutes: 8,
  init,
  initTeams: (teams, rng, level, now) => initTeams(teams, rng, level, now),
  act,
  result,
  tick,
  drop,
  hidden: { publicView, privateView, restore: (s) => restore(s) },
  View: YasakView,
};
