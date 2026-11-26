"""Model kayıt defteri: tembel yükleme, önbellek, yedek (fallback) yöntemler.

Her görev için: asıl model (ağır bağımlılık/indirme gerektirir) + her zaman çalışan yedek.
Yedek yalnızca numpy/Pillow/opencv ile çalışır.
"""
from __future__ import annotations

import importlib.util
import threading
from typing import Optional

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

from .core import Hata, cihaz

try:
    import cv2  # type: ignore
except Exception:  # opencv yoksa bazı yedekler sade Pillow'a düşer
    cv2 = None

_kilit = threading.RLock()
_onbellek: dict[str, object] = {}
_basarisiz: dict[str, str] = {}  # kimlik -> neden (tekrar denemesin)


def _var(modul: str) -> bool:
    try:
        return importlib.util.find_spec(modul) is not None
    except Exception:
        return False


def _duzenle_repo() -> Optional[str]:
    c = cihaz()
    if c["cihaz"] != "cuda" or not _var("diffusers"):
        return None
    v = c["vram_gb"] or 0
    if v >= 20:
        return "Qwen/Qwen-Image-Edit"
    if v >= 8:
        return "black-forest-labs/FLUX.2-klein-4B"
    return None


KATALOG = {
    "duzenle": dict(gorev="duzenle", ad="Qwen-Image-Edit / FLUX.2 klein 4B", lisans="Apache-2.0", boyut_mb=13000,
                    yedek="Komuta duyarlı basit filtreler", paketler=["diffusers", "torch"],
                    uyari="Yalnızca GPU (≥8 GB VRAM). Bu makinede test edilmedi."),
    "lama": dict(gorev="nesne-sil", ad="LaMa big-lama", lisans="Apache-2.0", boyut_mb=196,
                 yedek="OpenCV Telea inpaint", paketler=["simple_lama_inpainting"], uyari=""),
    "arka-plan": dict(gorev="arka-plan-kaldir", ad="rembg (u2netp / isnet / BiRefNet-lite)", lisans="Apache-2.0 / MIT",
                      boyut_mb=180, yedek="OpenCV GrabCut", paketler=["rembg", "onnxruntime"], uyari=""),
    "sam": dict(gorev="segmentle", ad="SAM vit-base (transformers); MobileSAM yerine", lisans="Apache-2.0",
                boyut_mb=375, yedek="OpenCV GrabCut", paketler=["transformers", "torch"],
                uyari="MobileSAM paketi doğrulanamadığı için facebook/sam-vit-base kullanılır."),
    "esrgan": dict(gorev="yukselt", ad="Real-ESRGAN x4plus", lisans="BSD-3-Clause", boyut_mb=64,
                   yedek="Lanczos + keskinleştirme", paketler=["realesrgan", "basicsr", "torch"], uyari=""),
}


def _hazir_mi(k: str) -> bool:
    if k == "duzenle":
        return _duzenle_repo() is not None
    return all(_var(p) for p in KATALOG[k]["paketler"])


def liste() -> list[dict]:
    sonuc = []
    for k, m in KATALOG.items():
        paket_ok = _hazir_mi(k)
        if k in _onbellek:
            durum = "hazir"
        elif k in _basarisiz:
            durum = "yedek_kullaniliyor"
        elif paket_ok:
            durum = "indirilebilir"  # ilk kullanımda indirilir
        else:
            durum = "kurulu_degil"
        eksik = [p for p in m["paketler"] if not _var(p)]
        sonuc.append({"kimlik": k, "gorev": m["gorev"], "ad": m["ad"], "lisans": m["lisans"], "durum": durum,
                      "boyut_mb": m["boyut_mb"], "yedek": m["yedek"],
                      "not": _basarisiz.get(k) or (("Eksik paket: " + ", ".join(eksik) + ". ") if eksik else "") + m["uyari"]})
    return sonuc


