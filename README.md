<p align="center">
  <img src="web/public/logo.png" width="112" alt="">
</p>

<h1 align="center">İplikçi Nedim</h1>

<p align="center">
  Bankalarınızın gönderdiği belgelerden paranızın nereye gittiğini çıkaran,<br>
  ne yapmanız gerektiğini söyleyen ve kendi bilgisayarınızda çalışan kişisel finans asistanı.
</p>

<p align="center">
  <a href="https://github.com/msaidbilgehan/iplikci-nedim/releases/latest/download/iplikci-nedim-macos-aarch64.dmg"><img src="https://img.shields.io/badge/MACOS%20%C4%B0%C3%87%C4%B0N%20%C4%B0ND%C4%B0R-APPLE%20SILICON-0f7069?style=for-the-badge&logo=apple&logoColor=white" alt="macOS için indir"></a>
  <a href="https://chromewebstore.google.com/detail/biegljgcnlkdokmfpdejecddgaekplof"><img src="https://img.shields.io/badge/CHROME%20EKLENT%C4%B0S%C4%B0-WEB%20STORE-0f7069?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Tarayıcı eklentisi Chrome Web Store'da"></a>
</p>

<p align="center">Ücretsiz · Açık kaynak · Hesap açmak yok · Verileriniz bilgisayarınızda kalır</p>

<p align="center">
  <img src="docs/gorseller/bugun.gif" width="860" alt="Bugün: eldeki para bir iplik demeti olarak çizilir; ipin üstünde ileri bir güne bakılır, sonra 60.000 liralık bir şeye paranın yetip yetmediği denenir">
</p>

## Ne yapar?

Bankalar her ay ekstre, dekont ve bildirim gönderir; çoğu okunmadan e-posta kutusunda kalır. İplikçi Nedim onları
sizin yerinize toplar, okur ve aklınızdaki sorulara yanıt verir:

- **Yetiyor mu?** Beklenen her şey ödenince elinizde ne kalacağını söyler.
- **Sırada ne var?** Kart son ödemeleri, düzenli ödemeler ve sonraki geliriniz, günü ve tutarıyla.
- **Nereye gitti?** Biten ayda ne geldi, ne gitti, size ne kaldı; neye her zamankinden çok harcadınız.
- **Benden bir şey bekleniyor mu?** Son günü gelen bir ödeme, eksik bir belge ya da bitirdiğiniz hâlde para çeken
  bir abonelik varsa sorar.

Bankanıza bağlanmaz, banka şifrenizi hiç istemez: size zaten gelen belgeleri okur.

## Paranızın ipi

Yukarıdaki resimde elinizdeki para bir iplik demetidir. Her tel aynı tutardır: geliriniz gelince teller katılır, bir
ödemenin günü gelince ayrılır. Altın teller sizde kalacak paradır, kesikli teller tahmindir.

- İpin üstündeki noktayı bir güne çekin: o gün elinizde ne olacağını söyler.
- Bir şey almadan önce "Bir şey alsam yeter mi?"ye tutarını yazın. Kartla ya da taksitle alırsanız hangi gün ne
  ödeyeceğinizi de gösterir.
- Döviziniz ve yatırımlarınız da sayılır; isterseniz yalnız TL hesaplarınıza bakın.

## Sizden bir şey beklenirse sorar

<p align="center">
  <img src="docs/gorseller/sorular.png" width="560" alt="Sizden beklenen 4 şey: son günü gelen bir kart ödemesi, bitirilen bir aboneliğin yine para çekmesi, eksik ve işlenemeyen birer belge">
</p>

Bir kartın son günü gelince, bitirdiğiniz bir abonelik yine para çekince, aynı tutar iki kez alınınca ya da bir belge
eksik kalınca Bugün sayfasında sorar. Çoğunu tek basışla yanıtlarsınız; verdiğiniz yanıtı geri de alabilirsiniz.

İsterseniz bilgisayarınızın bildirimleriyle ya da Telegram'dan da haber verir: yaklaşan son ödeme, zam, beklenen ama
gelmeyen bir ödeme, büyük bir harcama. Gece rahatsız etmez; o saatlerde olanlar sabah tek bir özetle gelir.

