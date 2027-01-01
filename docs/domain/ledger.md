# Defter kuralları

Kaynak: MVP'nin `CLAUDE.md` dosyası (2026-10-31), kişisel bilgilerden arındırılmış ve V1 eklemeleriyle
genişletilmiştir. Kod MVP'deki adlarla anılır; V1'deki karşılıklar
[mimari §6](../v1/architecture.md#6-bileşenler)'dadır.

## İşaret kuralı

Her türde aynıdır: `tutar > 0` paranın kullanıcıdan çıkması, `tutar < 0` kullanıcıya girmesi demektir.

## İşlem türleri

| MVP kodu | V1 kodu | Etiket | Gider mi? |
|---|---|---|---|
| `harcama` | `purchase` | Harcama | evet |
| `iade` | `refund` | İade / indirim | evet (eksi) |
| `faiz_ucret` | `interest_fee` | Faiz & banka ücreti | evet |
| `kisiye_transfer` | `p2p_transfer` | Kişilere gönderilen para | hayır |
| `kredi_anapara` | `loan_principal` | Kredi & borç anapara ödemesi | hayır |
| `nakit_avans` | `cash_advance` | Nakit avans / çekim | hayır |
| `yatirim` | `investment` | BES ve yatırım (fon, hisse, sermaye) | hayır |
| `gelir` | `income` | Gelir | hayır |
| `ekstresiz_kart` | `card_payment_no_statement` | Ekstresi olmayan kart ödemesi | hayır |
| `kart_odemesi` | `card_payment` | Kredi kartı borç ödemesi | hayır |
| `transfer` | `own_transfer` | Kendi hesaplarım arası transfer | hayır |

Varsayılan gider türleri yalnızca `purchase`, `refund` ve `interest_fee`'dir. Diğerleri ayrı tutulur; gidere eklenirse
aynı para iki kez sayılır.

Hesap dökümü satırının ilk türünü bankanın kendi sözleri belirler (`movements.classify`): "faiz", "ücreti", "BSMV",
"döviz satış". Karşı tarafın adını yazan satırda bu sözler aranmaz: o satır bir transferdir ve metnin kalanı gönderenin
notudur ("FAİZE YATIRMA", "kredi kartı ödemesi", "masraf payı"), ya da adın kendisidir (Altın soyadı). Banka faizini,
ücretini ve döviz işlemini ayrı satırda yazar, orada kimsenin adı geçmez. Tek istisna maaştır: işvereni adlandıran
"Maaş Ödemesi" gelirdir. "İptal" yazan adlı bir satır ancak aynı gün onu geri alan bir satır varsa iptaldir.
(v1.3.0'dan önce notunda "faiz" geçen kendi aktarmanız, çıktığı dökümde ödenen faiz, girdiği dökümde faiz geliriydi.)

## Gereklilik

| MVP | V1 kodu | Not |
|---|---|---|
| Gerekli | `required` | |
| İsteğe bağlı | `optional` | |
| Gereksiz | `unnecessary` | Faiz ve ücretler varsayılan olarak buradadır. |
| Belirsiz | `unknown` | Hiçbir kural tutmadığında. |

## Hesap türleri

| MVP | V1 kodu |
|---|---|
| Kredi kartı | `credit_card` |
| Banka kartı | `debit_card` |
| Vadesiz hesap | `current` |
| Vadeli hesap | `deposit` |
| Ek hesap (KMH) | `overdraft` |
| Döviz hesabı | `fx` |
| Altın hesabı | `gold` |
| Yatırım hesabı | `brokerage` |
| Kredi | `loan` |

Yatırım hesabı (`brokerage`) hangi ayların tam olduğuna ve bir ayın gelirinin bilinip bilinmediğine asla karar vermez;
o hesaptan fatura ödenmez, maaş yatmaz (`insights.NOT_BANK_ACCOUNTS`).

## Ekstreler ve dökümler

`Statement` kayıtlarının türleri:

- **Kart ekstresi** (`start` boş)
  - `previous` artı satırların toplamı `total`'e eşittir.
  - Paracard'da yalnızca toplam vardır (`total_is_sum`).
  - V1'de ayrıca son ödeme tarihi (`due_date`), asgari ödeme (`minimum_payment`) ve kartın toplam limiti
    (`credit_limit`) okunur; ekstre yazmıyorsa boş kalır ([bank-formats.md](bank-formats.md)).
  - Ekstrenin gelecek ekstre için yazdığı kesim günü de okunur (`next_cut`). Sonraki kesimleri `cut_after` söyler:
    ilki ekstrenin yazdığı gün, yazmıyorsa ve sonrakiler için aynı günün bir ay sonrası (tahmin).
- **Hesap hareketleri listesi** (`start` dolu)
  - `previous` ve `total` açılış ve kapanış bakiyesidir.
  - `balances` ay sonu bakiyeleridir.
  - `checks_ok` ve `checks_total`, satır satır bakiye kontrollerinin sonucudur.
- **Yatırım ekstresi:** hesabın nakdinin listesi ve `securities` (kod, adet, ekstre tarihindeki TL piyasa değeri).

Okumanın üç sonucu vardır:

- bir sonuç,
- `Skipped`: ekstre değil; şirket belgesiyse `business=True`,
- `Unreadable`: olduğu gibi okunamayan bir banka belgesi. Örnekler: şifreli PDF, şifreli ya da bozuk zip, OCR olmayan
  bir sistemde sayfa resmi PDF. Bu belgeler "okunamadı" durumunda saklanır, elle bakılır ve asla "kullanılmayan"
  olarak ayrılmaz.

## Doğrulama değişmezleri

| Belge | Kural |
|---|---|
| Kart ekstresi | Önceki bakiye artı satırlar, bankanın yazdığı toplama eşittir (V1'de en çok 1 kuruş fark). |
| Hesap listesi | Her satırda yazan bakiye, bir önceki bakiye artı tutara eşittir. Banka dönem boyunca hiç hareket basmadıysa (tablo dipnotuna kadar boş satırlardır, okunamayan satır yoktur; `empty`) liste olduğu gibi doğrulanmış sayılır. |
| Yatırım ekstresi | Nakit bakiyeleri satır satır tutar. Yazılan kapanış nakdi, hisse toplamı ve portföy toplamı (hisseler + nakit) de tutar. |

Bir değişiklikten sonra daha az doğrulanan ekstre ya da yeni bir "okunamadı" belgesi çıkıyorsa bu bir gerilemedir ve
önce o düzeltilir. Gerçek belgelerdeki taban, veri klasöründe saklanır ve `iplikci dogrula --taban` ile karşılaştırılır.

Bir okuyucu belgesini tanıyıp okuyamazsa ya da okuduğu ekstre doğrulanmazsa banka biçimini değiştirmiş olabilir: okuma
işi olay kaydına `parser.format_alarm` yazar (ADR-0005). Bakiyesini denetleyecek kadar satırı olmayan hesap dökümü
alarm vermez.

Taban şunları kaydeder:

- belge sayıları, durumları ve okunamayan belgeler,
- doğrulanan ve toplam kart ekstreleri ile hesap dökümleri (hesap türlerine göre) ve doğrulanamayan ekstreler,
- dekont satırlarının durumları,
- ayların kapanış durumları,
- son 12 ayın gideri.

Aylar `--tarih` ile verilen güne göre kapanır (varsayılan: bugün). Gerileme bulunursa komut 1 ile biter ve kayıtlı taban
değişmez; bilinçli bir değişiklik `--kabul` ile kaydedilir. Taban veri klasöründe `baseline.json` olarak durur.

Taban sonuçlara bakar; arşivin kendisini iki komut daha denetler:

- `iplikci dogrula --arsiv`: arşivdeki her nesneyi yeniden özetler ve veritabanını arşivle karşılaştırır. Nesnesi
  kaybolmuş belge, hiçbir belgenin anmadığı nesne, SQLite'ın kendi denetimleri ve arama dizini buna dahildir. Bozulma ya
  da kayıp 1 ile biter.
- `iplikci dogrula --yeniden-kur`: birincil verileri (belgelerin adları ve gelişleri, düzeltmeler, denetim ve olay
  kayıtları) dışa aktarır, yanında yeni bir veritabanı kurar, her belgeyi arşivden yeniden okur ve iki analizin aynı
  çıktığını denetler.

## Kopyalar

- Bir ekstrenin içindeki satırlar asla tekilleştirilmez. Aynı gün aynı tutarlı satırlar gerçek alışverişlerdir.
- Kopya yalnızca aynı ekstrenin birden çok dosya olarak gelmesinden doğar. Böyle kopyalar (hesap, kesim tarihi, para
  birimi, başlangıç) üzerinden birleştirilir; satırı çok olan kopya kalır. Eşitse karşı tarafı daha çok adıyla yazan
  kalır (v1.3.1): bir hesabın dökümü ile aynı gün istenen cüzdanı aynı günleri farklı ayrıntıda yazabilir.
- Aynı hesabın iki hareket listesi aynı günleri kapsayabilir: kullanıcı listeleri istediği tarihlerle indirir (K24).
  Böyle bir günün satırları tek listeden sayılır (`analysis.one_list_per_day`):
  - o gün daha çok satırı olan liste (gün içinde alınmış bir liste günün sonraki hareketlerini göstermez),
  - eşitse o günün satırlarında karşı tarafı daha çok adıyla yazan liste (v1.2.5),
  - o da eşitse daha ileri tarihe uzanan liste,
  - o da eşitse belge kimliği önce gelen.
- Listeler kendi satırlarını ve denetimlerini korur. İki liste bir satırı aynı metinle yazıyorsa parmak izi hangi
  listeden sayılırsa sayılsın aynıdır ve kullanıcının notları ona bağlı kalır. Metin değişirse parmak izi de değişir:
  bir bankanın iki dışa aktarımı aynı satırı farklı ayrıntıda yazabilir. v1.2.4'e dek daha ileri uzanan ama kime
  gittiğini yazmayan bir liste ayrıntılı olanın yerine geçiyor, satır adını, kategorisini ve etiketini kaybediyordu.

## Kanıtlar: dekontlar ve banka bildirimleri

Dekontlar (ve V1'de e-posta gövdesindeki banka bildirimleri), gün gün hesabın ekstreleriyle uzlaştırılır
(`analysis.settle_receipts`).

| MVP | V1 | Kural |
|---|---|---|
| `eslesti` | `matched` | Aynı hesapta aynı tutarlı bir ekstre satırı var ve tarihi kanıtın −1…+3 günü içinde (`POSTING_DAYS`). Kart ödemesi, kartın alacağıyla ya da ödeyen listedeki `kart_odemesi` satırıyla (başka bir kartın numarasını yazan satır değilse) eşleşir. Sayılan ekstre satırıdır; kanıt yalnızca dayanaktır. Bir kanıtın bir satırı eşleşirse, ekstrenin farklı yazdığı diğer satırları (ücretler) da eşleşmiş sayılır. Ekstre işlemden sonraki üç günü henüz kapsamıyorsa ücretler ancak ekstrenin transferi yazdığı günün ücret ve vergi satırları onların toplamını kuruşu kuruşuna tutuyorsa eşleşir: dekont tek satır, ekstre ücret ile BSMV'yi iki satır yazabilir, tersi de olur (`_Rows.take_charges`). Tutmuyorsa ücret geçici kalır; banka onu başka bir gün işleyebilir. |
| `gecici` | `provisional` | Eşleşme yok ve kanıtın günleri hesabın en yeni ekstresinin ötesine uzanıyor (sonraki ekstre gösterebilir). Satır sayılır ve geçici olarak işaretlenir. Kullanıcının kapandı dediği hesabın sonraki ekstresi gelmez: onun satırı `no_statement` olur. |
| `eslesmedi` | `unmatched` | Ekstreler kanıtın bütün günlerini kapsıyor ama böyle bir satır yok. Satır hiçbir toplama girmez; bulgu olarak işaretlenir (ay kapanışında "kontrol"). |
| `ekstresiz` | `no_statement` | O günleri kapsayan ekstre yok. Sebebi ekstrenin hiç olmaması, ilk ekstreden önce kalması, bir boşluk, belgeleri en yeni ekstreden `ACTIVE_DAYS` = 180 günden eski olan ya da kullanıcının kapandı dediği bir hesap olabilir. Satır sayılır. |

- Bir hareket listesi son gününün bir anında, indirildiği anda alınır; o günün sonraki hareketleri listede yoktur.
  Hesabın sonraki listesi ertesi gün başlıyorsa ve o geceyi kapsayan başka bir liste yoksa iki liste buluşur
  (`analysis.seams`): öncekinin kapanış bakiyesi alındığı anı, sonrakinin açılış bakiyesi günün sonunu yazar.
  - Listelerin göstermediği ve bankanın o güne işlemiş olabileceği (`POSTING_DAYS`) kanıt satırları iki bakiyenin
    farkını kuruşu kuruşuna karşılıyorsa o fark onlardır: `no_statement` olarak sayılırlar. `unmatched` olmazlar, çünkü
    önceki liste o saatleri kapsamaz. `provisional` da olmazlar, çünkü sonraki listenin bakiyesinde zaten vardırlar ve
    onu ikinci kez değiştirmemelidirler.
  - Farkı karşılamayan kanıt `unmatched` kalır.
  - Önceki listenin son ayının bakiyesi sonrakinin açılış bakiyesidir (`analysis.end_at_next_opening`). Ay sonu'nun
    bakiyesi, KMH kullanımı ve o günün borçları listenin alındığı anı değil, günün sonunu gösterir.
- Ekstresi olmayan bir kart için ödeme dekontu (`ekstresiz_kart`), kartın ekstreleri dekont tarihinde ya da daha önce
  başlıyorsa `kart_odemesi` olur; ekstreler ödediği alışverişleri zaten gösterir.
- Kanıttaki transfer satırları adaydır (`aday`) ve liste satırlarıyla birlikte çözülür.
- Maskeli bir hesap numarası ("1234/****567"), o bankada ve o para biriminde, gösterilen hanelerle biten tek hesaba
  bağlanır (`analysis.resolve_masked`).
- Bir hesabı en iyi listesi bilir: hesabın türü ve adı, önce bir dekont gelmiş olsa da ekstresinden ya da dökümünden
  gelir. Dekont da bildirimden iyi bilir. Örneğin TEB'in havale dekontu hesabın vadeli olduğunu söylemez, cüzdanı
  söyler.
- Kart harcama bildirimi (V1) bir kart kanıtıdır: kart ekstresindeki aynı tutarlı satırla aynı pencerede eşleşir.

## Transferler

Para hareketi taşıyan hesap satırları, bütün hesaplar okunana kadar aday kalır. Sonra sırayla çözülür:

1. Kendi adı (belge sahipleri ya da `identity.names`, ad-soyad ve baş harf biçimleri dahil) ya da kendi hesap
   numarası metinde geçiyorsa → `own_transfer`.
2. Bir kategori kuralı karşı tarafı adlandırıyorsa → o kategori. Türü kuralın `_tür`'ü belirler:
   - `gelir` → `income`,
   - `kişi` → `p2p_transfer` ya da `income`,
   - `borç` → `loan_principal`,
   - `yatırım` → `investment`.
3. Başka birinin adını yazan satır ("Deniz Yılmazer den gelen havale tutarı", "… hesabından … hesabına" FAST'ında
   başka bir ad) o kişiden gelen ya da ona giden paradır: tutarı ve günü kendi aktarmanızın öbür ucuna ne kadar
   uysa da onunla eşleşmez, 9. adıma kalır. v0.9.14'e dek eşleşebiliyordu: bir hesaba bir gün önce başkasından
   gelen para, aynı bankadaki başka bir hesabınıza gönderdiğiniz paranın yerini alabiliyordu.
4. Eşleştirme, en sağlam işaretten başlar (`TRANSFER_DAYS`, −1…+4 gün):
   - İki ucu da kendi adınızı yazan satırlar birbirine bağlanır (`Reason.pair`).
   - Açık bir satır, başka bir kendi hesabında aynı tutarda ters ve kendi adınızı yazan bir satırla eşleşirse →
     `own_transfer`. Bu, 5. adımdan önce gelir: aynı tutarda adıyla yapılmış bir ödemeye benzemek, hesabınızdaki
     birebir karşılıktan zayıf bir işarettir.
   - Kendi adınızı yazan ve hiçbir hesabınızda karşılığı olmayan giden satır, başka bankadaki kartınızın ekstresinde
     görünen aynı tutarda bir ödemenin öbür ucudur. v1.3.0'a dek FAST'ın dekontu ile kartın ekstresi aynı ödemeyi iki
     kez anlatıyordu.
5. Yalnızca alıcı bankayı yazan bir satır, aynı bankaya aynı tutarda adıyla yapılmış ödemenin türünü alır. Örnek:
   TEB'den ödenen kira.
6. Kalan açık satırlar, başka bir kendi hesabındaki aynı tutarda ters bir açık satırla → `own_transfer`. Yalnızca kart
   ekstresinde görünen kart ödemeleri de eşleşir.
7. Karşılığı hâlâ olmayan (kendi adınızı yazan ya da yalnızca bankayı yazan) bir ödeme, o bankadaki kartınızın en
   yeni ekstresinin hâlâ istediği tutarı kuruşu kuruşuna karşılıyorsa (dönem borcu ya da asgari ödeme) ve kesimiyle
   son ödeme gününden 5 gün sonrası arasındaysa → `own_transfer`; ödediği kart `Reason.card`'dadır
   (`TransferStep.CARD_ASKED`, `analysis._pay_what_cards_ask`). Kartın sonraki ekstresi gelince iki uç 6. adımda
   eşleşir ve satırın türü değişmez. v1.3.0'a dek satır o ekstre gelene kadar kişiye giden para sayılıyor, kart da
   ödendiği gün yeniden isteniyordu.
8. Kullanıcının hesabı olan bir bankaya, o bankanın hiçbir listesinin kapsamadığı bir tarihte yapılmış ve yalnızca
   bankayı yazan ödeme → kendi transferi.
9. Kalan giden para → `p2p_transfer`; kalan gelen para → `income`.

Giden satır paranın gittiği bankayı yazıyorsa (TEB'in "TÜRKIYE GARANTI BANKASI A.Ş." satırı, Vakıfbank'ın "…
hesabından Türkiye Garanti Bankası A.Ş. … hesabına" FAST'ı), 4. ve 6. adımlar onu yalnızca o bankadaki bir hesabın
gelen parasıyla eşleştirir (`analysis._bank_fits`). Aynı gün aynı tutarda biri Ziraat'e, biri Garanti'ye iki havale
gittiyse Garanti hesabına gelen para Ziraat'e gidenin karşılığı olamaz; v0.9.11'e dek sırası önce gelen onu alıyordu.
Banka, programın banka adları tablosunda yoksa adlarının "Türkiye", "Bankası", "A.Ş." gibi kelimeleri atılınca kalan
kısmıyla karşılaştırılır.

Giden satır paranın gittiği hesabı numarasıyla yazıyorsa (TEB'in "222333444 no.lu hesaba gönderilmiştir" satırı) ve o
hesap belgelerde biliniyorsa, 4. ve 6. adımlar onu yalnızca o hesabın gelen parasıyla eşleştirir
(`analysis._goes_to`). TEB iki TEB hesabı arasındaki aktarmanın iki tarafına da alıcı hesabın numarasını yazar. Para
aynı gün aynı tutarla oradan başka bir bankadaki kendi hesabına gittiyse (TEB Vadesiz → TEB Ek Hesap → QNB), v1.1.1'e
dek ilk aktarma sırası önce gelen QNB tarafını alıyordu. Ek Hesap'ın yalnızca "QNB BANK A.Ş." yazan satırı eşsiz
kalıp kişiye giden para sayılıyordu.

Kart ödemeleri ve kart tarafındaki alacakları birbirini götürür; asla harcama sayılmaz.

**Hangi kart ödendi** (`Dataset.paid_cards`): bir hesap satırının hangi kredi kartını ödediği tek yerde yanıtlanır;
kartın kalan borcu, öngörü, Bugün'ün ipi, para akışı ve durgun kart oraya sorar. En sağlam işaretten başlar:

1. Aynı ödemeyi kendi ekstresinde gösteren kart (`own_sides`: aynı tutar, birkaç gün arayla; ödeyen hesabın
   bankasındaki kart önce, sonra günü en yakın olan), başka bankadan yapılan aktarmada da; ya da 7. adımın bulduğu kart.
2. Satırın numarasını yazdığı kart. Belgelerde olmayan bir kartın numarasını yazan satır bilinen kartların hiçbirini
   ödemez.
3. Satırın alıcı diye yazdığı bankadaki, yoksa ödeyen hesabın bankasındaki tek kart.
4. O bankada birden çok kart varsa o gün ekstresi hâlâ tam o tutarı isteyen (dönem borcu, sonra asgari ödeme); yoksa en
   az o kadar isteyenlerden son ödeme günü en yakın olan. Kartın istediği, o ana dek yapılan ödemelerle azalır.
5. O bankada hiç kart yoksa ekstresi tam o tutarı isteyen herhangi bir kart.

Hiçbiri söylemiyorsa kart bilinmez. Ödeme, kartın ekstresinin onu yazdığı gün sayılır: kesim günü geç saatte yapılıp
hesaba ertesi gün işlenen ödeme o ekstrededir, bir kez daha düşülmez. v1.3.0'a dek bu soruya dört yerde ayrı ayrı yanıt
veriliyordu: bir bankada iki kartı olanın birine ödediği, ikisinin borcundan da düşüyordu.

**Yeri belli olmayan transfer** (`analysis.sent_after`): kendi transferinizin karşı tarafı hiçbir belgede yoksa ve
satır alıcı hesabı ya da yalnızca bankayı adlandırıyorsa, o hesabın (ya da o bankadaki hesapların) bakiyesi bu parayı
belgesinin gününden sonra henüz içermez. Defter bakiyeyi değiştirmez; notlar bunu söyler
([yorumlama](interpretation.md#varlıklar-ve-borçlar)).

**Nereden geldiği belli olmayan transfer** (`analysis.drawn`): TEB, iki kendi hesabınız arasındaki aktarmanın gelen
tarafına da yalnızca alıcı hesabın numarasını yazar ("222333444 no.lu hesaba gönderilmiştir"); gönderen hesabı yazmaz.
Gönderen hesabın o güne ait belgesi yoksa para iki kez sayılır: gönderenin eski bakiyesinde ve alanın yenisinde. Bu
yüzden aynı bankada, aynı para biriminde, belgesi aktarmadan önce (en çok 31 gün önce) biten ve bu parayı ödeyebilecek
tek bir hesap varsa para o hesaptan çıkmış sayılır: bakiyesinden düşülür (`start_of`, `Start.drawn`) ve not bunu söyler.
Bir hesap en çok bakiyesi kadar öder: vadeli hesap arada işlemiş olabileceği faizle birlikte (yılda en çok %60), ek
hesap bakiyesinin ötesinde hiç (kredi limiti belgelerde yazmaz). Bir günün büyük aktarmaları önce yerleşir.
Ödeyebilecek hesap yoksa ya da birden fazlaysa hiçbir bakiye değişmez. Aradaki faiz gibi belgesiz girişler yüzünden
bakiye sıfırın altına inerse sıfır sayılır ve fark belgelerde olmayan para olarak toplamlardan düşülür (`untold_in`).
Gönderen hesabın belgesi o günü kapsayınca çıkarım kendiliğinden biter. v1.1.2'ye dek böyle bir aktarma toplamlarda
iki kez sayılıyordu.

**Dökümü gelmeden bozdurulan döviz** (`analysis.traded`): okuyucular bir döviz alım satımının yalnızca TL tarafını
satır yapar; döviz hesabının kendi dökümü onu yalnız bakiyelerinde gösterir. TL hesabının satırı kuru yazıyorsa
(Garanti, Vakıfbank) ne kadar döviz çıktığı ya da girdiği bellidir. O hesap satırda numarasıyla yazılan, yazmıyorsa
bankanın o para birimindeki tek döviz hesabıdır. İşlem hesabın en yeni dökümünden sonraysa bakiye o kadar değişir
(`gone_after`, `Start.drawn`) ve not bunu söyler. Dökümün son günündeki işlemin içinde olup olmadığını dökümün kendisi
söyler: açılıştan kapanışa giden yolda satırlarının ve önceki işlemlerin açıklamadığı kadarı içindedir. v1.3.0'a dek
bozdurulan döviz, hesabının yeni dökümü gelene kadar hem döviz hem TL olarak sayılıyordu.

## Taksitli nakit avans

- Kartın verdiği nakit avans bir borçtur: alındığı gün kendi hesabınıza gelir (kendi transferi), taksitlerle geri
  ödenir. Taksitlerin toplamının avanstan fazlası faiz ve vergidir.
- İş Bankası her taksidin faizini yazar (`FZ:… VR/FN:…`); okuyucu taksiti anaparaya (`loan_principal`) ve faize
  (`interest_fee`) ayırır.
- Garanti yalnızca taksiti yazar ("Alo Taksitli Nakit Avans 740,00x3=2.220,00"). Defter, avansın alındığı gün
  vadesiz hesaba gelen ve kartın son dört hanesini yazan satırı bulur (`analysis.split_card_advances`). n. taksit
  avanstan n − 1 ay sonra, en çok 3 gün kayarak yazılır. Her taksit avansın eşit bir payını anapara olarak öder (son
  taksit yuvarlamadan kalanı); geri kalanı faiz ve vergidir. Örnek: 2.000 TL'lik avans 3 taksitte 2.220 TL
  ödendiyse taksit başına 666,67 TL anapara (son taksitte 666,66 TL) ve 73,33 TL faizdir; toplam faiz 220 TL.
- Parçalar taksidin belgedeki yerini taşır ve kendi parmak izlerini alır; ekstrenin toplamı değişmez. Hesabın satırı
  yoksa taksit nakit avans kalır (v0.9.9'a dek hep öyleydi: faizi gider sayılmıyordu).
- Anapara Ay sonu'nun Kalan'ından "kredi ödemesi" olarak düşülür; faiz harcamadır.

## Kur çevirisi

- MVP'de dövizli satırlar belgelerde bulunan en yakın kurla çevrilir: açıklamalardaki `USD:` / `EUR:` ya da
  Vakıfbank'ın `İşlem Kuru`.
- V1'de bunlara kur servisleri eklenir ([mimari §15](../v1/architecture.md#15-döviz)). Döviz hesabının bir satırı
  şu sırayla seçilen kurla TL'ye çevrilir (`analysis.row_rate`):
  1. Satırın kendi kuru: açıklaması hesabın para biriminde bir kur yazıyorsa, bankanın o işlem için uyguladığı kur.
     Belgedeki kur o işlem için her zaman önce gelir.
  2. Yoksa kur sağlayıcısının o günkü kuru, **döviz alış** tarafıyla: dövizin o gün sahibine değeri buydu ve döviz
     hesabı bir varlıktır. Gün, o günün bülteni ya da en fazla bir hafta önceki son bülten demektir: cumartesinin
     satırı cumanın kurunu alır. Aynı gün TCMB'nin kuru ECB'ninkinden önce gelir; ECB'nin tek referans kuru iki taraf
     için de geçer.
  3. Yoksa belgelerin o güne en yakın kuru: ağ yokken yalnızca belgelerdeki kurlar bilinir.
  4. Hiçbiri yoksa satır dışarıda bırakılır ve uyarı yazılır.
- Kurun kendisi, günü (kuru yazan satırın ya da bültenin günü) ve kaynağı (belge, TCMB, ECB, Frankfurter) satırda
  saklanır; satırın kendi para birimindeki tutarı da. Satırın özgün tutarı kuruyla birlikte yazılır: "100,00 EUR ×
  36,4521" (sağlayıcının kuru TCMB'nin yazdığı gibi dört haneyle, belgenin kuru belgelerin hep gösterildiği gibi).
- Kur sağlayıcılarından hiç kur alınmamışsa sonuç MVP'deki gibidir: her satır belgelerin en yakın kuruyla çevrilir.
- Kendi hesapları arasındaki döviz hareketleri gidere girmez.

## Kapsama ve tam aylar

- **Kapsama:** her ayın bir hesabın belgelerince kapsanan payıdır.
  - İki kart ekstresi arasındaki boşluk, sonraki ekstre öncekinin toplamından başlıyorsa kapsanmış sayılır.
  - Kart ekstreleri kesim tarihinde biter; bu yüzden en yeni ay eksik kalır.
  - **Durgun kart** (v1.1.4, `analysis.quiet_cards`): harcaması ve borcu olmayan bir dönem ekstre istemez. Banka o
    dönem için hiç ekstre çıkarmayabilir (her ekstreyi e-postayla gönderen bir banka da böyle aylarda göndermeyebilir);
    çıkarsa da ekstre boştur: satırsız, sıfırdan sıfıra (QNB ve İş Bankası'nda görüldü, v1.2.7; önceden hiç
    çıkarılmadığı sanılıyordu). Sonraki ekstre iki durumda da aynı bakiyeden başlar ve bir üstteki kural o boşluğu
    ancak o ekstre gelince kapsar.
    - Bir kredi kartı şu koşullarda durgundur: en yeni ekstresi ödenecek bir şey bırakmaz (bakiye sıfır ya da
      alacak, TL'de de dövizde de) ve sürecek bir taksit yazmaz. O ekstrenin kesiminden sonra kartta hiçbir şey
      görünmez: ne bir satır, dekont ya da bildirim ne de karta bir ödeme (`card_payments_after`).
    - Belgelerin ulaştığı en yeni gün (bir ekstrenin kesimi, bir listenin son günü ya da bir dekontun satırı)
      sıradaki kesimi `LATE_DAYS` = 5 günden çok geçtiyse o kesimin ekstresi beklenmez.
    - Böyle her kesime kadar olan günler satırsız kapsanmış sayılır (`Quiet.skipped`). Ay sonu sonraki ekstreyi
      bunların ardından bekler.
    - Durgun kartın ekstresi istenmez: "gecikti" denmez, Yapılacaklar'da eksik belge sayılmaz (v1.2.6). Önceden
      belgeler kesimi henüz beş gün geçmemişken takvim geçince ekstresi isteniyordu. Kullanıcı boş ekstreyi
      gönderirse günler beklemeden kapanır; not bunu söyler (v1.2.7).
    - Kullanıcının kapandı dediği hesap zaten hiçbir şey beklemez.
    - 180 günden uzun durgun kalan kart (`ACTIVE_DAYS`), belgeleri duran her hesap gibi artık izlenmez: durgun
      günleri en yeni ekstresinden 180 gün sonra biter. Ay sonu, hesabın belgelerinin hâlâ gelip gelmediğine
      durgun günlere değil belgelerin kapsadığı günlere bakarak karar verir.
    - Sonradan gelen bir ekstre durgun bakiyeden başlamıyorsa aradaki ekstre düzenlenmiş demektir: o günler
      `eksik` olur. Karta bir ödeme ya da kartta bir dekont görülürse kart durgun olmaktan çıkar ve ekstresi yine
      beklenir.
  - **E-postayla gelmeyen ekstre** (v1.1.4, `analysis.unmailed_cards`): kartın en yeni ekstresini, kesiminden sonraki
    `LATE_DAYS` gün içinde gönderilmiş hiçbir e-posta getirmediyse banka o kartın ekstresini kullanıcıya
    e-postayla göndermiyordur. Ekstre yüklemeyle, içe aktarmayla ya da Telegram'dan gelmiştir, ya da kullanıcının
    haftalar sonra istediği bir e-postayla (Garanti'nin "Geçmiş Dönem Kredi Kartı Ekstresi"). Ay sonu, yapılacaklar
    ve Pano o kartın beklenen ekstresi için "e-postayla gelir" demez: ekstreyi, çıktığı günden (kesimin ertesi
    günü) başlayarak bankanın uygulamasından indirip eklemeyi söyler.
- **Tam aylar:** ortalama, eğilim ve tahmin yalnızca tam aylardan hesaplanır (`insights.complete_months`). Bir hesabın
  ilk ayı, hesap sıfır bakiyeyle başladıysa tam sayılır.
- **Gelir**
  - Gelir yalnızca hesap hareketi listesi olan aylarda bilinir; yalnızca kart belgesi olan aylarda tahmin edilmez.
  - Maaş ay sonlarına düşer; bir takvim ayında 0 ya da 2 maaş olabilir. Gelir takvim toplamlarından değil maaş
    serisinden alınır.

## Bölünmüş satırlar (F04)

Kullanıcı bir satırı birden çok kategoriye bölebilir: bir market fişinin bir kısmı ev eşyası, bir faturanın bir kısmı
cihaz taksiti olabilir.

- Yalnızca harcama, kişiye gönderilen para ve gelir bölünür. Kendi hesapları arası transfer, kart ödemesi, borç ve
  yatırım bölünmez: bunları türleri belirler.
- Parçalar satırın türünü, gününü, hesabını, belgesini ve notunu korur; yalnızca kategorileri, gereklilikleri ve
  tutarları kendilerinindir. Bir parçayı başka türde saymanın yolu bir kuraldır.
- Parçaların toplamı satırın tutarına kuruşu kuruşuna eşittir. Kur değişip satırın TL tutarı oynarsa parçalar aynı
  oranla paylaştırılır; yuvarlamadan kalanı son parça alır.
- Toplamlarda satırın yerini parçaları alır; her biri kendi kategorisinde sayılır. Ödeme düzeyindeki işler (düzenli
  ödeme serileri, büyük harcama, olağan dışı hareket, işlem sayıları) satırın bütününe bakar: bölünmüş bir satır tek
  ödemedir.
- Değerlendirme'nin üç aylık tahmininde son ödemesi bölünmüş düzenli bir ödeme parçalarıyla görünür: her parça
  kendi kategorisinde, aylık tutardan kendi payıyla. Kategori, grup ya da gereklilik süzgeci yalnızca tuttuğu
  parçaları sayar.
- Bölünmüş satırın kategorisi ve gerekliliği parçalarındadır; satırın kendisine ayrıca verilmez.
- Bir kural değişikliği satırın türünü bölünmeyen bir türe çevirirse ya da tutarı bir parçayı sıfıra indirecek kadar
  değişirse satır yeniden bütün sayılır. Parçalar düzeltmede saklanır, Yapılacaklar'da "Uygulanamayan bölme" çıkar.
- Bir dekontun bölünmüş satırını ekstre gösterince bölme ekstrenin satırına geçer; parçaların eski adresleri ekstrenin
  aynı parçalarını açar.

## Banka dışı faturalar (V1)

Banka dışı e-postalardan okunan fatura, makbuz ve siparişler sayılmaz. Esas olan banka akışlarıdır (K12). Bunlar
yalnızca banka satırlarıyla eşleştirilir:

| Durum | Kural |
|---|---|
| `matched` (eşleşti) | Aynı tutarda (dövizliyse kur farkı payıyla) bir banka satırı var. Faturada pencere fatura tarihinden son ödeme tarihine (+3 gün) kadardır; makbuzda −1…+3 gündür. Satıcı adı işyeriyle benzeşmelidir. Banka satırı faturayla ve kalemlerle zenginleşir. |
| `pending` (bekliyor) | Son ödeme tarihi gelmedi; takvimde yaklaşan ödeme olur. |
| `unmatched` (eşleşmedi) | Pencere geçti, satır yok. Bilgi olarak görünür, toplamlara girmez. Olası nedenler: başkası ödemiş, belgesi olmayan bir hesaptan ya da nakit ödenmiş, ya da hiç ödenmemiş. |

Uygulama (`invoices.py`):

- Tutar TL'de kuruşu kuruşuna aynıdır. Dövizli bir belgede satırın yazdığı döviz tutarı ("19,99 USD") aranır; TL
  tutarı bankanın kuruyla değişir.
- Son ödeme tarihini yazmayan faturanın penceresi tarihinden 30 gün sonrasına (artı 3 gün) kadardır.
- Satıcı adının kim olduğunu söyleyen bir kelimesi (dört harf ve üstü; hukuki biçim, iş kolu ve yer adı değil:
  "TURKCELL İLETİŞİM HİZMETLERİ A.Ş." → TURKCELL) satırın metninde bitişik ya da ayrı geçmelidir. Tutar ve tarih tek
  başına yetmez.
- Bir satır yalnızca bir belgeyi öder; eski belge önce seçer. Birden çok satır uyarsa faturada son ödeme tarihine,
  makbuzda belgenin tarihine en yakın olan alınır.
- Belgenin penceresi, hâlâ gelen hesapların belgelerinin ulaştığı son günden sonra bitiyorsa belge bekler: o günleri
  kapsayacak ekstre henüz gelmemiştir. Belgeleri en yenisinden 62 günden çok önce biten hesap sayılmaz.
- Aynı satıcı, numara, tarih ve tutarla iki kez gelen belge tek belgedir.
- Bekleyen bir TL faturası, son ödeme tarihi takvime düşer; satıcının bir önceki faturasını ödeyen hesaptan çıkar.
  Yabancı para birimindeki fatura takvime ve öngörüye girmez: TL tutarı banka çekince belli olur.
- Satıcının süren bir düzenli ya da dönemsel ödemesi varsa (ödeme alanı satıcıya eşleşmedeki gibi benziyorsa) bekleyen
  fatura o ödemenin kendisidir: faturanın günlerine düşen ilk beklenen ödeme faturanın tutarını alır, dayanağında
  faturanın numarası ve son ödeme tarihi yazar; fatura ayrıca takvime ve öngörüye girmez. Ödemenin günü, hesabı ve
  türü serininkidir: banka satıcıya şimdiye dek o gün ödedi, kartın çektiği bir ödeme de kartındır. Böylece aynı ödeme
  iki kez düşülmez.
- Hiçbir kuralın adlandırmadığı ("Diğer Harcamalar") eşleşmiş satır, kategorisini satıcının tam adından alır: kurallar
  "ÖRNEK ECZANESİ"ni tanır, bankanın yazdığı "IYZICO \*ORNEK"i tanımaz. Kategori satırı başka türlü sayacaksa (yatırım,
  borç) alınmaz; satırın türü ve tutarı değişmez. Kullanıcının düzeltmesi bundan sonra uygulanır.
