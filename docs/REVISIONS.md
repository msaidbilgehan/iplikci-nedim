# Revizyonlar

İplikçi Nedim'in (İngilizce alternatif adı Money-Grubber) revizyonları: her revizyonun gereksinimleri ve kararları
kendi klasöründe, fikirler ve karar bekleyen sorular [`BRAINSTORM.md`](BRAINSTORM.md)'de.

| Revizyon | Konu | Durum | Belge |
|---|---|---|---|
| V0 | MVP `gider-analizi`: banka belgelerini okuyan, doğrulayan, yorumlayan yerel komut satırı programı, web paneli ve MCP sunucusu | 2026-10-31'de emekliye ayrıldı (K17) | Depo dışında, veri klasöründeki arşivde: `archive/mvp/CLAUDE.md` ve `README.md` |
| V1 | Tam teşekküllü kişisel finans analizi ve gelir-gider yorumlama platformu | Aşama 0–6 (v0.1.0–v0.7.0), arayüzün sadeleşmesi (v0.7.1), resimlerle anlatan Pano (v0.7.2), açık sekmeye ulaşan güncellemeler (v0.7.3), içeriğinden tanınan belgeler (v0.7.4), Belge ekle ekranı (v0.7.5), belgelerle denetlenen bildirimler (v0.7.6) ve Aşama 7 (MCP, v0.8.0), Aşama 8 (Döviz, v0.9.0), enflasyondan arındırmanın kartı (v0.9.1), İplikçi Nedim'in sözleri (v0.9.2), düzeltmeler (v0.9.3), grafiklerden işlemlere giden kısayollar (v0.9.4), kuralların yerinde düzeltmeler (v0.9.5), transferin karşılığını önce arayan defter (v0.9.6), sayıldığı yeri de değiştiren tek satırlık düzeltmeler (v0.9.7) üç ödeme isteyen dönemsel seriler (v0.9.8), Ay sonu'yla aynı Kalan (v0.9.9), kapanmayan ayı söyleyen Pano (v0.9.10), yazdığı bankaya eşleşen havaleler (v0.9.11), eksiye düşemeyen hesaplar (v0.9.12), Telegram'dan eklenen belgeler (v0.9.13), Gmail'de okunan iletilerle TEB'in hesap cüzdanı (v0.9.14) başkasının parasını kendi aktarması saymayan defter (v0.9.15) uygulamadan paylaşılan dekontlarla düzelen TEB cüzdanı (v0.9.16) İş Bankası'nda hesaplar arası aktarma (v0.9.17) neyle ilgili olduğunu söyleyen bildirimler (v0.9.18) ve GitHub'da yayımlanan, kendini güncelleyen sürümler (v0.10.0), biten ayı hemen anlatan Pano ve İşlemler'in dönem süzgeci (v0.10.1), neyi beklediğini söyleyen kapanmamış aylar (v0.10.2), ekstreden okunan kesim günleri (v0.10.3), virgülle birkaç şeyi birden arayan arama kutusu (v0.10.4), İplikçi Nedim'de duran Claude hafızası (v0.11.0), herkese açık depoya bakan güncelleme denetimi (v0.11.1) uygulandı ve ilk herkese açık sürüm 1.0.0 yayımlandı (2026-11-15, macOS), tarayıcı eklentisi Chrome Web Store'da (v1.0.1), Google Drive üzerinden eşitleme ve yedek (v1.1.0), baştan tasarlanan arayüz (v1.3.0); sırada süreye bağlı koşulların denetimi ile Windows ve Linux denemeleri var | [`v1/requirements.md`](v1/requirements.md), [`v1/architecture.md`](v1/architecture.md), [`v1/features.md`](v1/features.md), [`v1/roadmap.md`](v1/roadmap.md), [`v1/migration.md`](v1/migration.md) |
| V2 | Finansal strateji uzmanları ve yapay zekâ asistanı | Gelecek (V1'den sonra) | [`v2/requirements.md`](v2/requirements.md) |

## Değişiklik kaydı

- 2027-01-01 (90) — Sağlam yedeğin yanlış alarmı (v1.3.1):
  - [Mimari](v1/architecture.md), "Yedek" ve §13: aylık prova yedeğin bütün olarak geri yüklendiğini ölçer; belgeler
    baştan okununca çıkan fark okuyucunundur (`parser.format_alarm`, `reread`). Geçmeyen provadan sonraki ilk yedek
    deposundaki bozuk asılları onarır ve hemen denenir. [Özellikler](v1/features.md) F20 bunları ölçüt olarak yazar.
  - [Banka biçimleri](domain/bank-formats.md), TEB: OCR'ın hücreleri dikey ortalarıyla satır olur (ölçülen değerlerle);
    macOS güncellemesi okuyuşu değiştirir.
  - [ADR-0014](adr/0014-event-log-and-jobs.md): temizlik süren dönemin işini unutmaz.
  - Kullanıcı 1 Ocak'ta gelen "Geri yükleme provası geçmedi; yedekler denetlenmeli" bildirimini sordu. Yedekte eksik ya
    da bozuk bir şey yoktu: 27 Aralık'ta kurulan macOS 27.3.1, sayfa resmi olarak gelen bir TEB ekstresinin bir hücresini
    daha yüksek çizmiş, satır ikiye bölünmüştü. Aynı hata, TEB'in ocakta kesilecek ekstresini de doğrulanmaz yapabilirdi.
    Prova o sabah iki kez de çalışmıştı.
  - Aynı gün tabana bakılırken bulundu: Vakıfbank'ın e-cüzdanı açılıştan beri bütün günleri kapsıyor sayılıyordu, oysa
    son üç ayı listeler. [Defter kuralları](domain/ledger.md): aynı günlerin iki dosyasından karşı tarafı daha çok yazan
    tutulur, hangisi önce gelirse gelsin.

- 2026-12-26 (89) — Arayüz baştan tasarlandı (v1.3.0, [K35](v1/requirements.md#kararlar)):
  - [ADR-0027](adr/0027-two-interfaces.md) eklendi: tek derleme, iki kök; önceki arayüz Ayarlar'dan geri açılır.
    [Arayüzün tasarımı](tasarim.md) kuralları tek sayfada tutar.
  - [Özellikler](v1/features.md): F23 (Bugün ve ip), F24 (sizden beklenenler), F25 (Hareketler ve arama) ve F26 (Aylar,
    Hesaplar, Düzenli, Belgeler, Ayarlar) eklendi; "Ortak kurallar" önceki arayüzündür.
    [Mimari](v1/architecture.md): `/api/in-hand`, `/api/questions`, `/api/transactions/summary` ve arayüzün iki kökü.
  - [Yorum kuralları](domain/interpretation.md): öngörü, kart ödemelerini kartların beklenen son ödeme günlerinde sayar;
    beklenen her ödeme bir hesaptan düşülür (belgede yazmıyorsa en çok ödeme yapılandan), gününde görünmeyen on gün
    gecikmiş sayılır; ekstrenin istediği, ödendiği görünene dek borçtur. F09 bunları ölçüt olarak yazar.
  - [Defter kuralları](domain/ledger.md): "Hangi kart ödendi" tek yerde yanıtlanır; kartın bankasına, ekstresinin
    istediği tutarda yapılan aktarma o kartın ödemesidir; dökümü gelmeden bozdurulan döviz iki kez sayılmaz. Bu üçü ve
    öngörünün son kuralları, her hareketi bilinen evlerle yapılan son gözden geçirmede çıktı.
  - Defter kuralları, "İşlem türleri": karşı tarafın adını yazan satır transferdir, notundaki "faiz" ya da "kart
    ödemesi" bankanın sözü sayılmaz ([Garanti'nin satırları](domain/bank-formats.md)). Yorum kuralları: kesilmiş ama
    gelmemiş ekstreye yapılan ödeme kartta alacak değildir. İkisi 2026-12-15'te bulunmuştu; yeni sayfalar tam bu
    rakamlarla açılıyor.
  - Yorum kuralları: kartta duran para sonraki ekstresinden düşülür; süren ay, belgesi gelmemiş günler her zamanki
    harcamanın onda birinden fazlasını taşıyorsa karşılaştırılmaz.
  - Geri almak yalnızca o değişikliği geri alır (F15 ve F25; `take_back`, `/api/transactions/take-back`).
  - README yeni arayüzü anlatır; resimleri demonun kendi gününde çekilir. [Geliştirici rehberi](gelistirme.md) iki
    arayüzü ve resimlerin düzenini söyler.
- 2026-12-25 (88) — Biten ay bitmiş görünür (v1.2.8):
  - [Yorum ve ay sonu kuralları](domain/interpretation.md), yeni "Biten ay" bölümü: `waiting` ayın etiketi "Bitti";
    eklenecek kısmın önceki tam aylarla ölçülmesi (`month_end.Rest`) ve neredeyse tam ay (`nearly_complete`).
    Kapanma kuralı, `month.closed` olayı, ortalamalar ve taban değişmedi.
  - [Özellikler](v1/features.md): grafiklerin ortak kuralı, F04 (kutu yerine satır), F06 (hikâye ve aylar grafiği) ve
    F11 (durumlar, hesapların "Tamam"ı). [Mimari](v1/architecture.md): `nearly_complete` alanı.
    [ADR-0020](adr/0020-bridge-sayings.md) notu ve README'nin "şimdilik" sorusu aynı kurala uyarlandı.
  - Kullanıcı Kasım bittiği hâlde neden iki ayın birden açık durduğunu sordu. Yalnızca cümlenin değişmesi
    önerilince İşlemler'in kutusunu, ay sayfasını ve Pano'nun soluk sütununu gösterdi: ay her yerde bitmemiş
    görünüyordu.

- 2026-12-25 (87) — Hareketsiz kartın boş ekstresi (v1.2.7):
  - [Defter kuralları](domain/ledger.md), "Kapsama ve tam aylar": durgun kartın ekstresi şart değildir, ama banka boş
    bir ekstre çıkarabilir. [Yorum kuralları](domain/interpretation.md), [özellikler](v1/features.md) F11 ve
    [banka biçimleri](domain/bank-formats.md), QNB aynı bilgiyle düzeltildi.
  - 1.2.6 çıktıktan sonra kullanıcı, hareketsiz QNB kartının Aralık'ta kesilen boş ekstresini gönderdi. 1.1.4'ten beri
    yazan "banka düzenlemez" varsayımının yanlış olduğu böyle görüldü; İş Bankası'nın da böyle bir ekstresi vardı.

- 2026-12-25 (86) — Banka çıkarmadan istenmeyen ekstre (v1.2.6):
  - [Yorum ve ay sonu kuralları](domain/interpretation.md), "Beklenen belgeler": ekstre kesimin ertesi günü vardır;
    kullanıcıdan yalnızca ortada olan ve kendiliğinden gelmeyecek belge istenir; beklenen ekstre kesim günüyle
    adlandırılır.
  - [Defter kuralları](domain/ledger.md), "Kapsama ve tam aylar": durgun kartın indirilecek bir ekstresi yoktur.
  - [Özellikler](v1/features.md), F02, F06 ve F11; [ADR-0021](adr/0021-telegram-documents.md): botun, zaten arşivde
    olan bir kart ekstresine yanıtı.
  - Kullanıcı Garanti kartının Kasım ekstresini verdiği hâlde Ay sonu'nun hâlâ beklediğini gördü. Beklenen, o gün
    kesilen bir sonraki ekstreydi: 1.2.3'ün "Henüz kesilmedi"si kesim günü başlarken kalkmış, ekran henüz
    çıkmamış bir ekstreyi istemişti; bot da elindekini yeniden gönderen kullanıcıya neyin beklendiğini
    söylememişti.

- 2026-12-23 (85) — İki İş Bankası hesabı arasındaki havalenin dekontu (v1.2.5):
  - [Banka biçimleri](domain/bank-formats.md), İş Bankası: e-Dekont'un iki düzeni; havalede kullanıcının tarafını
    belgeyi açan ad söyler.
  - [Defter kuralları](domain/ledger.md), "Kanıtlar": dekontun ücreti, ekstrenin aynı günkü ücret ve vergi
    satırlarının toplamıyla da eşleşir. "Kopyalar": iki dökümün eşit satırla anlattığı gün, karşı tarafı adıyla
    yazandan sayılır.
  - [Okunan belgeler](desteklenen-bankalar.md): e-Dekont bir FAST'in, EFT'nin ya da havalenin belgesidir.
  - Kullanıcı yaptığı havalenin e-postayla gelen dekontunun okunamadığını gördü ve bakılmasını istedi. Aynı denetimde
    bir gün önce eklenen kısa bir dökümün eski satırlardan adları ve bir etiketi düşürdüğü görüldü.

- 2026-12-22 (84) — Hareketsiz hesabın cüzdanı (v1.2.4):
  - [Banka biçimleri](domain/bank-formats.md), TEB: hareketsiz dijital hesap cüzdanı boş dökümdür; okunamayan
    satırlar "hareket yok" değildir; üstteki bakiye raporlama gününe aittir.
  - Kullanıcı Kasım'ın kalan belgelerini gönderdi. Altın hesabının aylık cüzdanı "biçim algılanmadı" diye geri
    döndü: hesapta hiç hareket olmadığı için okuyucu belgeyi atıyordu.

- 2026-12-22 (83) — Henüz kesilmemiş ekstre ve okunmayan transfer dekontları (v1.2.3):
  - [Okunan belgeler](desteklenen-bankalar.md): TEB'in bankalararası para transfer dekontu ve İş Bankası'nın
    e-Dekont'u; hesap dökümünün alıcıyı yazmadığı, dekontun yazdığı notuyla.
  - [Banka biçimleri](domain/bank-formats.md), Garanti: dökümün aralığı indirildiği günde bitiyorsa üstteki
    "Bakiye" en yeni satırın bakiyesidir ve ikisi karşılaştırılır; tek hareketli bir dökümün tek kontrolü budur.
  - Kullanıcı Kasım'ın neden hâlâ kapanmadığını sordu, Garanti kartının Kasım ekstresini iki kez gönderdi ve yine
    "Bekleniyor" yazdığını gördü. Beklenen, ayın son günlerini taşıyan ve 25 Aralık'ta kesilecek ekstreydi. Aynı
    denetimde 16 Aralık'ta gönderdiği altı dekontun hiçbirinin okunmadığı görüldü.

- 2026-12-15 (82) — Eşitleme klasöründe çoğalan kopyalar (v1.2.2):
  - [ADR-0025](adr/0025-sync-folder.md), "Belgeler" ve "Turlar": Drive'ın adını değiştirdiği asıllar, bir bilgisayarın
    bir aslı ikinci kez koymaması ve yalnızca bulutta duran dosyalar (2026-12-15'in notu).
  - [Mimari](v1/architecture.md) §14: sonradan gelen hazır kurallar kullanıcının kendi kurallarına katılır.
  - Kullanıcı son durumu sordu. Eşitlemenin 6 Aralık'tan beri durduğu, Drive'da aynı belgelerin yüzlerce kopyası
    biriktiği ve bunu hiçbir bildirimin söylemediği görüldü.

- 2026-12-04 (81) — Vadeli hesaba gelen aktarma faiz sayılmıyor (v1.2.1):
  - [Yorum ve ay sonu kuralları](domain/interpretation.md), "Nakit akışı öngörüsü": vadeli hesabın faizi yalnızca
    bankanın işlediği faiz satırlarıdır; bir mevduatın bir yılda kazanabileceğinden fazlasını ödeyen satır oran
    söylemez.
  - [Banka biçimleri](domain/bank-formats.md), İş Bankası: hesaplar arası aktarmanın paranın girdiği tarafı
    ("HESAPTAN") da öbür hesabı ve sahibini yazar; hesap numarası açıklamada şubesiyle yazılır.
  - Kullanıcı Pano'daki 30 günlük öngörünün yüz milyonlarca liraya çıktığını gördü ve hata mı diye sordu.

- 2026-12-03 (80) — Altının değeri ve kartta duran alacak (v1.2.0):
  - [ADR-0026](adr/0026-gold-price-nbp.md) ve [K34](v1/requirements.md#kararlar): gram altının fiyatı Polonya Merkez
    Bankası'nın (NBP) açık API'sinden alınır; [ADR-0009](adr/0009-network-egress-policy.md)'un izin listesine
    `api.nbp.pl` girdi.
  - [Yorum ve ay sonu kuralları](domain/interpretation.md), "Varlıklar ve borçlar": altın NBP'nin fiyatıyla
    değerlenir; alacaklı kesilen ya da borcundan fazla ödenen kartın alacağı varlıktır.
  - [Özellikler](v1/features.md), F12; [mimari](v1/architecture.md) §15.
  - Kullanıcı finansal durum kontrolünde altının neden fiyatsız göründüğünü sordu; aynı kontrolde kartta duran
    alacağın hiçbir toplama girmediği görüldü.

- 2026-11-30 (79) — Birikim ve döviz de eldeki para (v1.1.6):
  - [Yorum ve ay sonu kuralları](domain/interpretation.md), "Toplamlar": Kalan gelen eksi gidendir, birikim onun
    içindedir. "Eksiye düşen hesap": TL hesapların toplamı ancak döviz ve yatırımlar da karşılamıyorsa uyarıdır.
  - [Özellikler](v1/features.md), Pano: aylar grafiğinde birikim sütunun yanında, yukarı doğru; "Önümüzdeki 30 gün"
    döviz ve yatırımlarla açılır, kırmızı uyarı yalnızca eldeki para yetmezse çıkar.
  - Kullanıcı Pano'da TL hesaplarının eksiye düşeceği uyarısını ve grafikte eksi yönde çizilen birikimi gördü:
    birikim ve döviz de eldeki para sayılmalıydı.

- 2026-11-30 (78) — Alacakla kapanan Garanti ekstresi ve Paracard iadesi (v1.1.5):
  - [Banka biçimleri](domain/bank-formats.md), Garanti BBVA: ödemeler borcu aşınca Bonus ekstresi "Dönem Alacağınız"
    yazar, satırların toplamı eksi işaretlidir; Paracard cetvelinde iade "DİĞER İŞLEMLERİNİZ" bölümünde, tutarın
    önünde artıyla ve kendi toplamıyla gelir. Kullanıcının bankaya e-postayla gönderttiği bir ekstreyi hiçbir
    okuyucu almıyor, eski bir Paracard cetveli de biçim alarmı veriyordu.

- 2026-11-30 (77) — Kullanılmayan kartın ekstresi ve e-postayla gelmeyen ekstreler (v1.1.4):
  - [Defter kuralları](domain/ledger.md), "Kapsama ve tam aylar": durgun kart (ödenecek bir şey bırakmayan, o günden
    beri hareketsiz kartın düzenlenmeyen ekstresi) ve bankanın e-postayla göndermediği ekstre.
  - [Yorum ve ay sonu kuralları](domain/interpretation.md), "Ay sonu kapanışı": durgun kartın günleri kapsanmış
    sayılır; bankanın e-postayla göndermediği ekstrenin notu.
  - [Özellikler](v1/features.md), F11: aynısı.
  - Kullanıcı biten bir ayın neden kapanmadığını sordu. Ay iki karta takılmıştı. Birinin son ekstresi sıfırdı ve
    kart o günden beri kullanılmamıştı, yani banka ekstre düzenlemeyecekti. Program ise ekstreyi bekliyordu. Öteki
    kartın ekstresini banka e-postayla göndermiyordu, ama program "e-postayla gelir" diyordu.

- 2026-11-24 (76) — Hesap kapandı (v1.1.3):
  - [Özellikler](v1/features.md), F07: "Hesap kapandı" işareti; günün sınırları, neyi değiştirdiği, geri alınması ve
    nereye taşındığı.
  - [Yorum kuralları](domain/interpretation.md): kapanan hesap toplamlara ve öngörüye girmez; ay sonu son belgesinden
    sonrasını beklemez.
  - [Defter kuralları](domain/ledger.md), "Kanıtlar": kapanan hesabın son listesinden sonraki dekontu `ekstresiz`dir.
  - [ADR-0025](adr/0025-sync-folder.md): kapanan hesaplar paylaşılan yeni bir türdür.
  - Kullanıcı bir hesabı kapattı ve programın, belgesi artık gelmeyecek hesabı 180 gün beklememesini istedi.

- 2026-11-24 (75) — Belgesi gelmeyen hesaptan çıkan para (v1.1.2):
  - [Defter kuralları](domain/ledger.md), "Transferler": gelen tarafı gönderen hesabı yazmayan kendi aktarmanız,
    aynı bankada onu ödeyebilecek tek hesaptan çıkmış sayılır; o hesabın bakiyesinden düşülür.
  - [Banka biçimleri](domain/bank-formats.md), TEB: gelen taraf gönderen hesabı yazmaz.
  - Kullanıcı, vadeli hesabındaki parayı başka hesabına aktardıktan sonra programın bunu kendisinin bilmesini bekledi.

- 2026-11-24 (74) — Hesabı adıyla yazan aktarma, değişen mevduat faizi (v1.1.1):
  - [Defter kuralları](domain/ledger.md), "Transferler": alıcı hesabı numarasıyla yazan satır yalnızca o hesabın
    gelen parasıyla eşleşir.
  - [Yorum kuralları](domain/interpretation.md), öngörü: vadeli hesabın faizi en son işlenen faizlerin oranıyla
    sürer; oran değişince hesabın notu söyler.
  - [Banka biçimleri](domain/bank-formats.md), TEB: iki TEB hesabı arasındaki aktarmanın iki tarafı ve Marifetli'nin
    düşen oranı.
  - Kullanıcının maaştan sonraki durum kontrolünde iki hata bulundu; kullanıcı onları doğru şekilde düzeltmemi istedi.

- 2026-11-24 (73) — Google Drive'da yedek, birden çok bilgisayar (v1.1.0):
  - [Gereksinimler](v1/requirements.md) K33: veriler Google Drive ile eşitlenir; program birden çok bilgisayarda
    çalışır, her birinde akış günceldir.
  - [ADR-0025](adr/0025-sync-folder.md): eşitleme klasörü. Veritabanı klasöre girmez; her bilgisayar kendi alt
    klasörüne yazar, parçalar karma mantıksal saatle birleşir; Telegram ve e-posta tek bilgisayardan gider.
  - [Mimari](v1/architecture.md) §3'ün "bulut eşitleme kapsam dışı" maddesi değişti; §6, §8, §9, §13, §14, §19, §20,
    §21, §25, §26, §27. [Özellikler](v1/features.md) F22.
  - Kullanıcı verilerin kaybolmaması için ücretsiz ve kolay bir yedek, birden çok bilgisayarda da sorunsuz çalışma
    istedi.

- 2026-11-24 (72) — Yapılacaklar'da toplu işlem (v1.0.14):
  - [Özellikler](v1/features.md) F19: işler kutularıyla seçilir; seçilenler birlikte yok sayılır ya da listeye geri
    alınır.
  - Kullanıcı, işleri tek tek seçip yok saymanın yorduğunu söyledi.

- 2026-11-23 (71) — Döküm indirildikten sonra gelen para (v1.0.13):
  - [Defter kuralları](domain/ledger.md), "Kanıtlar": bir hareket listesi son gününün bir anında alınır. Sonraki liste
    ertesi gün başlıyorsa ikisi buluşur. Bu durumda listelerin göstermediği, bakiyelerinin farkını kuruşu kuruşuna
    karşılayan kanıtlar `no_statement` olarak sayılır. Önceki listenin son ayı da sonrakinin açılış bakiyesiyle kapanır.
  - Kullanıcı, transferi gösteren belgeleri gönderdiği hâlde dekontun neden "Ekstrede görünmeyen kanıt" olarak
    kaldığını sordu.

- 2026-11-23 (70) — Her ay gelen gelir, vadeli hesap faizi ve sayılmayan gelirler (v1.0.12):
  - [Kategori kuralları](domain/categorization.md): `_düzenli_gelir` (ödeyen, aylık tutar, para birimi, gün).
  - [Yorum kuralları](domain/interpretation.md): "Bildirilen gelir". Öngörüde vadeli hesap faizi (faiz satırlarının
    onu kazandıran bakiyelere oranı), döviz hesaplarına beklenen gelir ve sayılmayan gelirlerin notu.
  - [Özellikler](v1/features.md) F06, F08, F09. Kullanıcı, gelir türündeki satırların öngörüde sayılması gerekmez mi
    diye sordu: üç ay dolmadan bir gelir hiçbir yerde sayılmıyordu.

- 2026-11-23 (69) — Yeni sürümü soran ekranlar ve öngörünün nedeni (v1.0.11):
  - [ADR-0022](adr/0022-releases-and-updates.md):
    - Denetim üç saatte birdir.
    - Kuyruktaki kurulum "kuruluyor" sayılır; ikinci kurulum eklenmez.
    - Kurulum servisi yeniden başlatınca iş kuyruğu başka iş almaz.
    - Not (2026-11-23): 1.0.10 "Önce bana sor"da hiçbir ekranda sorulmadı, "Kendiliğinden kur"da iki kez kuruldu.
  - [Özellikler](v1/features.md) F21: Ayarlar dışında her ekranın üstünde yeni sürüm şeridi; Ayarlar'da kartlar tek
    sütunda.
  - [Yorum kuralları](domain/interpretation.md), "Eksiye düşen hesap": TL hesapların toplamının uyarısı şunları
    söyler: gelir beklenip beklenmediği, toplamın en düşük hâli, döviz ve yatırımların bugünkü değeri. Döviz ve
    yatırımlar açığı karşılıyorsa uyarı kritik değildir.

- 2026-11-23 (68) — Birikim döviz, altın ve vadeli hesabı da sayıyor (v1.0.10):
  - [Yorum kuralları](domain/interpretation.md), "Ay sonu kapanışı": birikim, ayda birikime net giden paradır (BES ve
    yatırım ödemeleri, döviz ve altın alım-satımı, döviz, altın, vadeli ve yatırım hesaplarının giriş ve çıkışları);
    eksisi "birikimden kullanılan"dır. Gelir gideri karşılayıp birikim gelirin bıraktığını aşınca ay eksiyle bitmiş
    sayılmaz. Kullanıcı Pano'daki "BES, döviz, altın ve diğer yatırımlara ayrılan para"nın yalnızca BES'i saydığını
    gördü.
  - [Özellikler](v1/features.md) F06: birikimin parçaları ve satırları, birikimden kullanılan ay. [Banka
    biçimleri](domain/bank-formats.md), İş Bankası: "Ürün-Döviz Tipi" "Vadeli Hesap" ise hesap vadelidir.

- 2026-11-16 (67) — Bildirim kuralına not (v1.0.9):
  - [Mimari](v1/architecture.md) §14 ve [özellikler](v1/features.md) F13: kuralın `not`'u, her bildiriminin sonuna
    eklenen tek satırlık yazıdır. Kullanıcı, kart son ödemesinden önce döviz bozdurmayı İplikçi Nedim'in
    hatırlatmasını istedi; kurallar yalnızca olayı söyleyebiliyordu.

- 2026-11-16 (66) — Hareketsiz hesap özeti ve faizden kesilen vergi (v1.0.8):
  - [Banka biçimleri](domain/bank-formats.md), İş Bankası: hareketsiz dönemin özeti satır basmaz, yalnızca hazırlandığı
    andaki bakiyeyi yazar; günlük faizli hesap faizi brüt yazar, vergisini ayrı satırla keser. Kullanıcının e-postayla
    gelen dolar hesabı özeti doğrulanamıyor, doğrulama tabanı gerileme gösteriyordu.
  - [Defter](domain/ledger.md), doğrulama değişmezleri: banka hiç hareket basmadıysa liste olduğu gibi doğrulanır
    (`Statement.empty`, göç 22).
  - [Kategori kuralları](domain/categorization.md): faizden kesilen vergi faiz gelirinden düşer; gider değildir.

- 2026-11-16 (65) — Öngörü neyi saydığını söylüyor, döviz ve yatırımları da sayabiliyor (v1.0.7):
  - [Özellikler](v1/features.md), Pano ve F09: "Önümüzdeki 30 gün" neyi saydığını ve neden her gün indiğini yazar;
    "Yalnız TL hesaplar" ya da "Döviz ve yatırımlarla" seçilir. Kullanıcı öngörünün yalnızca belgedeki TL'den başlayıp
    hızla indiğini görüyor, elindeki paranın daha fazla olduğunu biliyordu; dövizin dışarıda kalmasını anlıyor, bunun
    söylenmesini ve isteğe bağlı sayılmasını istedi.
  - [Yorum kuralları](domain/interpretation.md): döviz, altın ve yatırım hesapları öngörünün yanında bugünkü
    değerleriyle verilir; uyarılar TL hesapları sayar ("TL hesaplarınızın toplamı").
  - [Mimari](v1/architecture.md) §18: öngörüde sayılanlar, tema ve görünüm gibi tarayıcıda kalan bir tercihtir.

- 2026-11-16 (64) — Zamanında ödenen ekstre öngörüyü öne çekmiyor (v1.0.6):
  - [Yorum kuralları](domain/interpretation.md), bakiye öngörüsü: bir hesabın kart ödemeleri, ödediği kartların en
    yeni ekstrelerinin son ödeme gününden sonra başlar, ekstre ödenmiş olsa da. Kullanıcı ekstresini zamanında ödeyince
    toplamın eksiye düştüğü gün dokuz gün öne kaymış, bildirimi yeniden gelmişti.

- 2026-11-16 (63) — Yanlış zam bildirimleri, Google One ve öngörüde iki kez sayılan kart borcu (v1.0.5):
  - [Yorum kuralları](domain/interpretation.md), düzenli ödemeler: aynı dönemde eski fiyatıyla da ödenen bir seriye
    yeni tutarlı bir ödeme fiyat değişimi olarak katılmaz; seriyi sürdüren seyrek ödemeler aynı dönemden gelemez; eski
    fiyat da en az iki kez ödenmiş olmalıdır. Kullanıcının bildirim kutusunda gerçek veriyle görülen iki yanlış zam
    (ek çekimli bir abonelik, kıst ilk faturalı yeni bir abonelik) bunlardan doğuyordu.
  - Uygulamayla gelen kurallarda Google One'ın yeni yazımı ("GOOGLE*ONE").
  - [Yorum kuralları](domain/interpretation.md), bakiye öngörüsü: bir hesabın kart ödemeleri, o aylarda ödediği
    kartların takvimdeki son ödeme gününden sonra başlar; son ödemeyi o kartı şimdi başka bir hesap ödüyor olsa da
    (aynı ekstre iki kez düşülüyordu).

- 2026-11-16 (62) — TEB ekstresinin OCR'ı, mevduat faizi ve fon alımı (v1.0.4):
  - [Banka biçimleri](domain/bank-formats.md), TEB: OCR'ın tutarın arkasına okuduğu nokta, Romence ș ve temassız
    ikonun yeni okunuşları; Marifetli'nin faizi ve cüzdandaki fon alımı. Kullanıcının Telegram'dan gönderdiği ekstre
    bir satırı okunmadığı için doğrulanmıyordu.
  - [Kategori kuralları](domain/categorization.md): hesaba giren faiz gelirdir ("Faiz Geliri"), hesaptan alınan fon
    birikimdir ("Yatırım Fonu"). Hesap dökümlerinin sekiz okuyucusu yeni sürümle belgeleri bir kez yeniden okur.

- 2026-11-15 (61) — Eklentinin mağaza metni yeniden yazıldı (v1.0.3):
  - Mağaza metni ([`extension/store/listing.md`](../extension/store/listing.md)): yeni özet satırı (manifestte,
    eklenti 0.9.2) ve uzun açıklama, metni yazarken uyulacaklarla. Kullanıcının uyarısı: eski metin neyin eklentisi
    olduğunu ve ne işe yaradığını söylemiyordu. 0.9.1'in incelemesi geri çekildi; yeni metin 0.9.2 ile incelemeye gider.

- 2026-11-15 (60) — İlk analizde yakın son ödemeler, eklentide GitHub bağlantısı (v1.0.2):
  - [Mimari](v1/architecture.md) §13 ve [yorum kuralları](domain/interpretation.md): ilk analiz önümüzdeki haftanın
    ödemelerini de söyler; geri kalanını yine yalnızca not eder.
  - Mağaza metni: açıklama kod deposunun adresiyle biter, destek adresi deponun soru ve sorun sayfasıdır; eklentinin
    ayarlar sayfası da depoya bağlantı verir (0.9.1).
  - Yeni: [desteklenen bankalar ve belgeler](desteklenen-bankalar.md), kullanıcılar için: her bankanın okunan
    belgeleri, dosya biçimleri ve nereden geldikleri. README ve [belge dizini](README.md) ona bağlanır; mağaza
    açıklaması kısa listesini taşır. Yeni bir okuyucu sayfaya satırını ekler (`tests/test_parser_plugins.py`).

- 2026-11-15 (59) — Tarayıcı eklentisi Chrome Web Store'da (v1.0.1), mağazaya yüklemeyi iş akışı yapar, herkes için
  README:
  - Eklenti 0.9.0 incelemeden geçti ve herkese açık yayımlandı. [Sürüm yayını](yayin.md) ve mağaza notları: mağazanın
    adresi programda (`app/extension.STORE_URL`); [özellikler](v1/features.md) ve [mimari](v1/architecture.md):
    ekran önce mağazayı gösterir; [K29](v1/requirements.md#kararlar) ve [yol haritası](v1/roadmap.md)'na not.
  - [ADR-0022](adr/0022-releases-and-updates.md)'ye not ve [sürüm yayını](yayin.md): servis hesabı kuruldu; anahtarı
    ve yayıncı kimliği yalnızca `v*` etiketlerinin girdiği `chrome-web-store` ortamının sırları; eski bir sürüm
    incelemedeyken yeni sürüm yüklenmez.
  - README kodlama bilmeyen biri için yeniden yazıldı, görselleri demodan `npm run gorseller` ile üretilir; geliştirici
    bölümü [geliştirici rehberine](gelistirme.md) taşındı.

- 2026-11-15 (58) — Kod deposu herkese açık, sürüm 1.0 (v1.0.0):
  - [K32](v1/requirements.md#kararlar) ve kullanıcının sözü: sürümler kod deposundan dağıtılır, ayrı sürüm deposu
    olmaz. Depo 2026-11-12'den beri herkese açıktı; K18'in "özel" sözü ve K31'in ayrı deposu K32'ye yerini bıraktı.
    [ADR-0022](adr/0022-releases-and-updates.md)'ye not; [sürüm yayını](yayin.md): sürümlerin yeri;
    [ADR-0024](adr/0024-extension-leads-to-download.md) ve mağaza notları: indirme ve gizlilik politikası kod
    deposunda.
  - [Yol haritası](v1/roadmap.md) "Sürüm 1.0": koşullar sağlandı; [özellikler](v1/features.md): eşitlik listesinde
    "Doğrulama tabanı" işaretlendi.
  - [Banka biçimleri](domain/bank-formats.md): QNB, TEB ve Garanti BBVA kart ekstrelerinin asgari tutarı ve limiti;
    OCR'ın süreç adına göre tutulan önbelleğinin tuzağı.

- 2026-11-15 (57) — Eklenti programın kapısı, kurulum paketleri kararlı adlarla, çöp kutusuna atılan uygulama
  servisini de götürür (v1.0.0):
  - [ADR-0024](adr/0024-extension-leads-to-download.md): programı bulamayan eklenti son kurulum paketinin indirilmesine
    yeni bir sekmede yol gösterir; paketler sürüm numarası olmayan adlarla yayımlanır; eklenti mağazada herkese açık
    listelenir ve mağazaya ilk giden sürüm 0.9.0'dır (kullanıcının 2026-11-14 kararları).
  - [ADR-0016](adr/0016-mail-connectors.md), [ADR-0022](adr/0022-releases-and-updates.md) ve
    [ADR-0009](adr/0009-network-egress-policy.md)'a notlar; [sürüm yayını](yayin.md): kararlı adlar, mağazanın adımları.
  - [Özellikler](v1/features.md) F01 (programı olmayan bilgisayar) ve F21 (kararlı adlar); [mimari](v1/architecture.md):
    bağlam şeması ve paketleme.
  - [ADR-0017](adr/0017-no-terminal-install.md)'ye not: macOS'ta çöp kutusuna atılan uygulamanın servisi kaydını
    kaldırıp kapanır, oturum ajanı `/bin/sh` korumasıyla başlar; [özellikler](v1/features.md) F18'in ölçütleri,
    [mimari](v1/architecture.md) §19, [yol haritası](v1/roadmap.md) Aşama 6: gerçek bir Mac'te bakılacaklar.

- 2026-11-14 (56) — Sürümler herkese açık ayrı depoda, 1.0 macOS'la (v0.11.1):
  - [K31](v1/requirements.md#kararlar) ve kullanıcının sözleri: sürümler herkese açık `iplikci-nedim-surumler`
    deposunda, eklenti mağazaya şimdi gider ve programı indirtir, 1.0 iki haftalık çalışmayı beklemez ve yalnızca
    macOS'la çıkar; macOS'ta Çöp'e atılan uygulamanın kendini kaldırması ve Linux menü girişi kabul edildi.
  - [ADR-0022](adr/0022-releases-and-updates.md)'ye not: sürümlerin yeri; [sürüm yayını](yayin.md): deponun açılması.
  - [Yol haritası](v1/roadmap.md) "Sürüm 1.0": koşullar K31'e göre; [gereksinimler](v1/requirements.md): açık
    sorulardan sürümlerin yeri çıktı.

- 2026-11-14 (55) — Hafıza yalnızca kullanıcının parasına dair (v0.11.0):
  - [K30](v1/requirements.md#kararlar) ve kullanıcının 2026-11-14'teki sözü: hafıza finansal kontroller ve alınan
    finansal kararlar içindir; projenin teknik notları ve başka projelerin notları oraya taşınmaz.
  - [ADR-0023](adr/0023-claude-memory.md): kapsam, türlerin finansal anlamı, talimatların ilk kuralı; değerlendirilen
    seçeneklere ilk biçim eklendi.
  - [Özellikler](v1/features.md) F16: kapsamın ölçütü; [mimari](v1/architecture.md) §8 ve §17.

- 2026-11-13 (54) — Claude'un hafızası İplikçi Nedim'de (v0.11.0):
  - [K30](v1/requirements.md#kararlar) ve kullanıcının sözü; [ADR-0023](adr/0023-claude-memory.md): notun alanları,
    üç araç ve neden plan istemedikleri, maskelenemeyen ad, Claude Code'un 4096 karakterlik talimat sınırı.
  - [Özellikler](v1/features.md) F16: hafızanın ölçütleri ve denenmesi.
  - [Mimari](v1/architecture.md) §8: `memories` tablosu (birincil); §16: `GET /api/memory`, `DELETE /api/memory/{ad}`;
    §17: `read_memory`, `write_memory`, `delete_memory`, talimatların sınırı ve hafıza.

- 2026-11-13 (53) — Virgülle birkaç şey birden aranır (v0.10.4):
  - [Özellikler](v1/features.md) F04: aramanın kuralı (virgülle ayrılan parçalardan biri,
    parçanın her kelimesi, tırnak içi yazıldığı gibi, rakamlar arasındaki virgül ondalık), her parçanın bulduğu işlem
    sayısı ve "bulunamadı", çipte "veya". F03: belgelerin araması aynı kuralla.
  - [Mimari](v1/architecture.md) §16: `q`'nun kuralı ve `search_parts`; §17: MCP `search` aracının `parts`'ı.

- 2026-11-12 (52) — Kesim günü ekstreden okunur, beklenen ekstre kendi günleriyle adlandırılır (v0.10.3):
  - [Banka biçimleri](domain/bank-formats.md): dört bankanın kart ekstresinin yazdığı "bir sonraki hesap kesim
    tarihi" (`Statement.next_cut`), QNB'nin ay adıyla ve düşen harflerle yazdığı son ödeme tarihi, TEB'in OCR ile
    okunan ödeme kutusu.
  - [Özellikler](v1/features.md) F06 ve F11: beklenen ekstre kendi günleriyle adlandırılır ("21–31 Ekim, 21 Ekim–19
    Kasım ekstresinde"); tahmin edilen kesim "~" ile yazılır; gecikme beklenen ilk ekstrenin kesiminden sayılır.
  - [Yorumlama](domain/interpretation.md): kartın açık günleri ekstrenin yazdığı sonraki kesimi bekler.
  - [Defter](domain/ledger.md) ve [mimari](v1/architecture.md) §8 ve §16: `next_cut` ve `next_cut_printed`.

- 2026-11-12 (51) — Kapanmamış ay neyi beklediğini söyler, süzgeç penceresi ekrana sığar (v0.10.2):
  - [Özellikler](v1/features.md#f06--pano) F06: kapanmamış ayın sütunu durumunu ("bekliyor ~20.11", "sürüyor",
    "eksik", "kontrol") ve grafiğin altındaki cümlesi neyi beklediğini söyler; ayın adı bütün işlemlerine götürür;
    hikâye beklenen belgeleri tek tek sayar. Ortak kurallar: grafiklerin kapanmamış ayları.
  - [Özellikler](v1/features.md) F04: listelenen günlerin kapanmamış ayları, boş kalan süzgeç,
    "Dönemin bütün işlemleri", ekrana sığan seçenek penceresi. [Mimari](v1/architecture.md) §16: `open` ve
    `closes_by`.
  - [Yorumlama](domain/interpretation.md): kapanmamış ay eksik diye adlandırılmaz.

- 2026-11-11 (50) — Pano biten ayı hemen anlatır, İşlemler'de dönem süzgeci (v0.10.1):
  - [Özellikler](v1/features.md#f06--pano) F06: hikâye gelirin bilindiği, biten en yeni ayı anlatır; kapanmamış ayın
    rakamları ve hükmü "şimdilik"tir, neyi beklediği yazar; oklar önceki aylara gider (`?ay=`). İplikçi Nedim'in ay
    hükmü aynı aydır; bir söz birden çok duruma uyabilir, "veri yok" dışında her durumun en az iki sözü vardır.
  - [İplikçi Nedim'in sözleri](İplikçi_Nedim_Sözler.md): durumların yeni söz listeleri ve seçimin kuralları.
    [ADR-0020](adr/0020-bridge-sayings.md): not.
  - [Özellikler](v1/features.md) F04: adıyla dönem (`period`), yön, tutar, önerilen etiketler;
    [mimari](v1/architecture.md) §16'nın uçlar tablosunda süzgeçler ve `GET /api/tags`.
  - [Özellikler](v1/features.md#f17--kurulum-sihirbazı-ve-ayarlar) F17: kurulumun özeti.
  - [Yorumlama](domain/interpretation.md): Pano'nun ayı ve tek ayın hükmü.

- 2026-11-11 (49) — Sürümler ve güncellemeler (v0.10.0):
  - [Gereksinimler](v1/requirements.md#kararlar): K29. Uygulama ve eklenti GitHub'da derlenir ve yayımlanır; kurulu
    kopyalar kendini günceller; eklentiyi Chrome Web Store'da kullanıcı yayımlar. K20'nin yerini alır.
  - [ADR-0022](adr/0022-releases-and-updates.md): imzalı sürüm bildirgesi, günlük denetim, her sistemde yerine koyma,
    güncelleme ayarı, sürümlerin herkese açık olması gereği, eklentinin mağazası ve kendini yeniden yüklemesi.
    [ADR-0009](adr/0009-network-egress-policy.md), [ADR-0016](adr/0016-mail-connectors.md) ve
    [ADR-0017](adr/0017-no-terminal-install.md): notlar.
  - [Özellikler](v1/features.md): F21 Güncellemeler; F01'de eklentinin mağazası. [Mimari](v1/architecture.md):
    `update` paketi, `[updates]` ayarı, işler ve uçlar. [Yol haritası](v1/roadmap.md): ara sürüm.
  - [Sürüm yayını ve güncellemeler](yayin.md): yeni rehber.

- 2026-11-11 (48) — Bildirimler neyle ilgili olduğunu söyler (v0.9.18):
  - [ADR-0010](adr/0010-notification-channels.md): not. Özet düzeyi olayın kategorisini ya da bankasını da yazar;
    işyerinin ya da kişinin adı ve hesabın son haneleri yine yalnızca tam düzeydedir.
  - [Mimari](v1/architecture.md) §13: olayların `about` alanı.

- 2026-11-10 (47) — İş Bankası'nda hesaplar arası aktarma (v0.9.17):
  - [Banka biçimleri](domain/bank-formats.md#i̇ş-bankası): hesap özetinin "Para Transferi" satırı parayı alan hesabı
    ve sahibini yazar; adı okunur.

- 2026-11-10 (46) — Uygulamadan paylaşılan dekontlar ve TEB cüzdanı (v0.9.16):
  - [Banka biçimleri](domain/bank-formats.md#teb): TEB cüzdanında iki satıra bölünen açıklama, faiz işleyen hesabın
    oranı ve TEB'in banka içi havale dekontu; [Vakıfbank](domain/bank-formats.md#vakıfbank)'ın uygulamasının
    paylaştığı dekont. [Mimari](v1/architecture.md) §10: okuyucular `teb.transfer_receipt` ve `vakifbank.receipt`.
  - [Defter](domain/ledger.md#kanıtlar-dekontlar-ve-banka-bildirimleri): bir hesabın türünü ve adını önce listesi,
    sonra dekontu, en son bildirimi söyler.

- 2026-11-10 (45) — Başkasının parası kendi aktarmanız sayılmaz (v0.9.15):
  - [Defter](domain/ledger.md#transferler): başka birinin adını yazan satır, kendi hesaplarınız arası bir aktarmanın
    öbür ucuyla tutarı ve günü uysa da eşleşmez; gelen para gelir, giden para kişilere gönderilen sayılır.

- 2026-11-10 (44) — Okunan iletiler ve TEB cüzdanı (v0.9.14):
  - [ADR-0016](adr/0016-mail-connectors.md): uygulama notu (eklenti 0.7.0). Açık Gmail sekmesinde görünen banka
    iletileri, okunmuş olsalar da alınır. İçerik betiği yalnızca ileti kimliklerine ve göndericinin alan adına bakar,
    eklenti kurulunca ya da güncellenince açık sekmelere de konur; eklentinin deposu ona kapalıdır.
  - [Özellikler](v1/features.md) F01: aynı yol ve elle taramaya kalan iletiler.
  - [Banka biçimleri](domain/bank-formats.md#teb): TEB'in dijital hesap cüzdanı PDF'i. [Mimari](v1/architecture.md)
    §10: okuyucu `teb.passbook`.
  - [Yorumlama](domain/interpretation.md#varlıklar-ve-borçlar): her ekran en yeni basılı bakiyeyi alır; bakiyenin
    gününden sonra giden para notta yazar; eski bir belgenin borcu tarihiyle söylenir.
  - [Defter](domain/ledger.md#transferler): yeri belli olmayan transfer.

- 2026-11-08 (43) — Telegram'dan belge (v0.9.13):
  - [Gereksinimler](v1/requirements.md): K28, belgeler Telegram botuyla da eklenir.
  - [ADR-0021](adr/0021-telegram-documents.md): eşleşmiş özel sohbetten bota gönderilen belgeler arşive alınır; servis
    botun iletilerini uzun yoklamayla okur; her ileti bir kez işlenir; başka sohbetlerin dosyaları indirilmez.
    ADR-0009 ve ADR-0010'a not.
  - [Özellikler](v1/features.md) F02 ve F13, [Mimari](v1/architecture.md) §6, §7, §16, §19 ve §20: Telegram'dan
    belge akışı, `PUT /api/notify/telegram/documents`, `iplikci telegram belgeler`, `[notify] telegram_documents`.

- 2026-11-05 (42) — Eksiye düşemeyen hesap (v0.9.12):
  - [Yorumlama](domain/interpretation.md#varlıklar-ve-borçlar): belgede görünmeyen giriş. Ek hesabı olmayan bir
    hesabı dekontlar sıfırın altına indiriyorsa bakiye 0'dır; tutar borç sayılmaz, toplamlardan ayrı bir satırla düşer.
  - [Banka biçimleri](domain/bank-formats.md#garanti-bbva): Garanti yalnızca giden transferleri bildirir; hesap
    dökümünün üst bloğu indirildiği anı ve kullanılabilir bakiyeyi yazar.

- 2026-11-05 (41) — Havale, yazdığı bankaya (v0.9.11):
  - [Defter](domain/ledger.md#transferler): paranın gittiği bankayı yazan satır yalnızca o bankadaki bir hesapla
    eşleşir.
  - [Kategori kuralları](domain/categorization.md#ilkeler): "TURİZM" tek başına otobüs bileti değildir.

- 2026-11-04 (40) — Kapanmayan ay neden anlatılmıyor (v0.9.10):
  - [Özellikler](v1/features.md) F06: Pano'nun hikâyesinden sonra biten ama kapanmayan ay, kaç belge beklediğini,
    sonuncusunun hangi gün geleceğini ve o aya kadar ne harcandığını bir cümleyle söyler.

- 2026-11-04 (39) — Kalan, Ay sonu'ndaki gibi (v0.9.9):
  - [Özellikler](v1/features.md) F06: Pano'nun Kalan'ı Ay sonu'nunki; Giden harcama, kişilere gönderilen para ve
    kredi anaparası, birikim ayrıca (kullanıcının isteğiyle).
  - [Yorumlama](domain/interpretation.md) "Toplamlar": Kalan'ın tanımı ve onu söyleyen yerler.
  - [Defter](domain/ledger.md#taksitli-nakit-avans) ve [banka biçimleri](domain/bank-formats.md): Garanti'nin
    taksitli nakit avansı anapara ve faize ayrılır.
  - [Kategori kuralları](domain/categorization.md): gelir satırı yalnızca gelen parayı gelir sayan bir kategoriyi
    alır.

- 2026-11-03 (38) — İki ödeme bir dönem yapmaz (v0.9.8):
  - [Yorumlama](domain/interpretation.md) "Dönemsel seriler": `_düzenli` kategorileri dışında dönemsel seri en az
    üç ödeme ister; fiyat değişiminin bildirimi zammı ve düşüşü ayrı adlandırır.
  - [Özellikler](v1/features.md) F08 ve F13, [Mimari](v1/architecture.md) §14: kuralın adı "Düzenli ödeme tutarı
    değişti".

- 2026-11-03 (37) — Tek satırın düzeltmesi, sayıldığı yerle (v0.9.7):
  - [Özellikler](v1/features.md) F04: defterin çözdüğü bir transfere verilen kategori türünü de belirler; tek bir
    satırın istisnası için desen yazılmaz.
  - [Mimari](v1/architecture.md) §7 "Kullanıcı düzeltmesi" ve [kategori kuralları](domain/categorization.md): programın
    bir tür için tuttuğu kategoriler o türdür.

- 2026-11-03 (36) — Transferin karşılığı önce (v0.9.6):
  - [Defter](domain/ledger.md#transferler): transferler en sağlam işaretten başlayarak çözülür. İki ucu da kendi
    adınızı yazan satırlar ve kendi adınızı yazan ters satırla eşleşen açık satırlar, adıyla yapılmış bir ödemeye
    benzeyen satırlardan önce gelir.

- 2026-11-03 (35) — Kuralların yerinde düzeltmeler (v0.9.5):
  - [Kategori kuralları](domain/categorization.md): `_hariç`, bir kategorinin desenleri tutsa da ona ait olmayan
    kelimeler; katmanlar arasında birleşir.
  - [Yorumlama](domain/interpretation.md): `_biten`'deki ay son ödemenin ayıdır, o ayın ödemesi gelene dek seri
    sürer; düzenli bir gelir de böyle bitirilir ve sonradan gelen para onu yeniden başlatmaz.
  - [Özellikler](v1/features.md) F08: "Artık gelmiyor".
  - [Banka biçimleri](domain/bank-formats.md): QNB'nin ATM ya da banka kartıyla para çıkışı bildirimi nakittir.

- 2026-11-03 (34) — Grafiklerden işlemlere (v0.9.4):
  - [Gereksinimler](v1/requirements.md): K27, grafikler kısayoldur. Bir parçaya tıklayınca onu toplayan işlemler
    açılır.
  - [Özellikler](v1/features.md): ortak kurallarda "İz"in açtığı listenin rakamı toplaması ve grafiklerin kısayolları
    (fare, dokunmatik ekran, klavye); yeni bir ekranın sayfanın başından açılması; F09'da adresteki gün (`?gun=`).
  - [Mimari](v1/architecture.md) §18: bağlantılar; birden çok değerli bir süzgecin değerleri liste olarak gelir.

- 2026-11-03 (33) — Düzeltmeler (v0.9.3):
  - [Yorumlama](domain/interpretation.md#v1de-eklenen-hesaplar): öngörünün başlangıç bakiyesi; döküm yalnızca
    gösterdiği satırları kapsar, son günlerinin dökümde görünmeyen dekont satırları da eklenir. Hesaplar, Şu an,
    Döviz, net varlık ve öngörü aynı bakiyeyi kullanır.

- 2026-11-03 (32) — İplikçi Nedim'in sözleri (v0.9.2):
  - [Gereksinimler](v1/requirements.md): K26, İplikçi Nedim'in sözleri paranın durumuna göre ve yüzüyle, arayüzde ve
    eklentinin penceresinde.
  - [ADR-0020](adr/0020-bridge-sayings.md) kabul edildi: eşleşmiş eklenti sözleri `GET /api/bridge/sayings` ile alır;
    yanıt tutar, hesap ya da ad taşımaz. [ADR-0007](adr/0007-api-and-auth.md)'ye ve
    [ADR-0016](adr/0016-mail-connectors.md)'ya notu.
  - [İplikçi Nedim'in sözleri](İplikçi_Nedim_Sözler.md): kullanıcının listesi, her sözün durumu, sırası ve rengi.
  - [Özellikler](v1/features.md#f06--pano): F06'nın sözü; F01'de eklentinin penceresi.
  - [Mimari](v1/architecture.md) §16: `/api/dashboard`'un `sayings` alanı ve `GET /api/bridge/sayings`; §18: sözü
    kimin seçtiği, yüzlerin nereden çizildiği.

- 2026-11-03 (31) — Enflasyondan arındırma (v0.9.1):
  - [Gereksinimler](v1/requirements.md): K25, Windows ve Linux denemeleri bekletilir.
  - [Yol haritası](v1/roadmap.md#sürüm-10): sürüm 1.0'ın süreye bağlı koşullarının neyi göstermesi gerektiği; K25'in
    eşitlik listesine etkisi; Aşama 8'in EVDS notu.
  - [Mimari](v1/architecture.md#15-döviz) §15: TÜFE serisi `TP.TUKFIY2025.GENEL` (2003=100 serisi Ocak 2026'da
    arşive alınıp bitti); Değerlendirme TÜFE'yi yalnızca anahtar varken okur; duran seri (`behind`). §16'da
    `/api/settings/evds`'nin `behind` alanı.
  - [Özellikler](v1/features.md#f12--döviz-ve-varlıklar): F12'nin V1+ maddesi, kartın anlattıkları ve özelliğin açılıp
    kapanması.

- 2026-11-03 (30) — Aşama 8: Döviz (v0.9.0):
  - [ADR-0009](adr/0009-network-egress-policy.md)'un notu: kur sağlayıcılarının ve EVDS'nin sunucuları, yalnızca GET,
    ECB'nin sertifikası yüzünden Frankfurter'in önce gelmesi; EVDS'nin izin listesine girmesi.
  - [Mimari](v1/architecture.md#15-döviz) §15: uygulananlar (sağlayıcılar, geçmişin bir kez çekilmesi, kur defteri,
    makas ve döviz geliri, TÜFE); §16'da `POST /api/fx/fetch` ve `/api/settings/evds`; §9'da `price_index`; §20'de
    `[fx] evds`.
  - [Özellikler](v1/features.md#f12--döviz-ve-varlıklar): F12'nin Aşama 8'de uygulananları, V1+ TÜFE'si dahil.
  - [Yol haritası](v1/roadmap.md#aşama-8--döviz): Aşama 8'in durumu.
  - [Alan kuralları](domain/): kur çevirisi ([defter](domain/ledger.md#kur-çevirisi)), kur makası ve döviz geliri
    ([yorumlama](domain/interpretation.md)).

- 2026-11-03 (29) — Aşama 7: MCP (v0.8.0):
  - [ADR-0011](adr/0011-mcp.md)'e uygulama notu: SDK, durumsuz `/mcp`, başlık yardımcısı, her iletide servisi ya da
    veritabanını seçen stdio köprüsü, plan → onay → uygula, maskeleme düzeyleri ve denetim kaydı.
  - [Mimari](v1/architecture.md#17-mcp) §17: 31 aracın tablosu, hangilerinin iki adımlı olduğu, sayfalama.
  - [Özellikler](v1/features.md#f16--mcp): F16'nın uygulananları ve ölçütlerin denenmesi; MVP eşitlik listesinin
    Kurallar ve MCP maddeleri işaretlendi.
  - [Yol haritası](v1/roadmap.md#aşama-7--mcp): Aşama 7'nin durumu.

- 2026-11-03 (28) — Aşama 7 başladı (`asama-7`):
  - [Gereksinimler](v1/requirements.md): K23, Claude'u claude-SAK ile terminalsiz bağlamak; bağlantı bilgisi ve
    belirteç arayüzde gösterilir ve kopyalanır.
  - [Yol haritası](v1/roadmap.md#aşama-7--mcp): Aşama 7'nin teslimlerine Claude bağlantısı ekranı, başlık yardımcısı
    ve SAK ile ekleme.

- 2026-11-03 (27) — Bildirimler belgelerle denetlendi (v0.7.6):
  - [Yorum kuralları](domain/interpretation.md): aylık serilerin fiyat değişimi kuralı yazıldı; dövizle faturalanan
    ödemeler döviz tutarıyla karşılaştırılır. Zam, yeni fiyatı kesinleştiren ödeme 45 günden eski değilse haberdir.
    KMH'nin ve kendi hesaplarından para aktarılan hesabın eksi günleri uyarı sayılmaz; hesapların toplamı izlenir.
  - [Özellikler](v1/features.md): F08'in fiyat değişimi, F09'un uyarısı, F13'ün denetimi.
  - [Mimari](v1/architecture.md) §14: "Abonelik zammı" kuralının adı "Düzenli ödeme zammı" oldu.

- 2026-11-03 (26) — Belge ekle ekranı (v0.7.5): [özellikler](v1/features.md#f02--elle-ekleme-ve-gelen-klasörü)'de
  F02'nin yolları ve klasörle ekleme, F06'nın sade menüsü.

- 2026-11-03 (25) — Belgeler içeriğinden tanınır (v0.7.4):
  - [Gereksinimler](v1/requirements.md): K24, elle indirilen belgeler her yükleme gibi alınır.
  - [Özellikler](v1/features.md#f02--elle-ekleme-ve-gelen-klasörü): türü içerikten anlaşılan dosyalar; adlar
    önemli değil.
  - [Defter](domain/ledger.md#kopyalar): aynı hesabın çakışan listelerinde her gün tek listeden sayılır.

- 2026-11-03 (24) — Arayüzün güncellemeleri açık sekmeye ulaşır (v0.7.3):
  [ADR-0008](adr/0008-frontend-pwa.md)'e not: yeni service worker beklemeden devreye girer, sayfa kendini yeniler ve
  öne gelen sekme yeni bir sürüm olup olmadığını sorar. `CHANGELOG.md`'ye 0.7.3 eklendi.

- 2026-11-03 (23) — Pano'nun sade görünümü resimlerle anlatır (`arayuz` dalı, v0.7.2); belgeler kodla uyumlu
  hâle getirildi:
  - [Özellikler](v1/features.md#f06--pano): F06 sade görünümün hikâyesini (son kapanan ay, aylar, paranın nereye
    gittiği, önümüzdeki 30 gün, ne yapmalı) ve iki görünümün menüsünü anlatır.
  - README'nin durum bölümü güncellendi; `CHANGELOG.md`'ye 0.7.2 eklendi.

- 2026-11-02 (22) — Aşama 6'nın ardından arayüz sadeleşti (`arayuz` dalı, v0.7.1); belgeler kodla uyumlu hâle
  getirildi:
  - README'nin durum bölümü güncellendi; `CHANGELOG.md`'ye 0.7.1 eklendi.
  - [ADR-0019](adr/0019-bridge-login-link.md) kabul edildi: eşleşmiş tarayıcı eklentisi arayüzü tek kullanımlık giriş
    bağlantısıyla açar; [ADR-0007](adr/0007-api-and-auth.md) ve [ADR-0016](adr/0016-mail-connectors.md)'ya notlar.
  - [Özellikler](v1/features.md#ortak-kurallar): ekranların bölümleri, "Nasıl hesaplandı?", kapanmamış ayların ve
    toplama girmeyen hesapların anlatımı, eklentinin penceresi; ekranın adı "Düzenli ödemeler".
  - [Mimari](v1/architecture.md): `POST /api/bridge/login-link` ve eklenti belirtecinin yeni kapsamı.
  - [Yorumlama](domain/interpretation.md) ve [defter](domain/ledger.md): öngörünün belgelerin henüz ulaşmadığı
    günleri sayması, bütçenin her harcamayı tek satırda sayması, bekleyen faturanın satıcının düzenli ödemesi olması.

- 2026-11-02 (21) — Aşama 7'ye hazırlık: [yol haritası](v1/roadmap.md#aşama-7--mcp)'na Aşama 7'nin başlangıçtaki
  durumu (MCP sunucusunun bugünkü hâli, 21 araç) ve ayrıntılı teslimleri, Aşama 8'in başlangıçtaki durumu yazıldı.

- 2026-11-02 (20) — Aşama 6 uygulandı (`asama-6` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü ve `web/README.md` güncellendi; `CHANGELOG.md`'ye 0.7.0 eklendi.
  - [Yol haritası](v1/roadmap.md#aşama-6--arayüz): Aşama 6'nın durumu, macOS'ta temiz kurulumun sonucu ve açık
    kalanlar (Windows'ta temiz kurulum ve orada bakılacaklar, yedi günlük çalışma).
  - [ADR-0010](adr/0010-notification-channels.md) ve [F13](v1/features.md#f13--bildirimler): e-posta geçmişi baştan
    okunurken bildirimler yalnızca uygulamanın kutusuna düşer.
  - [Özellikler](v1/features.md#mvp-eşitlik-listesi): MVP eşitlik listesinde rapor bölümleri, ay sonu ve çıktılar
    işaretlendi; bilerek farklı olanlar yazıldı.
  - [Mimari](v1/architecture.md): API tablosunda hesapların ay ay kapsamı.
  - [ADR-0016](adr/0016-mail-connectors.md) ve [ADR-0017](adr/0017-no-terminal-install.md)'ye uygulama notları:
    eklentinin veri klasöründeki klasörden yüklenmesi (K20), paketlerin yapısı, güncelleme ve kaldırma.

- 2026-11-02 (19) — [ADR-0017](adr/0017-no-terminal-install.md) kabul edildi (kullanıcının sözü: "Kabul edildi, amaca
  uygun özellik."): kurulum paketleri Aşama 6'da, imzasız (K22), taşınabilir CPython ve içine kurulmuş programla.

- 2026-11-02 (18) — Kullanıcı kararı [K22](v1/requirements.md#kararlar): kurulum paketleri şimdilik imzalanmaz;
  Windows denemesini kullanıcı istediğinde yapar; macOS'ta temiz kurulum bir Mac'te, eski kurulum kaldırılarak denenir.

- 2026-11-02 (17) — Aşama 6'nın ön incelemesi: [ADR-0017](adr/0017-no-terminal-install.md)'ye "Paketleme biçimi"
  bölümü eklendi (ADR hâlâ önerildi). Okuma süreçleri ve servis kaydı `python -I -m` ile çalıştığı için paket donmuş
  değil, taşınabilir CPython ve içine kurulmuş programdır; kalıcı yer, güncelleme ve imzasız paket notları da orada.

- 2026-11-02 (16) — Aşama 5 uygulandı (`asama-5` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü güncellendi; `CHANGELOG.md`'ye 0.6.0 eklendi.
  - [ADR-0010](adr/0010-notification-channels.md)'a uygulama notu: kurallar, kanallar, tekrar engeli, sessiz saat ve
    özet, yeniden deneme, duran kanal, Telegram eşleştirmesi ve `[notify]` ayarları.
  - [Yol haritası](v1/roadmap.md#aşama-5--bildirimler): Aşama 5'in durumu.
  - [Özellikler](v1/features.md#f13--bildirimler): F13'te Aşama 5'te uygulananlar.
  - [Mimari](v1/architecture.md): akış olaylarının hedefleri ve ayrıntıları, bildirimlerin uygulanışı, API tablosunda
    bildirimler, uyarı kuralları, Telegram ve olay akışının `notifications` olayı, MCP'de `alerts`, `[notify]`
    ayarları.
  - [Yorum](domain/interpretation.md#akış-olayları): akış olayları ve onları söyleyen kurallar.

- 2026-11-02 (15) — Aşama 4 uygulandı (`asama-4` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü güncellendi; `CHANGELOG.md`'ye 0.5.0 eklendi.
  - Kullanıcı kararı [K21](v1/requirements.md#kararlar): banka e-postayla göndermiyorsa döküm kullanıcıdan istenmez;
    hesabın hareketleri bankanın e-postalarından kendiliğinden çıkarılır.
  - [Yol haritası](v1/roadmap.md#aşama-4--e-postanın-tamamı): Aşama 4'ün durumu, kutunun envanteri ve F01'in kapsamı.
  - [Özellikler](v1/features.md#f14--banka-dışı-e-postalar): F14'te Aşama 4'te uygulananlar.
  - [Mimari](v1/architecture.md): API tablosunda faturalar ve banka dışı göndericiler, MCP'de `invoices`, ön yüzde
    `/faturalar`.
  - [Defter](domain/ledger.md#kanıtlar-dekontlar-ve-banka-bildirimleri): banka bildirimleri kanıttır; banka dışı
    faturaların eşleştirilmesi ve kategoriye katkısı.
  - [Banka biçimleri](domain/bank-formats.md): Vakıfbank, Garanti BBVA, QNB ve İş Bankası bildirimleri, e-posta
    gövdesinin okunması, selamlamadaki şirket adı ve SGK işyeri sicil numarası.
  - [Yorum](domain/interpretation.md): dönemsel seriler, takvim, nakit akışı öngörüsü ve ay sonunda yalnızca
    e-cüzdanından bilinen hesap.
  - [Geçiş](v1/migration.md#aşama-3-e-posta-ve-geçmiş): gövdelerin okunması; e-postayla gelmeyen döküm artık
    istenmez.

- 2026-11-01 (14) — Aşama 3 uygulandı (`asama-3` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü güncellendi; `CHANGELOG.md`'ye 0.4.0 eklendi.
  - Kullanıcı kararları: [K19](v1/requirements.md#kararlar), önce macOS; Aşama 3, servisin yedi günlük çalışması ve
    Windows denemesi açık koşul olarak yazılıp kapatıldı. [K20](v1/requirements.md#kararlar), eklenti şimdilik
    Chrome Web Store'da yayımlanmaz.
  - [ADR-0016](adr/0016-mail-connectors.md)'ya uygulama notları: doğrulamanın sonuçları, "Gmail'de eksikleri tara",
    geçmişin servisçe izlenmesi, alınmayan ve ekleri boş saklanan iletiler, ekler için "Orijinali indir" ve
    konuşmaların ortası için yazdırma görünümü. Ek sunucusu [ADR-0009](adr/0009-network-egress-policy.md)'a da
    eklendi.
  - [ADR-0007](adr/0007-api-and-auth.md), [ADR-0014](adr/0014-event-log-and-jobs.md) ve
    [ADR-0015](adr/0015-email-ingestion.md)'e uygulama notları; ADR-0015'e güven kuralının ana alan adı ayrıntısı.
  - [Mimari](v1/architecture.md)'de API tablosu ve güvenlik; [özellikler](v1/features.md)'de e-posta, yükleme ve
    Sistem ekranı.
  - [Geçiş](v1/migration.md#aşama-3-e-posta-ve-geçmiş): kutunun baştan okunması ve ilk gerçek taban.
  - [Yol haritası](v1/roadmap.md#aşama-3--servis): Aşama 3'ün durumu ve açık koşulları.

- 2026-11-01 (13) — Aşama 2 uygulandı (`asama-2` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü ve geliştirici komutları güncellendi; `CHANGELOG.md`'ye 0.3.0 eklendi.
  - [ADR-0005](adr/0005-parser-plugins.md)'e uygulama notu: okuyucuların yeri, seçim eşiği, sürüm, kalıcı okuma süreci
    (bellek sınırı yalnızca Linux'ta), kaynak konumu, biçim alarmı, sahte belgeler ve araçlar.
  - [ADR-0014](adr/0014-event-log-and-jobs.md)'e uygulama notu: `events` tablosu biçim alarmı için Aşama 2'de açıldı.
  - [Mimari §10](v1/architecture.md#10-okuyucular): okuyucuların modülleri, kaynak konumunun biçimleri, okuma süreci ve
    alarm.
  - [Defter](domain/ledger.md#doğrulama-değişmezleri): biçim alarmı; yeniden kurma olay kaydını da taşır.
  - [Banka biçimleri](domain/bank-formats.md): sayfanın ilerisindeki şirket kartı işareti ve OCR'ın temassız simgesi.
  - [Eşitlik listesi](v1/features.md#mvp-eşitlik-listesi)'nde belge okuma işaretlendi; yol haritası ve geçiş belgesi
    Aşama 2'nin durumunu söylüyor. Tablodaki V1 durumu Aşama 1'den beri güncel değildi; düzeltildi.

- 2026-11-01 (12) — Aşama 1 uygulandı (`asama-1` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü ve geliştirici komutları güncellendi; `CHANGELOG.md`'ye 0.2.0 eklendi.
  - [Mimari §9](v1/architecture.md#9-veri-klasörü): doğrulama tabanının yeri (`baseline.json`).
  - [Defter](domain/ledger.md#doğrulama-değişmezleri): taban veri klasöründe; `--arsiv` ve `--yeniden-kur` eklendi.
  - [ADR-0006](adr/0006-money-and-codes.md)'ya uygulama notu: satır tutarları `Decimal`; satırlar `Money`'yi, defter
    ve yorum hesapları kendi paketlerine taşınırken alır. Geçişte demonun tabanı değişmedi.
  - [Geçiş](v1/migration.md#aşama-1-çalışma-alanından-veri-klasörüne) belgesine Aşama 1 adımı eklendi.
  - [Eşitlik listesi](v1/features.md#mvp-eşitlik-listesi)'nde kopyalar işaretlendi.
  - Kullanıcıya görünen metinler `kategoriler.yaml` yerine kişisel kuralları anıyor.
- 2026-11-01 (11) — Kullanıcı kararı [K18](v1/requirements.md#kararlar): depo özel kalır, lisans BSD 3-Clause
  (`LICENSE.txt`, kullanıcı ekledi). CLAUDE.md, gereksinimlerdeki açık soru, README ve `pyproject.toml`'un lisans
  alanları buna göre güncellendi.
- 2026-11-01 (10) — Aşama 0 uygulandı (`asama-0` dalı); belgeler kodla uyumlu hâle getirildi:
  - README'nin durum bölümü güncellendi; geliştiriciler için komutlar eklendi. `CHANGELOG.md` başladı.
  - [Yol haritası](v1/roadmap.md)'nın ilk oturum bölümü, adımların uygulandığını söylüyor.
  - [Geçiş](v1/migration.md#aşama-0-kod-arşivden-depoya) belgesindeki Aşama 0 adımları yapılanlarla işaretlendi.
  - [Defter](domain/ledger.md#doğrulama-değişmezleri) belgesine doğrulama tabanının içeriği, `--tarih` ve `--kabul`
    eklendi.
  - [ADR-0001](adr/0001-modular-monolith-service.md)'deki servis komutu, mimarideki adıyla (`iplikci servis calistir`)
    eşlendi. Mimarinin ölçek bölümü, verinin MVP'ye ait olduğunu ve V1'e devredilmediğini söylüyor.
- 2026-11-01 (9) — İlk commit'ten önceki düzeltmeler:
  - [Kategori kuralları](domain/categorization.md)'ndaki örnek işyeri, kişisel kurallardan gelen bir ad yerine genel bir
    zincir oldu.
- 2026-10-31 (8) — Eski yapı kaldırıldı ve MVP emekliye ayrıldı ([K17](v1/requirements.md#kararlar),
  [ADR-0018](adr/0018-retire-mvp-clean-start.md)). Kullanıcı, İplikçi Nedim'in veriyi kendisi toplamasını istedi;
  sistem MVP'nin belge klasörleriyle ve taşıma kayıtlarıyla çalışmayacak.
  - MVP'nin kodu, testleri, kuralları ve ayarları veri klasörünün arşivine (`archive/mvp/`) kopyalandı. Aşama 0 kodu
    oradan alır; kişisel kurallar ve ayarlar V1'e aktarılmaz.
  - Geçiş planı yeniden yazıldı.
  - Yol haritasından `migrate-mvp` ve geçiş aşaması çıkarıldı. Gerçek belgeler gelene dek taban demo çalışma alanında
    alınır; `v1.0.0` sürüm koşulları sağlanınca atılır.
  - CLAUDE.md, gereksinimler, mimari, özellikler ve ilgili ADR'ler buna göre güncellendi.
- 2026-10-31 (7) — Son düzeltmeler; çalışma artık yalnızca depo klasöründe.
- 2026-10-31 (6) — Kullanıcı eklentinin okuma yolu olarak B'yi, yani Gmail'in web arayüzünü seçti
  ([K16](v1/requirements.md#kararlar)). Apps Script kendiliğinden kurulamıyor ve kurulumu son kullanıcıya göre değil.
  - [ADR-0016](adr/0016-mail-connectors.md) kabul edildi. Gmail'den okuma üç katmana ayrıldı: belgelenmiş gelen
    kutusu akışı, web araması ve ham ileti. Doğrulaması Aşama 3'ün ilk işi oldu.
  - Eşleştirme, kod yazmak yerine eklentide tek bir onaya indi.
- 2026-10-31 (5) — Kullanıcı Thunderbird köprüsünü reddetti, bir Chrome eklentisi önerdi ve iki ilke koydu: platformdan
  bağımsızlık ve terminalsiz kullanım ([K14, K15](v1/requirements.md#kararlar)).
  - [ADR-0016](adr/0016-mail-connectors.md) tarayıcı eklentisi köprüsü olarak yeniden yazıldı (önerildi). Okuma yolu
    (A: Apps Script, B: Gmail web) tarayıcıdaki bir denemeyle seçilecek.
  - [ADR-0017](adr/0017-no-terminal-install.md) eklendi: işletim sistemi başına kurulum paketi ve her işin arayüzde
    olması (önerildi).
  - Mimari, özellikler, yol haritası (eklenti Aşama 3'te, paketler Aşama 6'da), geçiş planı ve CLAUDE.md buna göre
    güncellendi.
- 2026-10-31 (4) — Ad düzeltmesi ve e-posta bağlantısı:
  - Ad **İplikçi Nedim** oldu ([K1](v1/requirements.md#kararlar)). Depo ve dağıtım adı `iplikci-nedim`. Python
    paketi, komut ve diğer teknik adlar kısa adla `iplikci` kalır.
  - Gelişmiş Koruma'daki (Advanced Protection) Gmail hesaplarında uygulama şifresi yok; MVP'nin e-posta alımı bu
    hesaplarda çalışmaz. E-posta bağlantısı için [ADR-0016](adr/0016-mail-connectors.md) önerildi. Önerilen yol
    Thunderbird köprüsü; kabulü kullanıcının denemesine bağlı.
- 2026-10-31 (3) — Belgeler son hâline getirildi; uygulama yeni bir oturumda Aşama 0 ile başlayacak. Eklenenler:
  - [Mimari](v1/architecture.md), [özellikler](v1/features.md) (kabul ölçütleri ve MVP eşitlik listesiyle),
    [yol haritası](v1/roadmap.md) ve [geçiş planı](v1/migration.md).
  - [ADR-0001 … ADR-0015](adr/README.md).
  - [Alan kuralları](domain/): MVP'nin `CLAUDE.md`'sindeki bilgi kişisel verilerden arındırılıp Türkçe olarak buraya
    taşındı.
  - Deponun `CLAUDE.md`'si, belge dizini ve `.gitignore`.

  Beyin fırtınası kapatıldı. Açık sorular varsayılan kararlarla kapatıldı (V1 gereksinimleri → Açık sorular).
- 2026-10-31 (2) — Kullanıcının yanıtları işlendi: ad İplikçi (`iplikci`), İngilizce alternatif Money-Grubber;
  belgeler `iplikci` deposuna taşındı ve depoya README eklendi. V1'e ürün ilkeleri, karar kaydı (K1–K13), kural
  değişiklikleri tablosu ve yeni gereksinimler eklendi: G10 anlık finansal akış, G11 hesap türlerine göre toplu ve
  ayrı akışlar, G12 kural tabanlı bildirimler (e-posta, Telegram), G13 banka dışı e-postalar. Beyin fırtınasında
  onaylanan öneriler işaretlendi; yeni bölümler §16–§20 eklendi; yol haritası §21'e, sorular §22'ye taşındı.
- 2026-10-31 (1) — V1 ve V2 gereksinimleri kullanıcının ifadesiyle kaydedildi; gereksinimlere kimlik verildi (V1-G1 …
  V1-G9, V2-G1, V2-G2) ve her birinin bugünkü durumu yazıldı. Beyin fırtınası belgesi açıldı.
