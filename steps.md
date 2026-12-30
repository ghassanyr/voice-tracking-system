Voice Tracking System

Proje Adımları: Detaylı Plan

Bu doküman, rapordaki Proje Adımları bölümünü ekip çalışması için genişletir. Her adım için amaç, alt görevler, ve çıktılar verilir.

Adım 1 diğer tüm adımların temelidir. Adım 2 tamamlandıktan sonra Adım 3 ve Adım 5 birbirinden bağımsız ilerleyebilir. Adım 4, Adım 3’e bağlıdır. Adım 6, Adım 2, 4 ve 5 tamamlandıktan sonra, Adım 7 ise diğer tüm adımlardan sonra başlar.























1. Altyapı ve ses girişi

Sorumlu: Ghassan

Amaç: Geliştirmenin geri kalanı için çalışan bir uygulama iskeleti ve güvenilir bir ses girişi kurmak.

Alt görevler

Next.js, TypeScript ve Tailwind CSS iskeletini kurmak, pnpm build ve pm2 ile yerel çalıştırma düzenini hazırlamak.

Mikrofon cihazı seçimini ve kanal atamasını (hangi kanal sunucu, hangi kanal konuk) eklemek. Tarayıcının yankı giderme, gürültü bastırma ve otomatik kazanç özelliklerini kapatmak.

Her kanal için canlı ses seviyesi göstergelerini eklemek.
Test modunu eklemek: kayıtlı bir ses dosyası veya laptop mikrofonu gerçek mikrofonların yerine kullanılabilir.

Yerel sunucu tarafında settings.json ve podcasts/ klasörünü okuyup yazan temel altyapıyı kurmak.

Zustand ile oturumun anlık durumunu (konuşan kişi, kronometre, ayarlar) tutan temel store’u oluşturmak.

Bitti kriterleri

Uygulama pnpm ile build edilip pm2 ile localde çalışır

Seçilen cihazın kanalları ayrı göstergelerde canlı olarak görünür

Test modunda ses dosyası veya laptop mikrofonu gerçek mikrofonların yerine kullanılabilir

settings.json’a yazılan bir değer uygulama yeniden başlatıldıktan sonra okunabilir


2. Kanal tabanlı algılama

Amaç: Her kanalın ses seviyesinden konuşanı (sunucu, konuk veya sessizlik) belirlemek.

Alt görevler

AudioWorklet ile kanal seviyelerini ölçmek.

Mikrofon hassasiyeti ayarını ve ortam gürültüsü ölçümünü eklemek.

Sunucu, konuk ve sessizlik durumlarını belirleyen mantığı yazmak. İki kişi aynı anda konuştuğunda mevcut durumu korumak.

Başlangıç toleransını eklemek: konuşma belirlenen süre boyunca sürerse onaylanır ve sayaç konuşmanın gerçek başladığı ana geri çekilir.

Bitiş toleransını eklemek: sessizlik belirlenen süre boyunca sürerse durum değişir.

Algılama mantığını bir strateji arayüzünün arkasına koymak, böylece ses tabanlı strateji aynı arayüzle takılabilir.

Bitti kriterleri

Test modunda iki kanallı bir ses ile sunucu, konuk ve sessizlik durumları doğru algılanır.

“Hı hı” gibi kısa onaylamalar veya öksürük durumu değiştirmez.

Her iki tolerans da ayarlanabilir ve değiştirildiğinde davranış buna göre değişir.

3. Kronometre ve oturum ekranı

Amaç: Podcast kurulumundan son soruya kadar tüm oturum akışını ve sunucu ile konuğun birlikte izlediği ekranı geliştirmek.

Alt görevler


Podcast kurulum ekranını yapmak: başlık, soru listesi ve her soru için hedef süre.

Kronometre: yalnızca konuk konuşurken çalışır, konuk durunca durur, aynı soruda süre birikir, yeni soruda sıfırlanır.

Renk mantığı: normalde yeşil, kalan süre ayarlanan saniyenin altına düşünce sarı, hedef aşılınca kırmızı. Hedeften sonra aşılan süreyi göstererek saymaya devam edecek

Sonraki soruya geçişi eklemek: ekrandaki düğme ve klavye kısayolu

Büyük yazı tipi ve yüksek kontrastlı tek ekran düzenini kurmak. Kronometrenin yanında o sorunun hedef süresi görünür.

Ayarlar sayfası: Sarı renk için ayarlanan süre

Bitti kriterleri

Test modunda kurulumdan son soruya kadar tam bir oturum tamamlanabilir.

Kronometre belirtilen kurallara göre çalışır, durur, birikir ve sıfırlanır.

Renkler doğru eşiklerde değişir.

Ekran sunucu ve konuk tarafından rahatça okunabilir














4. Ses kaydı ve veri saklama

