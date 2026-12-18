/** Scales for Termometre: the clue should be as "big" on the scale as your secret number. */
export interface Theme {
  name: string;
  low: string;
  high: string;
}

export const THEMES: Theme[] = [
  { name: 'Korku', low: 'hiç korkutmaz', high: 'kâbus' },
  { name: 'Lezzet', low: 'iğrenç', high: 'muhteşem' },
  { name: 'Pahalılık', low: 'bedava gibi', high: 'servet' },
  { name: 'Tehlike', low: 'zararsız', high: 'ölümcül' },
  { name: 'Büyüklük', low: 'minicik', high: 'devasa' },
  { name: 'Ünlülük', low: 'kimse tanımaz', high: 'herkes bilir' },
  { name: 'Can sıkıcılık', low: 'çok eğlenceli', high: 'ölesiye sıkıcı' },
  { name: 'Utanç', low: 'hiç utandırmaz', high: 'yerin dibine girersin' },
  { name: 'Hız', low: 'kaplumbağa', high: 'ışık hızı' },
  { name: 'Sağlıklılık', low: 'zehir gibi', high: 'şifa kaynağı' },
  { name: 'Sevimlilik', low: 'itici', high: 'aşırı tatlı' },
  { name: 'Romantiklik', low: 'hiç romantik değil', high: 'aşk filmi' },
  { name: 'Gürültü', low: 'sessiz', high: 'kulak patlatır' },
  { name: 'Zorluk', low: 'çocuk oyuncağı', high: 'imkânsız' },
  { name: 'Koku', low: 'leş gibi', high: 'mis gibi' },
  { name: 'Sıcaklık', low: 'buz gibi', high: 'güneşin içi' },
  { name: 'Mutluluk', low: 'çok üzücü', high: 'havalara uçarsın' },
  { name: 'Garip', low: 'çok normal', high: 'akıl almaz' },
  { name: 'Faydalı icat', low: 'işe yaramaz', high: 'hayat kurtarır' },
  { name: 'Ağırlık', low: 'tüy gibi', high: 'kaldırılamaz' },
  { name: 'Yaş', low: 'yeni çıktı', high: 'tarih öncesi' },
  { name: 'Tatil keyfi', low: 'berbat tatil', high: 'rüya tatil' },
  { name: 'Sinir bozucu', low: 'hiç dert değil', high: 'çileden çıkarır' },
  { name: 'Süper güç', low: 'boşuna güç', high: 'yenilmez' },
];
