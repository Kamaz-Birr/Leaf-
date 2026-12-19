# Installs prebuilt llama.cpp (CUDA) and Orpheus 3B Q8_0 GGUF onto your F: drive.
# Usage (from PowerShell in the Leaf folder):
#   powershell -ExecutionPolicy Bypass -File desktop\setup_llamacpp.ps1
# Optional custom folder:
#   powershell -ExecutionPolicy Bypass -File desktop\setup_llamacpp.ps1 -BaseDir "F:\Leaf"

param(
    [string]$BaseDir = "F:\Leaf"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$LlamaDir = Join-Path $BaseDir "llama_cpp"
$ModelsDir = Join-Path $BaseDir "models"
$HfCacheDir = Join-Path $BaseDir "hf_cache"
$ModelFile = Join-Path $ModelsDir "Orpheus-3b-FT-Q8_0.gguf"
$ModelUrl = "https://huggingface.co/lex-au/Orpheus-3b-FT-Q8_0.gguf/resolve/main/Orpheus-3b-FT-Q8_0.gguf"

New-Item -ItemType Directory -Force -Path $LlamaDir, $ModelsDir, $HfCacheDir | Out-Null

Write-Host "Target folder: $BaseDir" -ForegroundColor Cyan

# 1. Download prebuilt llama.cpp Windows CUDA binary + CUDA runtime DLLs
$LlamaExe = Join-Path $LlamaDir "llama-server.exe"
if (Test-Path $LlamaExe) {
    Write-Host "[1/2] llama-server.exe already installed at $LlamaExe" -ForegroundColor Green
} else {
    Write-Host "[1/2] Fetching latest llama.cpp Windows CUDA release..." -ForegroundColor Yellow
    $Headers = @{ "User-Agent" = "Leaf-Desktop-Installer" }
    $Releases = Invoke-RestMethod -Uri "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=30" -Headers $Headers

    $Release = $null
    $BinAsset = $null
    $CudaVersion = "12.4"

    foreach ($Rel in $Releases) {
        if (-not $Rel.assets) { continue }
        # Prefer CUDA 12.4 for broad compatibility with Turing (TITAN RTX), else any CUDA 12 x64 build, else any CUDA x64 build
        $Candidate = $Rel.assets | Where-Object { $_.name -match "^llama-.*-bin-win-cuda-12\.4-x64\.zip$" } | Select-Object -First 1
        if (-not $Candidate) {
            $Candidate = $Rel.assets | Where-Object { $_.name -match "^llama-.*-bin-win-cuda-(12\.\d+)-x64\.zip$" } | Select-Object -First 1
        }
        if (-not $Candidate) {
            $Candidate = $Rel.assets | Where-Object { $_.name -match "^llama-.*-bin-win-cuda-.*-x64\.zip$" } | Select-Object -First 1
        }
        if ($Candidate) {
            $Release = $Rel
            $BinAsset = $Candidate
            if ($BinAsset.name -match "cuda-([^\\-]+)-x64") {
                $CudaVersion = $Matches[1]
            }
            break
        }
    }
    if (-not $BinAsset) {
        throw "Could not find a Windows CUDA zip in the last 30 llama.cpp releases."
    }

    $CudartAsset = $Release.assets | Where-Object { $_.name -eq "cudart-llama-bin-win-cuda-$CudaVersion-x64.zip" } | Select-Object -First 1
    if (-not $CudartAsset) {
        $CudartAsset = $Release.assets | Where-Object { $_.name -match "^cudart-llama-bin-win-cuda-.*-x64\.zip$" } | Select-Object -First 1
    }

    $TempBin = Join-Path $env:TEMP $BinAsset.name
    Write-Host "Downloading $($BinAsset.name) ($($Release.tag_name))..." -ForegroundColor Yellow
    curl.exe -L --fail -o $TempBin $BinAsset.browser_download_url
    if ($LASTEXITCODE -ne 0) { throw "Failed to download $($BinAsset.name)" }
    Expand-Archive -Path $TempBin -DestinationPath $LlamaDir -Force
    Remove-Item $TempBin -Force -ErrorAction SilentlyContinue

    if ($CudartAsset) {
        $TempCudart = Join-Path $env:TEMP $CudartAsset.name
        Write-Host "Downloading $($CudartAsset.name)..." -ForegroundColor Yellow
        curl.exe -L --fail -o $TempCudart $CudartAsset.browser_download_url
        if ($LASTEXITCODE -ne 0) { throw "Failed to download $($CudartAsset.name)" }
        Expand-Archive -Path $TempCudart -DestinationPath $LlamaDir -Force
        Remove-Item $TempCudart -Force -ErrorAction SilentlyContinue
    }

    # Handle zips that extract into a nested subfolder
    if (-not (Test-Path $LlamaExe)) {
        $Found = Get-ChildItem -Path $LlamaDir -Recurse -Filter "llama-server.exe" | Select-Object -First 1
        if ($Found) {
            Copy-Item -Path (Join-Path $Found.DirectoryName "*") -Destination $LlamaDir -Recurse -Force
        }
    }

    if (-not (Test-Path $LlamaExe)) {
        throw "llama-server.exe was not found after extracting into $LlamaDir."
    }
    Write-Host "Installed llama-server.exe to $LlamaDir" -ForegroundColor Green
}

# 2. Download Orpheus 3B Q8_0 GGUF (~3.5 GB, ungated) straight to F:\Leaf\models
if ((Test-Path $ModelFile) -and ((Get-Item $ModelFile).Length -gt 1GB)) {
    Write-Host "[2/2] Orpheus 3B Q8_0 GGUF already exists at $ModelFile" -ForegroundColor Green
} else {
    Write-Host "[2/2] Downloading Orpheus-3b-FT-Q8_0.gguf (~3.5 GB) to $ModelFile..." -ForegroundColor Yellow
    curl.exe -L --fail -C - -o $ModelFile $ModelUrl
    if ($LASTEXITCODE -ne 0) { throw "Failed to download Orpheus-3b-FT-Q8_0.gguf" }
    Write-Host "Downloaded $ModelFile" -ForegroundColor Green
}

Write-Host ""
Write-Host "Done! Everything is installed on ${BaseDir}:" -ForegroundColor Green
Write-Host "  llama.cpp : $LlamaDir"
Write-Host "  Model     : $ModelFile"
Write-Host "  HF cache  : $HfCacheDir (SNAC 24kHz decoder ~75 MB)"
Write-Host ""
Write-Host "Next step: run .\desktop\start_desktop.bat" -ForegroundColor Cyan
