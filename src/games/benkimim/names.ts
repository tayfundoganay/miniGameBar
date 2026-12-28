/** Who or what you can be: the name, then other spellings that also count. */
export type Name = [name: string, ...also: string[]];

/** Animals, things, food and jobs (Çaylak). */
export const EASY: Name[] = [
  ['Kedi'], ['Köpek'], ['Zürafa'], ['Penguen'], ['Fil'], ['Kaplumbağa'], ['Tavuk'], ['Yunus'], ['Arı'], ['Maymun'], ['Deve'], ['Timsah'],
  ['Kirpi'], ['Baykuş'], ['Ahtapot'], ['İnek'], ['Şemsiye'], ['Buzdolabı'], ['Diş fırçası'], ['Bisiklet'], ['Gözlük'], ['Yastık'], ['Asansör'],
  ['Kumanda', 'televizyon kumandası'], ['Çaydanlık'], ['Saat'], ['Ayna'], ['Merdiven'], ['Balon'], ['Uçurtma'], ['Bavul', 'valiz'], ['Terlik'],
  ['Simit'], ['Karpuz'], ['Döner'], ['Dondurma'], ['Çay'], ['Baklava'], ['Patates'], ['Yumurta'], ['Limon'], ['Turşu'], ['Lahmacun'], ['Makarna'],
  ['Pilot'], ['Berber', 'kuaför'], ['İtfaiyeci'], ['Öğretmen'], ['Doktor'], ['Palyaço'], ['Aşçı'], ['Dalgıç'], ['Astronot'], ['Postacı'], ['Çiftçi'],
  ['Hakem'], ['Güneş'], ['Gökkuşağı'], ['Kardan adam'], ['Deniz'],
];

/** Heroes of tales, books, films and cartoons (Usta). */
export const HEROES: Name[] = [
  ['Keloğlan'], ['Nasreddin Hoca', 'nasrettin hoca'], ['Karagöz'], ['Hacivat'], ['Şirin Baba'], ['Şirine'], ['Gargamel'], ['Kırmızı Başlıklı Kız'],
  ['Pamuk Prenses'], ['Külkedisi', 'sindirella'], ['Pinokyo'], ['Rapunzel'], ['Uyuyan Güzel'], ['Çizmeli Kedi'], ['Peter Pan'], ['Alaaddin', 'aladdin', 'alaattin'],
  ['Lamba Cini', 'cin'], ['Ali Baba'], ['Şehrazat', 'şehrazad'], ['Batman', 'yarasa adam'], ['Süpermen', 'superman'], ['Örümcek Adam', 'spiderman'], ['Hulk', 'yeşil dev'],
  ['Joker'], ['Harry Potter'], ['Voldemort'], ['Hermione'], ['Dobby'], ['Gandalf'], ['Gollum'], ['Frodo'], ['Yoda'], ['Darth Vader'], ['R2-D2', 'r2d2', 'artu'],
  ['Sünger Bob', 'süngerbob', 'spongebob'], ['Patrick', 'patrik'], ['Tom (Tom ve Jerry)', 'tom'], ['Jerry', 'ceri'], ['Bugs Bunny', 'baks bani'], ['Mickey Mouse', 'miki fare', 'miki'],
  ['Pikachu', 'pikaçu'], ['Garfield'], ['Shrek', 'şrek'], ['Eşek (Shrek)', 'eşek'], ['Elsa'], ['Simba'], ['Nemo'], ['Buzz Lightyear', 'buzz'], ['Woody', 'vudi'], ['Red Kit'],
  ['Düldül'], ['Tenten'], ['Asteriks'], ['Oburiks'], ['Sherlock Holmes', 'sherlock'], ['Drakula'], ['Frankenstein'], ['Robin Hood'], ['Tarzan'], ['Zorro'],
  ['Don Kişot'], ['Küçük Prens'], ['Noel Baba'], ['King Kong'], ['Godzilla'], ['Super Mario', 'mario'], ['Pac-Man', 'pacman'], ['Heidi'],
];

/** People of history, places and famous works (Efsane). */
export const LEGENDS: Name[] = [
  ['Mimar Sinan'], ['Fatih Sultan Mehmet', 'fatih', '2. mehmet'], ['Kanuni Sultan Süleyman', 'kanuni'], ['Hürrem Sultan', 'hürrem'], ['Evliya Çelebi'], ['Piri Reis'],
  ['Barbaros Hayrettin Paşa', 'barbaros', 'barbaros hayrettin'], ['Yunus Emre'], ['Mevlana'], ['Hezarfen Ahmet Çelebi', 'hezarfen'], ['Aşık Veysel'], ['Barış Manço'],
  ['Cahit Arf'], ['Kleopatra'], ['Jül Sezar', 'sezar'], ['Büyük İskender', 'iskender'], ['Sokrates'], ['Arşimet'], ['Cengiz Han'], ['Marco Polo'],
  ['Kristof Kolomb', 'kolomb'], ['Leonardo da Vinci', 'da vinci'], ['Mona Lisa'], ['Shakespeare', 'şekspir', 'william shakespeare'], ['Galileo'], ['Isaac Newton', 'newton'],
  ['Mozart'], ['Beethoven'], ['Napolyon'], ['Van Gogh', 'vincent van gogh'], ['Marie Curie', 'curie'], ['Charles Darwin', 'darwin'], ['Thomas Edison', 'edison'], ['Nikola Tesla', 'tesla'],
  ['Albert Einstein', 'einstein', 'aynştayn'], ['Charlie Chaplin', 'şarlo', 'chaplin'], ['Frida Kahlo', 'frida'], ['Pablo Picasso', 'picasso'], ['Yuri Gagarin', 'gagarin'], ['Neil Armstrong', 'armstrong'],
  ['Eyfel Kulesi', 'eyfel'], ['Kız Kulesi'], ['Galata Kulesi'], ['Pisa Kulesi'], ['Özgürlük Heykeli'], ['Çin Seddi'], ['Mısır Piramitleri', 'piramit', 'piramitler'], ['Ayasofya'],
  ['Ay'], ['Mars'], ['Kapadokya'], ['Truva Atı'], ['Titanik'], ['Everest'], ['Van Gölü Canavarı'], ['Boğaz Köprüsü'],
];

export const POOLS = [EASY, HEROES, LEGENDS];
