@echo off
setlocal
cd /d "%~dp0\.."

if "%ORPHEUS_URL%"=="" set ORPHEUS_URL=http://127.0.0.1:8005
if "%LEAF_DATA_DIR%"=="" (
  if exist "F:\" (
    set LEAF_DATA_DIR=F:\Leaf
  ) else (
    set LEAF_DATA_DIR=%cd%\desktop\data
  )
)
if "%HF_HOME%"=="" set HF_HOME=%LEAF_DATA_DIR%\hf_cache
if "%LLAMA_SERVER_URL%"=="" set LLAMA_SERVER_URL=http://127.0.0.1:8080

set PYTHON_BIN=desktop\.venv\Scripts\python.exe
if not exist "%PYTHON_BIN%" set PYTHON_BIN=python

set LLAMA_EXE=%LEAF_DATA_DIR%\llama_cpp\llama-server.exe
set GGUF_MODEL=%LEAF_DATA_DIR%\models\Orpheus-3b-FT-Q8_0.gguf

if exist "%LLAMA_EXE%" if exist "%GGUF_MODEL%" (
  echo Starting fast llama.cpp Orpheus server from %LEAF_DATA_DIR%...
  set ORPHEUS_BACKEND=llamacpp
  start "Leaf llama.cpp Server" cmd /k ""%LLAMA_EXE%" -m "%GGUF_MODEL%" --host 127.0.0.1 --port 8080 -ngl 99 -c 4096 -np 1"
) else (
  echo llama.cpp binary or GGUF model not found in %LEAF_DATA_DIR%.
  echo Tip: run "powershell -ExecutionPolicy Bypass -File desktop\setup_llamacpp.ps1" for fast GPU speed.
  set ORPHEUS_BACKEND=auto
)

echo Starting Orpheus TTS bridge on %ORPHEUS_URL% (HF_HOME=%HF_HOME%)...
start "Leaf Orpheus TTS" cmd /k ""%PYTHON_BIN%" -m uvicorn desktop.orpheus_server:app --host 127.0.0.1 --port 8005"

if exist "node_modules\electron" (
  echo Launching Leaf Desktop window...
  npx electron desktop/electron-main.cjs
) else (
  echo Starting Leaf server at http://127.0.0.1:3000
  echo ^(Tip: run "npm install --no-save electron" to launch inside a native desktop window.^)
  npm run dev
)