## Belgeleri kendisi toplar

<p align="center">
  <img src="docs/gorseller/belgeler.png" width="760" alt="Belgeler: her hesabın belgesi olan günleri bir ip olarak çizilir, belgesi eksik günlerde ip kopuktur">
</p>

- Gmail'deki banka e-postaları [İplikçi Nedim Köprüsü][magaza] tarayıcı eklentisiyle kendiliğinden gelir. Eklenti
  Gmail'de hiçbir şeyi değiştirmez: iletiler okunmamış kalır, taşınmaz, silinmez.
- Bankanın uygulamasından indirdiğiniz ekstreyi ya da dekontu İplikçi Nedim'in penceresine bırakın ya da Telegram'daki
  kendi botunuza gönderin. Dosyanın adı önemli değildir; İplikçi Nedim her belgeyi içeriğinden tanır.
- Belgeler sayfasında her hesabın bir ipi vardır. İp bir yerde kopuksa o günlerin belgesi eksiktir; oraya basıp
  ekleyebilirsiniz.
- Her belgenin aslı saklanır. Ekrandaki her rakamdan dayandığı belgeye gidebilirsiniz.

## Bu neydi?

<p align="center">
  <img src="docs/gorseller/arama.gif" width="760" alt="Hareketler'de “ekim market” yazılınca Ekim'in market hareketleri bulunur; birine basınca yanında açılır">
</p>

Hareketler'de aradığınızı aklınıza geldiği gibi yazın: "ekim market", "2000 üstü", "gelenler". İplikçi Nedim ne
anladığını ve bulduklarının toplamını yazar. Bir harekete basınca neden öyle sayıldığını, bankanın belgesindeki
satırını ve aynı yere önceki ödemelerinizi görürsünüz. Türü yanlışsa bir kez düzeltin: aynı yerin bundan sonraki
hareketleri de öyle sayılır.

Virgülle ayırırsanız iki şeyi birden arar.

## Ay ay ne oldu?

<p align="center">
  <img src="docs/gorseller/aylar.png" width="760" alt="Aylar: Ekim'de gelen paradan hangi türlere ne ayrıldığı ve ne kaldığı bir ip olarak çizilir">
</p>

Aylar bir ayı baştan sona çizer: ne geldi, neye ne ayrıldı, size ne kaldı. Altında her zamankinden fazla gidenleri ve
ne yapabileceğinizi yazar. "Her zamanki" derken yalnızca bitmiş aylara bakar ve kaç aya baktığını söyler.

## Paranız nerede?

<p align="center">
  <img src="docs/gorseller/hesaplar.png" width="760" alt="Hesaplar: borçlar çıkınca ne kaldığı, her hesapta ne olduğu ve önce hangi kartın ödeneceği">
</p>

Hesaplar, borçlarınız çıkınca ne kaldığını söyler: lira, euro ya da dolar olarak. Her gün kullandığınız parayı kenarda
duran paradan ayırır; hangi kartın önce ödeneceğini yanında yazar.

## Her ay ne ödüyorsunuz?

<p align="center">
  <img src="docs/gorseller/duzenli.png" width="760" alt="Düzenli: her ay ödenenler ve gelirin ne kadarının baştan belli olduğu">
</p>

Düzenli, aboneliklerinizi ve faturalarınızı kendisi bulur; her ayın ne kadarının baştan belli olduğunu, neye zam
geldiğini söyler. Bitirdiğiniz bir aboneliği işaretlerseniz yine para çektiğinde haberiniz olur.

## İplikçi Nedim konuşur

<p align="center">
  <img src="docs/gorseller/koyu-tema.png" width="760" alt="Bugün sayfası koyu temada, İplikçi Nedim'in sözüyle">
</p>

Bugün sayfasında İplikçi Nedim paranızın durumuna göre sözlerinden biriyle seslenir. Neden o sözü söylediği altında
tek cümleyle yazar. Adını parayı sıkı tutan bir karakterden alır; İngilizce adı Money-Grubber.

