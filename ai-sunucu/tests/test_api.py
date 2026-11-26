"""Çalıştır: python -m pytest tests -q   (ağır model gerekmez; yedek yöntemler test edilir)"""
import io
import json
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from app.main import app

c = TestClient(app)


def png(im: Image.Image, fmt="PNG") -> bytes:
    b = io.BytesIO()
    im.save(b, fmt)
    return b.getvalue()


def sahne(w=320, h=240):
    im = Image.new("RGB", (w, h), (200, 220, 240))
    d = ImageDraw.Draw(im)
    d.ellipse((100, 70, 220, 190), fill=(220, 40, 30))
    return im


def maske(w=320, h=240):
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).ellipse((95, 65, 225, 195), fill=255)
    return m


def bekle(r, sn=60):
    assert r.status_code == 202, r.text
    url = r.json()["durum_url"]
    for _ in range(sn * 5):
        j = c.get(url).json()
        if j["durum"] in ("bitti", "hata"):
            return j
        time.sleep(0.2)
    pytest.fail("zaman aşımı")


def test_saglik_ve_modeller():
    assert c.get("/api/saglik").json()["durum"] == "ok"
    m = c.get("/api/ai/modeller").json()
    assert {x["kimlik"] for x in m["modeller"]} == {"duzenle", "lama", "arka-plan", "sam", "esrgan"}


def test_cors():
    r = c.get("/api/saglik", headers={"Origin": "http://localhost:5173"})
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
    r = c.get("/api/saglik", headers={"Origin": "https://kotu.example"})
    assert "access-control-allow-origin" not in r.headers


def test_nesne_sil_uctan_uca():
    r = c.post("/api/ai/nesne-sil", files={"gorsel": ("a.png", png(sahne()), "image/png"),
                                           "maske": ("m.png", png(maske()), "image/png")})
    j = bekle(r)
    assert j["durum"] == "bitti", j
    assert j["sonuc"]["genislik"] == 320
    out = Image.open(io.BytesIO(c.get(j["sonuc"]["gorsel_url"]).content)).convert("RGB")
    merkez = np.asarray(out)[130, 160]
    assert merkez[2] > 100, "kırmızı nesne (b≈30) silinmeliydi"


def test_arka_plan_rgba():
    j = bekle(c.post("/api/ai/arka-plan-kaldir", files={"gorsel": ("a.jpg", png(sahne(), "JPEG"), "image/jpeg")}))
    assert j["durum"] == "bitti", j
    assert Image.open(io.BytesIO(c.get(j["sonuc"]["gorsel_url"]).content)).mode == "RGBA"


def test_segmentle_nokta_ve_kutu():
    f = {"gorsel": ("a.png", png(sahne()), "image/png")}
    j = bekle(c.post("/api/ai/segmentle", files=f, data={"noktalar": json.dumps([{"x": 0.5, "y": 0.55, "etiket": 1}]),
                                                         "kutu": json.dumps([0.25, 0.2, 0.75, 0.85])}))
    assert j["durum"] == "bitti", j
    m = np.asarray(Image.open(io.BytesIO(c.get(j["sonuc"]["maske_url"]).content)).convert("L"))
    assert m[130, 160] > 200 and m[5, 5] < 50


def test_duzenle_yedek_filtre_ve_desteklenmeyen():
    f = {"gorsel": ("a.png", png(sahne()), "image/png")}
    j = bekle(c.post("/api/ai/duzenle", files=f, data={"komut": "bunu siyah beyaz yap", "guc": "1.0"}))
    assert j["durum"] == "bitti" and j["sonuc"]["yedek"] is True
    j = bekle(c.post("/api/ai/duzenle", files=f, data={"komut": "gökyüzüne ejderha ekle"}))
    if j["durum"] == "hata":  # yedek modda tanınmayan komut
        assert j["hata"]["kod"] == "GECERSIZ_ISTEK"


def test_yukselt():
    j = bekle(c.post("/api/ai/yukselt", files={"gorsel": ("a.png", png(sahne(160, 120)), "image/png")}, data={"olcek": "2"}))
    assert j["durum"] == "bitti" and j["sonuc"]["genislik"] == 320


def test_hata_bicimi():
    r = c.post("/api/ai/nesne-sil", files={"gorsel": ("a.png", png(sahne()), "image/png")})  # maske yok
    assert r.status_code == 422 and r.json()["hata"]["kod"] == "GECERSIZ_ISTEK"
    r = c.post("/api/ai/arka-plan-kaldir", files={"gorsel": ("a.txt", b"merhaba", "text/plain")})
    assert r.status_code == 415 and r.json()["hata"]["kod"] == "DESTEKLENMEYEN_BICIM"
    r = c.post("/api/ai/yukselt", files={"gorsel": ("a.png", png(sahne(1500, 100)), "image/png")})
    assert r.status_code == 413 and r.json()["hata"]["kod"] == "GORSEL_COK_BUYUK"
    r = c.get("/api/is/yok")
    assert r.status_code == 404 and r.json()["hata"]["kod"] == "IS_BULUNAMADI"
    r = c.post("/api/ai/segmentle", files={"gorsel": ("a.png", png(sahne()), "image/png")})
    assert r.status_code == 422


def test_dosya_boyut_siniri(monkeypatch):
    import app.main as mm
    monkeypatch.setattr(mm, "MAX_DOSYA_BAYT", 1000)
    r = c.post("/api/ai/arka-plan-kaldir", files={"gorsel": ("a.png", png(sahne()), "image/png")})
    assert r.status_code == 413 and r.json()["hata"]["kod"] == "DOSYA_COK_BUYUK"
