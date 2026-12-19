import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getOrpheusHealthUrl,
  getOrpheusTtsRequest,
  normalizeOrpheusHealth,
} from './runtime.ts';

test('getOrpheusHealthUrl switches between proxy and direct loopback', () => {
  assert.equal(getOrpheusHealthUrl(false), '/api/orpheus/health');
  assert.equal(getOrpheusHealthUrl(true), 'http://127.0.0.1:8005/health');
});

test('getOrpheusTtsRequest maps payload format for Tauri vs web proxy', () => {
  const webReq = getOrpheusTtsRequest('Hello world.', 'orpheus::tara', false);
  assert.equal(webReq.url, '/api/orpheus/tts');
  assert.deepEqual(webReq.body, {
    text: 'Hello world.',
    voiceId: 'orpheus::tara',
  });

  const tauriReq = getOrpheusTtsRequest('Hello world.', 'orpheus::tara', true);
  assert.equal(tauriReq.url, 'http://127.0.0.1:8005/tts');
  assert.deepEqual(tauriReq.body, {
    text: 'Hello world.',
    voice: 'tara',
  });
});

test('normalizeOrpheusHealth accepts both Express and FastAPI shapes', () => {
  assert.deepEqual(
    normalizeOrpheusHealth({
      available: true,
      device: 'NVIDIA TITAN RTX',
      vramGb: 24,
    }),
    {
      available: true,
      device: 'NVIDIA TITAN RTX',
      vramGb: 24,
      backend: undefined,
    }
  );

  assert.deepEqual(
    normalizeOrpheusHealth({
      status: 'ok',
      device: 'NVIDIA TITAN RTX',
      vram_gb: 24,
      backend: 'llama.cpp',
    }),
    {
      available: true,
      device: 'NVIDIA TITAN RTX',
      vramGb: 24,
      backend: 'llama.cpp',
    }
  );

  assert.deepEqual(normalizeOrpheusHealth({ status: 'loading' }), {
    available: false,
    device: undefined,
    vramGb: null,
    backend: undefined,
  });
});