Açık tema yerine koyu temayı seçebilirsiniz. 1.3.0'dan önceki arayüzü tercih ediyorsanız Ayarlar → Arayüz'de "Eski
arayüze dön"e basın: verileriniz ikisinde de aynıdır, yenisine de oradan dönersiniz.

## Claude'a sorun (isteğe bağlı)

Claude'u bağlarsanız "Bu ay neden fazla harcadım?" ya da "Hangi aboneliklerim var?" gibi sorulara İplikçi Nedim'deki
verilerinize ve belgelerinize bakarak cevap verir. Bir kuralı ya da bir işlemi değiştirmeden önce ne değişeceğini
gösterir ve onayınızı bekler. Nasıl bağlanacağını Ayarlar → Claude adım adım gösterir.

## Verileriniz sizde kalır

- İplikçi Nedim bilgisayarınızda çalışır. Bulut yok, hesap açmak yok, abonelik yok.
- Belgeleriniz ve verileriniz bilgisayarınızdan çıkmaz; her gece yedeği alınır. Hiçbir belge kalıcı olarak silinmez.
  İsterseniz bir kopyası kendi Google Drive'ınıza gider (aşağıda).
- Banka şifrenizi ya da Gmail şifrenizi hiç istemez.
- İnternete yalnızca banka e-postalarını okumak (yalnızca okur), döviz kurlarını TCMB'den almak, altın hesabınız
  varsa gram altının fiyatını Polonya Merkez Bankası'ndan (NBP) almak, isterseniz Telegram'a bildirim göndermek ve yeni
  sürüm olup olmadığına bakmak için çıkar. Kullanımınızla ilgili hiçbir bilgi toplamaz.
- Yalnızca kişisel paranızla ilgilenir: şirket kartları, ticari hesaplar ve bordro okunmaz.

## Google Drive'da yedek, birden çok bilgisayar (isteğe bağlı)

Bilgisayarınızda Google Drive uygulaması kuruluysa, Ayarlar → Başka bilgisayar'da Google Drive'ınızı seçip
eşitlemeyi açın.

- Belgeleriniz, notlarınız, kurallarınız ve ayarlarınız Google Drive'ınızdaki "İplikçi Nedim" klasörüne kopyalanır.
  Bilgisayarınız bozulsa ya da kaybolsa bile verileriniz orada durur. Bu ücretsizdir; Google Drive'ın ücretsiz alanı
  yıllarca yeter.
- İkinci bir bilgisayara İplikçi Nedim'i kurup aynı klasörü seçerseniz bütün verileriniz oraya da gelir. Bir
  bilgisayarda yaptığınız değişiklik, yeni gelen belge ve not bir iki dakika içinde ötekinde de görünür. Her
  bilgisayar günceldir.
- Telegram ve e-posta bildirimleri tek bilgisayardan gelir, iki kez gelmez. O bilgisayar kapalı kalırsa öteki
  devralır.
- iCloud Drive, Dropbox ya da OneDrive kullanıyorsanız onların klasörü de olur.

Yeni bir bilgisayarda verilerinizi geri getirmek için İplikçi Nedim'i kurun, Google Drive uygulamasının "İplikçi
Nedim" klasörünü indirmesini bekleyin ve Ayarlar → Başka bilgisayar'da aynı klasörü seçin. Klasörde hangi
bilgisayarın verileri olduğu orada yazar.

## Hangi bankalar?

