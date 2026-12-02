# ADR-0009: Ağ çıkışı politikası

Durum: Kabul edildi · Tarih: 2026-10-31 · Dayanak: K8, K10, K5

## Bağlam

MVP'de ağa yalnızca e-posta okuması çıkıyordu. Kullanıcı kur servislerini (K8) ve telefona bildirim gönderilmesini
(K10) onayladı; uzaktan erişim gerektiğinde Tailscale kullanılacak (K5).

## Karar

Uygulama yalnızca aşağıdaki dış bağlantıları kurar. Hepsi tek bir `egress` modülünden ve bir sunucu adı izin
listesinden geçer.

| Amaç | Hedef | Giden veri |
|---|---|---|
| E-posta okuma | IMAP (Gmail): TLS, sertifika denetimi | giriş bilgisi; kutu salt okunur açılır |
| E-posta okuma, tarayıcı eklentisiyle (ADR-0016) | `mail.google.com` ve Gmail'in ek sunucusu `mail-attachment.googleusercontent.com`: HTTPS, tarayıcının açık Gmail oturumuyla | yalnızca okuma istekleri (GET); iletiler yalnızca bu bilgisayardaki servise (127.0.0.1) gider |
| Bildirim e-postası | SMTP (Gmail): TLS | kullanıcının kendi adresine, seçilen ayrıntı düzeyinde ileti |
| Telegram | `api.telegram.org`: HTTPS | seçilen ayrıntı düzeyinde ileti; sohbet eşleştirmesi |
| Döviz kurları | TCMB, ECB ya da Frankfurter | yalnızca tarih |
| Enflasyon ve altın (isteğe bağlı) | TCMB EVDS | API anahtarı ve seri kodları |

- Telemetri, güncelleme denetimi, dış yazı tipi ya da dış betik yoktur.
- Ağ yoksa bu özellikler dışında her şey çalışır; kur çevirisi belgelerdeki kurlara döner.
- Tailscale uygulamanın değil, kullanıcının ağ katmanıdır (ADR-0012).
- Tarayıcı eklentisi servisin `egress` modülünden geçmez. Onun sınırı manifestteki adreslerdir: `mail.google.com`,
  Gmail'in "Orijinali indir"in yönlendirdiği ek sunucusu `mail-attachment.googleusercontent.com` (2026-11-01'de
  eklendi: "Orijinali göster" eklerin içeriğini vermiyor) ve `127.0.0.1:8643` (ADR-0016). Servisin kendisi eklenti
  yolunda e-posta için ağa çıkmaz.
- Yeni bir dış bağlantı ancak yeni bir ADR ile eklenir.

## Sonuçlar

- Olumlu: neyin ne zaman dışarı çıktığı tek bir yerden görülür ve test edilir; izin listesi dışındaki bir istek hata
  verir.
- Olumsuz: her yeni veri kaynağı bir karar gerektirir. Bu bilinçli bir tercihtir.

## Uygulama notu (Aşama 8, 2026-11-03)

Kur sağlayıcılarının sunucuları, 2026-11-03'te denenmiş adresleriyle:

| Sağlayıcı | Sunucu | Yol | Giden veri |
|---|---|---|---|
| TCMB günlük kurları | `www.tcmb.gov.tr` | `/kurlar/today.xml`, `/kurlar/YYYYAA/GGAAYYYY.xml` (hafta sonu ve tatilde 404) | yalnızca tarih |
| ECB referans kurları | `www.ecb.europa.eu` | `/stats/eurofxref/eurofxref-daily.xml`, `eurofxref-hist-90d.xml`, `eurofxref-hist.zip` | hiçbir şey |
| Frankfurter (ECB verisinin kopyası) | `api.frankfurter.dev` | `/v1/<başlangıç>..<bitiş>?base=EUR&symbols=…` | tarih aralığı ve birim kodları |
| TCMB EVDS (isteğe bağlı) | `evds3.tcmb.gov.tr` | `/igmevdsms-dis/series=…&startDate=…&endDate=…&type=json` | API anahtarı (istek başlığında) ve seri kodları |

- `evds2.tcmb.gov.tr` artık `evds3`'e yönlendiriyor; uygulama yönlendirme izlemez, doğrudan `evds3`'e gider.
- `evds3.tcmb.gov.tr` izin listesine TÜFE özelliğiyle girdi. Yalnızca kullanıcı Ayarlar'da kendi anahtarını
  girdiyse çağrılır; anahtar `key` başlığındadır, adreste ve günlükte yer almaz.
