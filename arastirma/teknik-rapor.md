# foto-studyo — Teknik Araştırma Raporu

Tarih: 2026-11-26 · Hazırlayan: Teknik Araştırmacı · Kapsam: yalnızca model/araç araştırması (kod yazılmadı).

## 1. Özet ve öneri (tek cümle)

Tarayıcıda çalışan Photoshop-benzeri editör (Canvas/WebGL + ONNX Runtime Web) için hafif modeller (SlimSAM, RMBG/ORMBG, Real-ESRGAN FP16) tarayıcıda; metinle düzenleme için **Qwen-Image-Edit (Apache-2.0, GGUF/FP8 sürüm)** ve nesne silme için **LaMa** içeren, **FastAPI tabanlı yerel Python sunucusunda** çalışan bir mimari önerilir.

> ⚠ Makine donanımı (GPU modeli/VRAM) bu araştırmada **doğrulanamadı** (sistem sorgusu onaylanmadı). Model seçimi için en az 12 GB VRAM varsayılmıştır; altı için alternatifler bölüm 5'te.

## 2. Kapsam varsayımları

- Hedef: web sitesine gömülebilir, kullanıcının elle yaptığı işler (fırça, silgi, seçim, kırpma, katman, filtre) tarayıcıda; AI komutları (ör. "arka planı sil") sunucuda.
- "Tamamen ücretsiz": ücretli API yok; modeller açık kaynak ağırlıklarıdır. Ticari kullanım için lisans kısıtları ayrıca işaretlendi — **lisans kararı ofis sahibine aittir, hukuki onay gerektirir.**
- Yüklenen görüntüler ve sonuçlar için kullanıcı gizliliği/KVKK değerlendirmesi ayrıca yapılmalıdır (kapsam dışı).

## 3. Model karşılaştırması

Lisans, boyut ve donanım bilgileri kaynaklıdır; kaynaklar arasında çelişenler "Not" sütununda belirtildi.

### 3a. Metinle (prompt) görüntü düzenleme

