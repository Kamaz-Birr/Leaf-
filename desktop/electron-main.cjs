// Native desktop window wrapper for Leaf (Electron)
// Run from project root after installing electron locally:
//   npm install --no-save electron
//   npx electron desktop/electron-main.cjs
const { app, BrowserWindow, shell } = require('electron');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

const APP_URL = process.env.LEAF_URL || 'http://127.0.0.1:3000';
const PROJECT_ROOT = path.resolve(__dirname, '..');

let serverProcess = null;

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start >= timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
        } else {
          setTimeout(check, 300);
        }
      });
      req.setTimeout(1500, () => {
        req.destroy();
      });
    };
    check();
  });
}

function startLocalWebServer() {
  const isWindows = process.platform === 'win32';
  const cmd = isWindows ? 'npx.cmd' : 'npx';
  serverProcess = spawn(cmd, ['tsx', 'server.ts'], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      PORT: '3000',
      ORPHEUS_URL: process.env.ORPHEUS_URL || 'http://127.0.0.1:8005',
    },
    stdio: 'inherit',
  });
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    title: 'Leaf',
    autoHideMenuBar: true,
    backgroundColor: '#F7F7F8',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await waitForServer(APP_URL);
  await win.loadURL(APP_URL);
}

app.whenReady().then(async () => {
  if (!process.env.LEAF_EXTERNAL_SERVER) {
    startLocalWebServer();
  }
  await createWindow();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
    serverProcess = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
    serverProcess = null;
  }
});
