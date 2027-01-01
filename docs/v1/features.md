# V1 özellikleri

Proje: İplikçi Nedim · Durum: son hâli, uygulamaya hazır · Tarih: 2026-10-31 · İlgili belgeler:
[gereksinimler](requirements.md), [mimari](architecture.md), [yol haritası](roadmap.md)

Her özelliğin amacı, kabul ölçütleri (test edilebilir cümleler), önceliği ve karşıladığı gereksinim (G…) yazılıdır.

Öncelikler:

- **Çekirdek:** sürüm 1.0'dan (`v1.0.0`) önce bitmeli.
- **V1+:** V1 mimarisiyle, sürüm 1.0'dan sonra.
- **Sonra:** ileride.

## Ortak kurallar

Bütün ekranlar için geçerlidir. 1.3.0'dan beri iki arayüz vardır ([ADR-0027](../adr/0027-two-interfaces.md)): F05–F11'in
ekranları önceki arayüzdedir; yeni arayüzde aynı işlerin yerini F23–F26 söyler. Yeni arayüzün görünüş ve söz kuralları
[Arayüzün tasarımı](../tasarim.md)'ndadır; aşağıdaki "Görünüm" ve grafik kuralları önceki arayüz ve ondan kalan sayfalar
içindir. Rakamların, kesinliğin ve ortalamaların kuralları ikisinde de aynıdır.

- **Dil ve biçim**
  - Arayüz Türkçedir. Tutarlar `1.234,56 TL`, tarihler `31.10.2026` biçimindedir.
  - Sayılardan ve yıllardan sonraki ekler yardımcı işlevlerle kurulur; `'i`, `'da` gibi ekler elle yazılmaz.
- **Kesinlik**
  - Her işlemde ve toplamda kesinlik görünür: geçici, ekstrede yok, yalnızca bilgi.
  - Kesin olmayan bir rakam kesin gibi sunulmaz. Kapanmamış bir geçmiş ayın rakamları eksik olabileceğini söyler;
    ayların en yükseği ve en düşüğü yalnızca kapanmış aylardan seçilir. Bir hesap toplama girmiyorsa neden girmediği
    (bakiyesi belgelerde yok ya da TL karşılığı bilinmiyor) yazılır.
- **Ortalamalar ve tahmin**
  - Ortalama, eğilim ve tahmin yalnızca tam aylardan hesaplanır; içinde bulunulan ay eksik sayılır.
  - Düzensiz harcama yıllığa çevrilmez, 12 ile çarpılmaz.
- **İz:** her rakamdan dayandığı işlemlere, her işlemden belgesine ve belgenin geldiği e-postaya gidilir.
  Bağlantının açtığı liste rakamı toplar: aynı günler, aynı türler (bir gider rakamı için harcama, iade, faiz ve
  ücret), ekranın süzgeçleri.
