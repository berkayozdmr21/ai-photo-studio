"""foto-studyo yapay zekâ servisi (FastAPI). Sözleşme: ../../SOZLESME.md"""
from __future__ import annotations

import json
import os
from typing import Optional

import numpy as np
from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from PIL import Image, ImageFilter
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import models
from .core import (MAX_DOSYA_BAYT, SURUM, Hata, Is, cihaz, gorsel_oku, isleme_px, kucult, kuyruk,
                   maske_hazirla, png_kaydet)

app = FastAPI(title="foto-studyo AI", version=SURUM)
_cors = os.getenv("FOTO_CORS", "")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^(https?://(localhost|127\.0\.0\.1)(:\d+)?|null)$",
    allow_origins=[o for o in _cors.split(",") if o],
    allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["*"],
)


def _hata_json(durum, kod, mesaj, ayrinti=None, basliklar=None):
    return JSONResponse({"hata": {"kod": kod, "mesaj": mesaj, "ayrinti": ayrinti}}, status_code=durum, headers=basliklar)


@app.exception_handler(Hata)
async def _h(_: Request, e: Hata):
    return _hata_json(e.durum, e.kod, e.mesaj, e.ayrinti, e.basliklar)


@app.exception_handler(RequestValidationError)
async def _v(_: Request, e: RequestValidationError):
    alanlar = [".".join(str(x) for x in er["loc"][1:]) for er in e.errors()]
    return _hata_json(422, "GECERSIZ_ISTEK", "Eksik veya geçersiz alan: " + ", ".join(alanlar), alanlar)


@app.exception_handler(StarletteHTTPException)
async def _s(_: Request, e: StarletteHTTPException):
    kod = "IS_BULUNAMADI" if e.status_code == 404 else "GECERSIZ_ISTEK"
    return _hata_json(e.status_code, kod, str(e.detail))


async def _oku(f: Optional[UploadFile], ad: str):
    if f is None:
        raise Hata(422, "GECERSIZ_ISTEK", f"'{ad}' alanı zorunlu.")
    veri = await f.read(MAX_DOSYA_BAYT + 1)
    if len(veri) > MAX_DOSYA_BAYT:
        raise Hata(413, "DOSYA_COK_BUYUK", f"Dosya en çok {MAX_DOSYA_BAYT // 2**20} MB olabilir.")
    return gorsel_oku(veri, ad)


def _kabul(is_: Is):
    return JSONResponse({"is_id": is_.id, "durum": "bekliyor", "durum_url": f"/api/is/{is_.id}"}, status_code=202)


def _sonuc(is_: Is, im: Image.Image, model: str, yedek: bool, kucultuldu: bool, **ek) -> dict:
    url = png_kaydet(is_, im)
    return {"gorsel_url": url, "genislik": im.width, "yukseklik": im.height, "kucultuldu": kucultuldu,
            "model": model, "yedek": yedek, "maske_url": None, **ek}


# ---------------- bilgi uçları ----------------
@app.get("/api/saglik")
def saglik():
    b, c = kuyruk.sayilar()
    return {"durum": "ok", "surum": SURUM, **cihaz(), "kuyruk": b, "calisan_is": c}


@app.get("/api/ai/modeller")
def modeller():
    return {"cihaz": cihaz()["cihaz"], "modeller": models.liste()}


@app.get("/api/is/{is_id}")
def is_durum(is_id: str):
    return kuyruk.al(is_id).json()


@app.get("/api/is/{is_id}/{dosya}")
def is_dosya(is_id: str, dosya: str):
    if dosya not in ("sonuc.png", "maske.png"):
        raise Hata(404, "IS_BULUNAMADI", "Dosya bulunamadı.")
    is_ = kuyruk.al(is_id)
    yol = is_.dizin / dosya
    if not yol.exists():
        raise Hata(404, "IS_BULUNAMADI", "Sonuç henüz hazır değil.")
    return FileResponse(yol, media_type="image/png", headers={"Cache-Control": "no-store"})


# ---------------- işleme uçları ----------------
@app.post("/api/ai/nesne-sil", status_code=202)
async def nesne_sil(gorsel: UploadFile = File(None), maske: UploadFile = File(None), genislet: int = Form(8)):
    im, mk = await _oku(gorsel, "gorsel"), await _oku(maske, "maske")
    if not 0 <= genislet <= 50:
        raise Hata(422, "GECERSIZ_ISTEK", "genislet 0–50 arasında olmalı.")

    def is_(j: Is):
        kc, kuc = kucult(im, isleme_px())
        m = maske_hazirla(mk, kc.size)
        if not m.any():
            raise Hata(422, "GECERSIZ_ISTEK", "Maske boş: silinecek bölgeyi beyaz boyayın.")
        if genislet:
            k = genislet * 2 + 1
            m = np.asarray(Image.fromarray((m * 255).astype("uint8")).filter(ImageFilter.MaxFilter(min(k, 51)))) > 127
        out, model, yedek = models.nesne_sil(kc, m, j)
        return _sonuc(j, out, model, yedek, kuc)

    return _kabul(kuyruk.gonder("nesne-sil", is_))


