import { isTauriApp } from './runtime.ts';

export interface ScannedBookEntry {
  path: string;
  fileName: string;
  extension: string;
  sizeBytes: number;
  modifiedMs: number;
  folderRoot: string;
}

interface TauriInternalsLike {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInvoke() {
  if (!isTauriApp()) return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternalsLike })
    .__TAURI_INTERNALS__;
  return typeof internals?.invoke === 'function' ? internals.invoke.bind(internals) : null;
}

export async function pickNativeLibraryFolder(): Promise<string | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  const result = await invoke<string | null>('pick_library_folder');
  return typeof result === 'string' && result.trim() ? result.trim() : null;
}

export async function scanNativeLibraryFolders(
  folders: string[]
): Promise<ScannedBookEntry[]> {
  const invoke = getTauriInvoke();
  if (!invoke || folders.length === 0) return [];
  const entries = await invoke<ScannedBookEntry[]>('scan_library_folders', { folders });
  return Array.isArray(entries) ? entries : [];
}

export async function readNativeLibraryFile(
  path: string,
  allowedRoots: string[]
): Promise<Uint8Array> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error('Native folder reading is only available in the desktop app.');
  }
  const response = await invoke<ArrayBuffer | Uint8Array | number[]>('read_library_file', {
    path,
    allowedRoots,
  });
  if (response instanceof ArrayBuffer) return new Uint8Array(response);
  if (response instanceof Uint8Array) return response;
  if (Array.isArray(response)) return new Uint8Array(response);
  throw new Error('Unexpected response format while reading file from disk.');
}
