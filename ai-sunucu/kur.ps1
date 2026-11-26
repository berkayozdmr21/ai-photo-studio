# foto-studyo AI sunucusu kurulumu.
#   .\kur.ps1          -> çekirdek (hafif, yedek yöntemlerle çalışır)
#   .\kur.ps1 -Ai      -> + ağır modeller için paketler (LaMa, rembg, SAM, ESRGAN, diffusers)
#   .\kur.ps1 -Ai -Calistir -> kurduktan sonra sunucuyu başlat
param([switch]$Ai, [switch]$Calistir)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Test-Path .venv)) { python -m venv .venv }
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install --upgrade pip
& $py -m pip install -r requirements.txt

if ($Ai) {
    $gpu = $false
    try { nvidia-smi -L | Out-Null; $gpu = ($LASTEXITCODE -eq 0) } catch {}
    if ($gpu) { Write-Host "NVIDIA GPU bulundu: CUDA torch kuruluyor"; & $py -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu124 }
    else      { Write-Host "GPU yok: CPU torch kuruluyor";            & $py -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu }
    # Paketleri tek tek kur: biri kurulamazsa diğerleri etkilenmesin (yedek yöntem devreye girer)
    foreach ($p in "onnxruntime","rembg","simple-lama-inpainting","transformers","basicsr","realesrgan","diffusers","accelerate") {
        try { & $py -m pip install $p } catch { Write-Warning "$p kurulamadı -> ilgili görev yedek yöntemle çalışacak" }
        if ($LASTEXITCODE -ne 0) { Write-Warning "$p kurulamadı -> ilgili görev yedek yöntemle çalışacak"; $global:LASTEXITCODE = 0 }
    }
    # basicsr 1.4.2 yeni torchvision'da kırılır (functional_tensor kaldırıldı): içe aktarmayı düzelt
    $deg = ".\.venv\Lib\site-packages\basicsr\data\degradations.py"
    if (Test-Path $deg) { (Get-Content $deg -Raw) -replace 'torchvision\.transforms\.functional_tensor', 'torchvision.transforms.functional' | Set-Content $deg -NoNewline }
    Write-Host "Model AĞIRLIKLARI kurulumda değil, ilk kullanımda indirilir ve veri\modeller altında önbelleğe alınır."
}
Write-Host "Kurulum bitti. Başlat: .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8787"
if ($Calistir) { & $py -m uvicorn app.main:app --host 127.0.0.1 --port 8787 }
