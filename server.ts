import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_EDITORIAL_VOICE_ID,
  EDITORIAL_VOICES,
  ORPHEUS_VOICES,
  findEditorialVoice,
  findOrpheusVoice,
} from './src/config/voices.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const MAX_TEXT_LENGTH = 2000;
const MAX_CACHE_ENTRIES = 120;

function resolveOrpheusBaseUrl(): string {
  const fallback = 'http://127.0.0.1:8005';
  const raw = process.env.ORPHEUS_URL?.trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

const ORPHEUS_BASE_URL = resolveOrpheusBaseUrl();

// Dedicated v1beta client for Gemini 3.8 TTS
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Bounded LRU cache for synthesized WAV buffers (keyed by SHA-256 of voiceId + text)
const wavCache = new Map<string, Buffer>();

function getCachedWav(key: string): Buffer | undefined {
  const existing = wavCache.get(key);
  if (!existing) return undefined;
  // Refresh recency
  wavCache.delete(key);
  wavCache.set(key, existing);
  return existing;
}

function setCachedWav(key: string, buffer: Buffer): void {
  if (wavCache.has(key)) {
    wavCache.delete(key);
  }
  wavCache.set(key, buffer);
  if (wavCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = wavCache.keys().next().value;
    if (oldestKey) {
      wavCache.delete(oldestKey);
    }
  }
}

function extractErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null) {
    const candidate = err as { status?: unknown; code?: unknown };
    if (typeof candidate.status === 'number' && candidate.status >= 400 && candidate.status < 600) {
      return candidate.status;
    }
    if (typeof candidate.code === 'number' && candidate.code >= 400 && candidate.code < 600) {
      return candidate.code;
    }
  }
  return 502;
}

