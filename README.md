# GridSplit Pro

Tarayıcıda çalışan, kurulum gerektirmeyen 2D oyun sprite sheet bölücü ve paketleyici. Tüm işlem yerelde yapılır; görselleriniz hiçbir yere gönderilmez.

![GridSplit Pro](docs/screenshot.jpg)

## Özellikler

- **Üç bölme modu:** Grid (satır/sütun), Piksel (sabit kare boyutu) ve Otomatik (düzensiz sprite algılama). Ofset ve boşluk desteği.
- **Arka plan ve kenar temizliği:** renk anahtarı, yumuşak geçiş, kenar daraltma, alfa eşiği, defringe ve yumuşatma.
- **Elle düzenleme:** kareleri taşıma/boyutlandırma, yeni kare çizme, sayısal ayar, kare şeridinde sürükle-bırak sıralama.
- **Ad, pivot ve animasyon etiketleri:** tek tek veya toplu adlandırma, pivot noktası, canlı animasyon önizleme.
- **Dışa aktarma:** PNG/WebP/JPEG, ölçek, trim, extrude; ZIP, düzenli sprite sheet, **GIF** ve **APNG**.
- **Motor çıktıları:** Genel JSON, Phaser 3, Godot 4 (`.tres`), Unity (dilimleme scripti), Starling/Sparrow XML.
- **Paketleyici:** ayrı görselleri MaxRects ile tek atlas'a dizer.
- **Geri al/yinele** (Ctrl+Z / Ctrl+Y) ve proje kaydı (`.gridsplit.json`, Ctrl+S).

## Kullanım

`index.html` dosyasını tarayıcıda açın (ya da herhangi bir statik sunucuyla sunun). Görseli sürükleyin, yapıştırın (Ctrl+V) veya seçin. Birden fazla görsel bırakırsanız Paketleyici açılır. Kısayollar için `?` tuşuna basın.

JSZip, yazı tipleri ve ikonlar CDN'den yüklenir; ilk açılışta internet gerekir.

## Dosyalar

| Dosya | Görev |
| --- | --- |
| `index.html`, `style.css` | Arayüz |
| `app.js` | Çekirdek: bölme, düzenleme, geçmiş, dışa aktarma |
| `engines.js` | Motor/veri formatı üreticileri |
| `animexport.js` | GIF ve APNG kodlayıcıları |
| `packer.js` | Sprite paketleyici |

> Unity çıktısı eski `spritesheet` API'sini kullanır; kendi Unity sürümünüzde deneyin.
