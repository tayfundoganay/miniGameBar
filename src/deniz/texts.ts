import type { PartId, StopKind } from './rules';

export const REGIONS = [
  { name: 'Sakin Koy', icon: '🏝️', text: 'Sis ince, sular uysal. Kaptanlığa burada alışılır.', boss: { name: 'Yengeç Kral', icon: '🦀', text: 'Koyun ağzını tutuyor. Kıskacı inmeden önce deniz kızarır.' } },
  { name: 'Mercan Sığlığı', icon: '🪸', text: 'Renkli ama keskin. Mağaralarda altın, diplerde kollar var.', boss: { name: 'Mercan Ahtapotu', icon: '🐙', text: 'Kolları sütun sütun yükselir, mürekkebi duvar olur.' } },
  { name: 'Fırtına Boğazı', icon: '⛈️', text: 'Rüzgâr yolu belirler: arkandan eserse güvendesin, karşıdan eserse kazanç da tehlike de büyür.', boss: { name: 'Fırtına Ejderi', icon: '🐉', text: 'Yıldırımı sütun sütun iner, rüzgârı topların yolunu büker.' } },
];
/** Not playable yet; shown so players see where the voyage is heading. */
export const COMING = [
  { name: 'Buz Denizi', icon: '🧊' },
  { name: 'Volkan Adaları', icon: '🌋' },
  { name: 'Kraken Çukuru', icon: '🦑' },
];

export const STOPS: Record<StopKind, { name: string; icon: string }> = {
  firtina: { name: 'Fırtına', icon: '⛈️' },
  sandik: { name: 'Kilitli sandık', icon: '🔐' },
  mayin: { name: 'Mayınlı boğaz', icon: '💣' },
  ambar: { name: 'Ambar', icon: '📦' },
  top: { name: 'Top atışı', icon: '🎯' },
  magara: { name: 'Mağara', icon: '🕯️' },
  balik: { name: 'Balık avı', icon: '🎣' },
  ikiz: { name: 'İkiz akıntı', icon: '🛶' },
  pazar: { name: 'Yüzen pazar', icon: '⛺' },
  karsilasma: { name: 'Karşılaşma', icon: '❔' },
};

/** What to do at a stop, by game. */
export const GOALS: Record<string, string> = {
  girdap: 'Dön, duvarların açık kenarından geç.',
  kanat: 'Dokunarak uç, boşluklardan geç.',
  sifre: 'İpuçlarıyla sandığın şifresini kır.',
  hafizazinciri: 'Yanan kareleri aynı sırayla tekrarla.',
  mayin: 'Mayına basmadan boğazı aç.',
  depo: 'Kutuları işaretlere it.',
  blok: 'Blokları yerleştir, satırları doldur.',
  hedef: 'Hedeflere hızlıca dokun.',
  refleks: 'İşareti görünce hemen bas.',
  zindan: 'Kart kart ilerle, altın topla.',
  direksiyon: 'İkisini aynı anda sür, yıldızları topla.',
  balik: 'Basılı tutup ağı balığın üstünde tut.',
};
export const UNITS: Record<string, string> = { balik: 'puan' };

export const PART_INFO: Record<PartId, { name: string; icon: string; effect: (lvl: number) => string }> = {
  govde: { name: 'Gövde', icon: '🛡️', effect: (l) => `${2 + l} can` },
  yelken: { name: 'Yelken', icon: '⛵', effect: (l) => (l >= 3 ? 'Arkadan rüzgârda +%25 altın' : l ? `${2 * l} adımda 3. yol` : 'Her adımda 2 yol') },
  ambar: { name: 'Ambar', icon: '📦', effect: (l) => `Batınca yükün %${50 + 10 * l} kadarı kurtulur` },
  durbun: { name: 'Dürbün', icon: '🔭', effect: (l) => ['Ödüller sis altında', 'Sıradaki ödülleri görür', 'Bütün haritayı görür', 'Az ödüllü durağa düşmez'][l] },
};

