Voice Tracking System

1. Projenin Amacı

Podcast kayıtlarında en sık karşılaşılan sorunlardan biri, konuğun bir soruya planlanan sürenin çok üzerinde cevap vermesidir. Sunucu süreyi takip etmeye çalışırken hem yayın akışını hem de konuğu yönetmek zorunda kalır, konuk ise ne kadar konuştuğunun farkında olmayabilir.

Voice Tracking System bu sorunu çözmek için geliştirilecek, localde çalışan bir web uygulamasıdır. Uygulama konuğun ne zaman konuştuğunu otomatik olarak algılar ve konuşma süresini, o soru için planlanan süreyle birlikte ekranda gösterir. Böylece sunucu ve konuk süreyi aynı anda görür ve kayıt akışı bozulmadan zaman yönetimi sağlanır.

2. Sistemin Tanımı

Kayıt başlamadan önce sunucu yeni bir podcast oluşturur ve ona bir başlık verir. Ardından soruların listesini ve her soru için konuğa ayrılan hedef süreyi girer.

Kayıt sırasında sunucu soruyu sorar ve uygulama sunucunun konuştuğunu otomatik olarak algılar. Konuk cevap vermeye başladığında ekranda iki bilgi görünür: konuğun o soruda konuştuğu süreyi gösteren bir kronometre ve aynı soru için planlanan hedef süre. Kronometre yalnızca konuk konuşurken çalışır, konuk durduğunda kronometre durur. Konuk aynı soruda yeniden konuşmaya başlarsa süre kaldığı yerden birikerek devam eder.

Kronometre hedef süreye göre renk değiştirir. Süre yeterliyken yeşil, hedefe az kaldığında sarı, hedef aşıldığında kırmızı görünür. Hedef aşıldıktan sonra aşılan süreyi göstererek saymaya devam eder.

Sunucu bir sonraki soruya ekrandaki bir düğmeyle veya klavye kısayoluyla geçer. İstenirse ayarlardan otomatik ilerleme de açılabilir. Yeni soruya geçildiğinde kronometre sıfırlanır. Ekran sunucu ve konuk tarafından birlikte izlendiği için tek bir ekrandır ve büyük yazı tipi ile yüksek kontrast kullanır. Sistemin genel akışı:

3. Teknik Yaklaşım

Mimari: Uygulama local bir bilgisayarda çalışır ve ses analizi tarayıcıda (Web Audio API ile) yapılır. Arka tarafta küçük bir yerel sunucu bulunur. Bu sunucu uygulamanın build çıktısını yayınlar ve ayarlar ile podcast dosyalarının okunup yazılmasını sağlar.

Konuşmacı algılama: Konuşmacıyı ayırt etmek için iki strateji geliştirilecektir. 

Birinci strateji mikrofon kanal tabanlıdır: sunucu ve konuğun mikrofonları bilgisayara ayrı kanallar olarak ulaştığında her kanalın ses seviyesi karşılaştırılır ve konuşan kişi belirlenir. Her mikrofon konuşana çok yakın olduğu için bu yöntem en güvenilir sonucu verir. 

İkinci strateji ses tabanlıdır: iki mikrofon tek bir karışık kanal olarak geldiğinde ses perdesi (pitch) ve basit spektral özellikler kullanılır. Sunucu kayıttan önce kısa bir ses örneği verir ve sunucunun sesine benzemeyen konuşma konuğa atanır. Her iki yöntemde de tarayıcının yankı giderme, gürültü bastırma ve otomatik kazanç özellikleri kapatılır, çünkü bu özellikler kanalları ve seviyeleri bozabilir.

Otomatik strateji seçimi: Hangi stratejinin kullanılacağına uygulama kurulum sırasında kendisi karar verir. Kısa bir kurulum kontrolünde sunucudan ve konuktan sırayla konuşmaları istenir ve gelen sinyal analiz edilir. İki ayrı kanal algılanırsa kanal stratejisi, tek kanal veya aynı içeriği taşıyan iki kanal algılanırsa ses stratejisi seçilir. Otomatik seçim yanlış olursa strateji ayarlar sayfasından elle değiştirilebilir. Aynı sayfada canlı ses seviyesi göstergeleri de bulunur.

