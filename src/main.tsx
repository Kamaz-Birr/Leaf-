// Ensure browser shims bundled by ebook parsers (e.g. path-browserify) never throw
// "process is not defined". Plain object keeps String(process) === "[object Object]"
// so pdfjs-dist stays on its browser runtime path.
const globalScope = globalThis as Record<string, unknown>;
if (typeof globalScope.process === 'undefined') {
  globalScope.process = {
    env: {},
    cwd: () => '/',
    platform: 'browser',
    versions: {},
    nextTick: (fn: (...args: unknown[]) => void, ...args: unknown[]) => {
      queueMicrotask(() => fn(...args));
    },
  };
}

import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
