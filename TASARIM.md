# Atölye — Tasarım Kararları (foto-studyo)

Photoshop benzeri çevrim içi foto editörü: elle araçlar + "yaz, o yapsın" yapay zekâ komut kutusu.
Prototip: `tasarim/index.html` (karşılama/yükleme) → `tasarim/editor.html` (editör). Çift tıkla açılır, sunucu gerekmez.

## 1. Tasarım fikri
**"Kâğıt ve mürekkep atölyesi."** YZ sitelerinin mor/mavi gradyan, neon, cam efekti diline karşı: düz sıcak kâğıt yüzeyler, mürekkep siyahı kenarlıklar, sert (bulanıksız) gölge ve **tek** canlı vurgu: *kızıl (vermilyon)*. Yapay zekâ özel bir "büyülü" renge boyanmaz; aynı vurguyu paylaşır. Böylece YZ, aracın başka bir parçası olarak görünür, gösteri olarak değil.
İlkeler: (1) Net: her şeyin adı yazılı, ikonlar tek başına bırakılmaz (ipucu + aria-label). (2) Güvenli: her YZ sonucu önce/sonra ile önizlenir, tek tıkla geri alınır. (3) Tek vurgu: kızıl yalnızca birincil eylem, seçili durum ve ilerleme için.

## 2. Kullanıcı akışı
Karşılama (yükle / sürükle / örnek) → Editör → **A) Elle**: araç seç → seçenek çubuğu → tuvale uygula; **B) Yazarak**: komut kutusu veya örnek çip → ilerleme (Anlama › Maske › Düzenleme › Bitiş, iptal edilebilir) → önce/sonra sürgüsü → *Beğendim* / *Geri al* → Geri/İleri her an → **İndir** (PNG/JPG/WebP + kalite, tahmini boyut).
Durumlar: boş/yükleme (sürükle-bırak, `over` hali), ilerleme (yüzde çubuğu + aşama listesi + tarama animasyonu), hata (kızıl çerçeveli banner: ne oldu + "fotoğrafın değişmedi" + Tekrar dene), başarı (yeşil çerçeveli sonuç satırı).

## 3. Ekran düzeni
Masaüstü: üst çubuk (logo, dosya, geri/ileri, karşılaştır, tema, **İndir**) · sol 56px araç çubuğu (Seç V, Fırça B, Silgi E, Kırp C, Metin T, Şekil U, Damlalık I, Klonlama S, Bulanıklık R, Kaydır H) · orta: araç seçenek çubuğu, tuval, **YZ komut kutusu (altta, hep görünür)**, durum çubuğu (yakınlaştırma, geçmiş) · sağ 320px panel: Katmanlar / Ayarlar / Filtreler sekmeleri.
Mobil (≤860px): üstte kısa çubuk, ortada tuval + komut kutusu, altta yatay kaydırmalı 44px araç şeridi; sağ panel **alt çekmece** ("Panel" düğmesi, yüksekliği ≤%60) olur. Tüm hedefler ≥44px.

## 4. Token'lar (kaynak: `tasarim/tokens.css`)
| Rol | Açık | Koyu |
|---|---|---|
| Sayfa `--bg` | #F4EFE6 | #1A1815 |
| Yüzey `--surface` | #FBF8F2 | #232019 |
| Tuval zemini `--canvas` | #E4DCCB | #12100E |
| Mürekkep (metin) `--ink` | #1B1A17 (~15:1) | #EDE6D9 |
| İkincil / üçüncül | #4A463E (~8:1) / #6B655A (~4.9:1) | #C4BCAC / #A39B8A |
| **Vurgu** `--accent` | #D2401C (beyaz metin 4.7:1) | #FF6A3D (koyu metin 6:1) |
| Seçili zemin | #F6DDD3 | #4A2A1E |
| Durum ok / uyarı / hata | #2F6B3F / #8A5A00 / #A3261A | #7FC48F / #E0B04A / #FF8A7A |

Tipografi: Başlık **Fraunces** (serif, karakterli) · arayüz **Instrument Sans** · sayısal/kısayol **JetBrains Mono**; yedek: Iowan/Palatino/Georgia, Segoe UI/system-ui, Consolas. Ölçek 12/13/15/18/24/36/clamp(40–76). Gövde satır yüksekliği 1.5, başlık 1.1. (Web fontu yüklenmezse yedekler kullanılır; uygulamada yerel barındırın.)
Boşluk 4px tabanı: 4·8·12·16·24·32·48·72. Köşe 3/6/10px, kenarlık 1.5px mürekkep, gölge `3px 3px 0` mürekkep (bulanık gölge yok; yalnızca açılır katmanlarda yumuşak gölge).
Odak: 2px zemin + 2px mürekkep halka (her zaman görünür). Koyu tema: `data-theme` veya `prefers-color-scheme`.

## 5. Bileşenler
Düğme (birincil kızıl + sert gölge, ikincil kenarlıklı, hayalet), ikon düğmesi, araç düğmesi (seçiliyken mürekkep dolgu), çip (örnek komutlar), segment (biçim seçimi), kaydırıcı (kızıl tutamaç, mürekkep ray, sağda mono değer), katman satırı, filtre kartı, diyalog (indirme), toast, banner (hata), sonuç satırı, önce/sonra sürgüsü.
**İkonlar** (`tasarim/assets/icons.svg`, 33 sembol): 24px ızgara, 1.75px çizgi, kare uç, keskin köşe; `currentColor`. `icons.js` aynı sprite'ı sayfaya gömer (file:// uyumu).

## 6. Mikro animasyonlar
Düğme basılınca 2px kayma + gölge söner (120ms) · sürükle-bırakta kutu hafif eğilir (220ms) · ilerleme çubuğu yumuşak dolar (420ms) · YZ işlerken tuval üstünde tarama çizgisi · toast aşağıdan kayar · çekmece 220ms. `prefers-reduced-motion` altında hepsi 0ms.

## 7. Erişilebilirlik
Metin kontrastı ≥4.5:1 (büyük/yardımcı metinde ≥3:1), klavye kısayolları (harfler, Ctrl+Z / Ctrl+Shift+Z), `aria-label`/`aria-pressed`/`aria-live`/`role=alert`/`role=status`, diyalog `<dialog>` ile odak tuzağı, renk tek başına anlam taşımaz (hata ikonu + metin).

## 8. Varsayımlar ve açık kalanlar
- Marka adı "Atölye" geçici; logo basit damla işaretidir.
- Prototipte işleme **taklit**dir (CSS filtreleri, sahte ilerleme); fırça/kırpma tuval çizimi yoktur — frontend çalışanı uygular.
- Web fontları dahil edilmedi (lisans/çevrimdışı); yerel barındırma önerilir.
- Tarayıcıda gerçek açılıp ekran görüntüsüyle denenmedi; JS sözdizimi `node --check` ile doğrulandı. Görsel kontrol önerilir.
- YZ mimarisi (SlimSAM/LaMa/Qwen-Image-Edit) için `arastirma/teknik-rapor.md`; arayüz "Maske/Düzenleme" aşamalarını bu hatta eşler.
