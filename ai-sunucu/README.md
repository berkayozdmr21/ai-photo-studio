# foto-studyo AI sunucusu

Yerel FastAPI servisi: metinle düzenleme, nesne silme (LaMa), arka plan kaldırma (rembg/BiRefNet), tıkla-seç (SAM), yükseltme (Real-ESRGAN). Uç sözleşmesi: `../SOZLESME.md`.

## Kurulum ve çalıştırma
```powershell
cd projeler\foto-studyo\ai-sunucu
.\kur.ps1            # hafif çekirdek (yedek yöntemlerle her makinede çalışır)
.\kur.ps1 -Ai        # + gerçek modeller için paketler (torch, rembg, LaMa, transformers, ...)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8787
```
Şema: http://127.0.0.1:8787/docs · Test: `.\.venv\Scripts\python.exe -m pytest tests -q`

## Nasıl çalışır
- **Cihaz:** CUDA varsa GPU (işleme 1536 px), yoksa CPU (1024 px'e küçültür). `FOTO_CIHAZ=cpu` ile zorla CPU.
- **Tembel model:** Ağırlıklar ilk kullanımda indirilir, `veri/modeller/` altında önbelleğe alınır. Yükleme/indirme `GET /api/is/{id}` `asama` alanında görünür (ince indirme yüzdesi yok).
- **Yedek (her zaman çalışır):** model paketi kurulu değilse/yüklenemezse görev basit yöntemle yapılır ve sonuçta `yedek: true` döner.

| Görev | Asıl model | Yedek |
|---|---|---|
| nesne-sil | LaMa (`simple-lama-inpainting`) | OpenCV Telea |
| arka-plan-kaldir | rembg: u2netp(CPU)/isnet(GPU)/birefnet-general-lite(`yuksek`) | OpenCV GrabCut |
| segmentle | `facebook/sam-vit-base` (transformers) | GrabCut |
| yukselt | Real-ESRGAN x4plus | Lanczos + keskinleştirme |
| duzenle | GPU ≥20 GB: Qwen-Image-Edit; ≥8 GB: FLUX.2 klein 4B | komuta duyarlı filtreler (siyah beyaz, parlak, sıcak...) |

## Sınırlar ve temizlik
15 MB dosya, 4096 px girdi, PNG/JPEG/WebP; tek işçili kuyruk; sonuçlar 30 dk sonra silinir (`veri/gecici`). CORS: yalnız localhost/127.0.0.1/file. Ek origin: `FOTO_CORS=https://site.com`. Diğer ayarlar: `FOTO_MAX_MB`, `FOTO_TTL_DK`, `FOTO_VERI`. Anahtar/parola gerekmez; kapılı HF modeli gerekirse `HF_TOKEN`'ı ortam değişkeni olarak ver, dosyaya yazma.

## Dürüst durum notları
- **MobileSAM kullanılmadı:** doğrulanmış pip paketi bulunamadı; yerine Apache-2.0 `sam-vit-base` (375 MB) var.
- **Test edilen donanım:** NVIDIA RTX 3050 Ti Laptop (4 GB VRAM), 16 GB RAM. Bu makinede LaMa, rembg (isnet), SAM ve Real-ESRGAN gerçek modellerle çalıştırıldı; nesne silme, arka plan kaldırma, seçim ve yükseltme uçları doğrulandı.
- **Metinle düzenleme (Qwen/FLUX.2) test edilmedi:** bu modeller en az 8 GB VRAM ister ve 4 GB karta sığmaz; bu makinede yalnız yedek filtreler çalışır. Daha küçük bir model (ör. InstructPix2Pix) eklenebilir.
- `basicsr` 1.4.2 yeni torchvision ile uyumsuzdur (`functional_tensor`); `kur.ps1 -Ai` bu içe aktarmayı otomatik düzeltir. Düzeltme uygulanamazsa Real-ESRGAN otomatik Lanczos yedeğine düşer.
- Lisanslar ofis sahibi/hukuk onayı bekler (bkz. `../arastirma/teknik-rapor.md` §6). BiRefNet/rembg ağırlık lisansları kurulmadan önce kontrol edilmeli.