def yukle(k: str, is_=None):
    """Modeli (varsa) yükler. Başarısızsa None döner -> çağıran yedeği kullanır."""
    with _kilit:
        if k in _onbellek:
            return _onbellek[k]
        if k in _basarisiz or not _hazir_mi(k):
            return None
        if is_:
            is_.guncelle(0.1, f"Model hazırlanıyor ({KATALOG[k]['ad']}); ilk kullanımda indirme uzun sürebilir")
        try:
            m = _YUKLEYICI[k]()
            _onbellek[k] = m
            return m
        except Exception as e:
            _basarisiz[k] = f"Yüklenemedi, yedek kullanılıyor: {type(e).__name__}: {e}"[:300]
            return None


# ---------------- yükleyiciler ----------------
def _y_lama():
    from simple_lama_inpainting import SimpleLama  # type: ignore
    return SimpleLama()


_rembg_oturum: dict = {}


def _y_rembg():
    return True  # oturumlar kaliteye göre ayrıca açılır


def _rembg_oturumu(kalite: str):
    from rembg import new_session  # type: ignore
    ad = "birefnet-general-lite" if kalite == "yuksek" else ("u2netp" if cihaz()["cihaz"] == "cpu" else "isnet-general-use")
    if ad not in _rembg_oturum:
        _rembg_oturum[ad] = new_session(ad)
    return _rembg_oturum[ad], ad


def _y_sam():
    import torch
    from transformers import SamModel, SamProcessor  # type: ignore
    dev = cihaz()["cihaz"]
    repo = "facebook/sam-vit-base"
    return SamModel.from_pretrained(repo).to(dev).eval(), SamProcessor.from_pretrained(repo), dev


def _y_esrgan():
    import torch
    from basicsr.archs.rrdbnet_arch import RRDBNet  # type: ignore
    from realesrgan import RealESRGANer  # type: ignore
    net = RRDBNet(num_in_ch=3, num_out_ch=3, num_feat=64, num_block=23, num_grow_ch=32, scale=4)
    url = "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth"
    dev = cihaz()["cihaz"]
    return RealESRGANer(scale=4, model_path=url, model=net, tile=256 if dev == "cpu" else 0,
                        half=(dev == "cuda"), device=dev)


def _y_duzenle():
    import torch
    from diffusers import DiffusionPipeline  # type: ignore
    repo = _duzenle_repo()
    p = DiffusionPipeline.from_pretrained(repo, torch_dtype=torch.bfloat16)
    p.enable_model_cpu_offload()
    return p


_YUKLEYICI = {"lama": _y_lama, "arka-plan": _y_rembg, "sam": _y_sam, "esrgan": _y_esrgan, "duzenle": _y_duzenle}


# ---------------- görevler ----------------
def nesne_sil(im: Image.Image, maske: np.ndarray, is_) -> tuple[Image.Image, str, bool]:
    rgb = im.convert("RGB")
    m = yukle("lama", is_)
    if m is not None:
        try:
            is_.guncelle(0.4, "Nesne siliniyor (LaMa)")
            out = m(rgb, Image.fromarray((maske * 255).astype("uint8")))
            return out.convert("RGB").resize(rgb.size), "lama", False
        except Exception as e:
            _basarisiz["lama"] = f"Çalışma hatası, yedek: {type(e).__name__}: {e}"[:300]
            _onbellek.pop("lama", None)
    is_.guncelle(0.5, "Nesne siliniyor (hızlı yedek yöntem)")
    if cv2 is not None:
        out = cv2.inpaint(np.asarray(rgb)[:, :, ::-1].copy(), (maske * 255).astype("uint8"), 5, cv2.INPAINT_TELEA)
        return Image.fromarray(out[:, :, ::-1]), "opencv-telea", True
    # opencv de yoksa: bulanık ortalama ile doldur
    bulanik = rgb.filter(ImageFilter.GaussianBlur(12))
    return Image.composite(bulanik, rgb, Image.fromarray((maske * 255).astype("uint8"))), "bulanik-doldurma", True


