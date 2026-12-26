<h1 align="center">Trail · 研迹</h1>

<p align="center"><img src="packages/ui/src/assets/trail-logo.png" alt="Trail · 研迹" width="104" /></p>
<p align="center"><a href="README.en.md">English</a> · <a href="README.md">简体中文</a> · Türkçe</p>
<p align="center">
  <strong>Yatırım araştırmaları için yapay zekâ destekli çalışma alanı</strong><br />
  Araştırmalarınızı cihazınızda saklayın, raporları kendi modelinizle inceleyin ve yatırım tezinizin nasıl değiştiğini izleyin.
</p>
<p align="center">
  <a href="#ürün-önizlemesi">Önizleme</a> · <a href="#kendi-modelinizi-bağlayın">Model bağlayın</a> · <a href="#temel-yetenekler">Yetenekler</a> ·
  <a href="#hızlı-başlangıç">Hızlı Başlangıç</a> · <a href="docs/architecture.md">Mimari</a> ·
  <a href="CONTRIBUTING.md">Katkıda Bulunma</a>
</p>
<p align="center">
  <a href="https://github.com/ydflow/Trail/actions/workflows/pr.yml"><img src="https://github.com/ydflow/Trail/actions/workflows/pr.yml/badge.svg?branch=main" alt="Main checks" /></a>
  <img src="https://img.shields.io/badge/channel-2.0.2--stable-0f5749" alt="2.0.2 stable" />
  <img src="https://img.shields.io/badge/Electron-React%20%2B%20TypeScript-477b74" alt="Electron, React and TypeScript" />
</p>

## Neden Trail

Fiyat teklifleri, haberler, finansal tablolar ve sohbet yanıtları genellikle ayrı pencerelerde yaşar. Araştırma bittiğinde sonuç kalır, ancak varsayımlar, kaynak güncelliği ve revizyon nedenleri yeniden kurgulanması daha zor hale gelir.

**Trail bu iş akışını tek bir masaüstünde toplar: bir sinyal keşfedin → bir menkul kıymeti inceleyin → araştırma çalıştırın → kanıtları kontrol edin → bir tez kaydedin → nelerin değiştiğini gözden geçirin.** Bireysel halka açık piyasa araştırmacılarına hizmet eder ve ajan uygulamaları geliştiren geliştiriciler için incelenebilir bir uygulama sunar.

**研迹 (yán jì), araştırma ve izleri birleştirir.** Bir iz (trail), bir yargının arkasındaki kanıtlara kadar yeniden takip edebileceğiniz bir araştırma yoludur.

> Trail 2.0, Windows x64 için yükleyici ve taşınabilir uygulama olarak sunulur. Trail, emir iletimi veya otomatik alım satım olmadan salt okunur araştırma ve karar desteği sağlar. Model analizleri ve güven puanları doğruluk veya yatırım getirisi garantisi değildir.

## Ürün önizlemesi

### Bir iddiayı kaynağından doğrulayın

Trail 2.0’ın çevrimdışı örneğinde sözleşme yükümlülükleri **%32 azalırken** satışlardan elde edilen nakit **%6 artıyor**. İki kaynağı da açarak dönem sonu bakiyesi ile dokuz aylık tahsilatın neden farklı yönlerde değişebileceğini inceleyin. Rakamlar kurgusaldır. Örneği hesap açmadan ve API anahtarı olmadan deneyebilirsiniz.

[![Trail 2.0 araştırma ekranında iki finansal gösterge ve değişen değerlendirmenin dayanakları](docs/assets/readme-v2/desk.png)](docs/assets/readme-v2/desk.png)

### Kendi modelinizi bağlayın

