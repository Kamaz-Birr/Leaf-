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

export interface NativeLibraryCachePayload {
  books?: unknown[];
  watchedFolders?: string[];
  recentIds?: string[];
  savedAt?: number;
}

export async function loadNativeLibraryCache(): Promise<NativeLibraryCachePayload | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    const raw = await invoke<string | null>('load_library_cache');
    if (!raw || typeof raw !== 'string') return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as NativeLibraryCachePayload) : null;
  } catch {
    return null;
  }
}

export async function saveNativeLibraryCache(
  payload: NativeLibraryCachePayload
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('save_library_cache', { json: JSON.stringify(payload) });
  } catch {
    // Non-fatal fallback: localStorage still mirrors compact state
  }
}

export async function saveNativeCoverCache(
  bookId: string,
  dataUrl: string
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('save_cover_cache', { bookId, dataUrl });
  } catch {
    // Non-fatal: IndexedDB fallback holds the cover
  }
}

export async function loadNativeCoverCache(
  bookId: string
): Promise<string | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    const raw = await invoke<string | null>('load_cover_cache', { bookId });
    return typeof raw === 'string' && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
}

export async function deleteNativeCoverCache(bookId: string): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke('delete_cover_cache', { bookId });
  } catch {
    // Ignore missing cover files
  }
}

