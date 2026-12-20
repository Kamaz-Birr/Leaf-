import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_EDITORIAL_VOICE_ID,
  DEFAULT_ORPHEUS_VOICE_ID,
  EDITORIAL_VOICES,
  ORPHEUS_VOICES,
  isEditorialVoiceId,
  isOrpheusVoiceId,
} from '../config/voices';
import type { PlaybackStatus, SentenceSegment } from '../types/pdf';
import { findWordRangeAtProgress } from '../utils/audioSync';
import {
  formatApiErrorMessage,
  getOrpheusHealthUrl,
  getOrpheusTtsRequest,
  normalizeOrpheusHealth,
} from '../utils/runtime';
import {
  DEFAULT_PREBUFFER_AHEAD,
  buildProtectedClipKeys,
  getPrefetchConcurrency,
  planPrebufferIndices,
} from '../utils/prefetchPlanner';
import {
  estimateSentenceDurationMs,
  findWordRangeAtChar,
} from '../utils/textSegmentation';

export interface SpeechVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  group: 'orpheus' | 'editorial' | 'device';
  profile?: string;
}

export interface OrpheusHealthStatus {
  available: boolean;
  device?: string;
  vramGb?: number | null;
}

interface UseSpeechReaderOptions {
  sentences: SentenceSegment[];
  initialSentenceIndex?: number;
  defaultVoiceURI?: string;
  defaultRate?: number;
  onSentenceChange?: (sentence: SentenceSegment) => void;
  onPause?: () => void;
}

const MAX_CLIENT_AUDIO_CACHE = 120;
const DEVICE_VOICE_PREFIX = 'device::';

