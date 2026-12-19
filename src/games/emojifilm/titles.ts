/** Things to tell with emojis. Kept well known so guessers have a fair chance. */
export const FILMS = [
  'Titanik', 'Aslan Kral', 'Buz Devri', 'Karayip Korsanları', 'Harry Potter', 'Yüzüklerin Efendisi', 'Örümcek Adam', 'Jurassic Park',
  'Yıldız Savaşları', 'Matrix', 'Avatar', 'Karlar Ülkesi', 'Oyuncak Hikayesi', 'Kayıp Balık Nemo', 'Shrek', 'Batman',
  'Yeşil Yol', 'Hababam Sınıfı', 'Vizontele', 'Eşkıya', 'Babam ve Oğlum', 'Recep İvedik', 'Kolpaçino', 'Düğün Dernek',
  'Arabalar', 'Ratatuy', 'Madagaskar', 'Kung Fu Panda', 'Aladdin', 'Güzel ve Çirkin', 'Pinokyo', 'Kral Şakir',
  'Hızlı ve Öfkeli', 'Terminatör', 'Rocky', 'Jaws', 'King Kong', 'Godzilla', 'Charlie\'nin Çikolata Fabrikası', 'Uzay Yolu',
  'Kayıp Balık Dori',
  'Zootropolis',
  'Coco',
  'Ters Yüz',
  'Minyonlar',
  'Çılgın Hırsız',
  'Yukarı Bak',
  'Wall-E',
  'Hulk',
  'Demir Adam',
  'Kaptan Amerika',
  'Thor',
  'Süpermen',
  'Hobbit',
  'Narnia Günlükleri',
  'Baba',
  'Forrest Gump',
  'Esaretin Bedeli',
  'Hayalet Avcıları',
  'Geleceğe Dönüş',
  'Evde Tek Başına',
  'E.T.',
  'Indiana Jones',
  'Mumya',
  'G.O.R.A.',
  'Organize İşler',
  'Ayla',
  'Müslüm',
  'Tosun Paşa',
  'Şaban Oğlu Şaban',
  'Süt Kardeşler',
  'Neşeli Günler',

];
export const SERIES_SONGS = [
  'Kurtlar Vadisi', 'Gibi', 'Leyla ile Mecnun', 'Avrupa Yakası', 'Muhteşem Yüzyıl', 'Ezel', 'Behzat Ç', 'Çocuklar Duymasın',
  'Squid Game', 'Game of Thrones', 'Breaking Bad', 'Friends', 'La Casa de Papel', 'Stranger Things', 'Kedi', 'Simpsonlar',
  'Şımarık', 'Kuzu Kuzu', 'Hadi Bakalım', 'Mor ve Ötesi', 'Bir Derdim Var', 'Gülpembe', 'Ah İstanbul', 'Arım Balım Peteğim',
  'Yağmur', 'Deniz Üstü Köpürür', 'Kara Sevda', 'Uzun İnce Bir Yoldayım', 'Unutamadım', 'Dönence',
  'Seksenler',
  'Yaprak Dökümü',
  'Aşk-ı Memnu',
  'Diriliş Ertuğrul',
  'Yalan Dünya',
  'Arka Sokaklar',
  'Bizimkiler',
  'Şahsiyet',
  'The Office',
  'Wednesday',
  'Sherlock',
  'Vikings',
  'Sihirli Annem',
  'Kara Toprak',
  'Despacito',
  'Sarı Çizmeli Mehmet Ağa',
  'Bodrum Bodrum',
  'Sen Ağlama',
  'Hoşgör Sen',

];
export const SAYINGS = [
  'Damlaya damlaya göl olur', 'Ayağını yorganına göre uzat', 'Sakla samanı gelir zamanı', 'Ateş olmayan yerden duman çıkmaz',
  'Bin bilsen de bir bilene danış', 'Üzüm üzüme baka baka kararır', 'Balık baştan kokar', 'Dağ dağa kavuşmaz insan insana kavuşur',
  'Erken kalkan yol alır', 'Sütten ağzı yanan yoğurdu üfleyerek yer', 'Tavşan dağa küsmüş dağın haberi olmamış', 'İşten artmaz dişten artar',
  'Atı alan Üsküdarı geçti', 'Kervan yolda düzülür', 'Kedi uzanamadığı ciğere mundar der', 'Yuvayı dişi kuş yapar',
  'Gülme komşuna gelir başına', 'Bir elin nesi var iki elin sesi var', 'Pire için yorgan yakılmaz', 'Ağaç yaşken eğilir',
  'Su testisi su yolunda kırılır', 'Aç ayı oynamaz', 'Nerde hareket orada bereket', 'Etekleri zil çalmak', 'Ağzı kulaklarına varmak',
  'Pireyi deve yapmak', 'Kulak misafiri olmak', 'Burnundan kıl aldırmamak', 'Etekleri tutuşmak', 'Ayvayı yemek',
  'Bugünün işini yarına bırakma',
  'Sabrın sonu selamettir',
  'Son gülen iyi güler',
  'Komşu komşunun külüne muhtaçtır',
  'Az olsun öz olsun',
  'Gülü seven dikenine katlanır',
  'Yalancının mumu yatsıya kadar yanar',
  'İki karpuz bir koltuğa sığmaz',
  'Dost kara günde belli olur',
  'Her işte bir hayır vardır',
  'Ağlamayan çocuğa meme vermezler',
  'Bal tutan parmağını yalar',
  'Keskin sirke küpüne zarar',
  'Çam devirmek',
  'Kafayı yemek',
  'Kulağına küpe olmak',
  'Dilinde tüy bitmek',
  'Burnu havada olmak',
  'Taş çatlasa',
  'Göz göre göre',

];

