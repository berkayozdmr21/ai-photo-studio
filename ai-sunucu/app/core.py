"""Ortak: ayarlar, hata, cihaz tespiti, görsel yardımcıları, iş kuyruğu."""
from __future__ import annotations

import io
import os
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Callable, Optional

import numpy as np
from PIL import Image, ImageOps

SURUM = "1.0.0"
MAX_DOSYA_BAYT = int(os.getenv("FOTO_MAX_MB", "15")) * 1024 * 1024
MAX_GIRDI_PX = 4096
SONUC_TTL_SN = int(os.getenv("FOTO_TTL_DK", "30")) * 60
IZINLI_TURLER = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}
VERI_DIZINI = Path(os.getenv("FOTO_VERI", str(Path(__file__).resolve().parent.parent / "veri")))
GECICI = VERI_DIZINI / "gecici"
MODEL_DIZINI = VERI_DIZINI / "modeller"
for _d in (GECICI, MODEL_DIZINI):
    _d.mkdir(parents=True, exist_ok=True)
# Hugging Face / torch önbelleğini proje içine al (önbellekli, taşınabilir)
os.environ.setdefault("HF_HOME", str(MODEL_DIZINI / "hf"))
os.environ.setdefault("U2NET_HOME", str(MODEL_DIZINI / "rembg"))
os.environ.setdefault("TORCH_HOME", str(MODEL_DIZINI / "torch"))


class Hata(Exception):
    def __init__(self, durum: int, kod: str, mesaj: str, ayrinti=None, basliklar=None):
        self.durum, self.kod, self.mesaj, self.ayrinti = durum, kod, mesaj, ayrinti
        self.basliklar = basliklar or {}


# ---------------- cihaz ----------------
_cihaz_bilgi: Optional[dict] = None


def cihaz() -> dict:
    global _cihaz_bilgi
    if _cihaz_bilgi:
        return _cihaz_bilgi
    bilgi = {"cihaz": "cpu", "gpu": None, "vram_gb": None, "cpu_cekirdek": os.cpu_count() or 1}
    if os.getenv("FOTO_CIHAZ", "").lower() != "cpu":
        try:
            import torch  # type: ignore

            if torch.cuda.is_available():
                p = torch.cuda.get_device_properties(0)
                bilgi.update(cihaz="cuda", gpu=p.name, vram_gb=round(p.total_memory / 2**30, 1))
        except Exception:
            pass
    _cihaz_bilgi = bilgi
    return bilgi


def isleme_px() -> int:
    return 1536 if cihaz()["cihaz"] == "cuda" else 1024


# ---------------- görsel ----------------
def gorsel_oku(veri: bytes, ad: str = "gorsel") -> Image.Image:
    try:
        im = Image.open(io.BytesIO(veri))
        fmt = (im.format or "").upper()
        if fmt not in IZINLI_TURLER.values():
            raise Hata(415, "DESTEKLENMEYEN_BICIM", "Yalnızca PNG, JPEG ve WebP desteklenir.")
        im = ImageOps.exif_transpose(im)
        im.load()
    except Hata:
        raise
    except Exception:
        raise Hata(415, "DESTEKLENMEYEN_BICIM", f"'{ad}' geçerli bir görsel değil.")
    if max(im.size) > MAX_GIRDI_PX:
        raise Hata(413, "GORSEL_COK_BUYUK", f"Görselin uzun kenarı en çok {MAX_GIRDI_PX} piksel olabilir.")
    return im


def kucult(im: Image.Image, limit: int) -> tuple[Image.Image, bool]:
    if max(im.size) <= limit:
        return im, False
    oran = limit / max(im.size)
    return im.resize((max(1, round(im.width * oran)), max(1, round(im.height * oran))), Image.LANCZOS), True


def maske_hazirla(im: Image.Image, boyut: tuple[int, int]) -> np.ndarray:
    """Beyaz>127 = işlenecek. Bool dizisi (y, x)."""
    m = im.convert("L").resize(boyut, Image.NEAREST)
    return np.asarray(m) > 127


