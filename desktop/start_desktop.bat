@echo off
setlocal
cd /d "%~dp0\.."

if "%ORPHEUS_URL%"=="" set ORPHEUS_URL=http://127.0.0.1:8005
set PYTHON_BIN=desktop\.venv\Scripts\python.exe
if not exist "%PYTHON_BIN%" set PYTHON_BIN=python

echo Starting Orpheus 3B server on %ORPHEUS_URL%...
start "Leaf Orpheus TTS" cmd /k ""%PYTHON_BIN%" -m uvicorn desktop.orpheus_server:app --host 127.0.0.1 --port 8005"

if exist "node_modules\electron" (
  echo Launching Leaf Desktop window...
  npx electron desktop/electron-main.cjs
) else (
  echo Starting Leaf server at http://127.0.0.1:3000
  echo ^(Tip: run "npm install --no-save electron" to launch inside a native desktop window.^)
  npm run dev
)
