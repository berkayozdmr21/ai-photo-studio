# foto-studyo — Yapay Zekâ Servisi Sözleşmesi (v1)

Frontend bu dosyayı okur. Sunucu: `projeler/foto-studyo/ai-sunucu/` (FastAPI). Varsayılan adres: `http://127.0.0.1:8787`.
Etkileşimli şema: `GET /docs` (OpenAPI).

## Ortak sabitler
| Sabit | Değer |
|---|---|
| Kabul edilen girdi biçimi | `image/png`, `image/jpeg`, `image/webp` |
| Azami yükleme boyutu | 15 MB (dosya başına) |
| Azami girdi çözünürlüğü | 4096 px uzun kenar (aşarsa 413 `GORSEL_COK_BUYUK`) |
| İşleme çözünürlüğü | GPU: 1536 px, CPU: 1024 px uzun kenara küçültülür; yanıtta `kucultuldu: true` ve `cikti_boyut` döner. Frontend sonucu özgün boyuta ölçekleyip katman olarak koyar. |
| Çıktı biçimi | PNG (RGBA; arka plan kaldırma şeffaf) |
| Sonuç saklama süresi | 30 dk (sonra 404 `IS_BULUNAMADI`/`SONUC_SURESI_DOLDU`) |
| Maske | PNG/JPEG; **beyaz (>127) = işlenecek bölge**, siyah = dokunma. Görselle aynı en-boy oranında olmalı (boyut farklıysa sunucu yeniden boyutlar). |
| Tüm istekler | `multipart/form-data` (dosya alanları) — nokta/kutu JSON metni olarak form alanında |
| CORS | `http://localhost:*`, `http://127.0.0.1:*` ve `file://` (Origin: null) izinli; ortam değişkeni `FOTO_CORS` ile genişler |

## Hata biçimi (tüm uçlar)
HTTP durumu 4xx/5xx ve gövde:
```json
{ "hata": { "kod": "GORSEL_COK_BUYUK", "mesaj": "Türkçe, kullanıcıya gösterilebilir metin", "ayrinti": null } }
```
Kodlar: `GECERSIZ_ISTEK` (400/422), `DESTEKLENMEYEN_BICIM` (415), `DOSYA_COK_BUYUK` (413), `GORSEL_COK_BUYUK` (413), `MODEL_YOK` (503, model kurulu/indirilebilir değil ve yedek de yok), `MODEL_INDIRILIYOR` (503, `Retry-After` var), `IS_BULUNAMADI` (404), `SONUC_SURESI_DOLDU` (410), `ISLEM_HATASI` (500).

## Uzun iş modeli
İşleme uçları **hemen** `202 Accepted` döner:
```json
{ "is_id": "a1b2c3d4e5f6", "durum": "bekliyor", "durum_url": "/api/is/a1b2c3d4e5f6" }
```
`GET /api/is/{id}` (1 sn aralıkla sorgula):
```json
{
  "is_id": "a1b2c3d4e5f6",
  "tur": "nesne-sil",
  "durum": "bekliyor | calisiyor | bitti | hata",
  "ilerleme": 0.0,              // 0..1
  "asama": "Model yükleniyor",   // kullanıcıya gösterilebilir kısa Türkçe metin
  "sonuc": null,                 // bitti ise aşağıdaki nesne
  "hata": null                   // hata ise ortak hata nesnesi {kod,mesaj,ayrinti}
}
```
`sonuc` (bitti): 
```json
{ "gorsel_url": "/api/is/a1b2c3d4e5f6/sonuc.png", "genislik": 1024, "yukseklik": 768,
  "kucultuldu": false, "model": "lama", "yedek": false, "sure_ms": 1840,
  "maske_url": null }
```
- `yedek: true` → asıl model yok/yüklenemedi, daha basit yedek yöntem kullanıldı (arayüzde "hızlı mod" rozeti göster).
- `segmentle` için ek: `maske_url` (`/api/is/{id}/maske.png`), `gorsel_url` maske önizlemesidir (aynı PNG).
- Sonuç görselini `GET {gorsel_url}` ile indir (`image/png`).
- Durum geçişleri: `bekliyor → calisiyor → bitti|hata`.