Windows 2.0.2 sürümünde veya [kaynaktan derlediğiniz uygulamada](#kaynaktan-çalıştırma) kişisel çalışma alanını açıp **Settings → Model services** bölümüne gidin. Sekiz hazır sağlayıcıdan birini seçebilir veya kendi API adresinizi ekleyebilirsiniz. Trail **OpenAI Chat Completions, OpenAI Responses, Anthropic Messages ve Gemini** protokollerini destekler.

1. Base URL ve API anahtarınızı girin. Hazır bir sağlayıcı seçtiğinizde adres otomatik olarak doldurulur.
2. **Get models** düğmesine tıklayın veya anahtar alanında Enter tuşuna basın. Ada veya kimliğe göre arayıp modelleri seçin. Sağlayıcı liste sunmuyorsa **Add manually** seçeneğini kullanın.
3. Varsayılan modeli seçip **Save and use** düğmesine tıklayın. Mevcut varsayılanı korumak için **Keep current default** ve ardından **Save only** seçeneklerini kullanın.

[![Çince arayüzde 68 sohbet modeli arasından iki model seçilmiş ve varsayılan model belirlenmiş](docs/screenshots/model-services-2026-12-20/narrow-editor.png)](docs/screenshots/model-services-2026-12-20/narrow-editor.png)

*Görüntüler Windows’ta kaynak koddan derlenen uygulamadan alınmıştır. Yerel bir test sunucusu kullanılmıştır.*

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/model-services.png"><img src="docs/screenshots/model-services-2026-12-20/model-services.png" alt="Kayıtlı modeller ve sekiz hazır sağlayıcı" /></a>
      <br /><strong>Sağlayıcı kartından model değiştirin</strong><br />Anahtarı yeniden girmeden varsayılan modeli değiştirmek için model adına tıklayın.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/picker.png"><img src="docs/screenshots/model-services-2026-12-20/picker.png" alt="Etkin modelin işaretli olduğu arama menüsü" /></a>
      <br /><strong>Menüde model arayın</strong><br />Sağlayıcı ve model adını yazın, ok tuşlarıyla seçin ve Enter tuşuna basın.
    </td>
  </tr>
</table>

**Get models** yalnızca model listesini ister. **Detect** ve **Test selected** onayınızdan sonra kısa istekler gönderir. Sağlayıcınız bunları ücretlendirebilir. Araştırma verilerini harici bir modele göndermek için ayrıca onay vermeniz gerekir.

[Modele özel ayarlar](docs/screenshots/model-services-2026-12-20/advanced.png) · [Koyu tema](docs/screenshots/model-services-2026-12-20/dark-list.png) · [Çince kurulum kılavuzu](docs/model-services.zh-CN.md) · [Görüntülerin kaynağı](docs/screenshots/README.md#model-services)

<details>
<summary><strong>Ekim 2026 tarihli klasik arayüz galerisini açın</strong></summary>

### Derin Araştırma: grafikler, kanıtlar ve yargı tek çalışma alanında

<p align="center"><img src="docs/screenshots/ui-2026-10-16/research.png" alt="NVDA grafiği, kanıt tablosu ve karar şeridi ile klasik Derin Araştırma çalışma alanı" width="1200" /></p>

Bir menkul kıymeti grafiği, kanıtları ve karar şeridiyle yan yana inceleyin. Tamamlanan raporlar bölüm bulgularını, riskleri ve katalizörleri içerir; araştırmayı tez olarak kaydetme eylemi sunar.

### Menkul kıymetler çalışma alanı ve yapay zeka yardımcı pilotu

<p align="center"><img src="docs/screenshots/ui-2026-10-16/workspace.png" alt="Canlı Longbridge grafiği ve kaynak bağlantıları içeren bir DeepSeek yardımcı pilot yanıtı" width="1200" /></p>

İzleme listeleri, fiyatlar, finansallar, haberler ve grafikler odaklanılan menkul kıymeti paylaşır. Yardımcı pilot yapılandırılmış verileri alır ve açıklamaları akış halinde sunar; yanıtının yanında kaynaklara erişilebilir.

### Bir iddianın arkasındaki kaynağı inceleyin

<p align="center"><img src="docs/screenshots/ui-2026-10-16/sources.png" alt="Finansal değerleri, sağlayıcıyı, zaman damgalarını, soy geçmişini ve anlık görüntü özetini gösteren Kaynak Denetçisi" width="1000" /></p>

Değerleri, sağlayıcıyı, alma zamanını, normalleştirme soy geçmişini ve anlık görüntü özetini (hash) incelemek için bir alıntıyı açın. Eksik fiyat zaman damgaları, bayat kaynaklar ve kullanılamayan veriler görünür durumlarını korur.

### Daha fazla çalışma alanı

| Bugün | Keşfet |
| --- | --- |
| ![Bugün genel görünümü](docs/screenshots/ui-2026-10-16/today.png) | ![Keşif görev kataloğu](docs/screenshots/ui-2026-10-16/discover.png) |
| İzleme listesi hareketleri, olaylar, özetler ve araştırma giriş noktaları. | Piyasa, temel, teknik ve olay tarama görevleri. |

| Portföy | Olaylar ve katalizörler |
| --- | --- |
| ![Örnek portföy](docs/screenshots/ui-2026-10-16/portfolio.png) | ![Olaylar](docs/screenshots/ui-2026-10-16/events.png) |
| Dağılım, varlıklar ve araştırma başlatma eylemleri. | Araştırma bağlamıyla bilanço ve makro olaylar. |

| Yetenekler (Skills) | Değerlendirme |
| --- | --- |
| ![Yetenek merkezi](docs/screenshots/ui-2026-10-16/skills.png) | ![Değerlendirme Merkezi](docs/screenshots/ui-2026-10-16/evaluation.png) |
| Yetenek bağımlılıklarına dayalı hazırlık durumu. | Deneyler, temel çizgiler, başarısızlık modları ve geri bildirim. |

| Ayarlar | İzleme ve gizlilik |
| --- | --- |
| ![Ayarlar](docs/screenshots/ui-2026-10-16/settings.png) | ![Değerlendirme ayarları](docs/screenshots/ui-2026-10-16/evaluation-settings.png) |
| Modeller, dil, temalar, bağlantılar ve tanılama. | İsteğe bağlı Langfuse / LangSmith yapılandırması ve gizlilik denetimleri. |

<p align="center"><img src="docs/screenshots/ui-2026-10-16/profile.png" alt="Profil ve menkul kıymet çalışma alanı sağlık kontrolleri" width="1000" /></p>

### Yapılandırılmış yanıtlar: fiyatlar, varlıklar ve risk

<p align="center"><img src="docs/screenshots/ui-2026-10-16/agent-typed-blocks-quote.png" alt="Açık örnek veri etiketleriyle klasik yardımcı pilot metrik kartları ve zaman serisi" width="1100" /></p>

| Portföy varlıkları tablosu | Portföy risk karşılaştırması |
| --- | --- |
| ![Yapılandırılmış portföy yanıtı](docs/screenshots/ui-2026-10-16/agent-typed-blocks-portfolio.png) | ![Yapılandırılmış risk yanıtı](docs/screenshots/ui-2026-10-16/agent-typed-blocks-risk.png) |

[Ekim 2026 kayıtlarında](docs/screenshots/README.md#classic-interface) bu ekranlardaki verilerin kaynakları açıklanır. Araştırma, menkul kıymetler ve kaynak inceleme ekranlarında Longbridge’in herkese açık verileri ve DeepSeek kullanılmıştır. Portföy ve yapılandırılmış yanıtlar örnek verilere dayanır. Değerlendirme ekranı 15 vakalık bir çevrimdışı deneyi gösterir.

</details>

## Temel yetenekler

### 1. Menkul kıymetler odaklı bir çalışma alanı

- İzleme listeleri ve menkul kıymet araması; fiyatları, grafikleri, genel bakışı, finansalları ve haberleri birbirine bağlar.
- Birden fazla grafik dönemi, OHLCV okumaları ve hareketli ortalamalar; kalıcı yenileme, açık/koyu tema ve yardımcı pilot kontrolleri.
- Araştırma çalışma alanı grafiği, kanıt tablosunu, duruşu, güveni, riskleri ve sonraki eylemleri bir araya getirir. Belirlenmemiş hedefler ve ufuklar `—` olarak kalır.
- Sağlayıcı kapsamına bağlı olarak 2–4 menkul kıymeti değerleme, büyüme, kârlılık, temettüler, derecelendirmeler ve momentum açısından karşılaştırın.

### 2. Derin Araştırma: önce olguları toplayın, sonra sentezleyin

- **8 strateji:** kapsamlı, değer, büyüme, teknik, bilanço, olay odaklı, risk incelemesi ve gelir.
- Strateji ön ayarları tiplenmiş yetenek planları seçer. Sınırlı eşzamanlı veri çekme, zaman aşımı, iptal ve kısmi tamamlanma durumlarıyla ajan sentezini besler.
- Raporlar duruş, güven, bölüm kararları, boğa/ayı senaryoları, katalizörler, riskler ve yetenek kanıtlarına bağlantılar içerir.
- Rapor geçmişi ve Araştırma Farkı (Research Diff), sonuçlardaki, değerlemedeki, risklerdeki ve güvendeki değişiklikleri izler. Markdown veya paylaşım kartı dışa aktarın.
- Dayanıklı kontrol noktaları (checkpoints) planı ve tamamlanan kanıtları kaydeder. Kesintiye uğrayan çalıştırmalar devam ettirilebilir, yeniden başlatılabilir veya atılabilir; devam ettirme kaydedilen sonuçları yeniden kullanır ve belirsiz okuma yeniden deneme ile bütçe kayıtlarını korur. [Kurtarma tasarımı](docs/research-recovery.md)

### 3. Bağlam farkında bir ajan yardımcı pilotu

- Pi çalışma zamanı kalıcı konuşmaları, akışı, model seçimini, düşünme düzeylerini ve durdurma kontrollerini destekler. Deterministik bir yerel çalışma zamanı geliştirme ve gösterimleri destekler.
- Etkin menkul kıymet, sayfa ve seçili pozisyon çalışma alanı bağlamını sağlar.
- Markdown, yapılandırılmış fiyat/portföy kartları, araç ilerlemesi ve çalıştırma izleme; geçersiz yapılandırılmış bloklar metne geri döner.
- Ana süreç oturumların, mesajların ve çalıştırmaların sahibidir; bunlar yeniden başlatma sonrasında yeniden yüklenebilir. Dahili araştırma sentez oturumları görünür sohbet geçmişinin dışında tutulur.

### 4. Alıntılar ve kanıt soy geçmişi

- Sağlayıcılar finansal verileri hem kullanıcı arayüzü hem de ajan araçları tarafından tüketilen paylaşılan bir yetenek sözleşmesine normalleştirir.
- Alıntılar araç kaynaklarına çözümlenir. Kaynak Denetçisi değerleri, sağlayıcıyı, zaman damgalarını, güncelliği, soy geçmişini ve anlık görüntü özetlerini gösterir.
- Eksik veriler, başarısız yetenekler ve kısmi raporlar açık kalır; eksik kanıtın olumsuz bir bulgu olarak değerlendirilmesi önlenir.
- Harici haberler güvenilmeyen girdi olarak ele alınır. [İstem enjeksiyonu savunmaları ve doğrulama kapsamına](docs/security-prompt-injection.md) bakın.

### 5. Keşif ve sürekli gözden geçirme

- **17 deterministik tarama görevi** hareket edenleri, temelleri, teknikleri ve olayları kapsar. Adaylar kanıtları araştırmaya, karşılaştırmaya veya izleme listelerine taşır. Kurallar kısıtlamasız piyasa geneli bir tarama değil, seçili menkul kıymet evreni üzerinde çalışır.
- Bugün görünümü; izleme listesi hareketlerini, piyasa nabzını, portföy dikkatini, uyarıları, olayları, son araştırmaları ve gözden geçirilmesi gereken tezleri bir araya getirir.
- Raporları düzenlenebilir tezler olarak kaydedin ve yeni verilerle yeniden değerlendirin. Uyarı kuralları fiyat, haberler, bilançolar, derecelendirmeler, temettüler, pozisyon ağırlığı ve düşüşü (drawdown) kapsar.
- Salt okunur aracı kurum portföy erişimi ve manuel içe aktarmalar; dağılım, yoğunlaşma, büyük pozisyonlar, maruziyet ve risk incelemesini destekler.

### 6. Genişletme ve değerlendirme yüzeyleri

- Tek bir yetenek kayıt defteri sağlayıcıları, ajan araçlarını, araştırma iş akışlarını, kullanıcı arayüzünü ve yetenek hazırlığını birbirine bağlar.
- `SKILL.md` paketleri bağımlılıkları bildirir, etkinleştirme/devre dışı bırakmayı destekler ve talimatlar ile referansları aşamalı olarak yükler.
- Değerlendirme Merkezi deneyleri, temel çizgileri, model karşılaştırmalarını, başarısızlık modlarını, vaka ayrıntılarını ve geri bildirimi sunar. `trail-agent-v1` veri kümesi, ayrı bir Derin Araştırma altın veri kümesinin yanında **86 vaka** içerir.
- Fikstür değerlendirmesi ve canlı model deneyleri ayrı doğrulama modlarıdır. Langfuse / LangSmith izleme isteğe bağlıdır; değerlendirme iş akışları şu anda manuel olarak çalışır. [Değerlendirme](docs/EVALUATION.md) · [Langfuse entegrasyonu](docs/langfuse-tracing.md)

## Nasıl çalışır

```mermaid
flowchart TB
  UI[React workspace and Copilot] <-->|Allowlisted IPC and events| HOST[Electron main process · AgentKernelHost]
  HOST --> KERNEL[AgentKernel · Sessions / Runs / Events]
  KERNEL --> PI[Pi Runtime · LLM providers]
  KERNEL --> LOCAL[Deterministic local runtime]
  HOST --> WORK[Research / Screening / Compare / Theses / Alerts]
  WORK --> CAP[Typed capability registry]
  PI -->|Tools| CAP
  CAP --> ROUTER[Provider Router]
  ROUTER --> LB[Longbridge · Market data and read-only accounts]
  ROUTER --> MASSIVE[Massive · Selected US data]
  HOST --> STORE[Local JSON stores / Research checkpoints]
  PI --> SESSIONS[Pi JSONL sessions]
  HOST -. Optional tracing .-> OBS[Langfuse / LangSmith]
```

**Ana süreç iş durumuna sahiptir; işleyici (renderer) onu sunar.** React/Jotai, izin listeli bir preload köprüsünün arkasında görünüm katmanı olarak görev yapar. Sağlayıcılar, satıcı ayrıntıları bağdaştırıcılar içinde tutularak paylaşılan yetenek sözleşmeleri üzerinden entegre olur. Oturumlar ve araştırmalar yerel dosya kalıcılığı kullanır; kimlik bilgileri ana süreçte Electron `safeStorage` şifrelemesiyle yönetilir. [Mimari](docs/architecture.md)

| Dizin | Sorumluluk |
| --- | --- |
| `apps/electron` | Ana süreç, preload, renderer girişi ve E2E |
| `packages/core` | Alan modelleri ve yetenek/sağlayıcı sözleşmeleri |
| `packages/shared` | Çekirdek, çalışma zamanları, depolama, araştırma ve ürün hizmetleri |
| `packages/ui` | React/Jotai çalışma tezgahı, grafikler ve yardımcı pilot |
| `packages/longbridge-tools` | Longbridge CLI yürütme, doğrulama ve entegrasyon |
| `packages/pi-extension` | Pi araçları ve sentez sınırı |
| `packages/skill-hub` · `skills` | Yetenek keşfi, bağımlılıklar ve aşamalı yükleme |
| `packages/i18n` | Çince/İngilizce kaynaklar ve dil tercihleri |

## Hızlı başlangıç

### Windows indirmeleri

**v2.0.2** sürümünü edinin · [Yükleyici](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-setup.exe) · [Taşınabilir](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-portable.exe) · [Sürüm notları](https://github.com/ydflow/Trail/releases/tag/v2.0.2-windows) · [SHA-256](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/SHA256SUMS.txt).

Çevrimdışı örneği açabilir veya Ayarlar bölümünden kendi modelinizi ve veri kaynaklarınızı yapılandırabilirsiniz. Her iki Windows paketi de Pi içerir ve dijital olarak imzalanmamıştır. Tam ekran asistanı kullanmak için çevrimdışı demodan çıkın.

### Kaynaktan çalıştırma

Windows x64 için Git, [Bun](https://bun.sh) 1.4.2 ve Node.js 24 kurun. Kişisel çalışma alanını açmak için PowerShell’de aşağıdaki komutları çalıştırın. Kaynak kod elinizdeyse depo kök dizininde kurulum adımından başlayın.

```powershell
git clone https://github.com/ydflow/Trail.git
Set-Location Trail
bun install --frozen-lockfile
node apps/electron/node_modules/electron/install.js
$env:TRAIL_DESK_V2 = '1'
bun run build
.\start-trail.cmd --workspace
```

Ayrı bir profilde demoyu açmak için `.\start-trail.cmd --trail-showcase` komutunu kullanın. Çalışma alanı yerel moddaysa uygulamayı kapatın, `$env:FINAGENT_AGENT_PROVIDER = 'pi-runtime'` ayarını yapıp `.\start-trail.cmd --workspace` komutunu yeniden çalıştırın. Kalıcı olması için `%LOCALAPPDATA%\研迹2.0\trail.env` dosyasına `FINAGENT_AGENT_PROVIDER=pi-runtime` yazın. Terminalde ayarlanan değişkenler önceliklidir.

Başlatıcı, standart kullanıcı dizininde Longbridge'i keşfeder ve Pi alt süreçlerinin yürütebileceği yerel bir `bunx.exe` tercih eder. Windows üzerinde Bun çalışma alanı kurulumu sembolik bağlantı (symlink) izinleri gerektirir; Geliştirici Modunun etkinleştirilmesi önerilir.

**macOS / Linux üzerinde kaynaktan çalıştırma**

Git, Bun ve Node.js kurduktan sonra depo kök dizininde şu komutları çalıştırın.

```bash
bun install --frozen-lockfile
TRAIL_DESK_V2=1 bun run build
FINAGENT_FORCE_PROD_LOAD=1 bunx electron apps/electron/src/main/index.js
```

Bu bir kaynak başlatma komutudur, platformlar arası paketleme kabulü değildir. `bun run dev` yalnızca Vite renderer sunucusunu başlatır. Sıcak yeniden yükleme (hot reload) için, `FINAGENT_FORCE_PROD_LOAD` ayarlı değilken başka bir terminalde `bunx electron apps/electron/src/main/index.js` çalıştırın. Vite'ı normal bir tarayıcıda açmak tam Electron IPC köprüsünü sağlamaz.

### Bir model ve piyasa verisi bağlama

1. Araştırmayı yapay zekâ ile incelemek için [kendi modelinizi bağlayın](#kendi-modelinizi-bağlayın). Kaynak koddan derlenen uygulamada sohbet için Pi çalışma zamanının çalışır durumda olması gerekir.
2. Resmi [Longbridge CLI](https://open.longbridge.com/longbridge/longbridge-terminal/install) aracını kurun, ardından **Settings → Connections** veya `longbridge auth login` üzerinden yetkilendirin.
3. İzleme listesinden bir menkul kıymet açın, grafiğini inceleyin veya **Research** bölümüne girin, bir strateji seçin ve Derin Araştırmayı başlatın.
4. Rapor kanıtlarını veya sohbet kaynaklarını inceleyin, ardından daha sonra gözden geçirmek üzere bir yargıyı **Thesis** (Tez) olarak kaydedin.

Bazı ürün yüzeyleri hizmetler bağlanmadan önce yerleşik örneklere geri döner. Örnek kapsamı dışındaki veriler boş/hata durumunu korur. Gerçek piyasa kapsamı, gecikme, finansallar ve hesap izinleri sağlayıcıya ve hesap yetkilendirmesine bağlıdır.

Windows CMD üzerinde deterministik bir yerel ajan için:

```cmd
set "FINAGENT_AGENT_PROVIDER=local"
start-trail.cmd
```

Windows başlatıcısı örnek verileri kişisel çalışma alanından ayrı tutar. Demoyu açmak için `start-trail.cmd --trail-showcase` komutunu kullanın. Çalışma alanı ayarlarına dönmek için terminaldeki `FINAGENT_AGENT_PROVIDER` değişkenini kaldırın.

### Geliştirme komutları

| Komut | Amaç |
| --- | --- |
| `bun run dev` | Vite renderer geliştirme sunucusu |
| `bun run build` | Çalışma alanı paketleri ve Electron derlemesi |
| `bun run typecheck` | Çalışma alanı tür denetimi |
| `bun run test:unit` | Yalıtılmış birim/entegrasyon paketi |
| `bun run test:e2e` | Electron altın yol (golden-path) E2E |
| `bun run --cwd apps/electron test:model-services` | `bun run --cwd apps/electron build:extension` sonrasında Pi ve yerel test sunucusuyla model kurulumunu ve dört protokolü sınar |
| `bun run --cwd apps/electron test:typed-blocks` | Yapılandırılmış yanıt bloğu Electron doğrulaması |
| `bun run i18n:check` | Çince/İngilizce kaynak denkliği |
| `bun run eval:smoke -- --mode fixture` | Deterministik çevrimdışı değerlendirme |
| `bun run eval:full` | Tam değerlendirme girişi; canlı mod ayrı yapılandırma gerektirir |
| `bun run release:check` | Sürüm kapıları |
| `bun run release:package` | Mevcut macOS arm64 paketleme iş akışı |

## Mühendislik ve mevcut sınırlar

- **Yerel öncelikli (Local-first):** oturumlar, mesajlar, raporlar ve kontrol noktaları cihazda yaşar. Yapılandırılmış modeller, piyasa sağlayıcıları ve etkinleştirilmiş izleme yine de kendi isteklerini alır; yerel öncelikli olması tüm işlemlerin çevrimdışı olduğu anlamına gelmez.
- **Masaüstü yalıtımı:** bağlam yalıtımı, devre dışı bırakılmış Node entegrasyonu, korumalı alan (sandboxing) ve izin listeli bir preload köprüsü. Kimlik bilgileri ana süreçte kalır.
- **Kurtarılabilir yürütme:** sağlama toplamlı kontrol noktaları, atomik yazmalar, kaydedilmiş kanıt yeniden kullanımı, yapılandırma kimliği denetimleri ve kalıcı bütçeler. Uzak okumalar yeniden denenebilir; ne tam bir kez yürütme ne de her güç kaybı senaryosu garanti edilir.
- **İncelenebilir çıktı:** araç ilerlemesi, kaynak incelemesi, rapor dışa aktarma ve isteğe bağlı izleme. İzleme varsayılan olarak kapalıdır ve ayrı gizlilik ile kimlik bilgisi ayarlarına sahiptir.
- **Görünür boşluklar:** canlı araştırma kısmi olabilir. Piyasa öncesi, gecikmeli ve zaman damgasız fiyatlar kaynak bağlamı gerektirir. Model çıktısı yapılandırılmış blok geri dönüşünü tetikleyebilir ve rapor dili model yanıtına bağlıdır.
- [Windows için Trail 2.0](docs/releases/v2.0.2-windows.md) · [Ekran görüntüleri](docs/screenshots/README.md)

## Dokümantasyon ve katkıda bulunma

| Belge | İçerik |
| --- | --- |
| [Mimari](docs/architecture.md) | Süreçler, çekirdek, IPC, çalışma zamanları ve kalıcılık |
| [Ürün gereksinimleri](docs/PRD.md) · [UI sistemi](docs/UI-SYSTEM.md) | Ürün hedefleri ve arayüz kuralları |
| [Longbridge kimlik doğrulaması](docs/longbridge-auth.md) · [Yetenek kurulumu](docs/longbridge-skill-setup.md) | Sağlayıcı ve yetenek yapılandırması |
| [Araştırma kurtarma](docs/research-recovery.md) · [Mevcut kabul raporu](docs/research-recovery-test-report.md) | Kurtarma tasarımı ve ayrı doğrulama katmanları |
| [Değerlendirme](docs/EVALUATION.md) · [Kıyaslama](docs/EVALUATION-BENCHMARK.md) | Veri kümeleri, değerlendiriciler ve deneyler |
| [Langfuse izleme](docs/langfuse-tracing.md) | İsteğe bağlı izleme ve gizlilik sınırları |
| [Sürüm kapıları](docs/release-gates.md) · [Sağlayıcı kapsamı](docs/provider-b-decision.md) | Teslimat kontrolleri ve bilinen sınırlar |
| [Katkıda Bulunma](CONTRIBUTING.md) | Commit kuralları, test kanıtları ve ekran görüntüleri |

### İlk katkınızı yapın

[Henüz kimseye atanmamış ve bağlantılı bir pull request (PR) bulunmayan açık başlangıç görevlerine](https://github.com/ydflow/Trail/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee+-linked%3Apr) göz atın. [İlk PR kılavuzu (İngilizce)](docs/first-pr-guide.md), görev seçiminden PR gönderimine kadar size yol gösterir.

- Küçük, kapsamı belli bir görev seçin. Başlamadan önce görev sayfasındaki `Assignees` alanını, `claimed` etiketini ve `Development` bölümünde bağlantılı dal veya PR olup olmadığını kontrol edin. Başkası üzerinde çalışıyorsa önce onunla iletişime geçin.
- Görevi üstlenmek için yorumun ilk satırına yalnızca `/claim` yazın. Alt satırlarda ne yapmayı planladığınızı kısaca açıklayın ve botun görevi size atadığını doğruladıktan sonra çalışmaya başlayın.

Sağlayıcı bağdaştırıcıları, araştırma kalitesi, kanıt incelemesi, masaüstü etkileşimi ve yeniden üretilebilir gerilemeler etrafında sorun bildirimleri ve odaklı katkılar memnuniyetle karşılanır. Öncelikler arasında daha geniş sağlayıcı kapsamı, rapor okuma/karşılaştırma, daha güvenilir model çıktı sözleşmeleri ve platformlar arası dağıtım yer alır.

---

<p align="center"><sub>Trail · 研迹 — İz bırakan araştırma.</sub></p>
