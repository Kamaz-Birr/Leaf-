param(
  [switch]$NoOpen
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "==> Checking prerequisites for Leaf Windows installer..." -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js is not installed. Install Node.js 22+ LTS from https://nodejs.org/" -ForegroundColor Red
  exit 1
}

if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
  Write-Host "Rust (cargo) is not installed. Install from https://rustup.rs/ and ensure 'Desktop development with C++' Build Tools are installed." -ForegroundColor Red
  exit 1
}

if (-not (Test-Path (Join-Path $RepoRoot "node_modules"))) {
  Write-Host "==> Installing npm dependencies..." -ForegroundColor Cyan
  npm install
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "==> Building Leaf Windows installer (.exe & .msi)..." -ForegroundColor Cyan
npx tauri build --bundles nsis,msi
if ($LASTEXITCODE -ne 0) {
  Write-Host "Build failed. Make sure Visual Studio Build Tools ('Desktop development with C++') are installed." -ForegroundColor Red
  exit $LASTEXITCODE
}

$NsisDir = Join-Path $RepoRoot "src-tauri\target\release\bundle\nsis"
$MsiDir = Join-Path $RepoRoot "src-tauri\target\release\bundle\msi"

Write-Host ""
Write-Host "Leaf installer built successfully!" -ForegroundColor Green
if (Test-Path $NsisDir) {
  Get-ChildItem $NsisDir -Filter "*.exe" | ForEach-Object { Write-Host "  EXE: $($_.FullName)" }
}
if (Test-Path $MsiDir) {
  Get-ChildItem $MsiDir -Filter "*.msi" | ForEach-Object { Write-Host "  MSI: $($_.FullName)" }
}
Write-Host ""
Write-Host "Note: For local Orpheus read-aloud after installing, set the LEAF_PROJECT_ROOT user environment variable to:" -ForegroundColor Yellow
Write-Host "  $RepoRoot"

if (-not $NoOpen -and (Test-Path $NsisDir)) {
  Start-Process explorer.exe $NsisDir
}