## Uçlar

### GET /api/saglik
```json
{ "durum": "ok", "surum": "1.0.0", "cihaz": "cpu|cuda", "gpu": null,
  "vram_gb": null, "cpu_cekirdek": 8, "kuyruk": 0, "calisan_is": 0 }
```

### GET /api/ai/modeller
```json
{ "cihaz": "cpu", "modeller": [
  { "kimlik": "lama", "gorev": "nesne-sil", "ad": "LaMa big-lama", "lisans": "Apache-2.0",
    "durum": "hazir | indirilebilir | indiriliyor | kurulu_degil | yedek_kullaniliyor",
    "boyut_mb": 196, "yedek": "OpenCV Telea inpaint", "not": "" } ] }
```
Kimlikler: `duzenle`, `lama`, `arka-plan`, `sam`, `esrgan`.

### POST /api/ai/duzenle — metinle düzenleme
Form: `gorsel` (dosya, zorunlu), `komut` (metin, 3–500 karakter, zorunlu), `maske` (dosya, ops.; verilirse yalnızca beyaz bölge değişir), `guc` (0.1–1.0, varsayılan 0.8), `tohum` (int, ops.).
Yanıt 202 → iş. Model: Qwen-Image-Edit (GPU ≥16 GB) / FLUX.2 klein 4B (GPU ≥8 GB) / **yedek:** komuta duyarlı basit filtreler (ör. "siyah beyaz", "parlak", "koyu", "sıcak", "soğuk", "bulanık", "keskin", "kontrast", "sepya"); tanınmazsa iş `durum: "hata"` olur, `hata.kod = "GECERSIZ_ISTEK"` ("Bu komut yerel hızlı modda desteklenmiyor"). Not: doğrulama hataları (boş maske, tanınmayan komut) iş içinde de `hata` nesnesi olarak gelebilir.

### POST /api/ai/nesne-sil
Form: `gorsel`, `maske` (ikisi zorunlu), `genislet` (px, 0–50, varsayılan 8; maskeyi genişletir). Model: LaMa (yedek: OpenCV Telea).

### POST /api/ai/arka-plan-kaldir
Form: `gorsel`, `kalite` (`hizli` | `yuksek`, varsayılan `hizli`: U2Net-küçük/isnet; `yuksek`: BiRefNet). Çıktı RGBA PNG.

### POST /api/ai/segmentle
Form: `gorsel`, `noktalar` (JSON metni, ops.: `[{"x":0.42,"y":0.55,"etiket":1}]`; **x,y 0..1 normalize**, etiket 1=ön plan, 0=arka plan), `kutu` (JSON metni, ops.: `[x1,y1,x2,y2]` normalize). En az biri zorunlu. Model: MobileSAM (yedek: OpenCV GrabCut). Sonuç: `maske_url` (beyaz=seçili, siyah PNG; kenarlar yumuşak olabilir).

### POST /api/ai/yukselt (opsiyonel)
Form: `gorsel`, `olcek` (2 | 4, varsayılan 2). Model: Real-ESRGAN (yedek: Lanczos + keskinleştirme). Girdinin uzun kenarı ≤1024 px olmalı (aksi 413 `GORSEL_COK_BUYUK`). Çıktı en çok 4096 px.

### GET /api/is/{id}
Yukarıda. `GET /api/is/{id}/sonuc.png` ve `/maske.png` — PNG indirir.

## Frontend notları
- Sorgu: 1 sn aralık, `durum` bitti/hata olunca dur; 5 dk sonra vazgeç.
- İlk kullanımda model indirilebilir: `asama` "Model hazırlanıyor … ilk kullanımda indirme uzun sürebilir" gösterir (ince yüzde yok, `ilerleme` ≈0.1'de bekler). Bu normaldir, uzun sürebilir.
- Sunucu kapalıysa `fetch` hata verir → arayüz "Yapay zekâ servisi kapalı" desin; elle araçlar çalışmaya devam etmeli.
- Yüklemeden önce istemcide 15 MB ve biçim kontrolü yap; mobilde uzun kenarı 2048 px'e küçült.
