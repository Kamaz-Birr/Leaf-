@echo off
setlocal
cd /d "%~dp0\.."

set RELEASE_EXE=src-tauri\target\release\leaf-desktop.exe

if not exist "%RELEASE_EXE%" (
  echo Leaf Tauri binary not found yet. Building release executable ^(first build takes a few minutes^)...
  call npm run tauri:build
  if errorlevel 1 (
    echo Build failed. Make sure Rust ^(https://rustup.rs^) and Visual Studio C++ Build Tools are installed.
    pause
    exit /b 1
  )
)

echo Launching Leaf (Tauri Desktop)...
start "" "%RELEASE_EXE%"
