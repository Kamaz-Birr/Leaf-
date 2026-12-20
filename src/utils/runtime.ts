import { findOrpheusVoice } from '../config/voices.ts';

export interface RawOrpheusHealth {
  available?: boolean;
  status?: string;
  model?: string;
  device?: string;
  vramGb?: number | null;
  vram_gb?: number | null;
  backend?: string;
}

export interface NormalizedOrpheusHealth {
  available: boolean;
  device?: string;
  vramGb: number | null;
  backend?: string;
}

const DIRECT_ORPHEUS_BASE = 'http://127.0.0.1:8005';

/** Detects when Leaf is running inside the native Tauri desktop shell. */
export function isTauriApp(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
    )
  );
}

export function getOrpheusHealthUrl(inTauri = isTauriApp()): string {
  return inTauri ? `${DIRECT_ORPHEUS_BASE}/health` : '/api/orpheus/health';
}

export function getOrpheusTtsRequest(
  text: string,
  voiceId: string,
  inTauri = isTauriApp()
): { url: string; body: Record<string, string> } {
  if (inTauri) {
    const preset = findOrpheusVoice(voiceId);
    const voice = preset ? preset.orpheusVoice : voiceId.replace(/^orpheus::/i, '');
    return {
      url: `${DIRECT_ORPHEUS_BASE}/tts`,
      body: { text, voice },
    };
  }
  return {
    url: '/api/orpheus/tts',
    body: { text, voiceId },
  };
}

export function normalizeOrpheusHealth(
  raw: RawOrpheusHealth | null | undefined
): NormalizedOrpheusHealth {
  if (!raw || typeof raw !== 'object') {
    return { available: false, vramGb: null };
  }
  const available =
    typeof raw.available === 'boolean'
      ? raw.available
      : raw.status === 'ok';
  const vramGb =
    typeof raw.vramGb === 'number'
      ? raw.vramGb
      : typeof raw.vram_gb === 'number'
        ? raw.vram_gb
        : null;
  return {
    available,
    device: typeof raw.device === 'string' ? raw.device : undefined,
    vramGb,
    backend: typeof raw.backend === 'string' ? raw.backend : undefined,
  };
}

/**
 * Extracts a human-readable message from API error payloads (including FastAPI
 * 422 validation error arrays) so the UI never displays "[object Object]".
 */
export function formatApiErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed : fallback;
  }
  if (payload instanceof Error) {
    const trimmed = payload.message.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed : fallback;
  }
  if (Array.isArray(payload)) {
    const parts = payload
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const obj = item as { msg?: unknown; message?: unknown; error?: unknown };
          if (typeof obj.msg === 'string' && obj.msg.trim()) return obj.msg.trim();
          if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
          if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
        }
        return '';
      })
      .filter(Boolean);
    return parts.length > 0 ? parts.join('; ') : fallback;
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as { error?: unknown; detail?: unknown; message?: unknown };
    if (obj.error !== undefined) {
      const msg = formatApiErrorMessage(obj.error, '');
      if (msg) return msg;
    }
    if (obj.detail !== undefined) {
      const msg = formatApiErrorMessage(obj.detail, '');
      if (msg) return msg;
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
  }
  return fallback;
}
