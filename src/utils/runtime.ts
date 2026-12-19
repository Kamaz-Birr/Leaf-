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