Tolerans: Kısa onaylamaların (örneğin "hı hı"), öksürüğün veya doğal duraklamaların kronometreyi bozmaması için iki ayarlanabilir tolerans kullanılır. Başlangıç toleransı, konuşmanın en az belirlenen süre boyunca sürmesini bekler. Sayaç onaylandığında konuşmanın gerçek başladığı andan itibaren sayılır. Bitiş toleransı ise sayacın durması için sessizliğin belirlenen süre boyunca sürmesini bekler. İki kişi aynı anda konuştuğunda mevcut durum korunur ve toleranslar durumu çözer.

Ayarlar ve veri: Ayarlar ayrı bir sayfadan yönetilir ve local bir settings.json dosyasında saklanır. Bu sayfada toleranslar, mikrofon hassasiyeti, ortam gürültüsü ölçümü, strateji seçimi, otomatik ilerleme seçeneği ve sarı renk eşiği bulunur. Her podcast, yerel olarak podcasts/ klasörü altında başlığıyla adlandırılmış kendi klasöründe kaydedilir. Bu klasörde iki dosya bulunur:

podcast’in kurulum bilgilerini (başlık, sorular ve her soru için hedef süre) ve oturum sonuçlarını (her soruda konuğun konuştuğu süre) içeren bir JSON dosyası 

podcast’in ses kaydı










4. Tech stack

Dil ve framework: TypeScript, Next.js (React)

Görünüş: Tailwind CSS

Ses analizi: Web Audio API ve AudioWorklet (kanal seviyesi), pitchy ve Meyda gibi küçük kütüphaneler (ses tabanlı strateji)

Ses kaydı: MediaRecorder, webm (basit ve işlevsel)

State yönetimi: Zustand (oturumun anlık durumunu (konuşan kişi, kronometre, ayarlar) tutan hafif bir kütüphanedir.)

Çalıştırma: pnpm ve pm2

Veri: settings.json ve podcasts/ klasörü (JSON ve ses dosyası)

5. Proje Adımları


1. Altyapı ve ses girişi: Next.js iskeleti ve pm2 düzeni kurulur. Cihaz seçimi, kanal atama, canlı seviye göstergeleri ve donanımsız çalışmak için test modu eklenir.

2. Kanal tabanlı algılama: AudioWorklet ile kanal seviyeleri ölçülür, sunucu, konuk ve sessizlik durumları ile toleranslar eklenir.

3. Kronometre ve oturum ekranı: Soru listesi, kronometre, renk mantığı ve sonraki soruya geçiş geliştirilir.

4. Ses kaydı ve veri saklama: MediaRecorder ile ses kaydı parçalar halinde diske yazılır. Ayarlar sayfası ve podcast klasörleri tamamlanır.

5. Ses tabanlı strateji ve otomatik seçim: Mikrofonlar tek bir karışık kanal olarak geldiğinde konuşan kişi ses perdesi (pitch) ve spektral özelliklerle ayırt edilir, kurulum sırasında gelen sinyal analiz edilerek kullanılacak yöntem otomatik seçilir.

6. Test ve doğrulama: Sistem gerçek mikrofon seti ile denenir ve değerler ayarlanır.

6. Görev Dağılımı

Bu bölüm daha sonra doldurulacaktır.

7. Gelecek Çalışmalar

Ses tabanlı konuşmacı ayırt etme ilk sürümde temel düzeydedir. İleride doğruluğu artırılabilir ve ikiden fazla konuşmacıyı destekleyecek şekilde geliştirilebilir.

Podcast verileri şimdilik JSON dosyalarında tutulmaktadır. İleride bu verilerin yerel bir veritabanında saklanması planlanmaktadır.