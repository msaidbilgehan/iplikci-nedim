# ADR-0027: Arayüz baştan tasarlanmış iptir; önceki arayüz Ayarlar'dan geri açılabilir

Durum: Kabul edildi · Tarih: 2026-12-26 · Dayanak: K35, G7 · [ADR-0008](0008-frontend-pwa.md)'in yığınını korur,
ekranlarının yerine yenilerini koyar

## Bağlam

- Kullanıcı 2026-12-26'da projenin baştan nasıl tasarlanacağını sordu ve bir demo istedi. Demoda para bir iplik
  demetidir: gelir gelince teller katılır, ödeme günü gelince ayrılır, altın teller kullanıcıda kalandır. Demoyu gördü
  ve uygulanmasını, Ayarlar'a da eski arayüze dönmek için bir düğme konmasını istedi
  ([K35](../v1/requirements.md#kararlar)).
- Önceki arayüzün 24 ekranı var ve bildirimler, Telegram iletileri, tarayıcı eklentisi, Claude'un yanıtları ve yer
  imleri onların adreslerine götürüyor.
- Ekranların bir kısmı uzun ve denenmiş işler yapıyor: bildirim kuralının düzenleyicisi, Telegram'ın eşleşmesi,
  eşitleme, belge görüntüleyicisi, satır bölme. Bunları yeniden yazmak hata getirir, kullanıcıya bir şey katmaz.
- Demonun üç şeyi üründe yoktu: gün gün eldeki para, kullanıcıya sorulan sorular ve yazılanı anlayan arama.

## Seçenekler

| Seçenek | Özü | Neden seçilmedi / seçildi |
|---|---|---|
| A — Eskisini değiştirmek | Ekranlar yerinde yeniden çizilir, eskisi silinir | Kullanıcı eskisine dönebilmek istiyor. |
| B — İki ayrı uygulama | Yeni arayüz ayrı bir paket ve ayrı bir adreste | Bağlantılar iki adrese bölünür; iki derleme, iki hizmet çalışanı, iki oturum. |
| C — Bir ekranda iki görünüm | Her bileşen iki tasarımı da bilir | Her bileşen koşullarla dolar; yeni tasarımın yerleri eski ekranlarla bire bir örtüşmüyor. |
| **D — Tek derleme, iki kök** | `main.tsx` tarayıcının seçtiği arayüzün kökünü yükler; adresler, API ve ortak parçalar birdir | **Seçildi:** seçilmeyenin kodu ve stili yüklenmez, bağlantılar iki arayüzde de çalışır, değişmeyen parçalar bir kez yazılır. |

## Karar

- **Seçim** tarayıcıda durur (`localStorage`, `iplikci.interface`: `thread` ya da `classic`); seçilmemişse ip açılır.
  Yeni arayüzde Ayarlar → Program → "Eski arayüze dön", eskisinde Ayarlar'ın ilk kartı ve başlıktaki Görünüm paneli
  ötekini aynı adreste açar; sayfa baştan yüklenir. Programın ayarı değildir: iki bilgisayarda, iki tarayıcıda farklı
  olabilir ve eşitlenmez. Seçim yapmamış bir tarayıcıya arayüzün yenilendiği, okunana dek sayfaların üstünde söylenir
  (`frame/Strips`); ilk günü yeni arayüzde geçirene söylenmez.
- **Adresler ortaktır.** İp, eskisinin her adresinde aynı konuyu açar. Kendi yeri olan bir sekme oraya yönlendirilir
  (`thread/frame/Moved`). Bir test iki yönlendirme tablosunu karşılaştırır ve her adresi açar.
- **Yeni kod** `web/src/thread/`'dedir, kendi stiliyle. Eski parçalar kim olduklarını `data-part` ile söyler; ipin
  stili onları oradan bulur (`styles/shared.css`). Eski arayüzün görünüşü değişmez.
- **Değişmeyen sayfalar** (`/degerlendirme`, `/doviz`, `/takvim`, `/faturalar`, `/kurallar`, `/sistem`, `/kurulum…`,
  `/yapilacaklar`) ipin çerçevesinde açılır (`frame/Kept`). Başka adla anılan yerlerin sözleri bir katmanla değişir
  (`locales/tr/overlay.json`).
- **Hesap servistedir.** Demonun getirdikleri servisin kullanım senaryolarıdır: gün gün eldeki para (`app/in_hand`,
  F23), kullanıcıya sorulanlar (`app/questions`, F24), aramanın anladığı sözler (`rules/search.yaml`, `asked`) ve
  bulunanların toplamı (`app/moves`, F25). Aramanın sözleri eski arayüzün listesinde, CSV'de ve saklanan aramalarda da
  aynı anlama gelir.
- Servisin cümleleri ekran adı söylemez: "Sistem ekranına bakın" yerine ne olduğu yazılır.
- Kurallar tek sayfadadır: [Arayüzün tasarımı](../tasarim.md).

## Sonuçlar

- Bir ekranın davranışı değişince iki arayüz de düşünülür. Eskisi yeni özellik almaz: yalnızca bozulursa düzeltilir.
- Derlemede iki arayüzün parçaları da vardır; tarayıcı yalnızca seçilenin sayfalarını yükler, hizmet çalışanı ikisini
  de saklar.
- Uçtan uca testler ikiye ayrıldı: `e2e/tests/thread` ve `e2e/tests/classic`.
- Eski arayüzün ne zaman kaldırılacağı kullanıcının kararıdır. Kaldırılınca `ClassicApp`, `components/Layout`, yalnızca
  onun kullandığı ekranlar ve `data-part` işaretleri gider; ipin çerçevesindeki sayfalar kalır.