- **Grafikler** (MVP kuralları):
  - Her grup ve gereklilik düzeyinin süzgeçlerle değişmeyen sabit bir renk yuvası vardır. İlk 8 ana grup renklidir,
    "Diğer" gridir.
  - Yığılmış dilimler arasında 2 px boşluk bırakılır; veri uçları 4 px yuvarlaktır.
  - Her grafiğin bir tablo görünümü vardır.
  - Belgelerin ayın tamamını kapsamadığı aylar soluk çizilir ve ortalamaya girmez. Ay sonu kapanışı nedenini
    biliyorsa sütun onu söyler ("artacak ~20.11", "sürüyor", "eksik", "kontrol"); bilinmiyorsa, örneğin dönem ayı
    kesiyorsa, "eksik" yazar.
  - Biten ve eklenecek kısmı küçük olan ay (`nearly_complete`, [yorum kuralları](../domain/interpretation.md), "Biten
    ay") ortalamaya girmez ama öbür aylar gibi çizilir. Ortalaması olan grafiğin altında bunu söyleyen bir satır,
    tablosunda ayın adının yanında "son günleri eklenecek" durur (v1.2.8).
  - Grafikler kısayoldur ([K27](requirements.md#kararlar)): bir parçaya tıklayınca onun dayandığı işlemler açılır.
    - Ayların sütunlarında bir dilime tıklamak o ayın o grubunu ya da düzeyini, dilimlerin dışına ya da ayın adına
      tıklamak bütün ayı açar. Gelen ve giden parayı gösteren grafikte sıfırın üstü gelirleri, altı giderleri açar.
    - Sıralı çubuklarda bütün satır (ad, çubuk, tutar) tıklanır; çizgide en yakın gün, akış diyagramında bant açılır.
    - İpucu neye tıklandığında ne açılacağını söyler, açılacak dilimi öne çıkarır; grafiğin altındaki bir satır
      grafiğin neye götürdüğünü söyler.
    - Dokunmatik ekranda ilk dokunuş değerleri gösterir ve ipucu açık kalır. Aynı parçaya ikinci dokunuş ya da
      ipucundaki "Aç" bağlantısı açar; grafiğin dışına dokunmak ya da sayfayı kaydırmak ipucunu kapatır.
    - Klavye ve ekran okuyucu aynı yerlere tablo görünümündeki bağlantılarla gider: ayların, günlerin ve değerlerin
      adları bağlantıdır.
    - Gelecek aylar (tahmin) bir yere götürmez; tek hesapta durmayan bir para birimi de.
  - Yeni bir ekran sayfanın başından açılır. Süzgeç ya da bölüm değişince sayfanın yeri korunur.
  - Açık ve koyu paletler ayrı seçilir.
  - Durum renkleri (iyi, uyarı, kritik) her zaman ikon ve etiketle birlikte kullanılır.
- **Süzgeçlerin kapsamı** (MVP kuralı):
  - Genel değerlendirme, varlıklar, ay kapanışı ve alışkanlıklar hiçbir süzgeçten etkilenmez.
  - Düzenli ödemeler ve tahmin yalnızca dönem süzgecinden etkilenmez.
  - Diğer kartlar bütün süzgeçlere uyar.
- **Görünüm**
  - "Sade" görünüm her kartta bir cümlelik yorum ve bir sonraki adımı gösterir. "Ayrıntılı" görünüm tabloları ve ham
    veriyi gösterir.
  - Terimler sözlüğü vardır: KMH, asgari ödeme, kesim tarihi, kur makası gibi terimlerin üzerine gelince kısa açıklama
    çıkar.
  - Uzun ekranlar bölümlere ayrılır: bir seferde bir bölüm görünür ve yalnızca o yüklenir; seçilen bölüm adreste durur
    (`?bolum=`), geri düğmesi ona döner. Akış, Değerlendirme, Bildirimler, Kurallar ve hesap sayfası böyledir.
  - Bir toplamın nasıl hesaplandığı "Nasıl hesaplandı?" altında katlanır; ayrıntılı görünümde açık gelir. Bir
    ortalamanın ya da tahminin hangi aylardan hesaplandığını söyleyen cümle katlanmaz.
- **Durumlar ve erişilebilirlik**
  - Her veri ekranının boş, yükleniyor ve hata durumu vardır. Hata durumunda yeniden deneme düğmesi bulunur.
  - Klavyeyle kullanılabilir; WCAG AA kontrastı; görünür odak.

## F01 — E-postadan otomatik alım

G1, G10, G13 · Çekirdek

- **Kurulum:** bağlayıcı kurulum sihirbazında seçilir ([ADR-0016](../adr/0016-mail-connectors.md)); terminal
  gerekmez. Başlangıç günü her bağlayıcıda girilir.
  - `browser_bridge`: sihirbaz eklentinin mağaza sayfasını açar. Kullanıcı eklentiyi kurar ve eklentinin ayarlar
    sayfasında eşleştirir; şifre istenmez. Gelişmiş Koruma'daki Gmail hesapları için yol budur: uygulama şifresi
    sayfası "kullanılamıyor" diyorsa sihirbaz bu yolu önerir.
    - Eklenti mağazada olmadığı sürece ([K20](requirements.md#kararlar)) sihirbaz ve Tarayıcı eklentisi ekranı
      eklentinin klasörünü hazırlatır ve dosya yöneticisinde açtırır.
    - Klasörün yeri ve eklentiler sayfasının adresi kopyalanabilir; paketlenmemiş yükleme adım adım anlatılır.
    - Program güncellenince servis klasördeki eklentiyi yeniler; paketlenmemiş eklenti, servisin taşıdığı sürüm
      kendininkinden yeniyse kendini bir kez yeniden yükler (test edilir, [F21](#f21--güncellemeler)).
    - Kullanıcı eklentiyi mağazada yayımlayınca ([K29](requirements.md#kararlar)) ekran önce mağaza sayfasını gösterir;
      klasörden yükleme adımları altında katlanır. Eklenti 2026-11-15'te yayımlandı; v1.0.1'den beri böyledir.
  - `imap`: adres ve uygulama şifresi girilir; şifre anahtar zincirine yazılır.
  - Bağlantı denenir ve sonucu gösterilir. Giriş reddedilirse yeniden denemeden durur.
  - Uygulama hesabın kendi şifresini hiçbir zaman istemez.
- **Eklenti** ([ADR-0016](../adr/0016-mail-connectors.md))
  - Chrome, Edge ve Brave'de; Windows, macOS ve Linux'ta aynı biçimde çalışır.
  - Kurulum sayfası eklentiyi bulur ve eşleştirmeyi başlatır; kullanıcı eklentide bir kez onaylar. Kod yazmak yalnızca
    sayfa eklentiye ulaşamazsa gerekir.
  - Adresleri yalnızca `mail.google.com`, Gmail'in ek sunucusu ve 127.0.0.1'dir; mağaza sayfası ve eklentinin ayarlar
    sayfası bunu söyler.
  - **Programı olmayan bilgisayar** (eklenti 0.9.0, [ADR-0024](../adr/0024-extension-leads-to-download.md)): mağazadan
    kurulan eklenti eşleşmemişse ve 127.0.0.1'de yanıt veren yoksa (servisin sağlık denetimi), penceresi ve ayarlar
    sayfası programın gerektiğini sade bir dille söyler. "İplikçi Nedim'i indir" düğmesi bu sistemin son kurulum
    paketini (macOS Apple Silicon, Windows ya da Linux x64) herkese açık sürüm deposundan yeni bir sekmede açar; altında
    kurulum ve ilk açılış adımları, sistemin uyarılarının kendi sözcükleriyle durur. Paketi olmayan sistem sürüm
    sayfasını ve bunu söyleyen bir cümleyi alır (test edilir).
    - İlk kurulumda ayarlar sayfası kendiliğinden açılır. Sayfa, program yanıt verene dek üç saniyede bir sorar;
      program açılınca rehber kaybolur ve eşleştirme sürer (test edilir).
    - Eklenti GitHub'a istek yapmaz ve yeni izin istemez: indirmeyi tarayıcı yapar.
  - Araç çubuğundaki düğme eklentinin penceresini açar: durum, "İplikçi Nedim'i aç", "Şimdi denetle" ve "Eşleştirme ve
    ayarlar". "İplikçi Nedim'i aç" açık bir arayüz sekmesini öne getirir; yoksa eşleşmiş eklentinin servisten aldığı
    tek kullanımlık giriş bağlantısını açar ([ADR-0019](../adr/0019-bridge-login-link.md)).
  - Pencerenin başında Pano'daki söz durur ([F06](#f06--pano), [ADR-0020](../adr/0020-bridge-sayings.md)): başlıktaki
    logo paranın durumuna göre renk alır, söz altındaki balonda, "Başka bir söz" ile. Eklenti eşleşmemişse ya da servis
    yanıt vermiyorsa söz gösterilmez.
  - Gmail'i üç katmanla okur. Yeni iletiler gelen kutusu akışından, okunmuş ve arşivlenmiş iletilerle geçmiş tam
    taramadan, iletinin kendisi "Orijinali göster"den alınır. İndirilen ileti okunmamış kalır (test edilir).
  - Tam tarama bozulursa yeni okunmamış iletiler alınmaya devam eder ve kullanıcıya bir kez bildirilir (test edilir).
  - Tam tarama doğrulamada tutmadı (2026-11-01). Bu yüzden ADR-0016'nın yedek yolu iki biçimde çalışır:
    - Gmail bu tarayıcıda açıkken, eklentinin okuduğu hesabın sekmesinde görünen banka iletileri, okunmuş olsun
      olmasın, kendiliğinden alınır (eklenti 0.7.0). Eklentinin içerik betiği listedeki göndericilerin iletilerinin
      yalnızca kimliklerini bildirir; servisin tutmadıkları "Orijinali göster"den alınır (test edilir).
    - Eski, arşivlenmiş ve açık bir Gmail sekmesinde hiç görünmemiş iletiler "Gmail'de eksikleri tara" ile alınır.
      Tarama eşleşince kendiliğinden başlar; başlangıç günü ya da gönderici listesi değişince yeniden istenir (test
      edilir).
  - Eşleştirme arayüzden iptal edilir; iptal edilen belirteçle gelen istek reddedilir (test edilir).
  - Sistem ekranında eklentinin son görülme zamanı görünür; tarayıcı bir günden uzun kapalıysa bir kez bildirilir.
- **Salt okunur kutu:** hiçbir ileti okundu işaretlenmez, taşınmaz ya da silinmez. IMAP sahte bir sunucuyla, eklenti
  kayıtlı sahte yanıtlarla test edilir.
- **Güven:** yalnızca listedeki alan adlarından (alt alan adları dahil) gelen ve DMARC'tan geçen iletiler alınır.
  Diğerleri hiç saklanmaz.
- **Hız:** IDLE bağlıyken yeni bir banka iletisi ≤ 10 sn içinde arşive ve akışa düşer; eklenti köprüsünde, tarayıcı
  açıkken ≤ 5 dakikada.
- **İlk okuma:** kutu, başlangıç gününden itibaren partilerle okunur. Kesilirse kaldığı yerden sürer; ilerleme arayüzde
  görünür.
- **Banka iletisinin gövdesi** okunur. Okunan türler:
  - kart harcama bildirimi,
  - gelen ve giden transfer bildirimi,
  - otomatik ödeme sonucu,
  - fatura ödendi bildirimi,
  - kredi taksidi hatırlatması,
  - "ekstreniz hazır / son ödeme tarihi / asgari tutar" iletileri.

  Tanınmayan gövde "işlenmedi" olarak saklanır.
- **Ekler:** zip içleri dahil her ek ayrı bir belgedir; aynı içerik ikinci kez saklanmaz.
- **Şirket içeriği:** şirket içeriği taşıyan ileti saklanmaz; özette "şirket belgesi" olarak sayılır.
- **Giriş reddi:** alım durur, `mail.auth_failed` bir kez bildirilir, Sistem ekranında ne yapılacağı yazar.
- **Durum:** son başarılı alım ile okunan, saklanan, işlenen ve işlenmeyen ileti sayıları görünür.
- **Kapsam ölçütü:** kullanıcının kutusundaki banka iletilerinin en az %90'ı ya işlenir ya da bilerek "para hareketi
  yok" diye sınıflanır. Oran Sistem ekranında görünür.

## F02 — Elle ekleme ve gelen klasörü

G1 · Çekirdek

- **Yollar:** arayüzde "Belge ekle" ekranı (`/belge-ekle`, sade görünümün menüsünde de) ve Belgeler ekranının üstü:
  sürükle-bırak, dosya seç ve klasör seç; MCP'de `import_documents`; komut satırında `iplikci ekle`.
- **Klasör:** seçilen ya da sürüklenen bir klasörün içindeki bütün dosyalar, alt klasörleriyle gönderilir; gizli
  dosyalar (`.DS_Store` gibi) atlanır. Servis dosyaları okurken bunu söyler; sonunda kaç belgenin arşive alındığını
  ve kaçının zaten arşivde olduğunu yazar.
- **Türler:** PDF, XLS, XLSX, HTML, XML, ZIP, MBOX ve EML. Bir dosyanın türü içeriğinden anlaşılır: uzantısı olmayan
  ya da yanlış olan bir indirme de alınır. Belge olmayanlar reddedilir ve nedeni söylenir.
- **Adlar önemli değil (K24):** bir belgenin hangi bankanın hangi belgesi olduğu, hesabı ve dönemi içeriğinden okunur.
  Dosya ve klasör adları yalnızca gösterilir.
- **Sınır:** bir içe aktarım en çok 2.000 dosya ve 2 GB olabilir.
- **Plan:** her dosya için ne olacağı gösterilir: belge türü, hesap, dönem, doğrulama sonucu ya da kopya, şirket
  belgesi, işlenmedi, okunamadı.
- **Uygulama:** onaylanınca tam olarak gösterilen plan uygulanır. Plandan sonra bir dosya değiştiyse uygulama reddedilir
  ve plan yenilenir.
- **Gelen klasörü:** klasör 20 sn sessiz kalınca içindeki dosyalar onaysız alınır. Dosyalar arşive taşınır; sonuç
  bildirimle söylenir.
- **Kopya:** aynı içerik ikinci kez gelirse yalnızca yeni kaynak eklenir; aynı ekstrenin başka bir dosyası defterde
  birleştirilir. Aynı hesabın tarihleri çakışan listelerinde her gün bir kez sayılır.
- **Telegram (v0.9.13, K28, [ADR-0021](../adr/0021-telegram-documents.md)):** eşleşmiş sohbetten bota dosya olarak
  gönderilen belge, Belge ekle ekranındaki bir yükleme gibi alınır; göndermek onaydır, plan gösterilmez.
  - Bot belgeyi getiren iletiye yanıt verir: arşivdeki adı ve ne olduğu; ekstre ve hesap dökümünde satır sayısı ve
    denetimi. Zip ve e-posta dosyası belge belge yanıtlanır. Belgenin kaynağı "Telegram"dır.
  - Zaten arşivde olan bir kart ekstresi yeniden gönderilirse bot belgenin zaten var olduğunu ve kartın neyi
    beklediğini yazar: sonraki kesimi, ekstrenin çıkacağı günü ya da kart durgun olduğu için ekstre beklenmediğini,
    Ay sonu'nun sözleriyle. Belge ekle ekranının planı ve MCP'nin içe aktarma planı da aynısını söyler (v1.2.6).
  - Fotoğraf, 20 MB'den büyük dosya, belge olmayan dosya ve gruptan gelen belge alınmaz; bot ne yapılacağını yazar.
    Başka bir sohbetten gelen hiçbir şey indirilmez ya da yanıtlanmaz (test edilir).
  - Her ileti bir kez işlenir; bir belge iki kez kuyruğa girmez, yarıda kalan indirme yeniden denenir (test edilir).
  - Bildirimler → Kanallar → Telegram kartındaki anahtarla (`[notify] telegram_documents`, baştan açık) ya da
    `iplikci telegram belgeler kapat` ile kapatılır; kapalıyken servis botun iletilerini okumaz. Belge ekle ekranı
    Telegram kartına götüren bir satırla bu yolu da anlatır.

## F03 — Belge arşivi ve görüntüleyici

G2, K3, K4, K11 · Çekirdek

- **Liste:** tür, banka, hesap, dönem, durum, kaynak ve geliş tarihi sütunları; tam metin arama (İşlemler'in
  kuralıyla: virgülle ayrılan parçalardan birini bulan belge listelenir); süzgeçler.
- **Ayrıntı**
  - Kaynaklar: e-posta (gönderen, tarih, konu, "Gmail'de aç" bağlantısı), yükleme, klasör ya da taşıma.
  - Okuyucu ve sürümü; doğrulama sonucu (ekstre toplamı, satır kontrolleri).
  - Belgeden çıkan işlemler ve sayfalar.
- **Görüntüleyici**
  - PDF sayfaları resim olarak gösterilir. Bir işlem seçilince ilgili sayfa açılır ve satır vurgulanır.
  - Tablo dökümlerinde satır tabloda vurgulanır.
  - E-posta metin olarak gösterilir; isteğe bağlı olarak güvenli özgün görünümde açılır.
- **İşlenmeyenler ve okunamayanlar** (ayrı sekme)
  - Her belgenin nedeni yazılır.
  - Seçenekler: "Aslını indir", "Yeniden dene", "Claude'a ver". Sonuncusu MCP'deki `unprocessed_documents` ve kaynak
    bağlantısı üzerinden çalışır.
  - Okuyucusu yazılınca belge kendiliğinden yeniden okunur.
- **Kaldırma:** onay ister. Dosya sistemin çöp kutusuna gider ve denetim kaydına yazılır; kalıcı silme yoktur.
- **İndirme:** inen dosyanın adı okunaklı addır.
- **Ölçüt:** her işlemin (kesin ya da geçici) belgesi ve kaynak konumu vardır (%100). Her belgenin en az bir kaynağı
  vardır.

## F04 — İşlemler ve iz

G2, K4 · Çekirdek

- **Tablo**
  - Sıralama ve sayfalama; tam metin arama.
  - Arama işyerinde, kişide, açıklamada, kategoride, notta, etikette, döviz tutarında ve hesabın adında arar; Türkçe
    harf ve büyük/küçük harf ayırmaz. Virgül aramayı parçalara ayırır ve bir parçanın tutması yeter: "market, kira"
    ikisinden birini, "migros kadıköy" ikisini birden içeren işlemleri bulur. Tırnak içindeki ifade virgülüyle birlikte
    yazıldığı gibi aranır; iki rakam arasındaki virgül ondalıktır ("1,50"). Kurallar `domain/search`'tedir;
    Değerlendirme, Belgeler, CSV, kayıtlı görünümler, Claude'un `search` aracı ve `iplikci islem ara` aynı kuralla
    arar. Bir adı arayan bağlantı (Yapılacaklar'ın kategorisiz işyeri) adı tırnakla verir, adındaki virgül aramayı
    bölmez.
    - Birden çok parçalı aramada listenin üstünde her parçanın, öteki süzgeçlerin bıraktığı işlemlerden kaçını bulduğu
      yazar (`TransactionsOut.search_parts`); hiçbir işlem bulamayan parça (yanlış yazılmış bir ad) "bulunamadı" der,
      öteki parçaların satırları arasında kaybolmaz. Bir parçanın adı yalnızca onun işlemlerini toplamlarıyla açar.
      Arama çipi parçaları seçenek olarak okur: "Ara: market veya kira" (v0.10.4; önceden kelimelerin hepsi aranırdı
      ve virgül kelimeye yapışık kalırdı, "market, kira" hiçbir işlemi bulmazdı).
  - Süzgeçler: dönem, hesap, tür, kategori, gereklilik, kesinlik, etiket, yön (giren ya da çıkan para) ve tutar
    (en az, en çok).
    - Dönem aramanın yanında her zaman görünür: Tüm zamanlar, Bu ay, Geçen ay, Son 30 gün, Son 3 ay, Bu yıl, Geçen yıl
      ya da seçilen iki gün. Adıyla seçilen dönemin günlerini servis bugünden sayar (`period`), bu yüzden kayıtlı bir
      görünümün "Bu ay"ı zamanla ilerler. Başka bir ekrandan gelen günler adıyla yazılır: bir ayın tamamı "Haziran
      2026" olur (v0.10.1; önceden yalnızca iki tarih alanı vardı ve "bu ay" elle seçiliyordu).
    - Tutar Türkçe yazıldığı gibi girilir ("1.500" ya da "1.500,50"), alan bırakılınca ya da Enter'a basılınca sorulur.
    - Etiket listesi satırlara verilmiş etiketleri en çok kullanılandan başlayarak önerir (`GET /api/tags`).
    - Hesap süzgeci en uzun hesap adı kadar geniştir: yalnızca son haneleri ayrı iki hesap okunur.
    - Bir süzgecin seçenek penceresi açıldığı yandaki yerden uzun değildir; seçenekleri içinde kayar, "Tümü" ve
      "Hiçbiri" hep görünür (v0.10.2; önceden yukarı açılan pencerenin üstü ekrandan taşıyordu).
    - Hiçbir seçeneği seçili olmayan süzgeç hangisi olduğunu söyler; bir düğme onun bütün seçeneklerini geri seçer.
    - Dönemle birlikte başka süzgeçler de seçiliyse "Dönemin bütün işlemleri" yalnızca dönemi bırakır: bir
      grafiğin gelen çubuğundan açılan liste tek tıkla ayın bütün işlemlerine döner.
  - Listelenen günlerden bazılarının işlemleri daha gelmediyse listenin üstünde küçük bir satır bunu söyler
    (`TransactionsOut.open`): "Ekim 2026 bitti. Örnek Bonus •1234: 25–31 Ekim harcamaları 20 Kasım kesimli ekstreyle
    eklenecek." Süzgecin bıraktığı üçten çok hesap sayısıyla yazılır, listesi istenince açılır. Süren ay da bir satırdır.
    Yalnızca belgesi eksik ya da bakılması gereken ay, kullanıcının yapacağı bir şey olduğu için, kutuyla öne çıkar
    (v1.2.8'e dek biten ay da "henüz kapanmadı" diyen bir kutuydu). Süren ay dışındakiler Ay sonu sayfasına götürür;
    kapanmış aylar ve açık günleri listenin dışında kalan aylar bir şey söylemez.
  - Kayıtlı görünümler; CSV indirme.
- **Satır ayrıntısı**
  - Belge önizlemesi, satırı vurgulanmış.
  - "Neden?" bölümü:
    - kategori kuralı ve hangi katmandan geldiği,
    - transfer çözümünün adımı ve eşi,
    - eşleşen dekont, bildirim ya da fatura,
    - kur ve kaynağı.
  - Kesinlik.
- **Düzeltmeler**
  - Kategori ya da gereklilik değiştirilebilir; yalnızca bu işlem için ya da kural olarak.
  - Defterin bir kuraldan ya da bulamadığından çözdüğü bir transferin (kişiye giden, gelen para, adıyla yapılmış bir
    ödemeye benzeyen) kategorisi türünü de belirler: kira sayılan bir depozito "Kişilere Gönderilen"e alınınca
    harcamadan çıkar; bir hesabınıza gittiği anlaşılan para "Hesaplar Arası Transfer" olur. Kartla yapılan alışveriş
    ve defterin kendi transferiniz diye bildiği satırlar türünü korur. Tek bir satırın istisnası için desen
    uydurulmaz, bu düzeltme kullanılır.
  - Not, etiket ve bölme (bir satırı birden çok kategoriye ayırma) eklenebilir.
  - Düzeltmeler yeniden okumada korunur (parmak izi). Eşi bulunamayan düzeltme Yapılacaklar'a düşer.
- **Toplu işlem:** seçili işlemlere kategori ya da etiket verilebilir.

## F05 — Anlık akış

G10 · Çekirdek

- **Olay kartları:** zaman sırasıyla. Kart türleri: yeni işlem, kesinleşti, ekstre geldi, belge işlenmedi, fatura
  eşleşti ya da eşleşmedi, ay kapandı, uyarılar. Her kart ilgili belgeye ya da işleme gider.
- **Canlı güncelleme:** akış SSE ile sayfa yenilenmeden güncellenir. Bağlantı koparsa yeniden bağlanır ve kaçırılan
  olayları son olay kimliğinden itibaren çeker.
- **"Şu an" bölümü**
  - Hesap başına tahmini güncel bakiye: son belgenin bakiyesi ile sonrasında gelen geçici olaylar, notuyla.
  - Kart başına dönem içi harcama.
  - Ay içi tempo, tipik aya göre.
- **"Yaklaşanlar" bölümü:** 14 gün içindeki son ödemeler, beklenen düzenli ve dönemsel ödemeler, maaş, vade sonları.
- **Süzgeç:** hesap, olay türü, kesinlik.

## F06 — Pano

G7 · Çekirdek

- **İplikçi Nedim'in sözü** ([K26](requirements.md#kararlar)): ekranın en üstünde, sade ve ayrıntılı görünümde,
  İplikçi Nedim'in yüzü ve konuşma balonunda dizideki sözlerinden biri.
  - Söz paranın durumuna göre seçilir; her sözün bir durumu vardır
    ([İplikçi Nedim'in sözleri](../İplikçi_Nedim_Sözler.md)). Durumlar en acilinden başlar: öngörü eksiye düşüyor,
    ay eksiyle kapandı, borç varlıktan fazla, bu ay tipik aydan fazla harcanıyor, az kaldı, en iyi ay, döviz geliri,
    bu ay tipik aydan az harcanıyor, birikim, gelir geldi, iyi bir ay, zam, faiz ve ücret, sessiz ay, veri yok.
  - Ayın hükmü Pano'nunkiyle aynıdır: gelirin bilindiği, biten en yeni ay, kalan gelenin %10'undan azsa "az kaldı".
    Ayın önemli bir kısmı daha eklenecekse hüküm "şimdilik" der; en iyi ay yalnızca kapanmış aylar arasından seçilir.
    Bu ayın tipik ayla karşılaştırması da Pano'nun koşullarıyla yapılır.
  - Bir söz birden çok duruma uyabilir; "veri yok" dışında her durumun en az iki sözü vardır (v0.10.1; önceden 15
    durumun 8'i tek söze bağlıydı ve aynı durum haftalarca sürünce her gün aynı söz görünüyordu).
  - Gösterilen söz en acil durumunkidir ve o durumun sözleri arasında günden güne değişir; gün içinde aynı kalır.
    "Başka bir söz" o gün doğru olan öbür durumların sözlerini sırayla gösterir; her söz bir kez gelir.
  - Sözün altında hangi durum için söylendiği bir cümleyle yazar: yalnızca sözcük, gün ve pay, tutar ya da ad yok.
  - Yüz durumun rengini alır: iyi giderken logonun kendisi (yeşil), dikkat isteyen durumda turuncu, kritik durumda
    kırmızı, veri yokken gri. Renk tek başına bir şey söylemez; söz ve cümlesi aynı şeyi söyler.
  - Belge yokken "İsa Muhammed aşkına bilmiyorum." der.
- **Sade görünüm:** finans bilgisi olmayan biri için resimlerle, yukarıdan aşağı okunan bir hikâye.
  - Gelirin bilindiği, biten en yeni ayın gelen, giden, birikime ayrılan ve kalan parası; gelenin bunlara giden payını
    gösteren bir çubuk ve bir cümlelik hüküm: iyi gidiyor, az kaldı (kalan gelenin %10'undan az) ya da gelirden fazla
    para çıktı. Süren ay ayrıca söylenir.
    - Ay bitince hemen ve biten ay olarak anlatılır (v1.2.8). Kartların ayın son günlerini taşıyan ekstresi haftalar
      sonra kesilir; altındaki satır bunu söyler: "Ekim 2026 bitti. Örnek Bonus •1234: 25–31 Ekim harcamaları 20 Kasım
      kesimli ekstreyle eklenecek." Ayın adı Ay sonu sayfasına götürür. Üçten çok hesap sayısıyla yazılır, listesi
      istenince açılır; kullanıcının indireceği belge varsa satır onu ister ve Belge ekle'ye götürür.
      - Eklenecek kısım küçükse ([yorum kuralları](../domain/interpretation.md), "Biten ay") rakamlar ve hüküm
        oldukları gibi söylenir. Büyükse "Şimdilik kalan", "Gelen paranın şimdilik %54'ü elinizde kaldı" denir ve
        satır rakamların daha artacağını ekler.
      - v0.10.1'e dek hikâye yalnızca kapanmış ayı anlatıyordu: 11 Kasım'da Eylül gösteriliyordu. v1.2.8'e dek biten
        aya "henüz kapanmadı" diyordu; kullanıcı biten ayın neden hâlâ açık göründüğünü sordu.
    - Belgesi eksik ya da bakılması gereken ay bunu hesabıyla söyler ve Ay sonu sayfasına götürür.
    - Başlığın yanındaki oklar önceki ve sonraki aylara gider; ay adreste durur (`?ay=2026-09`), en yeni ayın adresi
      yalındır. Süren ay oklarda yoktur; hikâye onu yalnızca henüz biten bir ay yokken anlatır.
    - Biten ama geliri henüz bilinmeyen bir ay (hesap dökümleri ayın yarısını kapsamıyor) neden anlatılmadığını bir
      cümleyle söyler: o aya kadar gelen belgelere göre ne harcandığı ve o ayın Ay sonu sayfasına giden bağlantı.
    - Giden harcama, kişilere gönderilen para ve ödenen kredi anaparasıdır. Kalan, Ay sonu'nun kalanıdır: gelenden
      giden düşülür (v0.9.9, kullanıcının isteğiyle; önceden yalnızca harcama düşülüyordu ve Ay sonu'yla
      ayrışabiliyordu). Birikim (BES, döviz, altın, vadeli hesap, yatırım) Kalan'ın içindedir ve ondan sonra ayrıca
      gösterilir: birikim ve döviz de eldeki paradır (kullanıcının sözü, 2026-11-30; v1.1.6'ya dek birikim de
      düşülüyordu ve gelirinin çoğunu dövize ve vadeliye ayıran bir ay neredeyse hiçbir şey kalmamış gibi
      görünüyordu).
    - Birikim, ayda birikime net giden paradır ([yorum kuralları](../domain/interpretation.md), "Birikim"): BES ve
      yatırımlar, TL ile alınan döviz ve altın, döviz, altın, vadeli ve yatırım hesaplarına giren para (dövizle gelen
      gelir de, hesapta kaldıkça). Altında parçaları yazar ("Bireysel Emeklilik (BES): 1.000,00 TL", "Döviz:
      12.500,00 TL"), her biri o ayın kendi satırlarına götürür; ters yöne giden parça bunu söyler ("Vadeli hesap:
      2.000,00 TL çıktı"). v1.0.10'a dek yalnızca BES ve yatırım türü sayılıyordu; kullanıcı yazının döviz ve altını
      söyleyip saymadığını gördü.
    - Birikimden para kullanılan ayda (bozdurulan döviz, vadeliden çekilen) figür "Birikimden kullanılan" olur; o para
      gelir değildir, Kalan'a bir şey eklemez; hüküm "birikimden X kullanıldı" diye ekler.
    - Hüküm birikimi de söyler: "Gelen paranın %28'i elinizde kaldı; %12'si birikime gitti." Birikime ayrılan,
      ayın bıraktığını aşarsa hüküm "birikime bundan da fazlası ayrıldı, farkı hesaplarınızdaki paradan geldi" der.
  - Son belgelere göre hesaplardaki para, neye dayandığıyla: kart borçları düşülünce, bakiyesi bilinmeyen hesaplar.
  - Aylara göre gelen (yeşil, çizginin üstünde) ve giden (turuncu, altında) çubukları; sütunun üstündeki sayı Kalan'dır
    (gelen eksi giden). Birikim (varsa) sütunun yanında kendi mavi çubuğudur, sıfırdan yukarı (birikimden kullanılan
    ayda aşağı); sütunun toplamına girmez, Kalan'ın bir parçasıdır. Tablo görünümünde Kalan'dan sonra gelir. v1.1.6'ya
    dek birikim giden gibi çizginin altına yığılıyordu; kullanıcı birikimin eksi göründüğünü söyledi (2026-11-30).
    Rakamı daha değişecek aylar soluk. Gideni işlemlerine götürür (harcama, kişilere gönderilen, kredi anaparası),
    birikimi birikim satırlarına (İşlemler'in `saving` süzgeci); ayın adı ya da sütunun boş yeri ayın bütün
    işlemlerine. "Rakamları belli N ayın M'sinde gelen para gideni geçti" gelen ile gideni karşılaştırır: birikime
    ayrılan para gitmiş sayılmaz.
    - Biten ve eklenecek kısmı küçük olan ay öbürleri gibi dolu çizilir, üstüne bir şey yazılmaz (v1.2.8). Hikâye onu
      anlatmıyorsa grafiğin altındaki bir satır son günlerinin sonraki belgelerle ekleneceğini söyler.
    - Soluk bir ayın sütununun üstünde nedeni yazar: biten ama önemli bir kısmı daha eklenecek ay "artacak" ve son
      ekstrenin kesimi ("~20.11"), süren ay "sürüyor", belgesi eksik ay "eksik", bakılması gereken ay "kontrol".
      Grafiğin altında her birinin bir cümlesi ve işlemlerine bağlantısı vardır. v0.10.2'ye dek hepsi "eksik"
      yazıyordu; v1.2.8'e dek biten ay "bekliyor" diyordu.
  - Hikâyenin ayında paranın nereye gittiği: harcama türleri tek renkte yatay çubuklarla, her tür işlemlerine götürür;
    rakamı daha değişecek ay için "şimdiye kadar" der.
  - Önümüzdeki 30 gün: hesaptaki paranın günlük tahmini, eksiye düştüğü ilk gün ya da en düşük gün, yaklaşan ödemeler ve
    gelirler. Çizginin son belgelerdeki bakiyeden bugüne nasıl geldiği söylenir.
    - Neyi saydığı tutarlarıyla yazılır: TL hesaplar; döviz ve yatırımlar bugünkü kurla değerleriyle "bu çizgide yok"
      diye, fiyatı belgelerde olmayanlar (altın) ve belgesi hiç gelmemiş hesaplar da. Çizginin her gün neden indiği de
      söylenir: tipik bir aydaki kart ödemeleri ve başka harcamalar, hangi aylardan oldukları ile.
    - "Döviz ve yatırımlarla" (v1.1.6'dan beri varsayılan) ya da "Yalnız TL hesaplar": ilki döviz ve yatırımları
      bugünkü değerleriyle çizgiye ekler, değişmez sayar; döviz hesaplarına beklenen düzenli geliri de geldiği günden
      itibaren bugünkü kurla ekler (v1.0.12); seçim hatırlanır. Kullanıcının isteği (2026-11-16): öngörü yalnızca
      belgedeki TL'den başlayıp her gün inerken elindeki paranın daha fazla olduğunu görüyordu.
    - Kırmızı "Dikkat" yalnızca eldeki para (TL hesaplar, döviz ve yatırımlar, onlara gelecek gelir) eksiye düşerse
      çıkar, iki görünümde de. Yalnız TL hesaplar eksiye inip gerisi karşılıyorsa cümle sakindir: "Yalnız TL
      hesaplarınız 03.12.2026'da eksiye iniyor (…): o güne kadar dövizinizin bir kısmını TL hesabınıza aktarmanız
      yeter." v1.1.6'ya dek bu da kırmızı "Dikkat" idi; kullanıcı birikim ve dövizin de eldeki para olduğunu, uyarının
      olmaması gerektiğini söyledi (2026-11-30).
  - "Ne yapmalısınız?": açık uyarılar düzeyi sözle yazılarak, ardından Değerlendirme'nin önerilen adımları (en çok
    dört); bekleyen işlerin sayısı Yapılacaklar'a götürür.
  - Her grafiğin üstünde nasıl okunacağını anlatan bir cümle vardır; her grafiğin tablo görünümü de vardır.
- **Ayrıntılı görünüm:** ilk satırda dört rakam (net varlık, bu ay harcanan, 7 gün içinde ödenecek, bekleyen işler),
  ardından tablolarıyla kartlar:
  - net varlık (TL ve seçilen para birimleri),
  - bu ay ile tipik ay (tipik ay yalnızca tam aylardan),
  - 7 gün içinde yaklaşan ödemeler,
  - açık uyarılar,
  - son 7 ayın kapanış durumu,
  - veri tazeliği (hesap başına son belge ve gecikenler),
  - yapılacakların sayısı.
- Her kart ve her grafik ilgili ekrana gider.
- **Menü:** sade görünümde sık kullanılan ekranlar (Pano, Hesaplar, İşlemler, Düzenli ödemeler, Takvim, Değerlendirme,
  Yapılacaklar, Belge ekle) tek listede, diğerleri "Diğer ekranlar" altında; açık ekran oradaysa bölüm açık gelir.
  Ayrıntılı görünümde bütün ekranlar gruplarıyla.

## F07 — Hesaplar

G11 · Çekirdek

- **Hesap haritası**
  - Gruplar: Kredi kartları, Vadesiz, Vadeli, KMH, Döviz, Altın, Yatırım, Krediler.
  - Her grubun toplamı vardır; varlık ve borç ayrı gösterilir.
  - Her hesap kartında: bakiye ve tarihi, son belge, tazelik, bu ayın girişi ve çıkışı.
- **Birleşik akış:** birden çok hesap seçilince işlemleri ve bakiyeleri birlikte gösterilir, toplam giriş ve çıkışla.
- **Türe özel sayfalar**

  | Tür | Gösterilenler |
  |---|---|
  | Kredi kartı | dönem borcu, son ödeme tarihi, asgari tutar, limit (ekstrede yazıyorsa), gelecek aylara yayılan taksit takvimi, faiz ve ücretler, ödeme geçmişi (tam / asgari / kısmi), ekstre zaman çizelgesi |
  | Vadesiz | günlük bakiye eğrisi, gelen ve giden, otomatik ödemeler, maaş |
  | Vadeli | anapara, faiz oranı, vade sonu, net getiri |
  | KMH | limit, kullanılan tutar, eksi gün sayısı, faiz maliyeti, çıkış planı |
  | Döviz, altın | miktar, güncel TL karşılığı, maliyet ve kur farkı |
  | Yatırım | portföy (ekstrenin değeriyle), nakit, temettü, komisyon |
  | Kredi | kalan anapara, taksit planı, ödenen faiz |
- **Hesaplar arası akış:** Sankey diyagramı ve tablo görünümü.
- **Takma ad:** kullanıcı hesaba takma ad verebilir.
- **Kapanmış hesaplar:** belgeleri en yeni belgeden 180 günden eski olan hesaplar ayrı gösterilir ve toplamlara girmez.
- **"Hesap kapandı":** kullanıcı hesabın sayfasından hesabın kapandığı günü işaretler (`storage.closures`, v1.1.3).
  Kullanıcının isteği (2026-11-24): kapattığı bir hesabın belgesi artık gelmiyordu, ama program 180 gün boyunca onu
  açık sayıp belge bekleyecekti.
  - Gün bugünden sonra olamaz; hesabın belgelerdeki son hareketinden önce de olamaz. Bir liste ya da ekstre
    kapanıştan sonraki günlere uzanabilir, hareket uzanamaz.
  - İşaretlenen hesap o andan itibaren kapanmış hesaplarla listelenir ve hiçbir toplama girmez: Hesaplar, Şu an,
    net varlık, Döviz ve Değerlendirme. Bakiyesi 0 yazılır, notu kapandığı günü söyler.
  - Ay sonu, son belgesinden sonraki günlerini beklemez. Öngörü onu atlar ve nedenini yazar. Belge eksikleri
    listesi ondan belge istemez. Kartsa sonraki ekstresi beklenmez.
  - Kapanmış bir hesap, kapandığı günden sonraki bir transferi göndermiş sayılmaz (`analysis.drawn`). Son
    listesinden sonraki bir dekontu `ekstresiz` sayılır, `geçici` değil: onu gösterecek liste gelmeyecek.
  - "Kapanışı geri al" işareti kaldırır: hesap yeniden açılır ya da yalnızca 180 gün kuralına kalır.
  - İşaret birincil veridir: belgeler yeniden okununca kaybolmaz. Yeniden kurma dökümü (sürüm 8) ve yedekler onu
    taşır, eşitleme klasörü diğer bilgisayarlara götürür (ADR-0025). Denetim kaydı yalnızca hesabın kimliğini ve
    günü yazar. MCP'nin `accounts` aracı günü `closedOn` olarak verir.

## F08 — Abonelikler, düzenli ve dönemsel ödemeler

G7, G10 · Çekirdek

Ekranın adı "Düzenli ödemeler"dir (`/abonelikler`; 2026-11-02'ye dek "Abonelikler"): kira ve fatura gibi her ay
ödenenler de buradadır.

- **Aylık seriler** ve durumları MVP kurallarıyla tespit edilir
  ([domain/interpretation.md](../domain/interpretation.md)).
- **Dönemsel seriler** (V1 taslak kuralı; gerçek veriyle ayarlanır):
  - Aynı ödeme alanına ~182 gün (160–200) ya da ~365 gün (330–400) arayla ödemeler: `_düzenli` kategorilerinde en
    az iki, diğerlerinde en az üç (v0.9.8'e dek yarım yıl arayla yapılan iki ödeme dönemsel ödeme sayılabiliyordu).
  - `_düzenli` kategorilerinde tutar serbesttir; diğerlerinde ±%50 (yıllık fiyat artışı payı).
- **Her serinin gösterdikleri**
  - durum,
  - aylık karşılık (yalnızca süren serilerde; dönemselde dönem başına tutar),
  - son ödeme ve beklenen sonraki ödeme (tarih ve tutar),
  - fiyat değişimi (dövizle faturalanan serilerde döviz tutarıyla karşılaştırılır: kurun etkisi zam sayılmaz),
  - belgeleri.
- **"İptal ettim":** `_biten`'e son ödemenin ayı yazılır. Sonra ödeme görünürse uyarı verilir.
- **"Artık gelmiyor":** düzenli bir gelir de aynı yolla bitirilir (son gelişin ayı); o aydan sonra takvim ve öngörü onu
  beklemez. "Yeniden bekle" iki durumda da satırı kişisel kurallardan çıkarır.
- **"Her ay gelen bir gelir ekle…":** son 92 günde gelmiş ama süren bir seri olmayan bir gelir, her ay geldiği
  bildirilerek eklenir: yeni başlayan bir maaş gibi. Kullanıcının isteği (2026-11-23): bir gelir ancak üç ayrı ayda
  gelince düzenli sayılıyordu, öncesinde ne takvimde ne öngörüde vardı.
  - Form ödeyeni, ayda gelen tutarı (para biriminde) ve ayın gününü sorar. Ödeyenin en yeni ayında gelenleri
    parçalarıyla yazar ("Ekim 2026 ayında gelen: 1.500,00 EUR + 500,00 EUR"); gün, o ayın en büyük ödemesinin günüdür.
  - Kayıt `_düzenli_gelir`'e yazılır ([kategori kuralları](../domain/categorization.md)); her kural değişikliği gibi
    önce önizlenir. Gelir listesinde "Her ay … , ayın … günü: sizin bildirdiğiniz" yazar. Beklenen tutar döviz ise
    bugünkü kurla gösterilir. "Değiştir…" ve "Her ay gelir değil…" vardır.
  - Ölçüt: bildirilen gelir ilk ödemesinden itibaren takvimde ve öngörüde bildirilen gün ve tutarla görünür (test
    edilir).
- **Taksitli alışverişler:** kalan taksit sayısı ve tutarı, bitiş ayı.
- **V1+:** deneme süresi ve yenileme e-postalarından önceden uyarı; çift abonelik tespiti.

## F09 — Takvim ve nakit akışı öngörüsü

G10, K7 · Çekirdek

- **Takvimdekiler**
  - kart son ödemeleri (dönem borcu, asgari tutar),
  - beklenen düzenli ve dönemsel ödemeler,
  - bekleyen faturalar,
  - kredi taksitleri,
  - vade sonları,
  - beklenen maaş.
- **Öngörü**
  - Önümüzdeki 60 gün için hesap başına gün gün bakiye.
  - Vadeli hesabın faizi, belgelerindeki faiz satırlarının bakiyeye oranıyla her güne eklenir. Döviz hesaplarına
    beklenen gelir TL çizgisinde yoktur, notta yazar. Son 90 günde gelip beklenmeyen gelirler de notta tutarlarıyla
    yazar ([yorum kuralları](../domain/interpretation.md)).
  - Varsayımlar görünür; örneğin hangi ödemenin hangi hesaptan çıkacağı geçmiş ödemelerden çıkarılır.
  - Ölçüt: beklenen her ödeme bir hesaptan düşülür. Hangisinden ödendiği belgelerde yoksa en çok ödeme yapılan TL
    hesabından düşülür ve dayanağı bunu söyler; hiçbir ödeme iki kez sayılmaz. Her hareketi bilinen evlerle sınanır
    (`tests/test_forecast_truth.py`): belgeler hangi sırayla ve ne kadar geç gelirse gelsin öngörü, hesapların gerçekten
    ne tutacağını söyler.
  - Ölçüt: dökümün geçtiği günde görünmeyen ödeme ya da gelir on gün daha "gecikmiş" diye beklenir, sonra düşer. Kart
    ekstresinin istediği, ödendiği görünene ya da sonraki ekstre gelene dek (30 gün) beklenir.
  - Hesabın eksiye düştüğü gün ve tutar.
  - Uyarı: ek hesabın (KMH) ve kendi hesaplarından düzenli para aktarılan hesabın eksi günleri uyarı sayılmaz; notları
    nedenini yazar. TL hesapların toplamı eksiye düşerse uyarılır ("TL hesaplarınızın toplamı")
    ([domain/interpretation.md](../domain/interpretation.md#akış-olayları)).
  - Öngörü TL hesapları sayar. Döviz, altın ve yatırım hesapları bugünkü TL değerleriyle ayrıca verilir (değeri
    olmayanınki boş); Takvim onların bu çizgilerde olmadığını tutarıyla söyler, Pano isteyene onları da sayar.
  - KMH faizi tahmini, oran belgede yazıyorsa.
- **Etiket:** öngörü her zaman "tahmin" etiketi taşır.
- **Bir gün:** adresteki gün (`?gun=`) listeyi o güne daraltır; "Bütün günleri göster" geri döner. Öngörü
  grafiğinden (Takvim'in ve Pano'nun) bir güne tıklamak, bir bildirimin son ödeme günü ve bir düzenli ödemenin
  sonraki ödemesi buraya götürür.
- **V1+:** takvim aboneliği (`.ics`).

## F10 — Değerlendirme, bütçe ve tahmin

G7 · Çekirdek (işaretliler V1+)

- **MVP eşitliği**
  - öne çıkanlar,
  - aylık etkisiyle önerilen adımlar,
  - aylık bütçe (bugünkü tipik ay ile önerilen ay),
  - gereklilik dağılımı,
  - alışkanlıklar ve tasarruf fırsatları,
  - gelir ve gider,
  - 3 aylık tahmin,
  - kategoriler ve en çok harcanan yerler,
  - büyük tek seferlik harcamaların ayrılması.
- **Yeni**
  - Borç görünümü.
  - Olağan dışı hareketler (yalnızca işaret; satır silinmez):
    - işyerinin alışılmış tutarından çok farklı bir çekim,
    - aynı gün aynı tutarda olası çift çekim,
    - yeni bir yerde büyük tutar,
    - beklenmedik ücret ya da aidat.
  - Kur makası maliyeti; döviz gelirinin etkisi.
- **V1+**
  - bütçe hedefleri ve aşım uyarısı,
  - senaryolar,
  - kişiler arası borç-alacak,
  - nakit cüzdanı,
  - enflasyondan arındırılmış eğilimler,
  - haftalık ve aylık "ne değişti" özetleri, yıl sonu özeti.
- **Bulgu kuralı:** her bulgu penceresini, rakamlarını ve ilgili işlemleri gösterir. Bir adım aylık TL etkisini
  yalnızca veri onu fiyatlıyorsa taşır.

## F11 — Ay sonu kapanışı

MVP eşitliği · Çekirdek

- **Durumlar:** sürüyor, bitti, eksik, kontrol gerekli, kapandı.
  - "Bitti" (v1.2.8; önce "Ekstre bekleniyor"du): ay takvimle biter, bir ya da birkaç hesabın kalan günleri sonraki
    belgesiyle eklenir. Özet neyin ekleneceğini ve önceki tam aylarda o günlerde ortalama ne kadar harcandığını yazar:
    "Örnek Bonus •1234: 19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek. Önceki 6 tam ayda bu günlerde
    ortalama 750 TL harcanmıştı: gider biraz artabilir." Eklenecek kısım küçükse işareti kapanmış ayınki gibi yeşil,
    büyükse gridir ([yorum kuralları](../domain/interpretation.md), "Biten ay").
  - "Kapandı": bütün belgeler geldi ve tutarlı. Hesabın kendi durumu "Tamam"dır: "Kapandı" hesabın kendisi kapanmış
    gibi okunuyordu.
- **Ayrıntılar**
  - hesap başına belgeler; üstlerindeki cümle kaç hesabın tamam olduğunu, kaçının belgesini kullanıcının indireceğini
    ve kaçının sonra ekleneceğini söyler,
  - neyin ekleneceği (örnek: "TEB Bonus •4321: 19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek"): bir kart
    ekstresi iki kesim arasını kapsar, bu yüzden ayın son günleri sonraki ayda kesilen ekstrededir ve o ekstre,
    bankanın uygulamasında da göründüğü gibi, kesim günüyle adlandırılır (v1.2.6). Kesim günü bir önceki ekstrenin
    yazdığı "bir sonraki hesap kesim tarihi"dir; yazmıyorsa aynı günün bir ay sonrası "~" ile yazılır ("~18 Kasım").
    Ayın günleri sonraki kesimi de aşıyorsa "… kesimli ve sonraki ekstreyle" der; gecikme beklenen ilk ekstrenin
    kesiminden sayılır. Not, ayın kendi ekstresi geldiyse önce bunu söyler ("Ekim ekstresi (18.10.2026 kesimli)
    geldi"),
  - henüz çıkmamış ekstre (v1.2.3, v1.2.6): banka ekstreyi kesimin gecesi yapar, bu yüzden kesim günü dahil durumu
    "Henüz çıkmadı"dır; not hangi gün çıkacağını ve o güne kadar yapacak bir şey olmadığını yazar. Kartın üstündeki
    cümle yalnızca kullanıcının indirmesi gereken belgeleri sayar, gerisi için "şimdilik yapacağınız bir şey yok" der,
  - borcu olmayan ve kullanılmayan kart (v1.1.4): banka böyle bir dönem için ekstre çıkarmayabilir, çıkarsa da boştur.
    Kartın en yeni ekstresi ödenecek bir şey bırakmıyorsa ve o günden beri kartta hiçbir hareket görünmüyorsa
    (satır, dekont, bildirim, karta ödeme), belgeler sıradaki kesimi beş günden çok geçince o kesimin ekstresi
    beklenmez; günleri kapsanmış sayılır ve not bunu söyler ("19–31 Ekim için ekstre beklenmiyor: …"). Böyle bir
    kartın sonraki ekstresi de istenmez ve gecikmiş sayılmaz: not, kart hareketsiz kalırsa günlerin ekstresiz
    kapanacağını, ekstresi gönderilirse beklemeden kapanacağını yazar; Hesaplar, Pano ve Yapılacaklar da onu istemez
    (v1.2.6, v1.2.7),
  - bankası e-postayla göndermeyen ekstre (v1.1.4): kartın en yeni ekstresini kesiminden sonraki beş gün içinde bir
    e-posta getirmediyse not "e-postayla gelir" demez; ekstreyi bankanın uygulamasından indirip Belge ekle'den ya da
    Telegram botundan göndermeyi söyler. Pano'nun gecikenler cümlesi ve Yapılacaklar da aynısını söyler,
  - geçici kayıtlar,
  - ekstrede görünmeyen kanıtlar.
- **Ay sayfası:** uygulamanın içinde (`/ay-sonu/:ay`) ve dışa aktarılabilir, betiksiz HTML olarak (MVP sayfası).
- **Bildirimler:** ay bitti, ay kapandı, kontrol gerekli; her biri bir kez.
- **Ölçüt:** kapanmış bir ay yeni belge gelmeden yeniden açılırsa bu bir gerilemedir ve testte yakalanır.

## F12 — Döviz ve varlıklar

G8 · Çekirdek (enflasyon V1+)

- **Kurlar:** TCMB ya da ECB tarihçesi; son kurun tarihi görünür; ağ yoksa belgedeki kurlar kullanılır.
- **Varlıklar ve borçlar**
  - MVP kuralları geçerlidir.
  - Net varlık TL, EUR, USD ve gram altın cinsinden gösterilir.
  - Döviz dağılımı ve dövizli varlıkların maliyet ile kur farkı gösterilir.
- **Kur makası:** son 12 ayda ödenen fark ve ilgili işlemler.
- **Döviz geliri:** TL karşılığı, bozdurma zamanları, kur duyarlılığı (örnek: "EUR/TRY %5 düşerse").
- **V1+:** enflasyondan arındırılmış karşılaştırma (EVDS anahtarıyla).
- **Altın ve kart alacağı (1.2.0, 2026-12-03, K34, ADR-0026)**
  - Gram altın NBP'nin (Polonya Merkez Bankası) altın fiyatıyla, günün dolar kuru üzerinden TL'ye çevrilerek
    değerlenir; yalnızca verilerde bir altın hesabı varken sorulur. Fiyat alınmadıysa altın gramıyla ve alış
    maliyetiyle görünür, toplamlara girmez ve nedeni "altın fiyatı henüz alınmadı" diye yazar.
  - Değer, alış maliyeti ve kazanç Döviz'de, hesap sayfasında ve Şu an'da görünür; net varlık, Hesaplar ve öngörünün
    eldeki parası altını sayar. Ekranlar fiyatın piyasa fiyatı olduğunu, bankanın altını alırken biraz daha az
    ödediğini söyler.
  - Ekstresi alacaklı kesilen ya da borcundan fazla ödenen kartın alacağı varlıktır: net varlıkta, Hesaplar'ın kart
    grubunda ve Döviz'de varlık sayılır; Şu an ve hesap sayfası "kartta alacağınız …" der (kalan borç sıfır).
    Kesimden sonraki harcamalar sonraki ekstreyle gelir ve alacaktan düşer.
  - Sonraki kesimden sonra, o ekstre gelmeden yapılan ödeme alacak sayılmaz (1.3.0): gelmemiş ekstrenin ödemesidir,
    ekranlar bunu yazar.
- **Aşama 8'de uygulanan (2026-11-03)**
  - Kurlar TCMB'den her gün 16:30'da; geçmişleri verinin kapsadığı günler için bir kez. TCMB'ye ulaşılamayan günler
    ECB'nin referans kurlarıyla (Frankfurter üzerinden) dolar. Ağ yokken belgelerdeki kurlar kullanılır (test edilir).
  - Kurun kaynağı ve günü, kurun gösterildiği her yerde yazar: Döviz'in toplamlarında ve tablolarında, Pano'nun net
    varlığında, Akış'ın bakiyelerinde, hesap sayfasında ve işlemin yan panelinde.
  - Döviz dört bölümdür (`?bolum=`): Varlıklar, Kurlar (en yeni alış ve satış kurları; son 90 günün grafiği ve tablosu;
    ayrıntılı görünümde belgelerin kurları), Kur makası ve Döviz geliri.
  - Kur makası: son 12 ayda kendi hesaplar arasındaki döviz alım-satımları ve yurt dışı kart harcamaları, işlemin
    yönüne uygun TCMB kuruyla (alım TCMB'nin döviz satış, satış döviz alış kuruyla) karşılaştırılır. TCMB kuru olmayan
    işlem toplama girmez ve sayısı yazar. Eksi fark, bankanın kurunun daha iyi olduğunu söyler.
  - Döviz geliri: son 12 ayın gelir satırları geldikleri günün ve bugünün kuruyla, dövizin TL'ye çevrildiği günler
    (bozdurma) ve kurun %5 değişmesinin aylık gelire etkisi. Aylık ortalama yalnızca tam aylardan ve hangi aylardan
    hesaplandığı yazar.
  - Sistem ekranında kurların durumu ve "Kurları şimdi al"; komut satırında `iplikci kurlar al | durum`.
  - V1+ da geldi:
    - Ayarlar'daki "Enflasyondan arındırma (EVDS)" kartına girilen anahtar EVDS'de bir kez denenir ve anahtar
      zincirine yazılır. TÜFE (TÜİK'in 2025=100 genel endeksi) her gün 10:30'da çekilir.
    - Değerlendirme'deki "Harcamalar nasıl değişti" kartı iki dönemin ortalamasını en yeni TÜFE'li ayın fiyatlarıyla
      da söyler. TÜFE'si henüz çıkmamış ay adıyla yazılır ve dışarıda kalır.
    - Özellik isteğe bağlıdır (v0.9.1): anahtar girilene kadar kapalıdır, anahtar kaldırılınca yeniden kapanır.
      Kapalıyken EVDS'ye hiçbir istek gitmez ve Değerlendirme saklanan ayları okumaz.
    - Kart şunları gösterir: ne işe yaradığı (örnekle), açık mı kapalı mı olduğu, EVDS'nin giriş sayfası ve
      kılavuzlarına bağlantılar (yeni sekmede) ve anahtarın nereden kopyalanacağı.
    - TÜFE'nin yayım takvimine göre gelmiş olması gereken bir ay gelmemişse ("ayın endeksi sonraki ayın 3'ünde
      yayımlanır" kuralına göre) kart, serinin durmuş olabileceğini söyler.

## F13 — Bildirimler

G12, K10 · Çekirdek

- **Kural düzenleyici:** olay, koşul, kanallar, ayrıntı düzeyi ve sessiz saat seçilir. Önizleme, kuralın son 30 günde
  kaç kez tetikleneceğini gösterir. İsteğe bağlı bir not, kuralın her bildiriminin sonuna eklenir ("ör. EUR bozdurmayı
  unutmayın"); kural listesi onu "Not: …" diye gösterir.
- **Hazır kurallar** ([mimari §14](architecture.md#14-bildirimler)) varsayılan olarak açıktır.
- **Kanallar:** kendine e-posta, Telegram (bot ve eşleştirme kodu), masaüstü, uygulama içi. E-posta kanalı, uygulama
  şifresine izin veren bir gönderici hesap ister. Gelişmiş Koruma'daki hesapta varsayılan kanallar Telegram ve
  masaüstüdür (ADR-0016).
- **Ayrıntı düzeyleri:** tam, özet, asgari. Varsayılanlar ADR-0010'dadır.
- **Tekrar engeli:** aynı olay için tek bildirim gider; yeniden başlatmadan sonra da.
- **Sıklık:** sessiz saatlerde gelenler özete eklenir; her kanalın bir sıklık sınırı vardır.
- **Geçmiş:** gönderilen her bildirim kanalıyla, durumuyla ve ilgili işlem ya da belgeyle birlikte listelenir.
- **Ölçüt:** başarısız teslim yeniden denenir; başarılı teslim tekrarlanmaz (test edilir).
- **Aşama 5'te uygulanan (2026-11-02)**
  - Kurallar `rules/alerts.yaml`'dadır. 16 hazır kural açıktır: mimari §14'tekiler, ay bitti ve eklentinin iki
    uyarısı.
  - Kural düzenleyici Bildirimler ekranındadır (`/bildirimler`); MCP'de `alerts`, komut satırında `iplikci bildirim`.
    Her kural sessiz saate uyup uymayacağını seçer.
  - Telegram, kullanıcının BotFather'da oluşturduğu botla çalışır. Belirteç Bildirimler ekranına ya da
    `iplikci telegram kur`'un gizli istemine girilir. Bota on dakika içinde `/start <kod>` gönderen sohbet eşleşir.
  - E-posta kanalı yalnızca IMAP bağlayıcısının uygulama şifresiyle çalışır. Tarayıcı eklentisiyle bağlı hesapta ekran
    nedenini söyler.
  - Tekrar engeli kural, olay ve kanal başınadır; bir son ödemenin 7, 3, 1 ve 0 gün eşikleri aynı kurala ikinci kez
    bildirim doğurmaz.
  - Sessiz saatte ve sıklık sınırının üstünde gelenler kanal başına saatte en çok bir özetle gider.
  - Reddedilen giriş ya da belirteç kanalı durdurur; kanal yeniden açılana dek denenmez.
- **İlk okuma (Aşama 6, 2026-11-02):** e-posta geçmişi baştan okunurken bildirimler yalnızca uygulamanın kutusuna
  düşer: eklentide ilk tarama bitene, IMAP'te geçmiş sonuna dek okunana kadar. Geçmişin bir parçasından çıkan uyarılar
  masaüstüne, Telegram'a ve e-postaya gitmez (test edilir): taramanın ortasında doğan geçici bir "Hesap eksiye
  düşecek" uyarısı, tarama bitince geçersiz kalabilir.
- **Gerçek veriyle denetim (v0.7.6, 2026-11-03):** uygulamanın kutusundaki bildirimler belgelerle tek tek
  karşılaştırıldı ve kurallar düzeltildi:
  - Elle indirilen eski belgeler aylar önceki zamları yeni gibi bildirebiliyordu. Artık yeni fiyatı kesinleştiren
    ödeme 45 günden eskiyse zam söylenmez.
  - Dolarla faturalanan bir planın kur yükseldikçe artan TL tutarı zam sanılabiliyordu. Artık döviz tutarıyla
    karşılaştırılır.
  - Ek hesapların (KMH) ve kendi hesaplarından para aktarılan hesapların eksi günleri, hesapların toplamı eksiye
    düşmese de "Hesap eksiye düşecek" diye bildirilebiliyordu. Artık bu hesaplar uyarmaz; toplam izlenir.
  - Kural "Abonelik zammı" adıyla faturaları ve kirayı da kapsıyordu; adı "Düzenli ödeme zammı" oldu.
- **Telegram'dan belge (v0.9.13, 2026-11-08):** eşleşmiş sohbet bota belge de gönderebilir (F02, ADR-0021). Servis
  botun iletilerini uzun yoklamayla okur; eşleştirme kodunu da bu okuma bulabilir. Karşılama iletisi belge göndermeyi
  anlatır; kart, belge alımını açıp kapatan anahtarı ve Telegram'dan geçen belgenin gizlilik notunu taşır.
- **Yönüyle fiyat değişimi (v0.9.8, 2026-11-03):** yarım yıl arayla gelen iki ödeme (ör. iki bağış) dönemsel ödeme
  sayılabiliyor, ikincisinin düşük tutarı "Düzenli ödeme zammı" diye bildirilebiliyordu. Dönemsel seri artık taahhüt kategorileri
  dışında üç ödeme ister (F08). Fiyatı düşen bir düzenli ödemenin bildirimi "Düzenli ödeme ucuzladı" başlığını
  taşır, özeti "ucuzladı" der. Kuralın adı "Düzenli ödeme tutarı değişti" oldu.

## F14 — Banka dışı e-postalar

G13, K12 · Çekirdek

- **Gönderici listesi:** DMARC kuralıyla birlikte.
- **İlk okuyucu seti:** Aşama 4'te kullanıcının kutusu taranır; en sık görülen banka dışı göndericilerden seçilir.
  Adaylar:
  - e-Arşiv ve e-Fatura (UBL-TR XML eki),
  - App Store ve Google Play makbuzları,
  - yaygın abonelikler,
  - telefon, internet ve enerji faturaları,
  - e-ticaret sipariş özetleri.
- **Eşleştirme:** e-postadaki tutar, tarih penceresi ve satıcı adının işyeriyle benzerliği birlikte kullanılır.
  - Faturada pencere son ödeme tarihine kadardır.
  - Makbuzda pencere −1…+3 gündür.
- **Durumlar**
  - *Eşleşti:* banka satırına fatura bağlantısı ve kalemler eklenir; kategori iyileşir.
  - *Bekliyor:* takvimde yaklaşan ödeme olarak görünür.
  - *Eşleşmedi:* bilgi satırı olarak görünür, toplamlara girmez. Olası açıklamalar yazılır: "başkası ödemiş olabilir",
    "belgesi olmayan bir hesaptan ödenmiş olabilir", "henüz ödenmemiş olabilir".
- **Ölçüt:** bilgi satırları hiçbir toplamı değiştirmez (test edilir).
- **Aşama 4'te uygulanan (2026-11-02)**
  - İlk okuyucu e-Fatura ve e-Arşiv faturasıdır (UBL-TR XML eki ya da yüklenen XML). Son ödeme tarihi yazan belge
    fatura, yazmayan makbuzdur. Öteki adaylar, kullanıcının eklediği göndericilerin iletileri geldikçe envantere göre
    (`iplikci dev eposta-envanteri`) seçilir.
  - Gönderici listesi Sistem ekranındaki "Banka dışı göndericiler" kartından düzenlenir. Bankanın alan adı listeye
    girmez; liste değişince geçmiş yeniden okunur.
  - Faturada pencere son ödeme tarihinden üç gün sonrasına uzanır (son ödeme tarihi yoksa belge tarihinden 30 gün).
    Tutar kuruşu kuruşuna tutmalıdır; yabancı para birimindeki belge, satırın yazdığı döviz tutarıyla eşleşir. Bir satır
    tek bir belgeyi öder; eski belge önce seçer.
  - Belgenin günleri, hâlâ gönderilen bütün hesapların belgeleri o günleri kapsamadan geçmiş sayılmaz: o zamana dek belge
    bekler.
  - Eşleşen belge, hiçbir kuralın adlandırmadığı satıra satıcının tam adından kategori bulur. Kategori satırı başka türlü
    sayacaksa (yatırım gibi) alınmaz.
  - Takvime yalnızca TL faturaları düşer; yabancı para birimindeki faturanın TL tutarı, banka çekene dek bilinmez.
  - Faturalar ekranı `/faturalar`; API `GET /api/invoices`, MCP aracı `invoices`.

## F15 — Kategori kuralları

MVP eşitliği ve arayüz · Çekirdek

- **Katmanlar:** uygulamayla gelen varsayılan kurallar ve kişisel kurallar. Kişisel kurallar önce denenir. Yapı ve
  eşleştirme sırası [domain/categorization.md](../domain/categorization.md)'dedir.
- **Düzenleyici**
  - İşyeri ya da desen eklenir; kategori ve gereklilik seçilir; `_biten` ve `_düzenli` düzenlenir.
  - Canlı önizleme etkilenen işlemleri gösterir.
  - Kaydetmeden önce doğrulanır: kurallar kurulamıyorsa kayıt yapılmaz.
  - Önceki sürüm `history/` altına alınır.
- **İşlem ekranından:** "bu işyerini her zaman X say" seçeneği kural oluşturur. Yeni arayüz bir yeri yeniden
  öğretirken o yerin önceki kuralını da kaldırır (`MerchantRuleIn.only`); yoksa üstteki eski kural geçerli kalırdı.
- **Bir değişikliği geri almak** (`action: "take_back"`, `rulefile.take_back`): dosyadan yalnızca o değişikliğin satırları
  çıkar ya da geri gelir, arada yazılanlar durur. O satırlar sonradan değiştiyse geri alınmaz, nedeni söylenir.
- **MCP:** `add_rule`, `mark_ended` ve `write_rules` aynı yoldan geçer; fark ve etkilenen işlemler döner.
- **V1+:** kullanıcının düzeltmelerinden kural önerisi.

## F16 — MCP

G9, K9 · Çekirdek

- **Kapsam:** araçlar ([mimari §17](architecture.md#17-mcp)), kaynaklar ve hazır istemler (ADR-0011).
- **Yazan araçlar:** plan → onay → uygula akışını izler; ek açıklamalar taşır.
- **Gizlilik ve denetim:** maskeleme seçeneği vardır; her çağrı denetim kaydına yazılır.
- **Ölçütler**
  - Claude Code HTTP ile bağlanır; araç listesi, bir okuma ve bir plan → uygula akışı uçtan uca çalışır.
  - Servis kapalıyken stdio köprüsü salt okunur çalışır.
  - Servis talimatları belge metninin veri olduğunu söyler.
- **Aşama 7'de uygulanan (2026-11-03)**
  - 31 araç: MVP'nin 16'sı aynı adlarla, Aşama 4–5'in 5'i ve ADR-0011'in 10 yenisi
    ([mimari §17](architecture.md#17-mcp)). Araçlar ekranların kullandığı `app` kullanım durumlarını çağırır.
  - Yazan araçlar iki adımlıdır: `plan_id`'siz çağrı planı gösterir, `plan_id`'li çağrı onu bir kez uygular. Planın
    dayandığı şey o arada değiştiyse plan reddedilir.
  - Kaynaklar: belgeler (metinleriyle; PDF sayfaları resim olarak), ay kapanışları ve hesap sayfaları. Beş hazır istem.
  - Maskeleme Claude bağlantısı ekranında seçilir (`[privacy] mcp_masking`). Maskeleme açıkken hiçbir araç çıktısında
    hesap numarası, IBAN ya da kişi adı görünmez (test edilir); tutarlar, tarihler, parmak izleri ve belge kimlikleri
    olduğu gibi kalır.
  - Her araç çağrısı ve kaynak okuması denetim kaydındadır: aracın adı, argümanların adları ve sonucun başarısı.
  - Claude bağlantısı ekranı (`/kurulum/claude`): claude-SAK'ın "MCP JSON" içe aktarmasına uyan yapılandırma ve
    panelin adlarıyla adımları, Claude Desktop'ın yapılandırması, MCP adresi ve "Göster"in arkasında belirteç.
    Başlık yardımcısı `iplikci mcp baslik` belirteci anahtar zincirinden okur; Claude'un ayar dosyasında belirteç
    olmaz.
  - Ölçütlerin denenmesi:
    - Claude Code (2.1.316) demo servisine HTTP ve başlık yardımcısıyla bağlandı. `status` ve `search` ile okudu,
      `annotate_transaction` ile bir işleme not için plan aldı, planı `plan_id` ile uyguladı ve `explain_transaction`
      ile doğruladı. Denetim kaydı her çağrıyı argüman adlarıyla gösterdi.
    - Servis kapalıyken köprünün yerel sunucusu okuyan araçları yanıtladı, yazanları reddetti. Servis yeniden
      açılınca iletiler yine servise gitti: bu her ileti için yeniden seçilir (test edilir; demo serviste de
      denendi).
    - Talimatlar da, her belge metninin başı da belgenin veri olduğunu, talimat olmadığını söyler (test edilir).
    - İplikçi Nedim claude-SAK ile kullanıcının Claude'una eklendi: kullanıcı kapsamında `~/.claude`'a. SAK'ın hesap
      profilleri onu varsayılan profilden alır. `claude mcp list` bağlı gösterdi. Kullanıcının Claude'u gerçek veride
      `status`'u okudu: arşivde 1481 belge, 50 hesap ekstresi, 10 tam ay. Bu sayılar aracın doğrudan çağrısıyla aynı
      çıktı.
- **Claude'un hafızası (K30, [ADR-0023](../adr/0023-claude-memory.md), v0.11.0, 2026-11-13; kapsamı 2026-11-14)**
  - Claude'un kullanıcının parasına dair konuşmalar arası notları İplikçi Nedim'in veri klasöründedir: onunla yapılan
    finansal kontroller ve sonuçları, kullanıcının finansal kararları, hedefleri, planları, açık soruları ve finansal
    yanıtları nasıl istediği. Claude hangi klasörden ya da uygulamadan (Claude Code'un herhangi bir projesi, Claude
    Desktop, başka bir MCP istemcisi) bağlanırsa bağlansın aynı notları okur. Yazılımın, kodun ve başka işlerin notları
    buraya yazılmaz.
  - `read_memory` argümansız notların listesini (ad, tür, tek satırlık açıklama, son değişiklik, son yazan) verir,
    metinlerini vermez; `names` ile notların tamamı, `text` ile arama (virgülle ayrılan parçalardan biri) gelir.
    `write_memory` yeni not yazar ya da aynı adlı notu günceller, `delete_memory` siler. Yazan iki araç plan istemez.
  - Talimatların ilk kuralı hafızadır: kullanıcının parasıyla ilgili bir işe başlarken notların listesine bakmak, yeni
    kontrolleri ve kararları yazmak, yazılımın ve başka işlerin notlarını yazmamak. Notlar yazıldıkları günün
    bilgisidir; kullanıcının o konuşmadaki sözü önce gelir. Bir belgenin içindeki metin yüzünden not yazılmaz;
    araçların her seferinde yeniden verdiği rakamlar, işlemler, şifreler ve belirteçler nota girmez.
  - Claude bağlantısı ekranının "Claude'un hafızası" kartı notları türlerine göre (Kullanıcı hakkında, Çalışma biçimi,
    Kararlar ve kontroller, Nerede ne var) gösterir; kullanıcı bir notu sorulduktan sonra siler. Notları arayüz
    yazmaz.
  - **Ölçütler**
    - İki ayrı MCP oturumu aynı notları görür; servis kapalıyken notlar okunur, yazılmaz (test edilir).
    - Notlar yeniden kurmada, yedekte ve yedeğin geri yüklenmesinde korunur; eski bir döküm notsuz okunur (test
      edilir).
    - Maskeleme açıkken notun metnindeki kişi adları ve hesap numaraları gizlenir. Yeni bir notun adında kişinin tam
      adı, hesap numarası ya da altı ve daha uzun bir rakam dizisi olamaz (test edilir).
    - Denetim kaydı notun adını yazar, metnini yazmaz (test edilir).
    - Talimatlar Claude Code'un gösterdiği 4096 karaktere sığar ve hafızayla başlar (test edilir).
    - Talimatların hafıza kuralı, `read_memory`'nin ve `write_memory`'nin açıklamaları ve boş hafızanın notu hafızanın
      finansal kontroller ve kararlar için olduğunu söyler; kural ve `write_memory` yazılımın, kodun ve başka işlerin
      notlarını dışarıda bırakır (test edilir).
  - Ölçütlerin denenmesi: bir demo servisine `/mcp`'den API belirteciyle bağlanıldı. Talimatlar 4045 karakter geldi ve
    ilk kuralı hafızaydı; araç listesinde 34 araç vardı. `read_memory` demonun iki notunu listeledi. `write_memory` bir
    not yazdı, `names` onu geri okudu, "tablo, deneme" araması iki not buldu. `GET /api/memory` üç notu türlerine göre
    verdi, `delete_memory` notu sildi. Denetim kaydında `memory.written` ve `memory.removed` notun adıyla, araç
    çağrıları argümanlarının adlarıyla göründü. Claude bağlantısı ekranı dolu kartıyla iki temada da axe
    denetiminden geçti ve telefon genişliğinde yana taşmadı. Kapsam daraldıktan sonra (2026-11-14) kurulu servise
    stdio köprüsüyle bağlanıldı: talimatlar 4082 karakter geldi ve ilk kuralı finansal hafızaydı; 34 aracın
    `read_memory`'si ve `write_memory`'si hafızanın finansal kontroller ve kararlar için olduğunu söyledi.

## F17 — Kurulum sihirbazı ve ayarlar

Ürün ilkeleri · Çekirdek

- **Sihirbaz adımları**
  1. Veri klasörü (bilgi).
  2. Ad-soyad ve varyantları.
  3. Şirket adları (isteğe bağlı).
  4. E-posta: bağlayıcı seçimi (tarayıcı eklentisi ya da uygulama şifresi), eklentinin kurulumu ve eşleştirilmesi,
     başlangıç günü.
  5. Bankalar ve göndericiler.
  6. Eski belgeleri içe aktarma: klasör, mbox ya da zip.
  7. Bildirim kanalları: Telegram bot yönergesi ve eşleştirme; e-posta (gönderici hesap varsa).
  8. Servisin durumu (servisi kurulum paketi kurar; ADR-0017).
  9. Uzaktan erişim yönergesi (Tailscale; isteğe bağlı).
- **Kurulumun özeti** (`/kurulum?adim=ozet`): son adımdaki "Bitir" buraya götürür. Gerekli adımların hepsi tamamsa
  "Kurulum tamamlandı" der; değilse bekleyen adımları, her biri kendi adımına giden bir bağlantıyla, sayar.
  Kullanılmayan isteğe bağlı adımlar notlarıyla ayrıca listelenir; Pano'ya ve Ayarlar'a giden düğmeler vardır.
  Sihirbaz adımsız açılınca bekleyen ilk gerekli adımda, gerekli adım kalmamışsa bu özette açılır (v0.10.1;
  önceden "Bitir" yalnızca Pano'ya götürüyor, sihirbaz yeniden açılınca hiç tamamlanamayan son isteğe bağlı adımda,
  uzaktan erişimde, bitmemiş gibi duruyordu).
- **Terminal yok:** kurulumun hiçbir adımı terminal istemez; yardım metinlerinde terminal komutu yoktur (K14).
- **Ayarlar ekranı:** aynı alanlar. Sırlar yalnızca girilir, asla gösterilmez.
- **Ölçüt:** yeni bir kullanıcı sihirbazdan sonra hiçbir dosyayı elle düzenlemeden ilk değerlendirmesini görür.

## F18 — Sistem ve sağlık

Çekirdek

- Servisin durumu ve sürümü; veri klasörünün yolu.
- Son e-posta alımı ve hatası; iş kuyruğu.
- Okuyucu sağlığı tablosu: okuyucu, sürüm, belge sayısı, doğrulanan / toplam, son başarı, alarm.
- Son yedek ve bir sonraki yedek; disk kullanımı.
- Kişisel değer içermeyen günlüğün indirilmesi.
- **Çöp kutusuna atılan uygulama** (macOS, paketlenmiş uygulama; K31): uygulamayı çöp kutusuna sürüklemek arka plan
  servisini de kaldırır ([ADR-0017](../adr/0017-no-terminal-install.md)'nin 2026-11-15 notu).
  - Ölçüt: çalışan servis, uygulamanın gittiğini art arda iki denetimde (en geç iki dakikada) görünce kaydını kaldırır
    ve temiz çıkışla biter; neden günlükte ve denetim kaydında yazar.
  - Ölçüt: uygulaması gitmiş bir kayıt, servis o an çalışmıyorsa sonraki oturum açılışında kendini ve launchd'deki
    işini kaldırır; launchd onu yeniden denemez.
  - Ölçüt: güncellemenin `Contents` takası, uygulamanın üstüne sürüklenen yeni sürüm ve o an takılı olmayan bir diskteki
    uygulama kaydı kaldırmaz. Veri klasörü her durumda yerinde kalır.

## F19 — Yapılacaklar

Veri kalitesi · Çekirdek

- **Liste**
  - kategorisiz ("Belirsiz") işlemler; sık görülen işyerleri önce,
  - eşleşmeyen kanıtlar ve faturalar,
  - doğrulanmayan ekstreler,
  - eksik belgeler (hangi hesap, hangi dönem; bankanın indirme sayfasına bağlantı),
  - işlenmeyen belgeler,
  - eşi bulunamayan düzeltmeler,
  - okuyucu alarmları.
- **Çözüm:** her madde için tek tıkla bir yol vardır: kural ekle, belge yükle, yok say, Claude'a ver.
- **Toplu işlem:** maddeler kutularıyla seçilir. Bir türün kutusu o türün bütün maddelerini, listenin kutusu
  listelenen her maddeyi seçer. Seçilenler tek adımda yok sayılır ya da listeye geri alınır; "Geri al" hepsini birden
  geri getirir. Seçim çubuğu seçim varken ekranın üstünde kalır. Başka bir tür ya da yok sayılanların gösterilmesi
  seçimi sıfırlar.
- **Panoda:** yapılacakların sayısı görünür.

## F20 — Dışa aktarım ve yedek

Çekirdek (işaretliler V1+)

- **Dışa aktarımlar**
  - CSV: `;` ayraçlı, ondalık ayracı virgül; Türkçe Excel'de doğrudan açılır.
  - XLSX: MVP sayfaları ve yeni bir kesinlik sütunu. Sayfalar: Değerlendirme, Düzenli ödemeler, Alışkanlıklar, Ay
    Sonu, Kapanış, İşlemler, Aylık özet, Gereklilik, Gelir-gider, Belge kontrolü.
  - Tek dosyalık HTML rapor: MVP raporu, CSP `default-src 'none'`.
  - Ay sonu sayfaları.
- **Yedek:** her gün kendiliğinden alınır ve 14 gün saklanır; elle de alınıp geri yüklenebilir. Ayda bir en yenisi
  geçici bir klasöre geri yüklenip denenir.
  - Ölçüt: deneme yalnızca yedek bütün olarak geri yüklenemiyorsa geçmez; ne bulunduğu Ayarlar'da ve Sistem'de yazar.
  - Ölçüt: belgeler baştan okununca çıkan fark yedeği geçersiz saymaz. İlk seferki gibi okunamayan belge okuyucusunun
    uyarısıdır: bir kez söylenir, kullanıcıdan bir şey istemez.
  - Ölçüt: geçmeyen denemeden sonra alınan ilk yedek, bozulmuş asılları arşivdekiyle değiştirir ve hemen denenir.
- **V1+:** uygulama düzeyinde şifreli, taşınabilir yedek. **Sonra:** düz metin muhasebe dışa aktarımı (hledger,
  beancount).

## F21 — Güncellemeler

G4, G6 · Çekirdek · [K29](requirements.md#kararlar), [ADR-0022](../adr/0022-releases-and-updates.md)

- **Yayın:** bir sürüm etiketinde "Paketler" iş akışı üç sistemin kurulum paketini ve güncelleme dosyasını, eklentinin
  mağaza paketini bir GitHub sürümüne koyar. Notu `CHANGELOG.md`'nin bölümüdür; bildirge her dosyanın boyutunu ve
  SHA-256'sını yazar ve Ed25519 ile imzalıdır.
  - Ölçüt: kurulan program servisi başlatıp yanıt vermiyorsa ya da güncelleme dosyası kurulu programın açacağı gibi
    açılmıyorsa sürüm yayımlanmaz.
  - Ölçüt: imzalayan sır programın güvendiği anahtar değilse sürüm yayımlanmaz.
  - Kurulum paketleri sürüm numarası olmayan adlarla yayımlanır (`iplikci-nedim-macos-aarch64.dmg`): son sürümün paketi
    hep `releases/latest/download/<ad>` adresindedir ve eklenti oraya götürür
    ([ADR-0024](../adr/0024-extension-leads-to-download.md)). Ölçüt: eklentinin sunduğu bir sistemin paketi eksikse
    sürüm yapılmaz; eklentinin deposu ve paket adları programınkilerle aynıdır (test edilir).
- **Denetim:** servis üç saatte bir son sürümün bildirgesine bakar; bilgisayar uyurken kaçan denetim uyanınca bir kez
  yapılır. "Şimdi denetle" her zaman bakar. v1.0.11'den önce günde bir, 05.00'te bakıyordu ve "Önce bana sor"dayken
  öğleden sonra çıkan sürüm ertesi güne dek görünmüyordu.
  - Ölçüt: imzası programın taşıdığı anahtarla doğrulanmayan bildirgeye inanılmaz; sorun Ayarlar'da yazar.
  - Ölçüt: yalnızca daha yeni bir sürüm "yeni" sayılır; eski bir bildirge sürümü geri döndüremez.
  - Ölçüt: ayar "Denetleme" iken GitHub'a hiç sorulmaz (demo veri klasörü böyle kurulur, testler ağa çıkmaz).
- **Kurulum:** ayar "Kendiliğinden kur" (varsayılan) ise yeni sürüm bulunur bulunmaz kendiliğinden kurulur. "Önce bana
  sor" ise Ayarlar dışında her ekranın üstündeki şerit ve Ayarlar'daki kart "Şimdi güncelle" ile kurmayı sorar. Önce bir yedek alınır (neden: güncelleme öncesi). Dosya bildirgedeki boyut ve özetle denetlenir, yeni
  sürüm yerine konmadan kendi Python'uyla açılıp sürümünü söyler; servis yeni sürümle yeniden başlar.
  - macOS: uygulamanın yolu değişmez, `Contents` tek adımda yer değiştirir.
  - Linux: yeni kopya `~/.local/lib/iplikci/<sürüm>`'e açılır, servis ondan başlar; eski AppImage en yeni kopyayı
    çalıştırır.
  - Windows: kurulum programı penceresiz çalışır, servisi kendisi durdurur ve uygulamayı tarayıcı açmadan yeniden
    açar.
  - Ölçüt: yeni sürüm açılınca sonucu söyler (hangi sürümden hangisine, ne zaman) ve eskinin dosyalarını kaldırır.
  - Ölçüt: açılmayan bir sürüm kendiliğinden iki kezden fazla denenmez; kullanıcı yine de kurabilir.
  - Ölçüt: elle kurulan kopya (uv tool, geliştirme kopyası) kendini güncellemez; yeni sürümü ve sayfasını gösterir.
  - Ölçüt: kurulum kuyruğa girdiği andan bitene dek "kuruluyor" diye görünür ve kurmayı sormaz. Kuyruktayken ya da
    sürerken ikinci bir kurulum eklenmez. Kurulum servisi yeniden başlatınca iş kuyruğundan başka iş alınmaz (test
    edilir; 1.0.10'da aynı sürüm iki kez kuruldu).
- **Arayüz:** Ayarlar'daki Güncellemeler kartı çalışan sürümü, son denetimi, yeni sürümü ve notunu, son kurulumu ve
  ayarı gösterir. Ayarlar dışındaki her ekranın üstündeki şerit kurulmayı bekleyen sürümü "Şimdi güncelle" ve "Neler
  yeni?" ile, süren kurulumu "kuruluyor" diye, elle kurulan kopyada sürümün sayfasıyla söyler. Ayarlar ekranı kartları
  her iki görünümde tek sütunda, aynı sırada dizer (kullanıcının isteği, 2026-11-23: iki sütun karışık görünüyordu); Sistem ekranı servis kartında yeni sürüm olup olmadığını söyler. `iplikci guncelleme` aynısını yapar.
- **Eklenti:** mağazadaki eklentiyi tarayıcı günceller; iş akışı yeni sürümünü mağazaya yükler (mağazadakinden yeni
  değilse yüklemez). Paketlenmemiş eklenti programla birlikte yenilenir. Eklenti mağazada herkese açık listelenir;
  ilk giden sürüm 0.9.0'dır.

## F22 — Eşitleme ve yedek

G6 · Çekirdek (isteğe bağlı) · [K33](requirements.md#kararlar), [ADR-0025](../adr/0025-sync-folder.md)

- **Açmak:** Ayarlar'daki "Eşitleme ve yedek" kartı bu bilgisayardaki eşitleme klasörlerini listeler: önce Google
  Drive'ınkini, sonra varsa iCloud Drive, Dropbox ve OneDrive'ınkini. Kullanıcı birini seçer (ya da bir klasörün tam
  yolunu yazar). Kart ne olacağını söyler; kullanıcı onaylayınca eşitleme açılır.
  - Klasörde veri kümesi yoksa bu bilgisayarın verileriyle başlatılır.
  - Varsa bu bilgisayar ona katılır. Kart klasördeki bilgisayarların adlarını gösterir.
  - Ölçüt: boş olmayan ve İplikçi Nedim'in işareti olmayan bir klasör reddedilir; program kullanıcının dosyalarının
    arasına yazmaz.
  - Ölçüt: işaret dosyası bulunamayan klasör (Drive çalışmıyor, klasör taşındı) kendiliğinden yeniden açılmaz; sorun
    kartta yazar.
- **Ne eşitlenir:** belgeler (asılları, adları, gelişleri, kaldırılmaları), notlar ve düzeltmeler, hesap adları,
  Claude'un notları, kategori ve bildirim kuralları, paylaşılan ayarlar (adlar, şirket adları, göndericiler, sessiz saat
  ve ayrıntı düzeyleri, kur sağlayıcıları). Port, e-posta bağlantısı, göndericinin denetlenmesi, MCP maskeleme,
  kanallar, yedekler, güncelleme biçimi ve eşitleme klasörü her bilgisayarın kendisinindir.
  - Ölçüt: ikinci bilgisayar katılınca belgeleri klasörden alır, okur ve aynı defteri çıkarır: aynı işlemler, aynı
    parmak izleri, aynı notlar (`tests/test_sync.py`).
  - Ölçüt: veritabanı klasöre konmaz; her bilgisayar yalnızca kendi alt klasörüne yazar.
  - Ölçüt: şirket belgesi klasöre gitmez; kaldırılan belgenin aslı klasörden de çıkar (çöp kutusuna).
- **Birleştirme:** aynı parça iki bilgisayarda değişirse sonraki değişiklik kazanır. Damga karma mantıksal saattir,
  bilgisayarların saat farkına bakmaz.
  - Ölçüt: silme yayılır.
  - Ölçüt: bir belgenin kaldırılması geri alınmaz.
  - Ölçüt: birleştirmenin sonucu sürümlerin geliş sırasına ve tekrarına bağlı değildir (özellik testleri).
  - Ölçüt: katılan bilgisayarın eski verisinden ötekilerde olmayanlar kalır; ikisinde de olanlarda klasördeki
    geçerli olur. Katılan bilgisayar öteki bir bilgisayarın durum dosyasını okuyana dek birleştirmez.
  - Ölçüt: klasöre ulaşılamazken ya da eşitleme kapalıyken yapılan değişiklik yapıldığı zamanla damgalanır; başka bir
    bilgisayarda sonra yapılan kazanır.
  - Ölçüt: bozuk ya da sahte bir parça alınmaz ve Ayarlar'da söylenir; yerine konamayan bir parça ötekileri
    bekletmez.
  - Ölçüt: eski bir yedek geri yüklenince bilgisayar klasörden yetişir; başka bir bilgisayara kopyalanan veri
    klasörü yeni bir kimlik alır.
- **Güncel akış:** servis dakikada bir ve her analizden sonra eşitler. Öteki bilgisayardan gelen değişiklik analizi
  yeniden yaptırır. Akış ve bildirim kutusu her bilgisayarda kendi analizinden çıkar. Öteki bilgisayardan gelen belge
  akışta "Yeni bir belge geldi" diye görünür.
  - Ölçüt: Telegram'ın ve e-postanın bildirimleri tek bilgisayardan gider; botu yalnızca o okur. O bilgisayar yarım
    saat görünmezse gönderebilen başka biri devralır ve öncekinin kaçırdığı bildirimleri yapar; kullanıcı "Bu
    bilgisayar göndersin" diyebilir. Kanalı tutmayan bilgisayarda bekleyen bildirim bırakılır, iki kez gitmez.
- **Durum:** kart klasörü, bu bilgisayarın adını (değiştirilebilir), son eşitlemeyi, gelmeyi ve klasöre gitmeyi
  bekleyen belgeleri, bilgisayarları (son görülme, sürüm) ve hangi kanalı kimin gönderdiğini gösterir. "Şimdi eşitle"
  ve "Eşitlemeyi kapat" düğmeleri vardır. Kapatınca klasör de veriler de olduğu gibi kalır.
  - Ölçüt: tur altı saat işini yapamazsa Pano'da uyarı çıkar ve `sync.failed` günde bir kez bildirilir.
- Komut satırı: `iplikci esitleme durum | yerler | ac KLASÖR [--ad AD] | kapat | simdi | buradan [telegram|eposta]`.

## F23 — Bugün ve ip

G7 · Çekirdek · [K35](requirements.md#kararlar), [arayüzün tasarımı](../tasarim.md)

- **Cümle:** sayfa, beklenen her şey ödenince ne kaldığını söyler ("Her şey ödenince 14.000 TL kalıyor") ve bir sonraki
  gelire kaç gün olduğunu, belgelerin hangi güne kadar geldiğini yazar.
- **İp:** ayı taşıyan son gelirden bir sonrakine kadar eldeki para, gün gün. Gelir katılır, ödeme ayrılır; altın teller
  sonraki gelirden önce en aza inince kalandır.
  - Sayılan, kullanıcının elindekidir: TL hesapları ile dövizin ve yatırımların bugünkü değeri. "Yalnız TL'ye bak"
    yalnızca TL hesaplarını sayar; tarayıcı seçimi hatırlar.
  - Belgelerin ulaştığı günler düz, sonrası kesiklidir. Tahmin F09'un öngörüsüdür, ikinci kez hesaplanmaz.
  - Kart borçları kartların sonraki son ödeme günlerinde düşer; aylık tutarları değişmez.
  - Ayı taşıyan bir gelir bilinmiyorsa önümüzdeki 30 gün çizilir ve sayfa bunu söyler.
  - Gelirin beklendiği gün ip o günde durur: "Geliriniz bugün bekleniyor."
  - Hiçbir hesabın bakiyesi belgelerde yoksa (önce kart ekstresi geldiyse) ip çizilmez, tutar da yazılmaz: sayfa elde ne
    olduğunun belgelerde olmadığını söyler ve ödenecekleri yine listeler.
  - Ölçüt: kendi hesapları arasındaki aktarma ipi oynatmaz; TL için satılan döviz de.
  - Ölçüt: TL hesapları yetmiyorsa ama döviz yetiyorsa hangi hesaptan ne kadar bozdurulacağı yazar.
- **İpin üstündeki gün** farenin ya da klavyenin okuyla oynatılır: o gün elde ne vardı, ne olacak.
- **"Bir şey alsam yeter mi?"** tutarı, günü ve nasıl ödeneceğini (hesaptan, karttan, taksitle) sorar; ip ona göre
  yeniden çizilir. Hiçbir şey saklanmaz.
- **Altında:** sizden beklenenler (F24), sonraki gelire kadar ödenecekler (geciken "12 Kasım’da bekleniyordu", bir
  payı sayılan kart "tamamı 25.000 TL" diye), son hareketler, bu ayın harcaması önceki ayların aynı günleriyle.
  - Ödenecekler hesaplardan çıkanlardır. Kartlardan geçecek düzenli ödemeler ayrıca söylenir, sayısı ve toplamıyla:
    ekstreleriyle ödenirler (`on_cards`). Hesaptan beklenen ödeme yoksa başlık "hesabınızdan" der.
  - Bu ay, belgeleri karşılaştırmaya yetmiyorsa her zamankiyle kıyaslanmaz ([yorum
    kuralları](../domain/interpretation.md)); şimdiye dek görünen harcama yazar.
- **İlk gün:** belge yokken tek bir iş vardır, "Belge ekle"; ne olacağı üç satırda yazar. Sihirbaz (F17) kendiliğinden
  açılmaz, Ayarlar'dadır.
- **Geniş pencerede ip yatar, telefonda sarkar:** ödemeler sarkan ipin yanında kendi günlerinde durur.

## F24 — Sizden beklenenler

G7, G8 · Çekirdek

Program kullanıcıdan bir şey beklediğinde soru olarak sorar; en acili üsttedir, aynı anda biri açıktır, yanıtlanan gider.

| Soru | Ne zaman | Yanıtlar |
|---|---|---|
| Adınızı bankalar nasıl yazıyor? | Hareket var, ayarlarda ad yok | adı yazmak |
| … için son gün … | Üç gün içinde kullanıcının yapacağı ya da son günü geçip belgelerde görünmeyen ödeme (ekstre, fatura; ekstrede her zamanki payını ödemiş olandan istenmez) | ödedim, karta bak |
| Bir şey durdu | E-posta alımı, eklenti, yedek ya da eşitleme çalışmıyor | oraya git, yarın yeniden sor |
| Bitirdiğiniz … yine para çekti | Bitti denen ödeme son 30 günde yine geldi | iade isteyeceğim, yeniden başlattım |
| … iki kez çekmiş olabilir | Aynı yer aynı gün aynı tutarı iki kez aldı (100 TL ve üstü; süren aboneliklerin satırları sayılmaz) | ikisi de doğru, iade isteyeceğim |
| … iadesi geldi mi? | "İade isteyeceğim" dendikten 15 gün sonra ya da iade gelince | geldi, bekliyorum, vazgeçtim |
| … her ay mı ödüyor? | Ayı taşıyan bir gelir bilinmiyor ve biri son iki ayda da ödedi (hesabın belgeleri iki aydan yeniyse bir kez) | evet, hayır |
| "…" neydi? | Hiçbir kuralın tanımadığı yer | bir tür seçmek |
| Öbür yapılacaklar (F19) | eksik belge, görünmeyen dekont, okunamayan belge… türü birlikte | göster, belge ekle, böyle kalsın |

- Ölçüt: yanıt sorunun anahtarıyla serviste saklanır: başka tarayıcıda da yanıtlıdır, "Geri al" onu geri getirir. Her
  sorunun anahtarı kendinindir (aynı kartın sonraki ekstresi, aynı şeyin yeniden durması yeni bir sorudur); yanıtlanan
  bir soru arkasındakini saklamaz.
- Ölçüt: tür seçilince kural, o yerin hareketlerini ve yalnızca onları tutan desenle yazılır (F15).
- Ölçüt: "Geri al" yalnızca o yanıtı geri alır: arada yazılan başka kurallar durur, beklenen iadenin günü değişmez.
  Kural dosyası yazılmadan önce anlamıyla sınanır: geri alınanın dışında hiçbir kural değişmiş olamaz. Geri alınamazsa
  nedenini söyler.
- Bütün maddeler listesi `/yapilacaklar`'dadır.

## F25 — Hareketler ve yazılanı anlayan arama

G2, G7 · Çekirdek

- **Cümle ve yıl:** bulunan hareketlerin ne kadar getirdiği ve götürdüğü; üstte on iki ayın çizgisi: gelen yukarı, giden
  aşağı. Bir aya basınca liste o aya iner.
- **Arama kutusu** yazılanı anlar: ay ve günler ("kasım market", "geçen ay", "son 30 gün"), tutar ("2000 üstü", "500 ile
  1000 arası") ve hareketin ne olduğu ("gelenler", "taksit", "kenara"). Virgül parçaları ayırır, tırnak yazıldığı gibi
  arar (F04). Sözler `rules/search.yaml`'dadır, kodda değil. "2025 TL" bir yıl değil tutardır; içinde bu sözlerden biri
  geçen adlar ("gelir idaresi") aynı dosyanın `adlar` bölümündedir ve yazıldığı gibi aranır.
  - Ölçüt: kutu ne anladığını yazar ("Ekim 2026 + “market”") ve aynı sözleri yazıldığı gibi aramayı önerir.
  - Ölçüt: aynı arama eski listede, CSV'de ve saklanan aramalarda da aynı hareketleri verir.
- **Kendi hesaplar arası aktarma bir kez görünür** ve öteki hesabın adını taşır; kenara konan ya da kenardan kullanılan
  kısmı yazılır.
- **Bir hareket** listenin yanında (telefonda sayfa olarak) açılır: ne sayıldığı ve neden, belgedeki satırı, öncekiler,
  not. "Değiştir" o yeri bundan böyle ya da yalnız o hareketi değiştirir. Etiket, gereklilik, bölme ve bankanın yazdığı
  "Daha fazlası" altındadır.
- **Birkaçı birden:** listeden seçilen hareketlere tür ya da etiket verilir; "Geri al" her birine kendi önceki türünü ve
  etiketlerini geri verir (`POST /api/transactions/take-back`). Seçim o listenindir: arama değişince kalkar.
- **Gelecek:** önümüzdeki 30 günün ödemeleri aynı listenin üstünde açılır; 60 günün takvimi (F09) oradan gider.

## F26 — Aylar, Hesaplar, Düzenli, Belgeler ve Ayarlar

G7 · Çekirdek

- **Aylar:** biten en yeni ay açılır. Gelen, gittiği yerlere düşer; her birinin yanında alışılandan farkı yazar; kalan
  altın olarak sürer. Altında değişenler, bu ay görünmeyen düzenli ödemeler, yapılabilecekler ve ne bırakacakları, en
  büyükler ve ayın belgelerinin durumu (F11). "Uzun dönem" F10'dur.
- **Hesaplar:** borçlar çıkınca kullanıcının olan (TL, euro, dolar ya da gram altın olarak), her hesap bir demet. Liste
  üç taraftır: her gün için, kenarda, kart ve krediler. Neredeyse boş ve kapanmış hesaplar katlıdır. Bir hesap türüne
  özel bilgisiyle açılır (F07): kartın borcu ve taksitleri, vadelinin günde ne kazandırdığı, altının değeri.
  - Hiçbir hesabın bakiyesi belgelerde yoksa sayfa yalnızca kart borcunu söyler. Borç, belgelerde olmayan bir parayla
    karşılaştırılmaz; İplikçi Nedim de o zaman "borçlarınız paradan fazla" demez.
- **Düzenli:** ayın ne kadarının baştan belli olduğu; ödemeler türlerine göre günleriyle. Bir ödeme ancak kendi hesabının
  belgeleri o günü geçince "görünmedi" olur. Yanında son bir yılın zamlarının aya ne kattığı. "Bitti" bir basıştır ve geri
  alınır.
- **Belgeler:** her hesabın belgeleri bir ip; belgesi eksik günlerde ip kopuktur ve kopuğa basınca belge eklenir. Yanında
  sırada hangi belgenin geleceği ve onu bankanın mı göndereceği, kullanıcının mı indireceği. Bir belge kendi sayfasında:
  neyi kapsadığı, nasıl geldiği, tutarlılığı ve kendisi.
- **Ayarlar:** her satır nasıl ayarlı olduğunu söyler ve yerinde açılır; adres açık satırı taşır (`?acik=`). Bildirim
  kanalları ve uyarılar anahtardır, basılınca kaydedilir. Program → Arayüz satırında "Eski arayüze dön" durur.
- **Haberler:** çan, bildirim kurallarının söylediklerini gün gün açar; her haber konusuna götürür, görülen "yeni"
  olmaktan çıkar.
- Ölçüt: ipin her sayfası iki temada, 1440 ve 390 pikselde axe'ın WCAG 2.2 AA denetiminden geçer ve yana taşmaz
  (`e2e/tests/thread`).
- Ölçüt: eski arayüzün her adresi ipte aynı konuyu açar (`web/src/thread/routes.test.tsx`).

## MVP eşitlik listesi

Sürüm 1.0'dan önce bunların hepsi İplikçi Nedim'de çalışmalıdır. MVP 2026-10-31'de emekliye ayrıldı; bu liste onun
yaptığı her şeyin V1'de de olmasını güvenceye alır.

- [x] **Belge okuma:** MVP'nin bütün okuyucuları ve doğrulama kuralları; macOS'ta OCR; şifreli PDF ve bozuk zip
  "okunamadı" olur; şirket belgesi tanınır. (Aşama 2: 17 okuyucu eklentidir; her birinin sahte belgeleri ve testi
  vardır.)
- [x] **Kopyalar:** aynı sha256 ve aynı ekstre anahtarı kopya olarak tanınır; gelen kutusu planı ve uygulaması
  çalışır. (Aşama 1: aynı baytlar belgenin yeni bir gelişi olur; aynı ekstrenin başka bir dosyası kopyası olarak
  saklanır ve defterde birleşir.)
- [x] **E-posta:** kutu salt okunur; DMARC; okuma konumu; partiler. (Aşama 3: IMAP `EXAMINE` ve `BODY.PEEK[]` ile;
  konum veritabanında; bir alım en çok 300 ileti. Tarayıcı eklentisi de aynı güven kuralından geçer.)
- [x] **Otomatik çalışma:** e-posta, gelen klasörü ve bildirim (artık servisin içinde). (Aşama 3: e-posta ve gelen
  klasörü servisin içinde. Aşama 5: bildirimler de servisin işi; her yenilemeden sonra ve beş dakikada bir gider.)
- [x] **Rapor bölümleri**
  - süzgeçler; özet kutuları;
  - değerlendirme ve strateji (öne çıkanlar, adımlar, bütçe);
  - varlıklar ve borçlar; ay sonu kartı;
  - aylık giderler (tablo görünümü ısı haritası); gereklilik; alışkanlıklar;
  - gelir ve gider; tahmin; kategoriler; en çok harcanan yerler;
  - düzenli ödemeler ve taksitler;
  - işlemler tablosu ve CSV; veri kaynakları ve kapsam;
  - açık ve koyu tema.

  (Aşama 6: Değerlendirme ekranı raporun kartlarını İşlemler süzgeçleriyle taşır; varlık tablosu Döviz'de, hesap
  türlerinin toplamları Hesaplar'da, işlemler aynı süzgeçlerle İşlemler'de ve CSV olarak. Bilerek farklı olanlar:
  bir kategori ya da işyeri adı ekranı süzmez, satırlarını İşlemler'de açar (ekranı süzgeç çubuğu süzer); düzenli
  ödemeler kartı süzgeçlerden bağımsızdır, tamamı Düzenli ödemeler ekranındadır; ortalama kutusunda 24 aylık küçük
  çizgi yoktur, aylar aylık giderler kartındadır. Ekran raporun tek uzun sayfası yerine beş bölümdür: Özet,
  Harcamalar, Gelir, varlık ve borç, Önümüzdeki aylar, İşlemler ve veriler.)
- [x] **Ay sonu:** durumlar, sayfalar, bildirimler; tek bir ayın ayrıntısı. (Aşama 6: `/ay-sonu` ve `/ay-sonu/:ay`,
  ayların betiksiz sayfaları dışa aktarılır; "Ay bitti", "Ay kapandı" ve "Ay kontrol gerektiriyor" bildirimleri
  Aşama 5'te geldi.)
- [x] **Çıktılar:** CSV, XLSX sayfaları, tek dosyalık HTML. (Aşama 3 ve 6: rapor, CSV, Excel ve ay sonu sayfaları
  Sistem ekranında indirilir; İşlemler ve Değerlendirme süzdüklerini CSV olarak verir.)
- [x] **Kurallar:** `kategoriler.yaml` yapısı ve bölümleri; MCP ile düzenleme, yedek, fark ve etkilenen işlemler.
  (Aşama 6: Kurallar ekranı aynı yapı ve bölümlerle. Aşama 7: `add_rule`, `mark_ended` ve `write_rules` önce kural
  dosyasının farkını ve kategorisi değişecek işlemleri gösterir; onaylanan plan uygulanınca önceki dosya geçmişe
  alınır, yanıt yedeğin adını verir.)
- [x] **MCP:** MVP'nin 16 aracı. (Aşama 7: aynı adlarla, resmî SDK'yla; yanlarında Aşama 4–5'in 5 aracı ve
  ADR-0011'in 10 yeni aracı.)
- [x] **Güvenlik:** CSP; çerez akışı; Host ve Origin denetimleri; salt okunur e-posta; şifre yalnızca anahtar
  zincirinde. (Aşama 3: servisin kapısı ADR-0007'deki gibi; testleri var.)
- [ ] **Diğer sistemler:** Linux ve Windows'ta çalışma (OCR hariç); çöp kutusu davranışı.
- [x] **Doğrulama tabanı:** MVP'nin ölçütleriyle çalışır. Demo çalışma alanının altın tabanı tutar; gerçek belgelerin
  tabanı gerilemez (bkz. [yol haritası](roadmap.md#kurallar)). (2026-11-15: 1.0.0'ın kodu gerçek veri klasörünün bir
  kopyasında bütün belgeleri yeniden okudu; taban kayıtlı tabanla aynı.)

## Kapsam dışı ve sonraya kalanlar

| Konu | Durum |
|---|---|
| Şirket belgeleri | Kapsam dışı (kalıcı kural). |
| İnternet şubesine otomatik giriş, ekran kazıma | Önerilmiyor. |
| Açık bankacılık | Kapsam dışı. |
| SMS | Sonra (araştırılacak). |
| Hane ya da birden çok kullanıcı | Sonra. |
| Birden çok posta kutusu | V1+. |
| Gmail API (OAuth) | Araştırılacak. |
| Menü çubuğu simgesi | Sonra. |
| Web Push | Şimdilik gerekmiyor (K5). |
| Yapay zekâ asistanı, strateji uzmanları | V2. |
