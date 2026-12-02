# ADR-0026: Gram altının fiyatı Polonya Merkez Bankası'nın (NBP) açık API'sinden alınır

Durum: Kabul edildi · Tarih: 2026-12-03 · Dayanak: K34, K8 · [ADR-0009](0009-network-egress-policy.md)'un izin
listesine `api.nbp.pl`'i ekler; ADR-0009'un tablosundaki "Enflasyon ve altın: TCMB EVDS" satırının altın kısmının
yerini alır

## Bağlam

- Altın hesapları gram tutar. Kur sağlayıcılarının hiçbiri altın vermiyordu: TCMB'nin günlük bülteninde yalnızca
  dövizler var, ECB'nin referans kurlarında ve onları kopyalayan Frankfurter'de de altın yok. EVDS'nin gram altın
  serisi (`TP.MK.KUL.YTL`, külçe altın satış fiyatı) aylık ortalamadır, iki ay kadar geriden gelir ve 2026-11-28'de
  hâlâ Mayıs 2026'da duruyordu. Bu yüzden altının TL değeri yoktu; net varlık, Hesaplar, Şu an ve Döviz altını
  "güncel altın fiyatı belgelerde yok" diyerek dışarıda bırakıyordu.
- Kullanıcı 2026-12-03'te bunun nedenini sordu ([K34](../v1/requirements.md#kararlar)): "Altın fiyatının
  verilmemesini anlayamadım, illa vardır neden vermesinler ki? Oralarda yoksa başka bir public serviste vardır. Buna
  göre bir implementasyon da uygulayalım."
- Adaylar 2026-12-03'te bu Mac'ten, programın istemcisi gibi tarayıcısız bir istekle denendi:

| Kaynak | Sonuç |
|---|---|
| LBMA'nın JSON'u (`prices.lbma.org.uk`) | 403: betikten gelen isteği reddediyor |
| Borsa İstanbul'un referans fiyatı | Yalnızca sayfanın betikleriyle yükleniyor; sayfaların bir kısmı boş yanıt verdi. Belgelenmiş bir API değil |
| gold-api.com | Anlık ons fiyatı anahtarsız; geçmiş ücretli; ticari ve resmî olmayan bir servis |
| freegoldapi.com | Yahoo'dan derlenmiş bir veri dosyası; Şubat 2026'da bitiyor |
| Truncgil Finans | Kapalıçarşı fiyatlarını derleyen resmî olmayan bir servis; geçmiş yok |
| Stooq'un CSV'si | 404 |
| **NBP (Narodowy Bank Polski)** | **200, JSON, anahtarsız; 2013-01-02'den bu yana her Polonya iş günü** |

## Seçenekler

| Seçenek | Özü | Neden seçilmedi / seçildi |
|---|---|---|
| A — Altının fiyatsız kalması | Gram ve alış maliyeti gösterilir, TL değeri gösterilmez | Kullanıcının varlığının bir kısmı net varlıkta görünmez; K34 bunu reddetti. |
| B — EVDS'nin serisi | Kullanıcının EVDS anahtarıyla aylık gram fiyatı | Aylık ve iki ay geriden geliyor, serinin durduğu görülüyor; anahtarı olmayan kullanıcıda hiç çalışmaz. |
| C — Resmî olmayan bir Türk servisi (Truncgil, Kapalıçarşı derlemeleri) | Gram altının TL alış ve satış fiyatı doğrudan | Kaynağı belirsiz ve kazınmış veri; geçmişi yok; kullanım koşulları belirsiz. |
| D — Ticari bir anlık fiyat API'si (gold-api.com) | Ons fiyatı × TCMB'nin dolar kuru | Geçmiş yok; ticari bir servisin ücretsiz ucuna bağlanmak; koşullar her an değişebilir. |
| **E — NBP'nin altın fiyatı** | Merkez bankasının hesapladığı 1000/1000 ayar bir gram altının zlotı fiyatı ve aynı günün dolar kuru, ikisi de NBP'nin açık API'sinden | **Seçildi:** resmî, anahtarsız, ücretsiz, 2013'ten bu yana günlük geçmişi olan belgelenmiş bir API; dışarı yalnızca tarih aralığı gider. |