- Sağlayıcılar `egress` üzerinden yalnızca GET ile çağrılır: sertifika ve sunucu adı denetlenir, yönlendirme izlenmez,
  yanıt 1 MB ile sınırlıdır (ECB'nin bütün geçmişi zip olarak 642 KB). Yol `/` ile başlamalıdır: izinli sunucudan sonra
  gelen `@başka.adres/` gibi bir yol isteği başka bir sunucuya götürürdü.
- ECB'nin sunucusu macOS'taki Python'un sertifika denetiminden geçmedi (`CERTIFICATE_VERIFY_FAILED`): Python'un
  okuduğu kök sertifika dosyasında Sectigo'nun E46 kökü yok, sunucu da oraya götüren ara sertifikayı göndermiyor.
  Güven ayarı değiştirilmedi. Bu yüzden TCMB'ye ulaşılamazsa ECB'nin kurları önce Frankfurter'den istenir; ayarlardaki
  varsayılan sıra `document`, `tcmb`, `frankfurter`, `ecb`.

## Not (2026-11-08, ADR-0021)

Telegram bağlantısı belge de getirir: eşleşmiş sohbetin bota gönderdiği belgeler, uzun yoklamayla okunan iletilerden
bulunup `api.telegram.org`'un dosya sunucusundan (`/file/bot…`) indirilir. Sunucu aynıdır, izin listesi değişmez.
Telegram'a giden veri okuma istekleri ve yanıtlar kadar genişler; yanıtlar tutar taşımaz. `egress.https_get`'in yanıt
sınırını çağıran verebilir: belge indirmesi 20 MB'ye kadar alır, kurlar 1 MB'yle sınırlı kalır.

## Not (2026-11-10, ADR-0022)

"Güncelleme denetimi yoktur" maddesinin yerini [ADR-0022](0022-releases-and-updates.md) aldı (K29). İzin listesine
GitHub'ın sürüm sunucuları girdi:

| Amaç | Sunucu | Yol | Giden veri |
|---|---|---|---|
| Sürüm bildirgesi ve güncelleme dosyası | `github.com` | `/<depo>/releases/latest/download/iplikci-nedim-surum.json` (ve `.sig`), `/<depo>/releases/download/<etiket>/<dosya>` | hiçbir şey |
| GitHub'ın yönlendirdiği dosya sunucuları | `release-assets.githubusercontent.com`, `objects.githubusercontent.com` | GitHub'ın verdiği adres | hiçbir şey |

- Yalnızca GET. `egress` bu iki sunucuya giden yönlendirmeleri izler, başkasına gideni izlemez; her adım yine izin
  listesinden ve sertifika denetiminden geçer.
- Güncelleme dosyası diske akışla iner; bildirgenin söylediği boyutu aşan yanıt kesilir.
- `[updates] mode = "off"` iken GitHub'a hiç sorulmaz (demo veri klasörü böyle kurulur).

## Not (2026-11-14, ADR-0024)

Eklentinin adresleri değişmedi. Eşleşmemiş eklenti programı bulamazsa, kullanıcı düğmeye basınca son kurulum paketinin
GitHub'daki adresini (`github.com/<sürümler deposu>/releases/latest/download/<paket>`) yeni bir sekmede açar
([ADR-0024](0024-extension-leads-to-download.md)). İndirmeyi tarayıcı yapar. Eklenti GitHub'a istek yapmaz ve veri
göndermez; programın orada olup olmadığına yalnızca 127.0.0.1:8643'ün sağlık denetimiyle bakar. Servisin kendisi bu
yolda ağa çıkmaz.

## Not (2026-12-03, ADR-0026)

İzin listesine `api.nbp.pl` girdi (K34): gram altının fiyatı Polonya Merkez Bankası'nın (NBP) açık API'sinden,
yalnızca tarih aralığıyla ve GET ile alınır (`/api/cenyzlota/…`, `/api/exchangerates/rates/a/usd/…`). Tablodaki
"Enflasyon ve altın: TCMB EVDS" satırının altın kısmı böylece NBP'ye geçti: EVDS'nin gram altın serisi aylık ve iki
ay gecikmelidir. NBP yalnızca verilerde bir altın hesabı varken sorulur.