def arka_plan_kaldir(im: Image.Image, kalite: str, is_) -> tuple[Image.Image, str, bool]:
    if yukle("arka-plan", is_) is not None:
        try:
            from rembg import remove  # type: ignore
            oturum, ad = _rembg_oturumu(kalite)
            is_.guncelle(0.4, f"Arka plan kaldırılıyor ({ad})")
            return remove(im.convert("RGB"), session=oturum).convert("RGBA"), ad, False
        except Exception as e:
            _basarisiz["arka-plan"] = f"Çalışma hatası, yedek: {type(e).__name__}: {e}"[:300]
    is_.guncelle(0.5, "Arka plan kaldırılıyor (hızlı yedek yöntem)")
    maske = _grabcut(im, None, None)
    rgba = im.convert("RGBA")
    rgba.putalpha(Image.fromarray((maske * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.2)))
    return rgba, "opencv-grabcut", True


def _grabcut(im: Image.Image, noktalar, kutu) -> np.ndarray:
    """Yedek segmentasyon. noktalar/kutu piksel koordinatlarında."""
    if cv2 is None:
        raise Hata(503, "MODEL_YOK", "Segmentasyon için ne model ne de OpenCV yedeği kurulu.",
                   "pip install opencv-python-headless")
    bgr = np.asarray(im.convert("RGB"))[:, :, ::-1].copy()
    h, w = bgr.shape[:2]
    maske = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    if kutu:
        x1, y1, x2, y2 = [int(v) for v in kutu]
    else:
        x1, y1, x2, y2 = int(w * .05), int(h * .05), int(w * .95), int(h * .95)
    maske[:] = cv2.GC_BGD
    maske[y1:y2, x1:x2] = cv2.GC_PR_FGD
    r = max(3, int(min(w, h) * 0.02))
    for (x, y, e) in noktalar or []:
        cv2.circle(maske, (int(x), int(y)), r, cv2.GC_FGD if e == 1 else cv2.GC_BGD, -1)
    bg, fg = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(bgr, maske, None, bg, fg, 4, cv2.GC_INIT_WITH_MASK)
    return (maske == cv2.GC_FGD) | (maske == cv2.GC_PR_FGD)


def segmentle(im: Image.Image, noktalar: list, kutu: Optional[list], is_) -> tuple[np.ndarray, str, bool]:
    """noktalar: [(x_px,y_px,etiket)], kutu: [x1,y1,x2,y2] piksel."""
    m = yukle("sam", is_)
    if m is not None:
        try:
            import torch
            model, islemci, dev = m
            is_.guncelle(0.4, "Seçim hesaplanıyor (SAM)")
            kw = {}
            if noktalar:
                kw["input_points"] = [[[[x, y] for x, y, _ in noktalar]]]
                kw["input_labels"] = [[[e for _, _, e in noktalar]]]
            if kutu:
                kw["input_boxes"] = [[list(kutu)]]
            girdi = islemci(im.convert("RGB"), return_tensors="pt", **kw).to(dev)
            with torch.no_grad():
                cikti = model(**girdi)
            maskeler = islemci.image_processor.post_process_masks(
                cikti.pred_masks.cpu(), girdi["original_sizes"].cpu(), girdi["reshaped_input_sizes"].cpu())[0]
            skor = cikti.iou_scores.cpu()[0, 0]
            en_iyi = int(skor.argmax())
            return maskeler[0, en_iyi].numpy().astype(bool), "sam-vit-base", False
        except Exception as e:
            _basarisiz["sam"] = f"Çalışma hatası, yedek: {type(e).__name__}: {e}"[:300]
    is_.guncelle(0.5, "Seçim hesaplanıyor (hızlı yedek yöntem)")
    return _grabcut(im, noktalar, kutu), "opencv-grabcut", True


def yukselt(im: Image.Image, olcek: int, is_) -> tuple[Image.Image, str, bool]:
    m = yukle("esrgan", is_)
    if m is not None:
        try:
            is_.guncelle(0.4, "Görsel yükseltiliyor (Real-ESRGAN)")
            out, _ = m.enhance(np.asarray(im.convert("RGB"))[:, :, ::-1], outscale=olcek)
            return Image.fromarray(out[:, :, ::-1]), "realesrgan-x4plus", False
        except Exception as e:
            _basarisiz["esrgan"] = f"Çalışma hatası, yedek: {type(e).__name__}: {e}"[:300]
    is_.guncelle(0.5, "Görsel yükseltiliyor (hızlı yedek yöntem)")
    big = im.convert("RGB").resize((im.width * olcek, im.height * olcek), Image.LANCZOS)
    return big.filter(ImageFilter.UnsharpMask(radius=1.5, percent=80, threshold=2)), "lanczos", True