export const GOODS: Record<string, { name: string; icon: string; text: string }> = {
  tuz: { name: 'Tuz', icon: '🧂', text: 'Değeri hiç değişmez. Garanti kazanç.' },
  ipek: { name: 'İpek', icon: '🧵', text: 'Neredeyse bedava, her durakta değerlenir. Erken alıp sona kadar taşı.' },
  cam: { name: 'Cam eşya', icon: '🏺', text: 'En değerlisi, ama 0-1 ⭐ aldığın her durakta bir kısmı kırılır.' },
};

export const MEETS: Record<string, { icon: string; title: string; text: string; choices: string[] }> = {
  kazazede: { icon: '🛟', title: 'Kazazede', text: 'Bir sala tutunmuş biri el sallıyor. Belki minnettar bir tüccar, belki kılık değiştirmiş bir hırsız.', choices: ['Gemiye al', 'Su verip yoluna bak'] },
  hayalet: { icon: '👻', title: 'Hayalet gemi', text: 'Yelkenleri yırtık, güvertesi bomboş bir gemi sisin içinden çıktı. Ambarında bir şeyler parlıyor.', choices: ['Bordasına çık', 'Uzağından dolan, yüzen sandığı al'] },
  kumarbaz: { icon: '🎲', title: 'Kumarbaz', text: 'Fıçının üstünde zar atan bir adam: "Bir el oynar mıyız kaptan?"', choices: ['Büyük oyna', 'Küçük oyna', 'Teşekkür et, geç'] },
  tersane: { icon: '🔧', title: 'Eski tersane', text: 'Yaşlı bir usta gemine bakıp başını sallıyor. "Ucuza yamarım" diyor.', choices: ['Gemiyi onart', 'Hurdaları karıştır'] },
  gecit: { icon: '🌊', title: 'Dar geçit', text: 'Kayaların arasından kestirme bir yol var. Dalgalar tam ortada kırılıyor.', choices: ['Kestirmeden dal', 'Uzun yoldan git'] },
  denizkizi: { icon: '🧜', title: 'Denizkızı', text: 'Sisin içinden bir şarkı geliyor. Tayfan dümeni ona doğru kırmak istiyor.', choices: ['Şarkıyı izle', 'Kulakları tıka, devam et'] },
  korsan: { icon: '🏴‍☠️', title: 'Korsanlar', text: 'Siyah bayraklı bir gemi yolunu kesti. "Ya haracı verirsin ya topları dinlersin!"', choices: ['Savaş', 'Haracı ver', 'Kaçmayı dene'] },
  marti: { icon: '🕊️', title: 'Martı sürüsü', text: 'Martılar bir noktanın üstünde dönüyor. Altında balık da olabilir, batık da.', choices: ['Peşlerinden git', 'Düşürdüklerini topla'] },
};

export const FISH: Record<string, { name: string; icon: string; rare: string }> = {
  hamsi: { name: 'Hamsi', icon: '🐟', rare: 'Yaygın' },
  istavrit: { name: 'İstavrit', icon: '🐠', rare: 'Sık' },
  kalamar: { name: 'Kalamar', icon: '🦑', rare: 'Nadir' },
  kopekbaligi: { name: 'Altın Köpekbalığı', icon: '🦈', rare: 'Efsane' },
  karides: { name: 'Mercan karidesi', icon: '🦐', rare: 'Yaygın' },
  balon: { name: 'Balon balığı', icon: '🐡', rare: 'Sık' },
  istakoz: { name: 'Mercan ıstakozu', icon: '🦞', rare: 'Nadir' },
  balina: { name: 'Gümüş balina', icon: '🐳', rare: 'Efsane' },
  istiridye: { name: 'İnci istiridyesi', icon: '🦪', rare: 'Yaygın' },
  yengec: { name: 'Kaya yengeci', icon: '🦀', rare: 'Sık' },
  ahtapot: { name: 'Cüce ahtapot', icon: '🐙', rare: 'Nadir' },
  firtinabalinasi: { name: 'Fırtına balinası', icon: '🐋', rare: 'Efsane' },
};