@app.post("/api/ai/duzenle", status_code=202)
async def duzenle(gorsel: UploadFile = File(None), komut: str = Form(...), maske: UploadFile = File(None),
                  guc: float = Form(0.8), tohum: Optional[int] = Form(None)):
    im = await _oku(gorsel, "gorsel")
    mk = await _oku(maske, "maske") if maske is not None and maske.filename else None
    komut = komut.strip()
    if not 3 <= len(komut) <= 500:
        raise Hata(422, "GECERSIZ_ISTEK", "Komut 3–500 karakter olmalı.")
    if not 0.1 <= guc <= 1.0:
        raise Hata(422, "GECERSIZ_ISTEK", "guc 0.1–1.0 arasında olmalı.")

    def is_(j: Is):
        kc, kuc = kucult(im, isleme_px())
        m = maske_hazirla(mk, kc.size) if mk is not None else None
        out, model, yedek = models.duzenle(kc, komut, m, guc, tohum, j)
        return _sonuc(j, out, model, yedek, kuc)

    return _kabul(kuyruk.gonder("duzenle", is_))


@app.post("/api/ai/arka-plan-kaldir", status_code=202)
async def arka_plan(gorsel: UploadFile = File(None), kalite: str = Form("hizli")):
    im = await _oku(gorsel, "gorsel")
    if kalite not in ("hizli", "yuksek"):
        raise Hata(422, "GECERSIZ_ISTEK", "kalite 'hizli' veya 'yuksek' olmalı.")

    def is_(j: Is):
        kc, kuc = kucult(im, isleme_px())
        out, model, yedek = models.arka_plan_kaldir(kc, kalite, j)
        return _sonuc(j, out, model, yedek, kuc)

    return _kabul(kuyruk.gonder("arka-plan-kaldir", is_))


def _json_form(metin: Optional[str], ad: str):
    if not metin:
        return None
    try:
        return json.loads(metin)
    except Exception:
        raise Hata(422, "GECERSIZ_ISTEK", f"'{ad}' geçerli JSON olmalı.")


@app.post("/api/ai/segmentle", status_code=202)
async def segmentle(gorsel: UploadFile = File(None), noktalar: Optional[str] = Form(None),
                    kutu: Optional[str] = Form(None)):
    im = await _oku(gorsel, "gorsel")
    nk, kt = _json_form(noktalar, "noktalar"), _json_form(kutu, "kutu")
    try:
        nk = [(float(p["x"]), float(p["y"]), int(p.get("etiket", 1))) for p in (nk or [])]
        if kt is not None:
            kt = [float(v) for v in kt]
            assert len(kt) == 4
        assert all(0 <= x <= 1 and 0 <= y <= 1 for x, y, _ in nk) and (kt is None or all(0 <= v <= 1 for v in kt))
    except Exception:
        raise Hata(422, "GECERSIZ_ISTEK", "noktalar [{x,y,etiket}] ve kutu [x1,y1,x2,y2] 0–1 aralığında olmalı.")
    if not nk and kt is None:
        raise Hata(422, "GECERSIZ_ISTEK", "En az bir nokta veya kutu verin.")

    def is_(j: Is):
        kc, kuc = kucult(im, isleme_px())
        w, h = kc.size
        px = [(x * w, y * h, e) for x, y, e in nk]
        kp = [kt[0] * w, kt[1] * h, kt[2] * w, kt[3] * h] if kt else None
        m, model, yedek = models.segmentle(kc, px, kp, j)
        mim = Image.fromarray((m * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.8))
        url = png_kaydet(j, mim, "maske.png")
        return {"gorsel_url": url, "maske_url": url, "genislik": w, "yukseklik": h, "kucultuldu": kuc,
                "model": model, "yedek": yedek}

    return _kabul(kuyruk.gonder("segmentle", is_))


@app.post("/api/ai/yukselt", status_code=202)
async def yukselt(gorsel: UploadFile = File(None), olcek: int = Form(2)):
    im = await _oku(gorsel, "gorsel")
    if olcek not in (2, 4):
        raise Hata(422, "GECERSIZ_ISTEK", "olcek 2 veya 4 olmalı.")
    if max(im.size) > 1024:
        raise Hata(413, "GORSEL_COK_BUYUK", "Yükseltme için görselin uzun kenarı en çok 1024 px olmalı.")

    def is_(j: Is):
        out, model, yedek = models.yukselt(im, olcek, j)
        out, _ = kucult(out, 4096)
        return _sonuc(j, out, model, yedek, False)

    return _kabul(kuyruk.gonder("yukselt", is_))