Garanti BBVA, İş Bankası, QNB, TEB ve VakıfBank: kart ekstreleri, hesap dökümleri, dekontlar ve bankaların bildirim
e-postaları. e-Fatura ve e-Arşiv faturaları da okunur ve onları ödeyen banka işlemiyle eşleşir. Hangi belgenin hangi
dosya biçiminde (PDF, Excel, e-posta) okunduğu ve nereden geldiği
[desteklenen bankalar ve belgeler](docs/desteklenen-bankalar.md) sayfasında. Bankanız listede yoksa
[bize yazın](https://github.com/msaidbilgehan/iplikci-nedim/issues).

## Kurulum

Şimdilik yalnızca **macOS** için (Apple Silicon: M1 ve sonrası). Windows ve Linux sürümleri yolda. Terminal açmanız ya
da başka bir program kurmanız gerekmez.

### 1. Programı kurun

1. **İndirin:** [İplikçi Nedim'i indirin](https://github.com/msaidbilgehan/iplikci-nedim/releases/latest/download/iplikci-nedim-macos-aarch64.dmg),
   dosyayı açın ve İplikçi Nedim'i yanındaki "Applications" klasörüne sürükleyin.
2. **Açın:** Uygulamalar klasöründen açın. İlk açılışta macOS **“İplikçi Nedim” Açılmadı** uyarısını gösterir,
   çünkü uygulama Apple'ın ücretli onayından geçmedi. "Bitti"ye basın; sonra Sistem Ayarları → Gizlilik ve
   Güvenlik'te "Yine de Aç"a basıp parolanızı girin.
3. **İlk belgenizi verin:** İplikçi Nedim tarayıcınızda açılır ve tek bir şey ister: bankanızdan gelen bir ekstre ya
   da hesap dökümü. "Belge ekle"ye basıp dosyayı bırakın. Sonra adınızı sorar; kendi hesaplarınız arasında gidip gelen
   para bu adla tanınır, harcama sayılmaz. Elinizde belge yoksa sıradaki adıma geçin, belgeler Gmail'den gelsin.

<p align="center">
  <img src="docs/gorseller/ilk-gun.png" width="760" alt="İlk gün: tek bir düğme, Belge ekle">
</p>

### 2. Tarayıcı eklentisini ekleyin

Gmail'deki banka e-postaları İplikçi Nedim'e tarayıcı eklentisiyle gelir. Eklenti Chrome, Edge ve Brave'de çalışır;
kurulumu birkaç dakika sürer.

1. **Ekleyin:** [Chrome Web Store'daki sayfasını][magaza] açın ve "Chrome'a ekle"ye basın. Edge ve Brave de aynı
   sayfadan ekler (Edge bir kez başka mağazalardan uzantılara izin vermek isteyip istemediğinizi sorar). Tarayıcı
   eklentiyi bundan sonra kendisi günceller.
2. **Kodu alın:** İplikçi Nedim'de Ayarlar → E-posta → "Tarayıcı eklentisini kur ya da eşleştir"i açın ve
   "Eşleştirme kodu al"a basın.
3. **Eşleştirin:** Eklentiyi ekleyince ayarlar sayfası kendiliğinden açılır; açılmazsa tarayıcının araç çubuğundaki
   İplikçi Nedim simgesine basıp "Eşleştirme ve ayarlar"ı seçin. Kodu girip "Eşleştir"e basın. Eklenti eşleşince
   yeni banka iletilerini getirir ve geçmişi bir kez tarar.

<details>
<summary><b>Eklentiyi elle kurmak (mağazayı kullanamıyorsanız)</b></summary>

Mağazaya ulaşamayan bir tarayıcıda eklenti, İplikçi Nedim'in bilgisayarınızda hazırladığı bir klasörden yüklenir:

1. İplikçi Nedim'de Ayarlar → E-posta → "Tarayıcı eklentisini kur ya da eşleştir"de "Mağazayı kullanamıyorsanız:
   klasörden yükleyin"i açın ve "Eklenti klasörünü aç"a basın. İplikçi Nedim klasörü hazırlar ve Finder'da gösterir.
2. Tarayıcının adres çubuğuna `chrome://extensions` yazın (Edge'de `edge://extensions`, Brave'de
   `brave://extensions`).
3. Sayfanın sağ üst köşesindeki "Geliştirici modu" anahtarını açın.
4. "Paketlenmemiş öğe yükle"ye (İngilizcesi "Load unpacked") basın ve açılan pencerede bu klasörü seçin. Klasörü
   bulamazsanız ⇧⌘G'ye basıp ekranda yazan yerini yapıştırın.
5. Eklenti "İplikçi Nedim Köprüsü" adıyla listede görünür. Ardından yukarıdaki gibi eşleştirin.

Klasörü silmeyin ve taşımayın: tarayıcı eklentiyi oradan çalıştırır. İplikçi Nedim güncellenince klasördeki eklenti
de yenilenir ve eklenti kendini yeni sürümle yeniden yükler. Aynı tarayıcıya hem mağazadakini hem klasördekini
kurmayın: ikisi birden aynı iletileri getirir. Klasörden kurduysanız ve mağazadakine geçiyorsanız, mağazadakini
eşleştirdikten sonra eskisini eklentiler sayfasından kaldırın.
</details>

### Sonra

İplikçi Nedim üç saatte bir yeni sürüm olup olmadığına bakar; varsa önce verilerinizin yedeğini alır, sonra kendini
günceller. Ayarlar → Güncelleme'de "Önce bana sor"u seçerseniz yeni sürüm her sayfanın üstünde sorulur.

**Kaldırmak için** Ayarlar → Durumu'nda "Servisi kaldır"a basın, sonra uygulamayı çöp kutusuna sürükleyin. Verileriniz
yalnızca siz isterseniz çöp kutusuna taşınır. Eklentiyi tarayıcının eklentiler sayfasından kaldırın.

## Sık sorulanlar

<details>
<summary><b>Ücretli mi?</b></summary>

Hayır. İplikçi Nedim ücretsizdir ve kodu herkese açıktır.
</details>

<details>
<summary><b>Bankama bağlanıyor mu, şifremi istiyor mu?</b></summary>

Hayır. Bankanızın sitesine ya da uygulamasına bağlanmaz. Bankanın size zaten gönderdiği e-postaları ve sizin
eklediğiniz belgeleri okur.
</details>

<details>
<summary><b>Neden bazı rakamlar "şimdilik" diyor?</b></summary>

Kart ekstresi ay bitince değil, kesim gününde gelir. Ay yeni bittiyse kart harcamalarının bir bölümü sonraki
ekstrededir: rakamlar o yüzden "şimdilik"tir. İplikçi Nedim hangi günlerin hangi ekstreyle ekleneceğini yazar; geriye
az bir şey kalınca ayı bitmiş ay olarak gösterir.
</details>

<details>
<summary><b>Gmail kullanmıyorum, eklenti şart mı?</b></summary>

Hayır. Uygulama şifresine izin veren bir e-posta hesabını Ayarlar → E-posta'dan doğrudan bağlayabilirsiniz; o zaman
eklenti gerekmez. Bankadan indirdiğiniz belgeleri de "Belge ekle" ile ya da Telegram botunuzla eklersiniz.
</details>

<details>
<summary><b>Bilgisayarım kapalıyken ne olur?</b></summary>

Bir şey kaçmaz: bilgisayar açılınca gelen e-postaları ve bekleyen işleri kendisi tamamlar.
</details>

<details>
<summary><b>Verilerim Google'a gitmiyor mu?</b></summary>

Yalnızca siz eşitlemeyi açarsanız ve yalnızca kendi Google Drive'ınıza gider. Banka e-postalarınız zaten aynı
hesabın Gmail'indedir. İplikçi Nedim Google'a kendisi bağlanmaz; dosyaları Google Drive uygulaması taşır. Şirket
belgeleri hiçbir zaman gitmez.
</details>

<details>
<summary><b>macOS neden "Açılmadı" diyor?</b></summary>

Apple'ın ücretli geliştirici onayı alınmadı. Kurulumdaki ikinci adım uygulamaya bir kez izin verir; sonra uyarı
gelmez.
</details>

<details>
<summary><b>Windows ya da Linux'ta çalışır mı?</b></summary>

Yakında. Paketleri hazırlanıyor, o sistemlerde denendikten sonra burada duyurulacak.
</details>

## Geliştiriciler için

İplikçi Nedim Python ve React ile yazıldı. Kodun yapısı, komutlar ve kararlar
[geliştirici rehberinde](docs/gelistirme.md), sürüm notları [CHANGELOG](CHANGELOG.md)'da.

## Lisans

[BSD 3-Clause](LICENSE.txt).

[magaza]: https://chromewebstore.google.com/detail/biegljgcnlkdokmfpdejecddgaekplof