export function useSpeechReader({
  sentences,
  initialSentenceIndex = 0,
  defaultVoiceURI,
  defaultRate,
  onSentenceChange,
  onPause,
}: UseSpeechReaderOptions) {
  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [activeWordRange, setActiveWordRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [rate, setRateState] = useState<number>(defaultRate ?? 1.0);
  const [deviceVoices, setDeviceVoices] = useState<SpeechVoiceOption[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>(
    defaultVoiceURI || DEFAULT_EDITORIAL_VOICE_ID
  );
  const [orpheusStatus, setOrpheusStatus] = useState<OrpheusHealthStatus>({
    available: false,
  });

  const orpheusVoices: SpeechVoiceOption[] = ORPHEUS_VOICES.map((v) => ({
    voiceURI: v.id,
    name: `${v.name} · ${v.profile}`,
    lang: 'Local GPU',
    group: 'orpheus',
    profile: v.profile,
  }));

  const editorialVoices: SpeechVoiceOption[] = EDITORIAL_VOICES.map((v) => ({
    voiceURI: v.id,
    name: `${v.name} · ${v.profile}`,
    lang: v.lang === 'en-GB' ? 'UK' : 'US',
    group: 'editorial',
    profile: v.profile,
  }));

  const voices: SpeechVoiceOption[] = [
    ...orpheusVoices,
    ...editorialVoices,
    ...deviceVoices,
  ];

  const isNeuralVoice = (voiceURI: string) =>
    isOrpheusVoiceId(voiceURI) || isEditorialVoiceId(voiceURI);

  const sentencesRef = useRef(sentences);
  sentencesRef.current = sentences;

  const rateRef = useRef(rate);
  rateRef.current = rate;

  const voiceURIRef = useRef(selectedVoiceURI);
  voiceURIRef.current = selectedVoiceURI;

  const userManuallyPickedVoiceRef = useRef<boolean>(Boolean(defaultVoiceURI));
  const initialIndexRef = useRef<number>(initialSentenceIndex);
  initialIndexRef.current = initialSentenceIndex;

  const statusRef = useRef(status);
  statusRef.current = status;

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const onSentenceChangeRef = useRef(onSentenceChange);
  onSentenceChangeRef.current = onSentenceChange;

  const onPauseRef = useRef(onPause);
  onPauseRef.current = onPause;

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const standbyAudioRef = useRef<HTMLAudioElement | null>(null);
  const standbyClipKeyRef = useRef<string | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const inFlightRef = useRef<Map<string, Promise<string>>>(new Map());
  const loadedClipKeyRef = useRef<string | null>(null);
  const prefetchRunIdRef = useRef<number>(0);

  const rafRef = useRef<number | null>(null);
  const lastWordKeyRef = useRef<string>('');
  const fallbackTimerRef = useRef<number | null>(null);
  const wordTimerRef = useRef<number | null>(null);
  const startWatchdogRef = useRef<number | null>(null);
  const sessionTokenRef = useRef<number>(0);

  // Detect local TITAN RTX Orpheus 3B server on startup and auto-select Tara when online.
  // In Tauri, retry briefly while llama.cpp + SNAC finish warming up behind the instant UI.
  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    let attempts = 0;
    const maxAttempts = 15;
    const healthUrl = getOrpheusHealthUrl();

    const probe = () => {
      attempts += 1;
      fetch(healthUrl)
        .then((res) => (res.ok ? res.json() : { available: false }))
        .then((raw) => {
          if (cancelled) return;
          const data = normalizeOrpheusHealth(raw);
          setOrpheusStatus({
            available: data.available,
            device: data.device,
            vramGb: data.vramGb,
          });
          if (data.available) {
            if (!userManuallyPickedVoiceRef.current) {
              voiceURIRef.current = DEFAULT_ORPHEUS_VOICE_ID;
              setSelectedVoiceURI(DEFAULT_ORPHEUS_VOICE_ID);
            }
            return;
          }
          if (attempts < maxAttempts) {
            timer = window.setTimeout(probe, 2500);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setOrpheusStatus({ available: false });
          if (attempts < maxAttempts) {
            timer = window.setTimeout(probe, 2500);
          }
        });
    };

    probe();

    return () => {
      cancelled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const clearError = useCallback(() => {
    setAudioError(null);
  }, []);

  const stopRafSync = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastWordKeyRef.current = '';
  }, []);

  const clearTimers = useCallback(() => {
    stopRafSync();
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (wordTimerRef.current !== null) {
      window.clearInterval(wordTimerRef.current);
      wordTimerRef.current = null;
    }
    if (startWatchdogRef.current !== null) {
      window.clearTimeout(startWatchdogRef.current);
      startWatchdogRef.current = null;
    }
  }, [stopRafSync]);

  const stopHtmlAudio = useCallback((resetPosition: boolean) => {
    const el = audioElRef.current;
    if (!el) return;
    el.pause();
    el.onended = null;
    el.onerror = null;
    if (resetPosition) {
      el.currentTime = 0;
      loadedClipKeyRef.current = null;
    }
  }, []);

  const cancelSpeechEngine = useCallback(
    (resetAudioPosition = true) => {
      clearTimers();
      prefetchRunIdRef.current += 1;
      stopHtmlAudio(resetAudioPosition);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore browser cancel quirks
        }
      }
    },
    [clearTimers, stopHtmlAudio]
  );

  const putCachedUrl = useCallback((key: string, objectUrl: string) => {
    const cache = audioCacheRef.current;
    if (cache.has(key)) {
      const prev = cache.get(key)!;
      if (prev !== objectUrl) {
        URL.revokeObjectURL(prev);
      }
      cache.delete(key);
    }
    cache.set(key, objectUrl);
    if (cache.size > MAX_CLIENT_AUDIO_CACHE) {
      const protectedKeys = buildProtectedClipKeys(
        sentencesRef.current,
        activeIndexRef.current,
        voiceURIRef.current,
        DEFAULT_PREBUFFER_AHEAD
      );
      if (loadedClipKeyRef.current) protectedKeys.add(loadedClipKeyRef.current);
      if (standbyClipKeyRef.current) protectedKeys.add(standbyClipKeyRef.current);
      for (const candidateKey of cache.keys()) {
        if (cache.size <= MAX_CLIENT_AUDIO_CACHE) break;
        if (protectedKeys.has(candidateKey)) continue;
        const oldUrl = cache.get(candidateKey);
        if (oldUrl) {
          URL.revokeObjectURL(oldUrl);
        }
        cache.delete(candidateKey);
      }
    }
  }, []);

  const fetchNeuralClipUrl = useCallback(
    async (text: string, voiceId: string): Promise<string> => {
      const key = `${voiceId}::${text}`;
      const cached = audioCacheRef.current.get(key);
      if (cached) {
        audioCacheRef.current.delete(key);
        audioCacheRef.current.set(key, cached);
        return cached;
      }

      const existingPromise = inFlightRef.current.get(key);
      if (existingPromise) {
        return existingPromise;
      }

      const isOrpheus = isOrpheusVoiceId(voiceId);
      const orpheusReq = isOrpheus ? getOrpheusTtsRequest(text, voiceId) : null;
      const endpoint = orpheusReq ? orpheusReq.url : '/api/tts';
      const body = orpheusReq ? orpheusReq.body : { text, voiceId };

      const requestPromise = (async () => {
        let response: Response;
        try {
          response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
        } catch (err) {
          if (isOrpheus) {
            throw new Error(
              'Local Orpheus 3B server is still starting or offline. Check F:\\Leaf\\logs if it does not come online shortly.'
            );
          }
          throw err;
        }

        if (!response.ok) {
          let message = 'Could not generate narration audio.';
          try {
            const payload = await response.json();
            message = formatApiErrorMessage(payload, message);
          } catch {
            // Keep default message
          }
          throw new Error(message);
        }

        const blob = await response.blob();
        if (blob.size === 0) {
          throw new Error('Received empty audio from narration service.');
        }

        const objectUrl = URL.createObjectURL(blob);
        putCachedUrl(key, objectUrl);
        return objectUrl;
      })();

      inFlightRef.current.set(key, requestPromise);
      try {
        return await requestPromise;
      } finally {
        inFlightRef.current.delete(key);
      }
    },
    [putCachedUrl]
  );

  // Load optional device browser voices
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    const loadVoices = () => {
      const rawVoices = window.speechSynthesis.getVoices();
      const mapped: SpeechVoiceOption[] = rawVoices
        .filter((v) => v.lang.startsWith('en'))
        .slice(0, 12)
        .map((v) => ({
          voiceURI: `${DEVICE_VOICE_PREFIX}${v.voiceURI}`,
          name: v.name,
          lang: v.lang,
          group: 'device',
        }));
      setDeviceVoices(mapped);
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  // Reset playback state when document sentences change
  useEffect(() => {
    sessionTokenRef.current += 1;
    cancelSpeechEngine(true);
    setStatus('idle');
    setIsBuffering(false);
    setAudioError(null);
    const clamped =
      sentences.length > 0
        ? Math.max(0, Math.min(initialIndexRef.current, sentences.length - 1))
        : 0;
    setActiveIndex(clamped);
    setActiveWordRange(null);
  }, [sentences, cancelSpeechEngine]);

  const startHtmlAudioWordLoop = useCallback(
    (audio: HTMLAudioElement, sentenceText: string, token: number) => {
      stopRafSync();

      const tick = () => {
        if (sessionTokenRef.current !== token || audio.paused || audio.ended) {
          return;
        }
        if (audio.duration > 0 && Number.isFinite(audio.duration)) {
          const ratio = audio.currentTime / audio.duration;
          const range = findWordRangeAtProgress(sentenceText, ratio);
          if (range) {
            const key = `${range.start}-${range.end}`;
            if (key !== lastWordKeyRef.current) {
              lastWordKeyRef.current = key;
              setActiveWordRange(range);
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [stopRafSync]
  );

  const primeStandbyAudio = useCallback((clipKey: string, objectUrl: string) => {
    if (typeof Audio === 'undefined') return;
    if (!standbyAudioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      standbyAudioRef.current = el;
    }
    const standby = standbyAudioRef.current;
    if (standbyClipKeyRef.current === clipKey && standby.src === objectUrl) {
      return;
    }
    standby.pause();
    standby.onended = null;
    standby.onerror = null;
    standby.src = objectUrl;
    standby.preload = 'auto';
    standby.playbackRate = rateRef.current;
    standby.preservesPitch = true;
    standby.currentTime = 0;
    standbyClipKeyRef.current = clipKey;
    try {
      standby.load();
    } catch {
      // Browser handles preload automatically
    }
  }, []);

  const prefetchAhead = useCallback(
    (currentIndex: number, voiceId: string) => {
      const list = sentencesRef.current;
      const upcoming = planPrebufferIndices(
        currentIndex,
        list.length,
        DEFAULT_PREBUFFER_AHEAD
      );
      if (upcoming.length === 0) return;

      const runId = ++prefetchRunIdRef.current;
      const nextIdx = upcoming[0];
      const nextSentence = list[nextIdx];
      const nextClipKey = `${voiceId}::${nextSentence.text}`;
      const cachedNext = audioCacheRef.current.get(nextClipKey);
      if (cachedNext) {
        primeStandbyAudio(nextClipKey, cachedNext);
      }

      const queue = upcoming.filter((idx) => {
        const key = `${voiceId}::${list[idx].text}`;
        return !audioCacheRef.current.has(key);
      });
      if (queue.length === 0) return;

      const concurrency = getPrefetchConcurrency(isOrpheusVoiceId(voiceId));
      let cursor = 0;

      const runWorker = async () => {
        while (
          cursor < queue.length &&
          prefetchRunIdRef.current === runId &&
          voiceURIRef.current === voiceId &&
          statusRef.current === 'playing'
        ) {
          const targetIdx = queue[cursor++];
          const sentence = list[targetIdx];
          if (!sentence) continue;
          const clipKey = `${voiceId}::${sentence.text}`;
          try {
            const url = await fetchNeuralClipUrl(sentence.text, voiceId);
            if (
              prefetchRunIdRef.current === runId &&
              targetIdx === nextIdx &&
              statusRef.current === 'playing'
            ) {
              primeStandbyAudio(clipKey, url);
            }
          } catch {
            // Ignore silent background prefetch errors; active playback will retry if needed.
          }
        }
      };

      const workerCount = Math.min(concurrency, queue.length);
      for (let i = 0; i < workerCount; i++) {
        void runWorker();
      }
    },
    [fetchNeuralClipUrl, primeStandbyAudio]
  );

  const speakWithDeviceVoice = useCallback(
    (index: number, rawVoiceURI: string, token: number, onAdvance: () => void) => {
      const list = sentencesRef.current;
      const sentence = list[index];

      const startVisualCadence = () => {
        if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
          return;
        }
        const totalMs = estimateSentenceDurationMs(sentence.text, rateRef.current);
        const words = sentence.text.split(/\s+/).filter(Boolean);
        let wordCursor = 0;
        const wordSpans: Array<{ start: number; end: number }> = [];
        let searchFrom = 0;
        for (const w of words) {
          const idx = sentence.text.indexOf(w, searchFrom);
          if (idx !== -1) {
            wordSpans.push({ start: idx, end: idx + w.length });
            searchFrom = idx + w.length;
          }
        }

        if (wordSpans.length > 0) {
          setActiveWordRange(wordSpans[0]);
          const stepMs = Math.max(120, Math.floor(totalMs / wordSpans.length));
          wordTimerRef.current = window.setInterval(() => {
            if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
              return;
            }
            wordCursor++;
            if (wordCursor < wordSpans.length) {
              setActiveWordRange(wordSpans[wordCursor]);
            }
          }, stepMs);
        }

        fallbackTimerRef.current = window.setTimeout(() => {
          if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
            return;
          }
          onAdvance();
        }, totalMs);
      };

      const hasSpeechApi =
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        typeof SpeechSynthesisUtterance !== 'undefined';
      const available = hasSpeechApi ? window.speechSynthesis.getVoices() : [];

      if (!hasSpeechApi || available.length === 0) {
        startVisualCadence();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(sentence.text);
      utterance.rate = rateRef.current;
      const matched = available.find((v) => v.voiceURI === rawVoiceURI);
      if (matched) utterance.voice = matched;

      let started = false;
      startWatchdogRef.current = window.setTimeout(() => {
        if (!started && sessionTokenRef.current === token && statusRef.current === 'playing') {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // ignore
          }
          startVisualCadence();
        }
      }, 650);

      utterance.onstart = () => {
        started = true;
        if (startWatchdogRef.current !== null) {
          window.clearTimeout(startWatchdogRef.current);
          startWatchdogRef.current = null;
        }
      };

      utterance.onboundary = (event) => {
        if (sessionTokenRef.current !== token) return;
        if (typeof event.charIndex === 'number') {
          const range = findWordRangeAtChar(sentence.text, event.charIndex);
          if (range) setActiveWordRange(range);
        }
      };

      utterance.onend = () => {
        if (startWatchdogRef.current !== null) {
          window.clearTimeout(startWatchdogRef.current);
          startWatchdogRef.current = null;
        }
        if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
          return;
        }
        onAdvance();
      };

      utterance.onerror = () => {
        if (startWatchdogRef.current !== null) {
          window.clearTimeout(startWatchdogRef.current);
          startWatchdogRef.current = null;
        }
        if (sessionTokenRef.current !== token) return;
        if (!started && statusRef.current === 'playing') {
          startVisualCadence();
        }
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        startVisualCadence();
      }
    },
    []
  );

  const speakAtIndex = useCallback(
    (index: number, resumeIfPaused = false) => {
      const list = sentencesRef.current;
      if (index < 0 || index >= list.length) {
        cancelSpeechEngine(true);
        setStatus('idle');
        setIsBuffering(false);
        setActiveWordRange(null);
        return;
      }

      const sentence = list[index];
      const currentVoiceURI = voiceURIRef.current;
      const useNeural = isNeuralVoice(currentVoiceURI);
      const clipKey = `${currentVoiceURI}::${sentence.text}`;

      // Resume paused neural clip right where the listener left off
      if (
        resumeIfPaused &&
        useNeural &&
        audioElRef.current &&
        loadedClipKeyRef.current === clipKey &&
        audioElRef.current.paused &&
        !audioElRef.current.ended
      ) {
        const token = ++sessionTokenRef.current;
        const audio = audioElRef.current;
        audio.playbackRate = rateRef.current;
        audio.preservesPitch = true;
        setAudioError(null);
        setStatus('playing');
        setIsBuffering(false);

        audio.onended = () => {
          if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
            return;
          }
          if (index + 1 < sentencesRef.current.length) {
            speakAtIndex(index + 1, false);
          } else {
            stopRafSync();
            loadedClipKeyRef.current = null;
            setStatus('idle');
            setActiveWordRange(null);
          }
        };

        void audio
          .play()
          .then(() => {
            if (sessionTokenRef.current !== token) return;
            startHtmlAudioWordLoop(audio, sentence.text, token);
            prefetchAhead(index, currentVoiceURI);
          })
          .catch(() => {
            if (sessionTokenRef.current !== token) return;
            setStatus('idle');
            setAudioError('Playback was blocked by the browser. Click Listen again.');
          });
        return;
      }

      const token = ++sessionTokenRef.current;
      cancelSpeechEngine(true);

      setAudioError(null);
      setActiveIndex(index);
      activeIndexRef.current = index;
      setActiveWordRange(null);
      statusRef.current = 'playing';
      setStatus('playing');
      onSentenceChangeRef.current?.(sentence);

      const advanceToNext = () => {
        if (index + 1 < sentencesRef.current.length) {
          speakAtIndex(index + 1, false);
        } else {
          stopRafSync();
          loadedClipKeyRef.current = null;
          setStatus('idle');
          setIsBuffering(false);
          setActiveWordRange(null);
        }
      };

      if (!useNeural) {
        setIsBuffering(false);
        const rawUri = currentVoiceURI.startsWith(DEVICE_VOICE_PREFIX)
          ? currentVoiceURI.slice(DEVICE_VOICE_PREFIX.length)
          : currentVoiceURI;
        speakWithDeviceVoice(index, rawUri, token, advanceToNext);
        return;
      }

      const isAlreadyCached = audioCacheRef.current.has(clipKey);
      const isStandbyReady = standbyClipKeyRef.current === clipKey && standbyAudioRef.current !== null;
      setIsBuffering(!isAlreadyCached && !isStandbyReady);

      // For cloud voices, start warming the next sentences immediately in parallel with sentence N.
      if (!isOrpheusVoiceId(currentVoiceURI)) {
        prefetchAhead(index, currentVoiceURI);
      }

      const playWithElement = (audio: HTMLAudioElement, objectUrl: string, reusedStandby: boolean) => {
        if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
          return;
        }
        if (!reusedStandby || audio.src !== objectUrl) {
          audio.src = objectUrl;
        }
        audio.playbackRate = rateRef.current;
        audio.preservesPitch = true;
        loadedClipKeyRef.current = clipKey;

        audio.onended = () => {
          if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
            return;
          }
          advanceToNext();
        };

        audio.onerror = () => {
          if (sessionTokenRef.current !== token) return;
          stopRafSync();
          setIsBuffering(false);
          setStatus('idle');
          setAudioError('Unable to play the generated narration clip.');
        };

        void audio
          .play()
          .then(() => {
            if (sessionTokenRef.current !== token) return;
            setIsBuffering(false);
            startHtmlAudioWordLoop(audio, sentence.text, token);
            prefetchAhead(index, currentVoiceURI);
          })
          .catch((err) => {
            if (sessionTokenRef.current !== token) return;
            stopRafSync();
            setIsBuffering(false);
            setStatus('idle');
            setActiveWordRange(null);
            setAudioError(
              formatApiErrorMessage(err, 'Could not play narration audio.')
            );
          });
      };

      // Instant gapless swap when the next sentence is already pre-decoded in the standby element.
      if (isStandbyReady && standbyAudioRef.current) {
        const cachedUrl = audioCacheRef.current.get(clipKey) ?? standbyAudioRef.current.src;
        const previousActive = audioElRef.current;
        audioElRef.current = standbyAudioRef.current;
        standbyAudioRef.current = previousActive;
        standbyClipKeyRef.current = null;
        if (standbyAudioRef.current) {
          standbyAudioRef.current.pause();
          standbyAudioRef.current.onended = null;
          standbyAudioRef.current.onerror = null;
        }
        playWithElement(audioElRef.current, cachedUrl, true);
        return;
      }

      void fetchNeuralClipUrl(sentence.text, currentVoiceURI)
        .then((objectUrl) => {
          if (sessionTokenRef.current !== token || statusRef.current !== 'playing') {
            return;
          }

          if (!audioElRef.current) {
            audioElRef.current = new Audio();
            audioElRef.current.preload = 'auto';
          }

          playWithElement(audioElRef.current, objectUrl, false);
        })
        .catch((err) => {
          if (sessionTokenRef.current !== token) return;
          stopRafSync();
          setIsBuffering(false);
          setStatus('idle');
          setActiveWordRange(null);
          const msg = formatApiErrorMessage(
            err,
            'Could not generate narration audio.'
          );
          setAudioError(msg);
        });
    },
    [
      cancelSpeechEngine,
      fetchNeuralClipUrl,
      prefetchAhead,
      speakWithDeviceVoice,
      startHtmlAudioWordLoop,
      stopRafSync,
    ]
  );

  const playFrom = useCallback(
    (index: number) => {
      if (sentencesRef.current.length === 0) return;
      const clamped = Math.max(0, Math.min(index, sentencesRef.current.length - 1));
      speakAtIndex(clamped, false);
    },
    [speakAtIndex]
  );

  const pause = useCallback(() => {
    sessionTokenRef.current += 1;
    clearTimers();
    setIsBuffering(false);
    if (isNeuralVoice(voiceURIRef.current) && audioElRef.current) {
      audioElRef.current.pause();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    statusRef.current = 'paused';
    setStatus('paused');
    onPauseRef.current?.();
  }, [clearTimers]);

  const stop = useCallback(() => {
    sessionTokenRef.current += 1;
    cancelSpeechEngine(true);
    setIsBuffering(false);
    statusRef.current = 'idle';
    setStatus('idle');
    setActiveWordRange(null);
  }, [cancelSpeechEngine]);

  const togglePlayPause = useCallback(() => {
    if (sentencesRef.current.length === 0) return;
    if (statusRef.current === 'playing') {
      pause();
    } else {
      speakAtIndex(activeIndexRef.current, statusRef.current === 'paused');
    }
  }, [pause, speakAtIndex]);

  const nextSentence = useCallback(() => {
    const list = sentencesRef.current;
    if (list.length === 0) return;
    const nextIdx = Math.min(list.length - 1, activeIndexRef.current + 1);
    if (statusRef.current === 'playing') {
      speakAtIndex(nextIdx, false);
    } else {
      stopHtmlAudio(true);
      setActiveIndex(nextIdx);
      setActiveWordRange(null);
    }
  }, [speakAtIndex, stopHtmlAudio]);

  const prevSentence = useCallback(() => {
    const list = sentencesRef.current;
    if (list.length === 0) return;
    const prevIdx = Math.max(0, activeIndexRef.current - 1);
    if (statusRef.current === 'playing') {
      speakAtIndex(prevIdx, false);
    } else {
      stopHtmlAudio(true);
      setActiveIndex(prevIdx);
      setActiveWordRange(null);
    }
  }, [speakAtIndex, stopHtmlAudio]);

  const selectSentence = useCallback(
    (index: number) => {
      const list = sentencesRef.current;
      if (index < 0 || index >= list.length) return;
      if (statusRef.current === 'playing') {
        speakAtIndex(index, false);
      } else {
        stopHtmlAudio(true);
        setActiveIndex(index);
        setActiveWordRange(null);
      }
    },
    [speakAtIndex, stopHtmlAudio]
  );

  const setRate = useCallback(
    (newRate: number) => {
      rateRef.current = newRate;
      setRateState(newRate);
      if (isNeuralVoice(voiceURIRef.current) && audioElRef.current) {
        audioElRef.current.playbackRate = newRate;
        audioElRef.current.preservesPitch = true;
      } else if (statusRef.current === 'playing') {
        speakAtIndex(activeIndexRef.current, false);
      }
    },
    [speakAtIndex]
  );

  const setVoice = useCallback(
    (voiceURI: string) => {
      userManuallyPickedVoiceRef.current = true;
      voiceURIRef.current = voiceURI;
      setSelectedVoiceURI(voiceURI);
      setAudioError(null);
      loadedClipKeyRef.current = null;
      if (statusRef.current === 'playing') {
        speakAtIndex(activeIndexRef.current, false);
      }
    },
    [speakAtIndex]
  );

  useEffect(() => {
    const cacheAtMount = audioCacheRef.current;
    return () => {
      sessionTokenRef.current += 1;
      prefetchRunIdRef.current += 1;
      cancelSpeechEngine(true);
      if (standbyAudioRef.current) {
        standbyAudioRef.current.pause();
        standbyAudioRef.current.onended = null;
        standbyAudioRef.current.onerror = null;
        standbyAudioRef.current = null;
        standbyClipKeyRef.current = null;
      }
      for (const url of cacheAtMount.values()) {
        URL.revokeObjectURL(url);
      }
      cacheAtMount.clear();
    };
  }, [cancelSpeechEngine]);

  return {
    status,
    isBuffering,
    audioError,
    clearError,
    activeIndex,
    activeWordRange,
    rate,
    voices,
    selectedVoiceURI,
    orpheusStatus,
    playFrom,
    pause,
    stop,
    togglePlayPause,
    nextSentence,
    prevSentence,
    selectSentence,
    setRate,
    setVoice,
  };
}