_FILTRELER = [
    (("siyah beyaz", "siyah-beyaz", "gri", "black and white", "grayscale"), lambda i: ImageOps.grayscale(i).convert("RGB")),
    (("sepya", "sepia", "nostalji", "eski"), lambda i: _sepya(i)),
    (("parlak", "aydınlat", "brighter", "daha açık"), lambda i: ImageEnhance.Brightness(i).enhance(1.3)),
    (("koyu", "karart", "darker", "karanlık"), lambda i: ImageEnhance.Brightness(i).enhance(0.7)),
    (("kontrast", "contrast"), lambda i: ImageEnhance.Contrast(i).enhance(1.4)),
    (("canlı", "doygun", "vivid", "renkli"), lambda i: ImageEnhance.Color(i).enhance(1.5)),
    (("soluk", "doygunluğu azalt", "desaturate"), lambda i: ImageEnhance.Color(i).enhance(0.5)),
    (("sıcak", "warm", "gün batımı"), lambda i: _renk_kaydir(i, 1.12, 1.0, 0.88)),
    (("soğuk", "cool", "mavi ton"), lambda i: _renk_kaydir(i, 0.88, 1.0, 1.12)),
    (("bulanık", "blur", "flu"), lambda i: i.filter(ImageFilter.GaussianBlur(4))),
    (("keskin", "sharpen", "netleştir"), lambda i: i.filter(ImageFilter.UnsharpMask(2, 150, 3))),
    (("negatif", "ters çevir", "invert"), lambda i: ImageOps.invert(i)),
]


def _sepya(i):
    g = np.asarray(ImageOps.grayscale(i)).astype(np.float32) / 255
    return Image.fromarray((np.stack([g * 1.07, g * .74, g * .43], -1).clip(0, 1) * 255).astype("uint8"))


def _renk_kaydir(i, r, g, b):
    a = np.asarray(i).astype(np.float32) * np.array([r, g, b])
    return Image.fromarray(a.clip(0, 255).astype("uint8"))


def duzenle(im: Image.Image, komut: str, maske: Optional[np.ndarray], guc: float, tohum: Optional[int],
            is_) -> tuple[Image.Image, str, bool]:
    rgb = im.convert("RGB")
    p = yukle("duzenle", is_)
    if p is not None:
        try:
            import torch
            is_.guncelle(0.3, "Yapay zekâ düzenliyor (dakikalar sürebilir)")
            g = torch.Generator("cpu").manual_seed(tohum) if tohum is not None else None
            sonuc = p(image=rgb, prompt=komut, generator=g, num_inference_steps=20).images[0].convert("RGB")
            sonuc = sonuc.resize(rgb.size)
            if maske is not None:
                sonuc = Image.composite(sonuc, rgb, Image.fromarray((maske * 255).astype("uint8")))
            return sonuc, _duzenle_repo().split("/")[-1], False
        except Exception as e:
            _basarisiz["duzenle"] = f"Çalışma hatası, yedek: {type(e).__name__}: {e}"[:300]
    is_.guncelle(0.5, "Düzenleniyor (hızlı yerel mod)")
    k = komut.lower()
    for anahtarlar, fn in _FILTRELER:
        if any(a in k for a in anahtarlar):
            sonuc = fn(rgb)
            if guc < 1.0:
                sonuc = Image.blend(rgb, sonuc, max(0.2, guc))
            if maske is not None:
                sonuc = Image.composite(sonuc, rgb, Image.fromarray((maske * 255).astype("uint8")))
            return sonuc, "yerel-filtre", True
    raise Hata(422, "GECERSIZ_ISTEK",
               "Bu komut yerel hızlı modda desteklenmiyor. Metinle düzenleme için GPU'lu makinede "
               "Qwen-Image-Edit/FLUX.2 klein kurulmalı; şimdilik 'siyah beyaz', 'parlak', 'sıcak' gibi komutları deneyin.")
