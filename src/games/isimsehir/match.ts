import { editDistance } from '../../core/text';

/**
 * Decides which answers of a category are the same word written differently:
 * "Irak" / "Iraq", "Ahmet" / "Ahmed", "Londra" / "London", "Kalem" / "Kalemler".
 *
 * An answer is reduced to a key in steps: plain letters, small endings of the
 * category, spelling by sound, then the ALIASES table. Two answers are the same
 * if their keys are equal or, in long words, one typo apart. Personal names
 * never get typo tolerance ("Selma" and "Selda" are two names).
 *
 * To teach the game a new pair, add it to ALIASES.
 */

/**
 * Same thing, different word. Only spellings that share the first letter
 * matter, because an answer must start with the letter of the round. Pairs
 * that already sound the same (Irak/Iraq, Monako/Monaco) need no entry.
 */
const ALIASES: Record<string, string[]> = {
  Şehir: [
    'Afyon/Afyonkarahisar', 'Atina/Athens/Athina', 'Anvers/Antwerp/Antwerpen', 'Barselona/Barcelona', 'Belgrad/Belgrade/Beograd',
    'Beyrut/Beirut', 'Brüksel/Brussels/Bruxelles', 'Budapeşte/Budapest', 'Bükreş/Bucharest', 'Edinburg/Edinburgh', 'Floransa/Florence/Firenze',
    'Kiev/Kyiv', 'Lizbon/Lisbon/Lisboa', 'Londra/London', 'Los Angeles/LA', 'Marsilya/Marseille', 'Medine/Medina', 'Mekke/Mecca',
    'Milano/Milan', 'Moskova/Moscow/Moskva', 'Münih/Munich/München', 'Napoli/Naples', 'New York/NY/NYC/New York City', 'Pekin/Peking',
    'Prag/Prague/Praha', 'Roma/Rome', 'Saraybosna/Sarajevo', 'Seul/Seoul', 'Singapur/Singapore', 'Sofya/Sofia', 'Strazburg/Strasbourg',
    'Şanghay/Shanghai', 'Tahran/Tehran', 'Tiflis/Tbilisi', 'Venedik/Venice/Venezia', 'Viyana/Vienna', 'Zürih/Zurich',
  ],
  Ülke: [
    'Afganistan/Afghanistan', 'Amerika/ABD/Amerika Birleşik Devletleri', 'Arjantin/Argentina', 'Arnavutluk/Albania', 'Avustralya/Australia',
    'Avusturya/Austria', 'Azerbaycan/Azerbaijan', 'Bahamalar/Bahamas', 'Bahreyn/Bahrain', 'Belarus/Beyaz Rusya', 'Belçika/Belgium',
    'Birleşik Arap Emirlikleri/BAE', 'Bolivya/Bolivia', 'Bosna Hersek/Bosna/Bosnia/Bosnia Herzegovina', 'Botsvana/Botswana',
    'Brezilya/Brazil/Brasil', 'Bulgaristan/Bulgaria', 'Butan/Bhutan', 'Çekya/Çek/Czechia', 'Çin/China/Çin Halk', 'Danimarka/Denmark',
    'Dominik/Dominican Republic', 'Ekvator Ginesi/Equatorial Guinea', 'Eritre/Eritrea', 'Estonya/Estonia', 'Etiyopya/Ethiopia', 'Finlandiya/Finland', 'Fransa/France', 'Gambiya/Gambia', 'Gana/Ghana', 'Gine/Guinea',
    'Gürcistan/Georgia', 'Hollanda/Holland', 'İrlanda/Ireland', 'İsrail/Israel', 'İtalya/Italy/Italia', 'İzlanda/Iceland/İslanda', 'Japonya/Japan',
    'Kazakistan/Kazakhstan', 'Kırgızistan/Kyrgyzstan', 'Kosova/Kosovo', 'Kuveyt/Kuwait', 'Letonya/Latvia', 'Liberya/Liberia',
    'Litvanya/Lithuania', 'Lübnan/Lebanon', 'Lüksemburg/Luxembourg', 'Makedonya/Macedonia', 'Maldivler/Maldives', 'Malezya/Malaysia',
    'Meksika/Mexico', 'Mikronezya/Micronesia', 'Moğolistan/Mongolia', 'Moldova/Moldavya', 'Moritanya/Mauritania', 'Mozambik/Mozambique',
    'Namibya/Namibia', 'Nijer/Niger', 'Nijerya/Nigeria', 'Norveç/Norway', 'Papua Yeni Gine/Papua New Guinea', 'Polonya/Poland', 'Portekiz/Portugal', 'Porto Riko/Puerto Rico', 'Romanya/Romania',
    'Ruanda/Rwanda', 'Rusya/Russia', 'Sırbistan/Serbia', 'Seyşeller/Seychelles', 'Singapur/Singapore', 'Slovakya/Slovakia',
    'Slovenya/Slovenia', 'Somali/Somalia', 'Surinam/Suriname', 'Suriye/Syria', 'Suudi Arabistan/Saudi Arabia', 'Tacikistan/Tajikistan',
    'Tanzanya/Tanzania', 'Tayland/Thailand', 'Tayvan/Taiwan', 'Tunus/Tunisia', 'Türkiye/Turkey/TC', 'Ukrayna/Ukraine',
    'Vatikan/Vatican City', 'Zambiya/Zambia', 'Zimbabve/Zimbabwe',
  ],
  Eşya: ['Televizyon/TV', 'Kanepe/Kanape', 'Şarj aleti/Şarz aleti/Şarj/Şarz'],
  Hayvan: ['Tavus/Tavus kuşu', 'Papağan/Papağan kuşu'],
  Meslek: ['Dişçi/Diş hekimi/Diş doktoru', 'Doktor/Dr', 'Polis/Polis memuru', 'Futbolcu/Futbolist'],
};