export interface Category {
  name: string;
  icon: string;
  list: string[];
}

export const CATEGORIES: Category[] = [
  { name: 'Film', icon: '🎬', list: FILMS },
  { name: 'Dizi ya da şarkı', icon: '📺', list: SERIES_SONGS },
  { name: 'Atasözü ya da deyim', icon: '📜', list: SAYINGS },
];

/** Categories in play per level. */
export const LEVEL_CATEGORIES = [[0], [0, 1], [0, 1, 2]];

/** Emoji picker, grouped loosely. Players can also type any emoji. */
export const PALETTE = [
  '😀', '😂', '😍', '😱', '😭', '😡', '🤔', '😴', '🤢', '😎', '🥶', '🥵', '🤫', '🤯', '👶', '👦', '👧', '👨', '👩', '👴',
  '👵', '👮', '👑', '🧙', '🦸', '🧛', '🧟', '👻', '🤖', '👽', '💀', '🤡', '❤️', '💔', '💍', '💋', '👀', '👂', '👃', '👄',
  '✋', '👍', '👎', '👊', '🙏', '💪', '🦶', '🐶', '🐱', '🦁', '🐯', '🐻', '🐼', '🐒', '🐘', '🦒', '🐴', '🐮', '🐷', '🐑',
  '🐔', '🐧', '🦆', '🦅', '🐟', '🦈', '🐙', '🐍', '🐢', '🦖', '🐜', '🐝', '🌳', '🌹', '🍄', '🍎', '🍇', '🍫', '🍕', '🍔',
  '🍞', '🧀', '🥛', '🍯', '☕', '🍺', '🏠', '🏰', '⛪', '🕌', '🏫', '🏥', '🌋', '🏝️', '🌊', '🔥', '💧', '❄️', '⚡', '🌈',
  '☀️', '🌙', '⭐', '☁️', '🌧️', '🚗', '🚂', '✈️', '🚀', '🚢', '⛵', '🚲', '⚽', '🎸', '🎤', '🎵', '📺', '📞', '💰', '💎',
  '🔑', '🔫', '🗡️', '💣', '📖', '✉️', '⏰', '🎁', '🎂', '🎈', '➕', '➖', '❌', '✔️', '❓', '❗', '⬆️', '⬇️', '➡️', '⬅️',
  '1️⃣', '2️⃣', '3️⃣', '🔟', '💯',
];
