# Atölye — foto-studyo web arayüzü

React + TypeScript + Vite. Canvas tabanlı katmanlı foto editörü; elle araçlar + "yaz, o yapsın" yapay zekâ paneli.
Tasarım: `../TASARIM.md`, `../tasarim/tokens.css` (kâğıt + mürekkep paleti, tek vurgu kızıl). API: `../SOZLESME.md`.

## Nasıl çalıştırılır (ai-sunucu + web birlikte)

Yalnızca elle araçlar için 2. adım yeterlidir; yapay zekâ servisi olmadan da çalışır.

1. **Yapay zekâ sunucusu** (ayrı terminal; ayrıntı `../ai-sunucu/README.md`):
   ```powershell
   cd projeler\foto-studyo\ai-sunucu
   .\kur.ps1            # hafif kurulum (gerçek modeller için: .\kur.ps1 -Ai, 1–15 GB indirir)
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8787
   ```
2. **Web** (ikinci terminal):
   ```powershell
   cd projeler\foto-studyo\web
   npm install
   npm run dev          # http://localhost:5173
   ```
3. Editörde "Yaz, o yapsın" kutusundaki rozet **Hazır** olmalı. Kapalıysa rozete tıklayıp servis adresini değiştirebilirsin (varsayılan `http://127.0.0.1:8787`, ya da `VITE_AI_URL`).
4. **Telefondan deneme:** bilgisayarın yerel IP'siyle aç (`npm run dev` ağda dinler: `http://192.168.x.x:5173`), sunucuyu `--host 0.0.0.0` ile başlat, rozetten servis adresini `http://192.168.x.x:8787` yap ve sunucuda `FOTO_CORS` ile web adresine izin ver.

Diğer komutlar: `npm test` (Vitest), `npm run build` (tip denetimi + üretim derlemesi → `dist/`).

## Özellikler
Yükleme (dosya, sürükle-bırak, yapıştır, telefonda kamera/galeri) · katmanlar (ekle, çoğalt, sil, gizle, sırala, birleştir, opaklık, karışım) · fırça, silgi, doldur, damlalık, seçim (dikdörtgen/serbest/taşı), kırp/döndür/çevir/açı düzelt, metin, şekil, klonla/iyileştir, yerel bulanıklık · ayarlar (parlaklık, karşıtlık, doygunluk, ton, sıcaklık, keskinlik, bulanıklık) ve 9 filtre · geri al/ileri al + geçmiş listesi · yakınlaştır/kaydır, pinch zoom · PNG/JPG/WebP dışa aktarma (kalite, tahmini boyut, paylaş) · kısayollar (`?` değil; üst çubuktaki klavye simgesi).

**Yapay zekâ:** komut yaz / örnek çip → `duzenle`; "Arka planı kaldır", "çözünürlüğü 2 katına çıkar" gibi komutlar otomatik `arka-plan-kaldir` / `yukselt`'e yönlenir. Fırçayla **maske çiz** (→ maskeli `duzenle` ya da "Maskeli yeri sil" = `nesne-sil`) veya **Dokunarak seç** (`segmentle`). İlerleme/aşama gösterilir, sonuç önce/sonra ile önizlenir, "Beğendim" ile yeni katman olur (yükseltmede belge büyür), "Vazgeç" atar. Sunucu kapalıysa anlaşılır hata + Tekrar dene; elle araçlar çalışmaya devam eder.

## Notlar / sınırlar
- Çalışma çözünürlüğü: masaüstü 4096, mobil 2048 px uzun kenar. YZ'ye masaüstünde 3072, mobilde 2048 px'e küçültülüp gönderilir (≤15 MB). `yukselt` sözleşme gereği ≤1024 px görselde çalışır.
- Ağır piksel işleri (ayar, filtre) Web Worker'da; ekran çizimi `requestAnimationFrame` ile. OffscreenCanvas kullanılmadı (Safari uyumu için worker ham piksel arabelleğiyle çalışır).
- Metin, şekil ve fırça katmana rasterize edilir (sonradan düzenlenemez). Web fontu yerel barındırılmadı; sistem yedek fontları kullanılır.
