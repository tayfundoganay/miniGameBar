/** Categories of secret words. Every category has 12 words: the mole's guess options. */
export interface Category {
  name: string;
  words: string[];
}

export const CATEGORIES: Category[] = [
  { name: 'Mutfak', words: ['buzdolabı', 'tencere', 'çaydanlık', 'oklava', 'rende', 'kevgir', 'fırın', 'tava', 'cezve', 'süzgeç', 'bıçak', 'tuzluk'] },
  { name: 'Hayvanlar', words: ['zürafa', 'penguen', 'ahtapot', 'kirpi', 'deve', 'yarasa', 'kanguru', 'baykuş', 'timsah', 'sincap', 'yunus', 'karınca'] },
  { name: 'Meslekler', words: ['itfaiyeci', 'diş hekimi', 'pilot', 'aşçı', 'berber', 'öğretmen', 'astronot', 'çiftçi', 'dedektif', 'terzi', 'hakem', 'garson'] },
  { name: 'Yerler', words: ['hastane', 'hava limanı', 'kütüphane', 'sinema', 'pazar', 'stadyum', 'müze', 'hamam', 'okul', 'plaj', 'lunapark', 'karakol'] },
  { name: 'Yiyecekler', words: ['lahmacun', 'mantı', 'baklava', 'menemen', 'simit', 'kokoreç', 'pide', 'sushi', 'pizza', 'dolma', 'börek', 'aşure'] },
  { name: 'Spor', words: ['futbol', 'basketbol', 'voleybol', 'tenis', 'yüzme', 'boks', 'güreş', 'kayak', 'okçuluk', 'eskrim', 'bisiklet', 'satranç'] },
  { name: 'Müzik aletleri', words: ['bağlama', 'davul', 'keman', 'piyano', 'gitar', 'ney', 'kanun', 'zurna', 'trompet', 'darbuka', 'flüt', 'akordeon'] },
  { name: 'Ulaşım', words: ['vapur', 'metro', 'teleferik', 'dolmuş', 'helikopter', 'kayık', 'tramvay', 'motosiklet', 'denizaltı', 'roket', 'tren', 'kaykay'] },
  { name: 'Ev eşyaları', words: ['ayna', 'yastık', 'perde', 'halı', 'çekmece', 'kumanda', 'ütü', 'süpürge', 'saksı', 'askı', 'battaniye', 'avize'] },
  { name: 'Doğa', words: ['şelale', 'volkan', 'mağara', 'çöl', 'buzul', 'orman', 'göl', 'ada', 'kanyon', 'vadi', 'bataklık', 'mercan'] },
  { name: 'Hava durumu', words: ['dolu', 'sis', 'kasırga', 'gökkuşağı', 'şimşek', 'çiğ', 'kırağı', 'tipi', 'sağanak', 'lodos', 'meltem', 'kar'] },
  { name: 'Okul', words: ['silgi', 'teneffüs', 'karne', 'tahta', 'servis', 'sınav', 'ödev', 'kantin', 'zil', 'pergel', 'atlas', 'müdür'] },
  { name: 'Kıyafetler', words: ['kazak', 'mont', 'pijama', 'kravat', 'eldiven', 'bere', 'şort', 'yelek', 'terlik', 'çizme', 'mayo', 'atkı'] },
  { name: 'Teknoloji', words: ['şarj aleti', 'kulaklık', 'klavye', 'yazıcı', 'drone', 'akıllı saat', 'modem', 'hoparlör', 'kamera', 'tablet', 'flash bellek', 'oyun konsolu'] },
  { name: 'Masal ve fantastik', words: ['ejderha', 'cadı', 'dev', 'peri', 'büyücü', 'deniz kızı', 'vampir', 'tek boynuzlu at', 'hayalet', 'cüce', 'zombi', 'robot'] },
  { name: 'Meyve ve sebze', words: ['patlıcan', 'enginar', 'nar', 'incir', 'ayva', 'kabak', 'ıspanak', 'mandalina', 'kayısı', 'pırasa', 'avokado', 'karpuz'] },
  { name: 'Eğlence', words: ['doğum günü', 'düğün', 'piknik', 'konser', 'kamp', 'karaoke', 'maskeli balo', 'mangal', 'tiyatro', 'sirk', 'havai fişek', 'bayram'] },
  { name: 'Vücut', words: ['dirsek', 'kaş', 'diz', 'bilek', 'omuz', 'topuk', 'kirpik', 'göbek', 'ense', 'çene', 'parmak', 'dil'] },
  { name: 'Alet edevat', words: ['çekiç', 'tornavida', 'pense', 'matkap', 'testere', 'metre', 'zımpara', 'merdiven', 'el feneri', 'yapıştırıcı', 'makas', 'kürek'] },
  { name: 'İçecekler', words: ['ayran', 'şalgam', 'boza', 'salep', 'limonata', 'kahve', 'çay', 'meyve suyu', 'kola', 'sıcak çikolata', 'şerbet', 'maden suyu'] },
];