async function synthesizeEditorialSpeech(
  text: string,
  voiceId: string
): Promise<Buffer> {
  const preset = findEditorialVoice(voiceId) ?? EDITORIAL_VOICES[0];
  const cacheKey = crypto
    .createHash('sha256')
    .update(`${preset.id}:${text}`)
    .digest('hex');

  const cached = getCachedWav(cacheKey);
  if (cached) {
    return cached;
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: preset.style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: preset.lang,
              voice: preset.geminiVoice,
            },
          ],
        },
        store: false,
      });

      const base64Audio = interaction.output_audio?.data;
      if (!base64Audio) {
        throw new Error('Speech synthesis returned empty audio data.');
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      setCachedWav(cacheKey, wavBuffer);
      return wavBuffer;
    } catch (err) {
      lastErr = err;
      const status = extractErrorStatus(err);
      // Only retry once on transient server or rate-limit blips
      if (attempt === 0 && (status >= 500 || status === 429)) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
      break;
    }
  }

  throw lastErr;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/voices', (_req: Request, res: Response) => {
    res.json({
      defaultVoiceId: DEFAULT_EDITORIAL_VOICE_ID,
      orpheusVoices: ORPHEUS_VOICES.map((v) => ({
        id: v.id,
        voice: v.orpheusVoice,
        name: v.name,
        profile: v.profile,
      })),
      voices: EDITORIAL_VOICES.map((v) => ({
        id: v.id,
        name: v.name,
        profile: v.profile,
        lang: v.lang,
      })),
    });
  });

  app.get('/api/orpheus/health', async (_req: Request, res: Response) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    try {
      const upstream = await fetch(`${ORPHEUS_BASE_URL}/health`, {
        signal: controller.signal,
      });
      if (!upstream.ok) {
        res.json({ available: false, status: 'offline' });
        return;
      }
      const data = (await upstream.json()) as {
        status?: string;
        model?: string;
        device?: string;
        vram_gb?: number | null;
      };
      res.json({
        available: data.status === 'ok',
        status: data.status ?? 'ok',
        model: data.model ?? 'canopylabs/orpheus-3b-0.1-ft',
        device: data.device ?? 'Local GPU',
        vramGb: data.vram_gb ?? null,
      });
    } catch {
      res.json({ available: false, status: 'offline' });
    } finally {
      clearTimeout(timeout);
    }
  });

  app.post('/api/orpheus/tts', async (req: Request, res: Response) => {
    const body = req.body as { text?: unknown; voiceId?: unknown } | undefined;
    if (!body || typeof body.text !== 'string') {
      res.status(400).json({ error: 'Request must include a text string.' });
      return;
    }

    const cleanText = body.text.replace(/\s+/g, ' ').trim();
    if (!cleanText) {
      res.status(400).json({ error: 'Text cannot be empty.' });
      return;
    }
    if (cleanText.length > MAX_TEXT_LENGTH) {
      res.status(400).json({
        error: `Text segment exceeds ${MAX_TEXT_LENGTH} characters.`,
      });
      return;
    }

    const rawVoice =
      typeof body.voiceId === 'string' && body.voiceId.trim()
        ? body.voiceId.trim()
        : ORPHEUS_VOICES[0].id;
    const preset = findOrpheusVoice(rawVoice);
    if (!preset) {
      res.status(400).json({ error: 'Unknown Orpheus voice selected.' });
      return;
    }

    const cacheKey = crypto
      .createHash('sha256')
      .update(`${preset.id}:${cleanText}`)
      .digest('hex');
    const cached = getCachedWav(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(cached.byteLength));
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(cached);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180000);
    try {
      const upstream = await fetch(`${ORPHEUS_BASE_URL}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, voice: preset.orpheusVoice }),
        signal: controller.signal,
      });

      if (!upstream.ok) {
        let message = 'Local Orpheus server returned an error.';
        try {
          const errJson = (await upstream.json()) as { detail?: string; error?: string };
          message = errJson.detail || errJson.error || message;
        } catch {
          // Keep default message
        }
        res.status(upstream.status >= 400 ? upstream.status : 502).json({ error: message });
        return;
      }

      const wavBuffer = Buffer.from(await upstream.arrayBuffer());
      if (wavBuffer.byteLength === 0) {
        res.status(502).json({ error: 'Local Orpheus server returned empty audio.' });
        return;
      }

      setCachedWav(cacheKey, wavBuffer);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.byteLength));
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(wavBuffer);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(504).json({
          error:
            'Local Orpheus 3B timed out waiting for this sentence. It may still be busy generating—wait a moment and press Play again.',
        });
        return;
      }
      res.status(503).json({
        error:
          'Local Orpheus 3B server is offline. Run desktop/start_desktop.sh (or .bat) on your TITAN RTX PC, or choose another voice.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error:
          'Studio narration is unavailable right now. Check GEMINI_API_KEY in Settings > Secrets, or switch to a device voice.',
      });
      return;
    }

    const body = req.body as { text?: unknown; voiceId?: unknown } | undefined;
    if (!body || typeof body.text !== 'string') {
      res.status(400).json({ error: 'Request must include a text string.' });
      return;
    }

    const cleanText = body.text.replace(/\s+/g, ' ').trim();
    if (!cleanText) {
      res.status(400).json({ error: 'Text cannot be empty.' });
      return;
    }
    if (cleanText.length > MAX_TEXT_LENGTH) {
      res.status(400).json({
        error: `Text segment exceeds ${MAX_TEXT_LENGTH} characters.`,
      });
      return;
    }

    const requestedVoiceId =
      typeof body.voiceId === 'string' && body.voiceId.trim()
        ? body.voiceId.trim()
        : DEFAULT_EDITORIAL_VOICE_ID;

    const matchedVoice = findEditorialVoice(requestedVoiceId);
    if (!matchedVoice) {
      res.status(400).json({ error: 'Unknown editorial voice selected.' });
      return;
    }

    try {
      const wavBuffer = await synthesizeEditorialSpeech(
        cleanText,
        matchedVoice.id
      );
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.byteLength));
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(wavBuffer);
    } catch (err) {
      const status = extractErrorStatus(err);
      const rawMessage =
        err instanceof Error ? err.message : 'Unable to synthesize speech.';

      let clientMessage = rawMessage;
      if (status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMessage)) {
        clientMessage =
          'API key rejected by the speech service. Please check your key in Settings > Secrets.';
      } else if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
        clientMessage =
          'Voice quota reached. Wait a moment and retry, or select a device voice.';
      }

      res.status(status).json({ error: clientMessage });
    }
  });

  // Mount Vite middlewares in development, or serve built dist/ in production
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Leaf server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