Amaç: Oturum sonunda ses kaydının ve sonuçların diske doğru yazılmasını sağlamak ve ayarlar sayfasını tamamlamak.

Alt görevler

MediaRecorder ile yalnızca ses kaydı almak (webm) ve kaydı parçalar halinde diske yazmak (en sonda tek seferde yazmak yerine ses kaydı alınırken birkaç saniyede bir kaydetmek; böylece herhangi bir şey olursa ses kaybolmaz)

Her podcast için podcasts/ altında kendi klasörünü oluşturmak. Başlıkları dosya adına uygun hale getirmek ve aynı başlığa sahip podcast’leri birbirinden ayırmak.

Kurulum bilgilerini (başlık, sorular, hedef süreler) ve her soruda konuğun gerçek konuşma süresini içeren JSON dosyasını yazmak.

Ayarlar sayfasını tamamlamak: toleranslar, sarı renk eşiği, mikrofon hassasiyeti, ortam gürültüsü ölçümü, otomatik ilerleme ve strateji seçimi. Yeni ayarların sonradan kolayca eklenebileceği bir yapı kurmak.

Bitti kriterleri

Oturum sonunda podcast klasöründe bir JSON dosyası ve bir ses dosyası bulunur.

Aynı başlıkla oluşturulan iki podcast birbirinin üzerine yazılmaz.

Ayarlar sayfasındaki değerler settings.json’a kaydedilir ve uygulama yeniden başlatıldığında korunur.


5. Ses tabanlı strateji

Amaç: Mikrofonlar tek bir karışık kanal olarak geldiğinde de konuşanı ayırt edebilmek.

Alt görevler

Sunucunun kayıttan önce kısa bir ses örneği verdiği ekranı yapmak.

Ses perdesi (pitch) ve basit spektral özellikleri çıkarmak. Pitchy ve Meyda gibi kütüphaneler henüz doğrulanmadığı için uygunlukları bu adımda denenir.

Sunucunun sesine benzemeyen konuşmayı konuğa atayan karar mantığını yazmak.

Bu stratejiyi 2. adımdaki strateji arayüzüne ve aynı toleranslara bağlamak.

Tek kanallı kayıtlı bir ses dosyasıyla test etmek.


Bitti kriterleri

Test modunda tek kanallı bir kayıtta sunucu ve konuk ayrımı çalışır ve kronometre buna göre ilerler.

Sunucu ses örneği olmadan strateji başlatılmaz.

Başlangıç ve bitiş toleransları bu stratejide de aynı şekilde çalışır.

6. Otomatik strateji seçimi ve kurulum kontrolü

Amaç: Uygulamanın ses düzenini kendisinin tanıyıp uygun stratejiyi seçmesini sağlamak.

Alt görevler

Kurulum kontrolünü yapmak: sunucudan ve konuktan sırayla konuşmaları istenir ve gelen sinyal analiz edilir.

Sinyalin 3 düzenden hangisi olduğunu belirlemek: iki ayrı kanal, aynı içeriği taşıyan iki kanal veya tek kanal.

Seçim kuralını uygulamak: iki ayrı kanal için kanal stratejisi, diğer ikisi için ses stratejisi. Ses stratejisi seçilirse sunucu ses örneği ekranına yönlendirmek.

Ayarlar sayfasına stratejiyi elle değiştirme seçeneğini ve canlı ses seviyesi göstergelerini eklemek.

Kurulum kontrolünün sonucunu kullanıcıya açık biçimde göstermek.

Bitti kriterleri

Üç düzeni temsil eden test dosyalarında doğru strateji seçilir.

Otomatik seçim yanlış olursa strateji ayarlar sayfasından elle değiştirilebilir.

Seçilen strateji ve kurulum sonucu ekranda görünür.


7. Test ve doğrulama

Amaç: Sistemi uçtan uca doğrulamak ve gerçek mikrofon setiyle denemek.

Alt görevler

Test modunda tam bir oturumu her iki strateji ile baştan sona çalıştırmak.

Gerçek mikrofon setini (kablosuz set, tek USB alıcı) bilgisayara bağlayıp çıkışın iki ayrı kanal mı yoksa tek karışık sinyal mi olduğunu doğrulamak.

Kurulum kontrolünün gerçek sette doğru stratejiyi seçtiğini kontrol etmek.

Gerçek bir kayıt provası yapmak ve toleransları, sarı renk eşiğini ve mikrofon hassasiyetini bu sete göre ayarlamak.

Bulunan hataları listelemek ve düzeltmek.


Bitti kriterleri

Gerçek mikrofon setiyle tam bir oturum sorunsuz tamamlanır ve ses ile JSON dosyası kaydedilir.

Gerçek sete göre ayarlanan değerler settings.json’da saklanır.

Çözülmemiş sorunlar yazılı bir listede toplanır