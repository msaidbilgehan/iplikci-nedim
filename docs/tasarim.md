# Arayüzün tasarımı

1.3.0'dan beri İplikçi Nedim'in arayüzü **iptir** ([ADR-0027](adr/0027-two-interfaces.md),
[K35](v1/requirements.md#kararlar)). Bu sayfa onun kurallarını tek yerde tutar; bir sayfa eklenirken ya da
değişirken önce buraya bakılır. Önceki arayüz Ayarlar'dan geri açılabilir; o arayüzün kuralları
[özelliklerin](v1/features.md) "Ortak kurallar"ındadır.

## Ne üzerine

Para kendi kendine gider: kartlar, talimatlar, abonelikler. İplikçi Nedim ipin ucunu kullanıcının elinde tutar.

Kullanıcı arayüzü günde bir iki kez, işinin arasında açar; finansçı değildir. Şu sorularla gelir, en sık sorulandan
başlayarak: yetiyor mu, sırada ne var, benden bir şey bekleniyor mu, nereye gitti, bu neydi?

His: **rahat**.

## İmza: teller

Eldeki para bir iplik demetidir. Her tel aynı tutardır (çoğu kişide 1.000 TL; para çoksa birim büyür, azsa küçülür ve
hep resmin altında yazar).

- Gelir gelince teller katılır, bir ödeme günü gelince ayrılır. Demetin kalınlığı o gün eldeki paradır.
- **Altın, kullanıcıda kalan paradır:** her şey ödenince kalan ve kenara konan. Altın başka hiçbir şey için
  kullanılmaz: bağlantı, seçili sayfa ya da "yeni" altın olmaz.
- **Düz** tel belgede vardır, **kesikli** tel tahmindir ya da borçtur. **Kopuk** ip, o günlerin belgesinin eksik
  olduğunu söyler. **Noktalı kırmızı** iz, yetmeyen paradır.
- Resim sayfanın üstünde, koyu zemindedir; altında kâğıt ve liste vardır. Listede her tutarın yanında kendi telleri
  durur.
- Geniş pencerede ip yatar, telefonda soldan aşağı sarkar.

## Yerler

Bugün, Hareketler, Aylar, Hesaplar, Düzenli, Belgeler; Ayarlar kenardadır. Telefonda ilk beşi altta durur, ötekiler
baştaki "…" menüsündedir. Adresler önceki arayüzün adresleridir: bir bildirimin, Telegram iletisinin, eklentinin ya da
Claude'un verdiği bağlantı iki arayüzde de aynı konuyu açar.

| Yer | Adres | Ne sorusuna yanıt | Altında kalanlar |
|---|---|---|---|
| Bugün | `/` | Yetiyor mu, sırada ne var, benden ne bekleniyor? | `/yapilacaklar`, `/bildirimler` (Haberler), `/akis` (programın gördüğü her şey) |
| Hareketler | `/islemler` | Bu neydi, nereye gitti? | `/takvim` |
| Aylar | `/ay-sonu`, `/ay-sonu/2026-10` | O ay ne geldi, nereye gitti, ne kaldı? | `/degerlendirme` (Uzun dönem) |
| Hesaplar | `/hesaplar`, `/hesaplar/<hesap>` | Param nerede duruyor? | `/doviz` |
| Düzenli | `/abonelikler` | Ayın ne kadarı baştan belli? | |
| Belgeler | `/belgeler`, `/belgeler/<belge>` | Belgeler yerinde mi, sırada ne gelecek? | `/faturalar`, `/belge-ekle` |
| Ayarlar | `/ayarlar?acik=<satır>` | Nasıl ayarlı? | `/kurallar`, `/sistem`, `/kurulum`, `/kurulum/eklenti`, `/kurulum/claude` |

Önceki sayfaların sekmelerinden kendi yeri olanlar oraya götürür: `/akis?bolum=su-an` Hesaplar'dır,
`/bildirimler?bolum=kurallar` Ayarlar'ın "Ne zaman haber verilsin" satırıdır. `web/src/thread/routes.test.tsx` eski
adreslerin hepsini gezer.

## Bir sayfa nasıl kurulur

- **Bir cümleyle açılır** ve o cümle durumu söyler: "Her şey ödenince 14.000 TL kalıyor." Sayfanın adı başlık olmaz;
  yalnızca Ayarlar ve başka sayfanın altında duran sayfalar adını yazar.
- Sonra **kullanıcının soruları**, sorulma sırasıyla gelir.
- **Aynı anda bir şey açıktır.** Ayrıntı, sorulduğu yerde açılır: geniş pencerede listenin yanında, telefonda sayfa
  olarak. Sade / Ayrıntılı seçimi yoktur.
- **"Emin misiniz?" sorulmaz.** Yapılan alttaki iletide söylenir ve "Geri al" ile geri alınır. Yalnızca geri
  alınamayacak iş önceden sorar ve neyin kaybolacağını söyler (bir belgeyi kaldırmak, servisi durdurmak).
- **"Geri al" yalnızca o işi geri alır**, arada yapılanlar durur; yapılamazsa aynı iletide nedeni yazar. Yazılan bir ad
  ya da not, kaydedilene dek alanında durur.
- **Boş, tek, çok, geç ve eksik günler** çizilir: ilk gün tek bir iş ister; belgeler haftalarca gelmediyse sayfa
  tahminle konuştuğunu söyler; kırk satırlık liste kısalır.
- **Bilinmeyen, sıfır diye yazılmaz.** Elde ne olduğu belgelerde yoksa sayfa bunu söyler; bir yerde bulunmayan arama
  öbür yerlerde kaç tane olduğunu yazar.
- Bir rakam, kullanıcının yapacağı bir şeyi değiştirmiyorsa yazılmaz.
- Rakamlar servisindir: arayüz para hesaplamaz, çizer. Hesap gerekiyorsa bir kullanım senaryosu olur
  (`app/in_hand`, `app/moves`, `app/questions`).

## Görünüş

Renkler anlamlarıyla adlandırılır (`web/src/thread/styles/tokens.css`). Açık ve koyu tema ayrı ayrı ölçülüdür.

| Ad | Ne zaman | Açık | Koyu |
|---|---|---|---|
| `field` | ipin yattığı zemin | `#0a4643` | `#0b3b38` |
| `strand` | tel | `#cfe3dc` | `#bcd4cc` |
| `gold` | kullanıcıda kalan, kenara konan | `#ffc640` | `#f5bd3c` |
| `lack` | yetmeyen, eksik (zeminde) | `#ffab95` | `#ffa58e` |
| `paper`, `side` | listelerin kâğıdı, yandaki kart ve açık satır | `#ffffff`, `#f3f7f5` | `#0f1716`, `#162120` |
| `ink`, `ink-2` | yazı, ikinci yazı | `#10211f`, `#465956` | `#e5eeeb`, `#a7b8b4` |
| `bad` | reddedilen, olmayan (kâğıtta) | `#ad3018` | `#ff9a85` |
| `main` | sayfanın ana düğmesi | `#0a4643` | `#d8e9e3` |

- Kırmızı yalnızca olmayan ya da reddedilen içindir ve hep sözle birliktedir. Yeşil yoktur: iyi giden şey sessizdir.
- Yazı Rubik'tir (OFL, programla gelir; ağdan alınmaz). İlk söz 56, sayfanın sözü 44, 36 ya da 31, ad 24, başlık 18,
  gövde 15, küçük 13 piksel; iki kalınlık: 400 ve 500. Alt alta duran rakamlar aynı genişliktedir.
- Boşluklar 4'ün katlarıdır; satır 52, kenar 40, 24 ya da 16. Köşe denetimlerde 10, yüzenlerde 16. Gölge yalnızca
  yüzendedir. Listeler ince çizgiyle ayrılır, kutuya konmaz.
- Yanıt 120, yer değiştirme 220 milisaniyedir. Kullanıcının "az hareket" isteğine uyulur.
- Parmakla basılan her şey en az 44 pikseldir. Baskıda zemin beyaza, teller koyuya döner.

## Sözler

- Elde, kenarda, borç, kalan, eksik. "Net varlık, varlıklar, nakit akışı, kapanış, provizyon, kategori" ipin
  sayfalarında yoktur; kategorinin adı "tür"dür.
- "Siz" denir. Düğme yapacağı işi söyler ("Kaydet", "Belge ekle"). Tahmin, tahmin diye yazılır. Ünlem yoktur.
- Kesme işareti `’`, tırnak `“ ”`. Veriden gelen adlara ek `thread/lib/endings` ile eklenir ("26 Aralık’ta",
  "TEB’in"); elle yazılmaz.
- Servisin cümleleri ekran adı söylemez: iki arayüzde de doğru olmalıdır.
- Metinler `web/src/locales/tr/` altındadır, her yerin kendi dosyası vardır: `today`, `asks`, `moves`, `months`,
  `balances`, `regular`, `papers`, `prefs`, `news`, `frame`, `add`.

## Kod

`web/src/thread/`: `App` ve `routes`, çerçeve `frame/`, ortak parçalar `parts/`, hesapsız yardımcılar `lib/`, her yer
kendi klasöründe (`today`, `moves`, `months`, `accounts`, `regular`, `papers`, `settings`, `news`), görünüş `styles/`.

- `parts/Strands`, `parts/Falls` ve `parts/Hang` ipi çizer; `lib/strands` tellerin yerini, `lib/falls` düşüşlerin
  sırasını bulur. Bunlar saf işlevlerdir ve testleri vardır.
- `parts/Line` listenin satırıdır, `parts/Waiting` bekleyişi ve hatayı, `parts/message` yapılanı ve geri almayı söyler.
- **Önceki arayüzden kalan sayfalar** (`/degerlendirme`, `/doviz`, `/takvim`, `/faturalar`, `/kurallar`, `/sistem`,
  `/kurulum…`, `/yapilacaklar`) `frame/Kept` ile ipin çerçevesinde açılır. Parçaları `data-part` ile kim olduğunu
  söyler, görünüşlerini `styles/shared.css` verir. Başka adla anılan şeylerin sözleri `locales/tr/overlay.json`'dadır
  ve yalnızca ip açılınca öncekilerin üstüne konur.
- Yeni bir sayfa eklenince: adresi `routes.tsx`'e ve gerekiyorsa `places.ts`'e, metinleri kendi dosyasına, adresi
  `e2e/tests/thread/pages.spec.ts`'e girer. Test her sayfayı iki temada, bilgisayarda ve telefonda açar; axe'tan
  geçmesini ve yana taşmamasını ister.

## İki arayüz

Hangi arayüzün açılacağını tarayıcı hatırlar (`localStorage`, `iplikci.interface`). Yeni arayüzde Ayarlar → Program →
"Eski arayüze dön", eskisinde Ayarlar'ın ilk kartı "Yeni arayüze geç" ötekini aynı adreste açar. `main.tsx` yalnızca
seçilenin kodunu ve stilini yükler. Servis, API ve veriler ortaktır. Daha seçim yapmamış bir tarayıcı, arayüzün
yenilendiğini "Tamam" denene dek sayfaların üstünde söyler; ilk günü burada geçirene söylemez.