# ---------------- iş kuyruğu ----------------
class Is:
    def __init__(self, tur: str):
        self.id = uuid.uuid4().hex[:12]
        self.tur = tur
        self.durum = "bekliyor"
        self.ilerleme = 0.0
        self.asama = "Sırada bekliyor"
        self.sonuc: Optional[dict] = None
        self.hata: Optional[dict] = None
        self.olusma = time.time()
        self.dizin = GECICI / self.id
        self.dizin.mkdir(parents=True, exist_ok=True)

    def guncelle(self, ilerleme: float, asama: str):
        self.ilerleme = max(0.0, min(1.0, ilerleme))
        self.asama = asama

    def json(self) -> dict:
        return {"is_id": self.id, "tur": self.tur, "durum": self.durum,
                "ilerleme": round(self.ilerleme, 3), "asama": self.asama,
                "sonuc": self.sonuc, "hata": self.hata}


class Kuyruk:
    def __init__(self):
        self.isler: dict[str, Is] = {}
        self.kilit = threading.Lock()
        # Tek işçi: GPU/RAM'i aynı anda tek ağır iş kullansın
        self.havuz = ThreadPoolExecutor(max_workers=1, thread_name_prefix="is")
        threading.Thread(target=self._temizle, daemon=True).start()

    def gonder(self, tur: str, fonksiyon: Callable[[Is], dict]) -> Is:
        is_ = Is(tur)
        with self.kilit:
            self.isler[is_.id] = is_
        self.havuz.submit(self._calistir, is_, fonksiyon)
        return is_

    def _calistir(self, is_: Is, fn):
        is_.durum, is_.asama = "calisiyor", "Başlıyor"
        t0 = time.time()
        try:
            sonuc = fn(is_)
            sonuc["sure_ms"] = int((time.time() - t0) * 1000)
            is_.sonuc, is_.ilerleme, is_.asama, is_.durum = sonuc, 1.0, "Bitti", "bitti"
        except Hata as e:
            is_.hata = {"kod": e.kod, "mesaj": e.mesaj, "ayrinti": e.ayrinti}
            is_.durum, is_.asama = "hata", "Hata"
        except Exception as e:  # beklenmeyen
            is_.hata = {"kod": "ISLEM_HATASI", "mesaj": "İşlem sırasında beklenmeyen bir hata oluştu.",
                        "ayrinti": f"{type(e).__name__}: {e}"[:300]}
            is_.durum, is_.asama = "hata", "Hata"

    def al(self, id_: str) -> Is:
        is_ = self.isler.get(id_)
        if not is_:
            raise Hata(404, "IS_BULUNAMADI", "Böyle bir iş yok.")
        if time.time() - is_.olusma > SONUC_TTL_SN and is_.durum in ("bitti", "hata"):
            raise Hata(410, "SONUC_SURESI_DOLDU", "Sonucun saklama süresi doldu, işlemi yeniden yapın.")
        return is_

    def sayilar(self) -> tuple[int, int]:
        with self.kilit:
            b = sum(1 for i in self.isler.values() if i.durum == "bekliyor")
            c = sum(1 for i in self.isler.values() if i.durum == "calisiyor")
        return b, c

    def temizle_simdi(self):
        simdi = time.time()
        with self.kilit:
            eski = [k for k, i in self.isler.items()
                    if i.durum in ("bitti", "hata") and simdi - i.olusma > SONUC_TTL_SN]
            for k in eski:
                shutil.rmtree(self.isler.pop(k).dizin, ignore_errors=True)
        # Süreç yeniden başlamışsa kalan yetim klasörler
        for d in GECICI.iterdir():
            if d.is_dir() and d.name not in self.isler and simdi - d.stat().st_mtime > SONUC_TTL_SN:
                shutil.rmtree(d, ignore_errors=True)

    def _temizle(self):
        while True:
            time.sleep(60)
            try:
                self.temizle_simdi()
            except Exception:
                pass


kuyruk = Kuyruk()


def png_kaydet(is_: Is, im: Image.Image, ad: str = "sonuc.png") -> str:
    im.save(is_.dizin / ad, "PNG")
    return f"/api/is/{is_.id}/{ad}"
