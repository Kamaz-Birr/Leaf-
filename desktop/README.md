# Leaf Desktop (NVIDIA TITAN RTX 24GB + Orpheus 3B)

This folder turns **Leaf** into a fully local, zero-quota desktop PDF reader powered by **Orpheus 3B (`canopylabs/orpheus-3b-0.1-ft`)** and the **SNAC 24 kHz** audio decoder.

## Hardware Notes (TITAN RTX 24GB / 64GB RAM)
- **VRAM usage:** ~6.5–8 GB in `float16` (plenty of headroom on 24 GB VRAM).
- **Precision:** Automatically selects `torch.float16` with `sdpa` attention on Turing (`sm_75`), avoiding BF16 emulation slowdowns.
- **No cloud quotas:** Everything runs on `127.0.0.1`. Your PDFs and audio never leave your PC.

## 1. Install Python Environment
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
*(If PyTorch installs a CPU build on Windows, reinstall CUDA wheels from [pytorch.org](https://pytorch.org/get-started/locally/).)*

## Fast GPU Mode (Recommended on Windows + TITAN RTX): `llama.cpp`
Uses the prebuilt Windows CUDA `llama-server.exe` binary and the ungated **Orpheus 3B Q8_0 GGUF** (~3.5 GB) so generation runs **several times faster than real time**, with zero compilation and **no Hugging Face login required** for the main voice model. Everything installs onto **`F:\Leaf`**:

```powershell
powershell -ExecutionPolicy Bypass -File desktop\setup_llamacpp.ps1
.\desktop\start_desktop.bat
```

- `F:\Leaf\llama_cpp` — prebuilt `llama-server.exe` + CUDA runtime DLLs
- `F:\Leaf\models\Orpheus-3b-FT-Q8_0.gguf` — quantized Orpheus 3B weights (~3.5 GB)
- `F:\Leaf\hf_cache` — SNAC 24 kHz decoder (~75 MB)

*(Pass `-BaseDir "D:\MyLeafFolder"` to use a different drive.)*

## 2. Optional Fallback (`transformers`): Accept Gated Weights & Log In
Only needed if you do **not** use `llama.cpp` above:
1. Visit [canopylabs/orpheus-3b-0.1-ft](https://huggingface.co/canopylabs/orpheus-3b-0.1-ft) and accept the model license terms.
2. With `desktop/.venv` still activated, log in:
   ```bash
   hf auth login
   ```
   *(On Windows PowerShell if `hf` isn't recognized, run `desktop\.venv\Scripts\python.exe -c "from huggingface_hub import login; login()"`.)*

## 3. Install Node Dependencies & Optional Electron Shell
```bash
npm install
npm install --no-save electron   # Launches Leaf in a standalone desktop window
```

## 4. Launch
- **Linux:** `bash desktop/start_desktop.sh`
- **Windows:** `.\desktop\start_desktop.bat` (or double-click `desktop\start_desktop.bat`)

When the Orpheus server finishes loading on `http://127.0.0.1:8005`, Leaf automatically detects it and defaults to **Orpheus 3B (Local GPU)** voices (**Tara**, **Leah**, **Jess**, **Leo**, **Dan**, **Mia**, **Zac**, **Zoe**).

### Optional: Custom Orpheus URL
It automatically uses `http://127.0.0.1:8005`. Only set an `ORPHEUS_URL` environment variable if you run the Orpheus server on a different local port or LAN machine.
