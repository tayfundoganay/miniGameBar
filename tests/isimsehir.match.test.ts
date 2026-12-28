import { describe, expect, it } from 'vitest';
import { PTS, act, init, roundPoints, sameAs, tick, type IsimState } from '../src/games/isimsehir/logic';
import { sameAnswer } from '../src/games/isimsehir/match';

/** Every pair of `words` (separated by commas) that would count as the same answer. */
function clashes(cat: string, words: string): string[] {
  const w = words.split(',').map((x) => x.trim());
  return w.flatMap((a, i) => w.slice(i + 1).filter((b) => sameAnswer(a, b, cat)).map((b) => `${a}=${b}`));
}

describe('isim şehir: same answer, different spelling', () => {
  it.each([
    ['Ülke', 'Irak', 'Iraq'],
    ['Ülke', 'ırak', 'IRAK '],
    ['Ülke', 'Monako', 'Monaco'],
    ['Ülke', 'Fransa', 'France'],
    ['Ülke', 'ABD', 'Amerika'],
    ['Ülke', 'A.B.D.', 'Amerika Birleşik Devletleri'],
    ['Ülke', 'Çekya', 'Çek Cumhuriyeti'],
    ['Ülke', 'Bosna-Hersek', 'Bosna'],
    ['Ülke', 'Azerbeycan', 'Azerbaycan'],
    ['Şehir', 'Londra', 'London'],
    ['Şehir', 'Bağdat', 'Baghdad'],
    ['Şehir', 'New York', 'Newyork'],
    ['Şehir', 'Diyarbakır', 'Diyarbakir'],
    ['Şehir', 'Eskişehir', 'Eskişeir'],
    ['Şehir', 'Ankara', 'Ankara şehri'],
    ['İsim', 'Ahmet', 'Ahmed'],
    ['İsim', 'Leyla', 'Leila'],
    ['İsim', 'Ayşe', 'Ayshe'],
    ['İsim', 'Mithat', 'Mitat'],
    ['Eşya', 'Kalem', 'Kalemler'],
    ['Eşya', 'Televizyon', 'TV'],
    ['Hayvan', 'Kaplumbağa', 'Kaplumbaga'],
    ['Bitki', 'Çam', 'Çam ağacı'],
    ['Meslek', 'Dişçi', 'Diş hekimi'],
    ['Meslek', 'Öğretmen', 'Öğretmenlik'],
  ])('%s: %s = %s', (cat, a, b) => {
    expect(sameAnswer(a, b, cat)).toBe(true);
    expect(sameAnswer(b, a, cat)).toBe(true);
  });

  it('keeps similar but different words apart', () => {
    expect(clashes('Ülke', 'Irak, İran, Nijer, Nijerya, Slovakya, Slovenya, Avusturya, Avustralya, Dominika, Dominik Cumhuriyeti, Gine, Gana, Mali, Malta, Malavi')).toEqual([]);
    expect(
      clashes(
        'İsim',
        'Selma, Selda, Serkan, Sercan, Serhan, Sertan, Canan, Caner, Ayla, Ayda, Aylin, Ali, Alp, Alper, Emre, Emine, Emir, Esra, Eda, Ela, Elif, Hasan, Hakan, Haluk, Mert, Murat, Mete, Metin, Tuba, Tuğba, Yasin, Yasemin, Gökhan, Gürkan, Nur, Nuran, Nuray, Berk, Berke, Berkay, Berkan',
      ),
    ).toEqual([]);
    expect(clashes('Hayvan', 'Karga, Karınca, Kartal, Keçi, Kedi, Köpek, Köpek balığı, Deve, Deve kuşu, Tavuk, Tavşan, Tavus kuşu, Balina, Balık')).toEqual([]);
    expect(clashes('Eşya', 'Tabak, Tarak, Tava, Kaşık, Kazık, Kazak, Sandal, Sandalye, Sandalet, Masa, Makas, Halı, Havlu, Kilim, Kilit')).toEqual([]);
    expect(clashes('Bitki', 'Papatya, Patates, Patlıcan, Gül, Ayçiçeği, Lale, Lahana, Marul, Maydanoz, Çam, Çay, Çınar')).toEqual([]);
    expect(clashes('Meslek', 'Kilimci, Kilitçi, Boyacı, Bozacı, Balıkçı, Kasap, Kaptan, Kuyumcu, Koyuncu, Doktor, Dansçı, Aşçı, Avcı, Avukat, Saatçi, Satıcı')).toEqual([]);
  });

  it('keeps all 81 provinces apart', () => {
    const cities =
      'Adana,Adıyaman,Afyonkarahisar,Ağrı,Aksaray,Amasya,Ankara,Antalya,Ardahan,Artvin,Aydın,Balıkesir,Bartın,Batman,Bayburt,Bilecik,Bingöl,Bitlis,Bolu,Burdur,Bursa,Çanakkale,Çankırı,Çorum,Denizli,Diyarbakır,Düzce,Edirne,Elazığ,Erzincan,Erzurum,Eskişehir,Gaziantep,Giresun,Gümüşhane,Hakkari,Hatay,Iğdır,Isparta,İstanbul,İzmir,Kahramanmaraş,Karabük,Karaman,Kars,Kastamonu,Kayseri,Kırıkkale,Kırklareli,Kırşehir,Kilis,Kocaeli,Konya,Kütahya,Malatya,Manisa,Mardin,Mersin,Muğla,Muş,Nevşehir,Niğde,Ordu,Osmaniye,Rize,Sakarya,Samsun,Siirt,Sinop,Sivas,Şanlıurfa,Şırnak,Tekirdağ,Tokat,Trabzon,Tunceli,Uşak,Van,Yalova,Yozgat,Zonguldak';
    expect(cities.split(',')).toHaveLength(81);
    expect(clashes('Şehir', cities)).toEqual([]);
  });

  it('keeps all countries apart', () => {
    const names = new Intl.DisplayNames('tr', { type: 'region' });
    const all = new Set<string>();
    for (let a = 65; a <= 90; a++)
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        const name = names.of(code)!;
        if (name !== code) all.add(name);
      }
    expect(all.size).toBeGreaterThan(200);
    expect(clashes('Ülke', [...all].join(','))).toEqual([]);
  });

  it('scores variants as shared, and a vetoed twin no longer counts', () => {
    let s: IsimState = { ...init(['a', 'b', 'c', 'd'], null, 0, 1000, 3), letter: 'I', cats: ['Ülke'] };
    for (const [p, w] of [['a', 'Irak'], ['b', 'Iraq'], ['c', 'İran'], ['d', '']]) s = act(s, p, { t: 'answers', list: [w] }, 1000) ?? s;
    s = tick(s, s.phaseEnd);
    expect(roundPoints(s)).toEqual({ a: [PTS.shared], b: [PTS.shared], c: [PTS.unique], d: [0] });
    expect(sameAs(s, 'a', 0)).toEqual(['b']);
    for (const p of ['c', 'd']) s = act(s, p, { t: 'veto', p: 'b', c: 0 }, 1000)!;
    expect(roundPoints(s).a).toEqual([PTS.unique]);
  });
});
