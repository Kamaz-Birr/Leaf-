# Leaf Desktop (Tauri + `llama.cpp` + Orpheus 3B)

Leaf now supports a lightweight **Tauri v2 (Rust)** desktop shell that keeps your existing TypeScript/React UI and serves the compiled bundle directly—with **no Node.js dev server or Electron Chromium overhead at runtime**.

## Fast Desktop Upgrade: Tauri (Recommended)

### 1. One-time prerequisites (Windows)
- **Rust toolchain:** Install from [rustup.rs](https://rustup.rs) (default MSVC option).
- **C++ Build Tools:** When installing via Microsoft's Build Tools installer, select **Desktop development with C++**.
- *(Windows 10/11 already includes WebView2.)*

### 2. Install Node deps & local `llama.cpp` voice engine (on `F:\Leaf`)
```powershell
npm install
powershell -ExecutionPolicy Bypass -File desktop\setup_llamacpp.ps1
```
Everything voice-related lives under **`F:\Leaf`**:
- `F:\Leaf\llama_cpp` — prebuilt Windows CUDA `llama-server.exe` + CUDA runtime DLLs
- `F:\Leaf\models\Orpheus-3b-FT-Q8_0.gguf` — quantized Orpheus 3B weights (~3.5 GB, ungated)
- `F:\Leaf\hf_cache` — SNAC 24 kHz audio decoder (~75 MB)
- `F:\Leaf\logs` — background logs (`llama-server.log`, `orpheus-server.log`)

*(Pass `-BaseDir "D:\MyLeafFolder"` to use a different drive.)*

### 3. Build & launch Leaf (Tauri)
```powershell
npm run tauri:build
.\desktop\start_tauri.bat
```
- The first Rust build takes a couple of minutes; after that, `.\desktop\start_tauri.bat` launches instantly with **zero console popup windows**.
- Tauri automatically starts `llama-server.exe` and the Python SNAC bridge silently in the background, waits on health polling until ready, and shuts both down cleanly when you close Leaf.
- For fast UI iteration during development: `npm run tauri:dev`.

### Shipping to macOS (Apple Silicon)
1. On a Mac with Xcode Command Line Tools + Rust installed, run `npm install` and generate the `.icns` icon with `npx tauri icon src-tauri/icons/128x128@2x.png`.
2. Build the `.dmg`/`.app` with `npm run tauri:build` (add Apple Developer signing credentials when distributing publicly).
3. On M1/M2/M3/M4 Macs, `llama.cpp` automatically uses **Metal** GPU acceleration with the same Orpheus GGUF model.

---

## Python Environment (SNAC 24 kHz decoder)
```bash
# Linux / macOS
python3 -m venv desktop/.venv
source desktop/.venv/bin/activate

# Windows (PowerShell) — use py or python, not python3
py -m venv desktop\.venv
desktop\.venv\Scripts\activate

pip install --upgrade pip
pip install -r desktop/requirements.txt
```
*(If PyTorch installs a CPU build on Windows, reinstall CUDA wheels from [pytorch.org](https://pytorch.org/get-started/locally/), e.g. `desktop\.venv\Scripts\pip install torch --index-url https://download.pytorch.org/whl/cu128`.)*

## Legacy Electron Launcher
The older Electron wrapper is still available if you ever want it:
- **Windows:** `.\desktop\start_desktop.bat`
- **Linux:** `bash desktop/start_desktop.sh`