## Karar

- İzin listesine `api.nbp.pl` girer (`egress.NBP`). İstekler `egress.https_get` ile yalnızca GET'tir: sertifika ve
  sunucu adı denetlenir, yönlendirme izlenmez, yanıt 1 MB ile sınırlıdır. Dışarı yalnızca tarih aralığı gider.

| Ne | Yol | Yanıt |
|---|---|---|
| Altın fiyatı | `/api/cenyzlota/<başlangıç>/<bitiş>?format=json` | `[{"data": "2026-12-02", "cena": 477.97}, …]`: 1000/1000 ayar 1 g altın, zlotı |
| Doların kuru (A tablosu) | `/api/exchangerates/rates/a/usd/<başlangıç>/<bitiş>?format=json` | `{"code": "USD", "rates": [{"effectiveDate": "2026-12-02", "mid": 4.0808}, …]}` |

- Bir istek en çok 93 günü kapsar (NBP'nin sınırı) ve aralığın ilk gününden bir hafta önceden başlar: yanıt aralıktan
  önceki bir iş gününü de tutar, böylece bir Polonya tatiliyle başlayan aralığın o gün fiyatsız olduğu bilinir.
  Hiç fiyat olmayan aralık 404'tür. Bitişi Varşova'nın bugününden sonra olan istek 400 alır; İstanbul'da gece
  yarısından sonra Varşova bir önceki gündedir. Bu yüzden UTC'nin bugününden sonraki gün istenmez (Varşova UTC'nin
  hep önündedir).
- Gramın TL fiyatı: zlotı fiyatı ÷ doların zlotı kuru (gramın dolar değeri) × kur defterinde o günün dolar kuru
  (TCMB'nin alış ve satış kuru, yoksa referans kur), kuruşa yuvarlanır. Kur defterine `GR` birimi ve `nbp` kaynağıyla
  girer (`fx_rates`); bir günün fiyatı yoksa defter yine bir haftaya kadar geriye bakar. Lira yerine dolar, çünkü NBP
  liranın kurunu dört ondalıkla, üç anlamlı basamakla yazıyor (0,0802): gram fiyatı binde bir adımlarla oynardı.
- NBP yalnızca verilerde bir altın hesabı varken sorulur: geçmiş, altın hesabının en eski gününden (2013-01-02'den
  önce değil) çekilir; sonra her gün 16:30'daki kur işiyle. Kur defterinde dolar kuru henüz olmayan gün sonraki
  çekime kalır. Ayarlardaki `[fx] providers` listesine `nbp` girer ve varsayılan listede vardır; listeden çıkarılırsa
  altının TL değeri olmaz.
- Değerleme: altın varlıktır, fiyatın alış tarafıyla değerlenir. Fiyat piyasa fiyatıdır: banka altını alırken biraz
  daha az öder; ekranlar bunu söyler. Net varlık, Hesaplar, Şu an, Döviz (değer, alış maliyeti, kazanç), net varlığın
  gram altın karşılığı ve öngörünün "eldeki para" hesabı (`now.cover`) altını sayar. Fiyat alınmadıysa altın gramıyla
  ve maliyetiyle görünür, toplamlara girmez ("altın fiyatı henüz alınmadı").
- Kur makası hesabı altını kapsamaz: bankanın altın alım-satımları NBP'nin fiyatıyla karşılaştırılmaz.

## Sonuçlar

- Olumlu: altının TL değeri belli olur; kaynak resmî, ücretsiz ve anahtarsızdır; geçmiş fiyatlar Kurlar sekmesinde
  görünür.
- Olumsuz: fiyat yabancı bir merkez bankasının hesapladığı uluslararası fiyattır ve dolar üzerinden TL'ye çevrilir;
  Kapalıçarşı'nın ve bankaların fiyatlarından makaslarıyla ayrılır. Polonya tatillerinde bir önceki günün fiyatı
  kullanılır. NBP, sorulan tarih aralıklarını ve bilgisayarın IP adresini görür; altın tutmayan kullanıcı NBP'ye hiç
  bağlanmaz.