| Model | Sürüm | Lisans (ticari) | Boyut / ağırlık | VRAM / RAM | CPU'da | Hız | Kalite | Not |
|---|---|---|---|---|---|---|---|---|
| **Qwen-Image-Edit (2509/2511)** | HF `Qwen/Qwen-Image-Edit` | **Apache-2.0** (HF metadata) | ~20B; GGUF Q4_K ≈ 11,5 GB, Unsloth 2511 Q4_K_M ≈ 13,1 GB | Tam: 24 GB+; Q4 GGUF: 16–24 GB önerilir (topluluk); 12 GB Q8 topluluk iddiası | Pratik değil | Yavaş (GPU'da dakikalar) | Çok yüksek, metin render dahil | NVIDIA NIM sayfası "NVIDIA Open Model License" yazıyor — dağıtım paketine göre kontrol et |
| **FLUX.2 [klein] 4B** | `black-forest-labs/FLUX.2-klein-4B` | **Apache-2.0** (4B kart) | 4B | Model kartı ~13 GB; resmi GitHub ~8 GB | Çok yavaş | Orta-hızlı | Yüksek | 9B sürümü **Non-Commercial** — sadece 4B'yi kullan. Kaynaklar lisans konusunda çelişiyor, kart esas alınmalı |
| FLUX.1 Kontext [dev] | `black-forest-labs/FLUX.1-Kontext-dev` | **Non-commercial** (ticari için BFL ücretli lisansı) | ~12B | FP8 ~12 GB; NF4 ~7 GB (topluluk); Spheron tahmini 26 GB FP16 | Hayır | Orta | Çok yüksek | Ticari web ürünü için **uygun değil** (lisans) |
| FLUX.2 [dev] | BFL | Non-commercial (ticari ürün için BFL lisansı) | Büyük | Yüksek | Hayır | Yavaş | Çok yüksek | Ticari için uygun değil |
| InstructPix2Pix | `timbrooks/instruct-pix2pix` | CreativeML OpenRAIL-M (SDXL varyantı openrail++) | UNet ~3,5 GB | ~6–8 GB (tahmini, doğrulanmadı) | Yavaş | Orta | Düşük-orta, eski | Modern alternatifler varken önerilmez; RAIL kısıtları var |
| Stable Diffusion/SDXL inpainting | SD inpainting | CreativeML OpenRAIL-M | ~2–7 GB | 6–8 GB+ | Çok yavaş | Orta | İyi (maske tabanlı) | Maske ile doldurma için kullanılabilir; genel talimat yerine |
| OmniGen2 | — | — | — | — | — | — | — | **Araştırmada bulunamadı**; karşılaştırılamadı |

**Yorum:** Ticari açıdan temiz ve kalitesi yüksek tek seçenek **Qwen-Image-Edit (Apache-2.0)**; hafif yedek olarak **FLUX.2 klein 4B (Apache-2.0, yalnız 4B)**.

### 3b. Nesne silme (inpainting)

| Model | Lisans | Boyut | Hız | Not |
|---|---|---|---|---|
| **LaMa (big-lama)** | **Apache-2.0** (kod/ağırlık) | PyTorch ~195 MB; ONNX ~208 MB (fp32), ~93 MB (OpenCV Zoo); int8/int4 ONNX ~37 MB (topluluk) | Hızlı (CPU'da saniyeler) | Eğitim verisi Places2/Places365: lisans notları farklı (CC-BY 4.0 vs. yalnız araştırma/eğitim). Ticari kullanımda veri lisansı doğrulanmalı. Maskeye arka plan payı eklemek kaliteyi artırır |
| Qwen-Image-Edit (prompt ile) | Apache-2.0 | Büyük | Yavaş | "Bu nesneyi kaldır" komutu için yeterli, ama LaMa'dan yavaş |

### 3c. Arka plan kaldırma

| Model | Lisans | Boyut | Çalışma yeri | Not |
|---|---|---|---|---|
| **BiRefNet** | **MIT** (birçok kaynak) | general-lite ~224 MB (tek kaynak) | Python sunucusu (ONNX de mümkün) | Kenar kalitesi yüksek; ağır |
| **U2Net (rembg)** | Apache-2.0 (ağırlık, bir kaynak) | u2net ~176 MB (tek kaynak) | Python (rembg) veya tarayıcı ONNX | Hafif, olgun; rembg'in varsayılanı konusunda kaynaklar çelişiyor → rembg sürümünü ve varsayılan modelini kontrol et |
| **BRIA RMBG-2.0** | **CC BY-NC 4.0 (ticari değil)** | ~0,2B param; FP16 ONNX ~490 MB | Tarayıcı (WebGPU) mümkün | **Ticari web sitesinde kullanma** — lisans engeli |
| **RMBG-1.4 / ORMBG (ONNX)** | RMBG-1.4 BRIA lisansı (non-commercial kısıtı, doğrulanmalı); ORMBG açık kaynak (doğrulanmadı) | ORMBG fp16 ~84 MB, fp32 ~168 MB; RMBG-1.4 ~100–176 MB | **Tarayıcı WebGPU/WASM** (2–5 sn/görsel, kaynak) | Tarayıcıda hafif arka plan kaldırma için aday; lisansları ticari kullanım için **mutlaka** doğrula |

### 3d. Seçim / segmentasyon (SAM)

| Model | Lisans | Boyut | Çalışma | Not |
|---|---|---|---|---|
| **SlimSAM (77-uniform)** via Transformers.js | Orijinal SAM Apache-2.0; SlimSAM lisansı doğrulanmadı | 637M → 5,5M param; WebSAM projesi INT8 ~14 MB | **Tarayıcı WebGPU** (fp16) / WASM | Tarayıcıda tıkla-seç için en uygun. Transformers.js paket adı sürümlere göre değişiyor (`@xenova/transformers` vs `@huggingface/transformers`) |
| MobileSAM | Apache-2.0 (LICENSE dosyası); bir mirror MIT yazıyor | Encoder ~26,6 MB + decoder ~23,7 MB (Qualcomm); zip ~36,7 MB | Tarayıcı ONNX mümkün | Hafif yedek |
| SAM 2 (Hiera-S/B+) | Apache-2.0 | ~170 MB / ~303 MB | Python sunucusu (GPU önerilir) | Video/çoklu kare için de uygun; ağır |
| EfficientSAM | **Doğrulanamadı** | — | — | Araştırılmalı |
| sam2-lite (türev) | **CC BY-NC 4.0** | — | — | Türev ağırlıklar ticari kullanım için engelli olabilir |

### 3e. Yükseltme (upscale)

| Model | Lisans | Boyut | Çalışma | Not |
|---|---|---|---|---|
| **Real-ESRGAN x4plus (ONNX FP16)** | **BSD-3-Clause** | FP16 ~37 MB; FP32 ~67–70 MB | **Tarayıcı** ONNX Runtime Web (WebGPU/WASM) — "Tinier" projesi bunu kanıtlıyor | Tarayıcıda 2x/4x için en pratik seçenek. Kaynak ONNX export'unun lisans metnini kontrol et |
| Real-ESRGAN (PyTorch) | BSD-3-Clause | ~64 MB | Python/GPU | Yedek |

### 3f. Tarayıcı çalışma zamanları

| Teknoloji | Durum | Not |
|---|---|---|
| **ONNX Runtime Web** (WebGPU + WASM fallback) | Olgun | Upscale, arka plan, SAM için kullanılır; MIT lisanslı |
| **Transformers.js** | Olgun; SAM ve arka plan örnekleri var | WebGPU'da `device: "webgpu"`, `dtype: "fp16"` örnek kodda kullanılıyor |
| WebGPU tarayıcı desteği | Chrome/Edge'de geniş; Firefox/Safari'de değişken | Her zaman WASM fallback zorunlu |

## 4. Önerilen model seti, kurulum ve mimari

### 4a. Önerilen paket (ticari açıdan temiz olanlar)

| Görev | Model | Nerede çalışır | Gerekçe |
|---|---|---|---|
| Tıkla-seç (SAM) | SlimSAM-77 (Transformers.js) | Tarayıcı | Hafif, WebGPU |
| Arka plan kaldırma | ORMBG fp16 veya U2Net (rembg) | Tarayıcı (ORMBG) / Sunucu (U2Net) | Hafif; **lisans doğrulaması şart** |
| Yükseltme | Real-ESRGAN x4plus FP16 ONNX | Tarayıcı | ~37 MB, BSD-3 |
| Nesne silme | LaMa (ONNX ~93–208 MB) | Sunucu (CPU yeterli) | Apache-2.0; veri lisansı notu |
| Metinle düzenleme | Qwen-Image-Edit GGUF Q4/FP8 | Sunucu (GPU, ≥12–16 GB VRAM) | Apache-2.0; en iyi ticari-uyumlu kalite |
| Metinle düzenleme (hafif yedek) | FLUX.2 klein **4B** | Sunucu (GPU ~13 GB) | Apache-2.0 (sadece 4B) |

**Kaçınılacaklar (ticari ürün için):** FLUX.1 Kontext dev, FLUX.2 dev, FLUX.2 9B, BRIA RMBG-2.0, sam2-lite.

### 4b. Kurulum komutları (ÖNERİ — araştırmacı kod yazmadı; yalnızca referans)

Aşağıdakiler resmi/yaygın kaynakların genel kurulum yollarıdır; **çalıştırmadan önce her modelin HF kartındaki lisansı ve sürüm numarasını kontrol et.**

```text
# Python sunucusu (ayrı sanal ortam)
python -m venv .venv
.venv\Scripts\activate
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu124   # GPU varsa; yoksa CPU wheel
pip install fastapi uvicorn pillow numpy onnxruntime-gpu   # CPU için onnxruntime
pip install diffusers transformers accelerate gguf          # Qwen-Image-Edit / FLUX.2 için (sürüm kartta belirtilir)
pip install rembg                                           # U2Net arka plan (sürümü sabitle)
pip install simple-lama-inpainting                           # LaMa (PyTorch) — alternatif: ONNX ile

# Model indirme (HF CLI)
huggingface-cli download Qwen/Qwen-Image-Edit --local-dir models/qwen-image-edit
huggingface-cli download black-forest-labs/FLUX.2-klein-4B --local-dir models/flux2-klein-4b
huggingface-cli download qualcomm/Real-ESRGAN-x4plus --local-dir models/realesrgan   # lisans/ONNX dosyasını kontrol et
huggingface-cli download Xenova/slimsam-77-uniform --local-dir models/slimsam        # tarayıcıya statik olarak da konabilir

# Tarayıcı tarafı (ön yüz)
npm install @huggingface/transformers onnxruntime-web
```

Not: `simple-lama-inpainting` ve `qualcomm/...` isimleri araştırma sırasında doğrulanmadı; kurmadan önce paket/repo varlığını kontrol et.

### 4c. Mimari (öneri)

```
[Tarayıcı - Editör UI]
  Canvas/WebGL katmanları, fırça, silgi, seçim, kırpma, filtre, katman (geçmiş/undo)
  ONNX Runtime Web / Transformers.js:
    - SlimSAM (tıkla-seç)
    - ORMBG/RMBG (hızlı arka plan)  [lisans onayı]
    - Real-ESRGAN FP16 (upscale)
        │  AI komutu: "arka planı sil", "gökyüzünü değiştir" (metin + maske + görüntü)
        ▼
[Python sunucusu - FastAPI]  (GPU'lu makine veya kiralık değil, ofis PC'si)
  /api/inpaint   → LaMa (maske → temiz görüntü)
  /api/edit      → Qwen-Image-Edit GGUF (prompt + görüntü → düzenlenmiş görüntü)
  /api/bg        → BiRefNet/U2Net (yedek, sunucu tarafı)
  Kuyruk: tek GPU → istekleri sırala (asyncio/Redis-benzeri basit kuyruk)
  Geçici depolama: yüklenen görüntüler silinir (TTL), kullanıcıya indirme linki
        │
[Yükleme/İndirme]  PNG/JPEG/WebP; mobil dosya seçici + sürükle-bırak; sonuç indirme
```

**Akış:** Tarayıcı işlemleri yerel çalışır (gecikme yok). AI komutları sunucuya gider; sonuç PNG olarak döner ve tuvale katman olarak eklenir. Maskeler ve katmanlar tarayıcıda tutulur.

**Telefon:** Tarayıcıda SlimSAM ve upscale yavaş olabilir; ağır AI işler sunucuya yönlendirilir. Mobil için görüntü boyutu sınırı (ör. 2048 px) önerilir.

## 5. Donanım senaryoları

| Donanım | Önerilen |
|---|---|
| **GPU yok / ≤6 GB VRAM** | Tarayıcı işleri + LaMa (CPU) + U2Net; metinle düzenleme için bulut hariç seçenek yok → kullanıcıya "yakında" veya kuyruk |
| **8 GB VRAM** | LaMa + SlimSAM + Real-ESRGAN + FLUX.2 klein 4B (yavaş, offload ile; 13 GB kartta belirtilmiş, 8 GB için resmi GitHub iddiası çelişkili). Qwen-Image-Edit Q4 önerilmez (doğrulanmadı) |
| **12 GB VRAM** | Yukarıdakilerin tümü; Qwen-Image-Edit Q8/Q4 GGUF topluluk iddiasına göre mümkün (doğrulanmadı) |
| **16–24 GB VRAM** | Önerilen tam paket: Qwen-Image-Edit Q4_K (11,5–13 GB dosya) + LaMa + SAM + ESRGAN |

## 6. Riskler

1. **Lisans riski (en yüksek):** FLUX.1 Kontext dev, FLUX.2 dev/9B, BRIA RMBG-2.0 ticari web sitesinde kullanılamaz. Ayrıca RMBG-1.4/ORMBG, LaMa veri seti ve SlimSAM türev lisanslarının teyidi gerekir. **Ofis sahibinin hukuki onayı gerekir.**
2. **Donanım belirsizliği:** GPU bilgisi alınamadı; VRAM rakamları topluluk kaynaklı ve çelişkili.
3. **Kaynak çelişkileri:** Qwen-Image-Edit VRAM (8 GB–24 GB); FLUX.2 klein lisansı ve VRAM; rembg'in varsayılan modeli; RMBG-1.4 boyutu (100 vs 176 MB). Her biri kurulumdan önce kart/README ile doğrulanmalı.
4. **Performans:** Qwen-Image-Edit tek görüntü için GPU'da dakikalar sürebilir; kullanıcı beklentisi için kuyruk ve ilerleme göstergesi gerekir.
5. **Kalite sınırı:** LaMa büyük ve karmaşık alanlarda bulanıklık yapabilir; prompt tabanlı düzenleme bölgesel kontrolü zor olabilir (maske + prompt kombinasyonu önerilir).
6. **Güvenlik/gizlilik:** Yüklenen fotoğraflar sunucuda işlenir; saklama süresi, KVKK ve kötüye kullanım (telif, sahte görsel) politikası gerekir — kapsam dışı, ayrıca değerlendirilmeli.
7. **Doğrulanamayanlar:** OmniGen2, EfficientSAM lisansı, diffusers ile Qwen-Image-Edit düşük-VRAM ayarları, transformers.js SlimSAM güncel boyutu.

## 7. Kaynaklar

Bu rapor arama sonuçlarına dayanır; ana kaynak adresleri:

- FLUX.1 Kontext dev lisans/VRAM — https://bfl.ai/blog/flux-1-kontext-dev , https://build.nvidia.com/black-forest-labs/flux_1-kontext-dev
- Qwen-Image-Edit (Apache-2.0) — https://huggingface.co/Qwen/Qwen-Image-Edit
- Qwen-Image-Edit GGUF — https://huggingface.co/badgame/qwen-image-edit-gguf , https://huggingface.co/QuantStack/Qwen-Image-Edit-2509-GGUF
- FLUX.2 klein 4B — https://huggingface.co/black-forest-labs/FLUX.2-klein-4B , https://github.com/black-forest-labs/flux2
- InstructPix2Pix — https://huggingface.co/spaces/timbrooks/instruct-pix2pix
- BiRefNet / rembg / RMBG-2.0 — https://huggingface.co/briaai/RMBG-2.0 , https://github.com/Bria-AI/RMBG-2.0 , https://ice-ice-bear.github.io/posts/2026-04-15-birefnet/
- ORMBG / RMBG (ONNX, tarayıcı) — https://huggingface.co/d30social/ormbg-ortweb , https://github.com/ducan-ne/remove-bg
- LaMa — https://huggingface.co/smartywu/big-lama , https://huggingface.co/sapienkit/LaMa-ONNX , https://huggingface.co/othytenk/lama-int4-int8
- MobileSAM / SAM 2 — https://huggingface.co/fastforks/mobile-sam , https://aihub.qualcomm.com/iot/models/mobilesam , https://huggingface.co/Pablopigue/sam2-lite
- SlimSAM / Transformers.js — https://huggingface.co/Xenova/sam-vit-base , https://huggingface.co/posts/Xenova/240458016943176 , https://github.com/Xevion/WebSAM
- Real-ESRGAN ONNX — https://huggingface.co/qualcomm/Real-ESRGAN-x4plus , https://huggingface.co/SceneWorks/real-esrgan-onnx

## 8. Sonuç ve onay bekleyen maddeler

- **Onay bekliyor (ofis sahibi):** Ticari lisans kararı (Qwen-Image-Edit Apache-2.0 kabul mü?); veri saklama/KVKK politikası; sunucu donanımı (GPU modeli ve VRAM).
- **Sonraki adım (başka çalışanlar):** Frontend/editör UI tasarımı → UI/UX tasarımcısı; sunucu ve kuyruk mimarisi → Backend geliştirici; tarayıcı tarafı entegrasyonu → Frontend geliştirici; lisans denetimi → hukuk/uyum.
- **Teknik araştırmacının kendi alanındaki kalan işi:** Yukarıdaki doğrulanamayan maddelerin (EfficientSAM, OmniGen2, diffusers düşük VRAM) kaynak kontrolü; GPU bilgisi alındığında 5. bölümün kesinleştirilmesi.
