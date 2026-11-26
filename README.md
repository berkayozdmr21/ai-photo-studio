# AI Photo Studio

A Photoshop-style photo editor for the web: edit by hand with brushes, layers, selections and filters — or **type what you want** ("remove the pole, make the sky warmer") and let a free, open-source AI model do it. Upload from a computer or a phone, preview the change with a before/after slider, and download the result.

Everything runs on **free, open-source models** — no paid API and no API key. The AI runs on your own machine through a small local server.

<p align="center">
  <img src="docs/01-welcome.png" alt="Welcome screen" width="96%">
</p>
<p align="center">
  <img src="docs/02-editor.png" alt="Editor with layers, tools and AI prompt box" width="48%">
  <img src="docs/03-ai-preview.png" alt="AI result preview with before/after slider" width="48%">
</p>

## Features

**Manual editing**
- Brush (size, hardness, colour, opacity), eraser, eyedropper, fill, selection (rectangle / free-form / move), crop, rotate and flip, text, shapes, clone, blur
- Adjustments (brightness, contrast, saturation, hue, sharpness) and filters
- Layers: add, delete, hide, reorder, opacity and blend mode
- Undo / redo history, zoom and pan, keyboard shortcuts
- Upload from file picker, drag and drop, or the camera/gallery on a phone; export as PNG, JPG or WebP with a quality setting

**AI editing**
- **Prompt box** with example commands; simple commands route to the right tool automatically
- **Object removal** — paint a mask with the brush, then remove it (LaMa)
- **Background removal** (rembg / isnet)
- **Tap-to-select** — click an object to get a mask (SAM)
- **2× upscaling** (Real-ESRGAN)
- Progress display, before/after preview, then apply as a **new layer** or discard
- If the AI server is offline, a clear message appears and the manual tools keep working

## Models

| Task | Model | Fallback when the model is missing |
|---|---|---|
| Object removal | LaMa (`big-lama`) | OpenCV inpainting |
| Background removal | rembg (isnet-general-use; BiRefNet-lite for high quality) | OpenCV GrabCut |
| Selection | SAM `vit-base` (transformers) | OpenCV GrabCut |
| Upscaling | Real-ESRGAN x4plus | Lanczos + sharpening |
| Free-text editing | Qwen-Image-Edit / FLUX.2 klein (GPU ≥ 8 GB) | Command-aware filters ("black and white", "warmer", "brighter" …) |

Model weights are downloaded on first use and cached locally. When a model is not available the server uses the fallback and marks the result as **fast mode**.

### Tested hardware and honest limits

Tested on an NVIDIA RTX 3050 Ti Laptop GPU (4 GB VRAM) with 16 GB RAM. On that machine, object removal, background removal, tap-to-select and upscaling ran with the real models. **Free-text editing with Qwen-Image-Edit or FLUX.2 was not run** because those models need at least 8 GB of VRAM; on a smaller GPU, free-text commands fall back to simple filters. A smaller model such as InstructPix2Pix could be added for 4 GB cards. The first request after start-up is slow while a model downloads and loads.

Check each model's licence before commercial use (see [`arastirma/teknik-rapor.md`](arastirma/teknik-rapor.md), written in Turkish, for the comparison).

## Getting started

Requirements: a current Node.js LTS (developed on Node 24) and Python 3.9+ (the AI server is optional).

**1. AI server** (port 8787)

```powershell
cd ai-sunucu
.\kur.ps1 -Ai        # core + real models (PyTorch, rembg, LaMa, SAM, Real-ESRGAN); use .\kur.ps1 for the light fallback-only setup
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8787
```

`kur.ps1 -Ai` downloads several GB of packages. The model weights themselves are fetched on first use.

**2. Web app** (port 5173)

```bash
cd web
npm install
npm run dev
```

Open <http://localhost:5173>. The app shows "Ready · CUDA" (or "CPU") when it can reach the AI server.

Other commands in `web/`: `npm test` (Vitest), `npm run build`.

## API

The editor talks to the local server through the contract in [`SOZLESME.md`](SOZLESME.md) (Turkish): `POST /api/ai/duzenle`, `nesne-sil`, `arka-plan-kaldir`, `segmentle`, `yukselt`, plus `GET /api/saglik`, `/api/ai/modeller` and job polling at `/api/is/{id}`. Interactive docs are served at `/docs` when the server is running.

## Design

The look — warm paper tones, ink-black borders, one vivid red-orange accent, and deliberately **not** the usual purple/blue gradient and neon of AI sites — is described in [`TASARIM.md`](TASARIM.md) (Turkish). The static HTML/CSS prototype is in [`tasarim/`](tasarim/).

## Project structure

```
web/          React + TypeScript + Vite editor (components, state, pixel and AI libraries, tests)
ai-sunucu/    FastAPI AI server (app/, tests/, kur.ps1, requirements)
tasarim/      Static design prototype
arastirma/    Model research report (Turkish)
docs/         README screenshots
SOZLESME.md   AI API contract
TASARIM.md    Design decisions and tokens
```

## Known limitations

- On narrow phone screens the top bar scrolls horizontally, so the **Download** button can be off-screen until you swipe it into view.
- Text, shapes and brush strokes are rasterised into the layer and cannot be edited afterwards.
- Upscaling works on images whose longer side is at most 1024 px.
- The real-model path was not tested on a CPU-only machine.

## Author

Berkay Özdemir — [GitHub](https://github.com/berkayozdmr21)