/** Real words one letter apart that are not typos of each other. Words of two ALIASES entries (İrlanda, İzlanda) need no entry. */
const DISTINCT: Record<string, string[]> = {
  Ülke: ['Dominik/Dominika'],
};

/** Endings that do not change the thing: "Kalemler", "Çam ağacı", "Ankara şehri", "Çek Cumhuriyeti". Keeps at least three letters (no lookbehind: Safari before 16.4 cannot even load a script that has one). */
const PLURAL = /^(.{3,})l[ae]r$/;
const ENDINGS: Record<string, RegExp[]> = {
  Şehir: [/^(.{3,}) (?:sehri|sehir|ili|kenti|city)$/],
  Ülke: [/^(.{3,}) (?:cumhuriyeti|devleti|ulkesi)$/],
  Hayvan: [PLURAL],
  Eşya: [PLURAL],
  Bitki: [PLURAL, /^(.{3,}) (?:agaci|cicegi|bitkisi)$/],
  Meslek: [PLURAL, /^(.{4,})l[iu]k$/],
};

/** Categories where a foreign "c" before a, o, u or a consonant is a "k" (Monaco). Not for names: Sercan is not Serkan. */
const PLACES = ['Şehir', 'Ülke'];

/** One typo is forgiven only in words with at least this many letters. */
const TYPO_MIN = 7;

/** Lower case Latin letters, digits and single spaces, without any accents. */
function plain(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Spelling by sound, so foreign and old spellings meet the Turkish one. */
function sound(word: string, place: boolean): string {
  let w = word.replace(/ /g, '');
  if (place) w = w.replace(/c(?=[aou]|[^aeiouhy]|$)/g, 'k');
  return w
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/gh/g, 'g')
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/ou/g, 'u')
    .replace(/(.)\1+/g, '$1')
    .replace(/d$/, 't')
    .replace(/b$/, 'p')
    .replace(/y/g, 'i');
}

function reduce(text: string, cat: string): string {
  const base = (ENDINGS[cat] ?? []).reduce((w, end) => w.replace(end, '$1'), plain(text));
  return sound(base, PLACES.includes(cat));
}

const aliasKeys: Record<string, Map<string, string>> = Object.fromEntries(
  Object.entries(ALIASES).map(([cat, groups]) => [
    cat,
    new Map(
      groups.flatMap((g) => {
        const keys = g.split('/').map((w) => reduce(w, cat));
        return keys.map((k): [string, string] => [k, keys[0]]);
      }),
    ),
  ]),
);

const knownKeys: Record<string, Set<string>> = Object.fromEntries(Object.entries(aliasKeys).map(([cat, m]) => [cat, new Set(m.values())]));

const distinctKeys: Record<string, string[][]> = Object.fromEntries(
  Object.entries(DISTINCT).map(([cat, groups]) => [cat, groups.map((g) => g.split('/').map((w) => reduce(w, cat)))]),
);

/** Key of an answer in its category; equal keys are the same answer. */
export function answerKey(text: string, cat: string): string {
  const k = reduce(text, cat);
  return aliasKeys[cat]?.get(k) ?? k;
}

function typo(a: string, b: string, cat: string): boolean {
  if (cat === 'İsim' || a[0] !== b[0]) return false;
  // "-ci" is in every other job: Kilimci and Kilitçi differ in a short word.
  const len = (k: string) => (cat === 'Meslek' ? k.replace(/c[iu]$/, '') : k).length;
  if (Math.min(len(a), len(b)) < TYPO_MIN) return false;
  if (knownKeys[cat]?.has(a) && knownKeys[cat].has(b)) return false;
  if (distinctKeys[cat]?.some((g) => g.includes(a) && g.includes(b))) return false;
  return editDistance(a, b) === 1;
}

/** Are the two answers the same word in this category? */
export function sameAnswer(a: string, b: string, cat: string): boolean {
  const ka = answerKey(a, cat);
  const kb = answerKey(b, cat);
  return ka === kb || typo(ka, kb, cat);
}
