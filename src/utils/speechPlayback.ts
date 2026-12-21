import {
  getTtsVoiceGender,
  resolveBrowserVoiceProfile,
  TtsVoiceName,
} from '../types/settings';

// Tiny valid silent WAV (44 bytes header + minimal silence) used to unlock HTMLAudioElement
// synchronously during a user click/tap so async audio.play() works on mobile & shared preview URLs.
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// Allows server failover from gemini-3.8-flash-lite-tts (fast 429) -> gemini-3.8-flash-tts (~2-6s per short chunk)
const TTS_CLIENT_TIMEOUT_MS = 18000;
const CLIENT_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const CLIENT_CACHE_MAX = 64;
// Keep chunks concise (~20-25s audio each) so Gemini TTS starts fast (~5-7s) and never times out
const SPEECH_CHUNK_MAX_CHARS = 360;

let sharedAudioElement: HTMLAudioElement | null = null;
let sharedAudioContext: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeBlobUrl: string | null = null;
let audioElementUnlocked = false;
let speechSynthUnlocked = false;
let clientQuotaCooldownUntilMs = 0;
let chromeKeepAliveTimer: number | null = null;
let activeSessionToken = 0;

const clientAudioCache = new Map<string, { audioBase64: string; mimeType: string }>();

function clearKeepAliveTimer() {
  if (chromeKeepAliveTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(chromeKeepAliveTimer);
    chromeKeepAliveTimer = null;
  }
}

function revokeActiveBlobUrl() {
  if (activeBlobUrl && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(activeBlobUrl);
    } catch {
      // ignore
    }
    activeBlobUrl = null;
  }
}

function stopActiveBufferSource() {
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore
    }
    activeBufferSource = null;
  }
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioContext;
}

function getSharedAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioElement) {
    sharedAudioElement = new Audio();
    sharedAudioElement.preload = 'auto';
    // Prevent mobile Safari fullscreen media takeover
    sharedAudioElement.setAttribute('playsinline', 'true');
  }
  return sharedAudioElement;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = window.atob(cleaned);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Call synchronously inside a click/tap handler before any async fetch.
 * Unlocks HTMLAudioElement, Web AudioContext, and Web Speech API on iOS Safari,
 * Android Chrome, and cross-origin shared preview URLs (*.run.app).
 */
export function unlockAudioForGesture(): void {
  if (typeof window === 'undefined') return;

  // 1. Unlock AudioContext synchronously during user gesture
  const ctx = getSharedAudioContext();
  if (ctx && ctx.state === 'suspended') {
    try {
      void ctx.resume().catch(() => {});
    } catch {
      // ignore
    }
  }

  // 2. Unlock reusable HTMLAudioElement once on first user gesture
  if (!audioElementUnlocked) {
    const audio = getSharedAudioElement();
    if (audio) {
      try {
        audio.src = SILENT_WAV_DATA_URI;
        audio.muted = true;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = false;
            audioElementUnlocked = true;
          }).catch(() => {
            audio.muted = false;
          });
        }
      } catch {
        audio.muted = false;
      }
    }
  }

  // 3. Prime Web Speech API voices & unstick paused state
  if ('speechSynthesis' in window) {
    try {
      const synth = window.speechSynthesis;
      synth.getVoices();
      if (synth.paused) {
        synth.resume();
      }
      // On iOS Safari / embedded WebViews, priming with a silent empty utterance
      // inside a user gesture unlocks later async fallback calls if ever needed.
      if (!speechSynthUnlocked && !synth.speaking && !synth.pending) {
        const prime = new SpeechSynthesisUtterance(' ');
        prime.volume = 0;
        prime.rate = 2;
        prime.onend = () => {
          speechSynthUnlocked = true;
        };
        prime.onerror = () => {
          speechSynthUnlocked = true;
        };
        synth.speak(prime);
        speechSynthUnlocked = true;
      }
    } catch {
      // ignore
    }
  }
}

export function warmUpBrowserVoices(): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return () => {};
  }
  try {
    window.speechSynthesis.getVoices();
    const handleVoicesChanged = () => {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // ignore
      }
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', handleVoicesChanged);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', handleVoicesChanged);
    };
  } catch {
    return () => {};
  }
}

export function stopAllSpeech(
  abortRef?: React.MutableRefObject<AbortController | null>
): void {
  activeSessionToken += 1;
  clearKeepAliveTimer();
  stopActiveBufferSource();

  if (abortRef?.current) {
    try {
      abortRef.current.abort();
    } catch {
      // ignore
    }
    abortRef.current = null;
  }

  if (sharedAudioElement) {
    try {
      sharedAudioElement.onended = null;
      sharedAudioElement.onerror = null;
      sharedAudioElement.pause();
      sharedAudioElement.currentTime = 0;
    } catch {
      // ignore
    }
  }
  revokeActiveBlobUrl();

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }
}

function waitBrieflyForVoices(
  maxWaitMs = 1200,
  targetBcp47?: string
): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const hasMatch = (voices: SpeechSynthesisVoice[]) => {
    if (voices.length === 0) return false;
    if (!targetBcp47) return true;
    const prefix = String(targetBcp47).trim().replace(/_/g, '-').toLowerCase().split('-')[0];
    const altPrefix = prefix === 'cmn' ? 'zh' : prefix;
    return voices.some((v) => {
      const vl = String(v.lang || '').replace(/_/g, '-').toLowerCase();
      return vl.startsWith(prefix) || vl.startsWith(altPrefix);
    });
  };
  try {
    const existing = window.speechSynthesis.getVoices() || [];
    if (hasMatch(existing)) return Promise.resolve(existing);
  } catch {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', onChanged);
      } catch {
        // ignore
      }
      try {
        resolve(window.speechSynthesis.getVoices() || []);
      } catch {
        resolve([]);
      }
    };
    const onChanged = () => {
      try {
        const loaded = window.speechSynthesis.getVoices() || [];
        if (hasMatch(loaded)) finish();
      } catch {
        finish();
      }
    };
    const timer = window.setTimeout(finish, maxWaitMs);
    try {
      window.speechSynthesis.addEventListener?.('voiceschanged', onChanged);
    } catch {
      finish();
    }
  });
}

function splitTextForSpeech(rawText: string, maxChars = SPEECH_CHUNK_MAX_CHARS): string[] {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxChars) {
    const windowSlice = remaining.slice(0, maxChars);
    let cut = Math.max(
      windowSlice.lastIndexOf('. '),
      windowSlice.lastIndexOf('! '),
      windowSlice.lastIndexOf('? '),
      windowSlice.lastIndexOf('؛ '),
      windowSlice.lastIndexOf('。'),
      windowSlice.lastIndexOf('; ')
    );
    if (cut < maxChars * 0.4) {
      cut = windowSlice.lastIndexOf(', ');
    }
    if (cut < maxChars * 0.4) {
      cut = windowSlice.lastIndexOf(' ');
    }
    if (cut <= 0) cut = maxChars;
    const piece = remaining.slice(0, cut + 1).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cut + 1).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export interface BrowserFallbackInfo {
  voiceName?: string;
  usedPitchShiftFallback: boolean;
  isMaleRequested: boolean;
}

export interface SpeakTextOptions {
  text: string;
  bcp47: string;
  voice: TtsVoiceName;
  rate: number;
  abortRef: React.MutableRefObject<AbortController | null>;
  onLoading?: () => void;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
  onProgress?: (currentChunk: number, totalChunks: number) => void;
  onBrowserFallbackInfo?: (info: BrowserFallbackInfo) => void;
}

function playSingleChunkWithBrowserSpeech(
  chunkText: string,
  opts: SpeakTextOptions,
  token: number,
  skipVoiceWait: boolean,
  isFirstChunk: boolean
): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (isFirstChunk) {
        opts.onError?.("La synthèse vocale n'est pas prise en charge sur ce navigateur.");
      }
      resolve(false);
      return;
    }

    const runSpeak = () => {
      if (token !== activeSessionToken) {
        resolve(false);
        return;
      }

      const synth = window.speechSynthesis;
      const profile = resolveBrowserVoiceProfile(opts.bcp47, opts.voice);
      const isMaleRequested = getTtsVoiceGender(opts.voice) === 'male';

      if (isFirstChunk) {
        opts.onBrowserFallbackInfo?.({
          voiceName: profile.voice?.name,
          usedPitchShiftFallback: profile.usedPitchShiftFallback,
          isMaleRequested,
        });
      }

      const startUtterance = (allowRetrySimple: boolean) => {
        if (token !== activeSessionToken) {
          resolve(false);
          return;
        }

        const normalizedTargetLang = String(opts.bcp47 || 'fr-FR').trim().replace(/_/g, '-');
        const utterance = new SpeechSynthesisUtterance(chunkText.slice(0, 2600));
        if (allowRetrySimple && profile.voice) {
          utterance.voice = profile.voice;
          // Keep normalized target language so devices never switch to an English accent
          const voiceLang = String(profile.voice.lang || '').replace(/_/g, '-');
          const targetPrefix = normalizedTargetLang.toLowerCase().split('-')[0];
          const altPrefix = targetPrefix === 'cmn' ? 'zh' : targetPrefix;
          const voiceLower = voiceLang.toLowerCase();
          utterance.lang =
            voiceLower.startsWith(targetPrefix) || voiceLower.startsWith(altPrefix)
              ? voiceLang
              : normalizedTargetLang;
          utterance.pitch = profile.pitch;
          utterance.rate = Math.min(1.6, Math.max(0.6, opts.rate * profile.rateMultiplier));
        } else {
          utterance.lang = normalizedTargetLang;
          utterance.pitch = profile.usedPitchShiftFallback ? profile.pitch : 1.0;
          utterance.rate = Math.min(1.6, Math.max(0.6, opts.rate));
        }

        let finished = false;
        // Safety guard for mobile/Chromium engines that occasionally drop utterance.onend on long reads
        const estimatedMs = Math.max(15000, Math.min(90000, chunkText.length * 140));
        let safetyTimer: number | null = window.setTimeout(() => {
          finish(true);
        }, estimatedMs);

        const clearSafetyTimer = () => {
          if (safetyTimer !== null) {
            window.clearTimeout(safetyTimer);
            safetyTimer = null;
          }
        };

        const finish = (ok: boolean) => {
          if (finished) return;
          finished = true;
          clearSafetyTimer();
          clearKeepAliveTimer();
          resolve(ok);
        };

        utterance.onstart = () => {
          if (token !== activeSessionToken) return;
          opts.onStart?.();
          clearKeepAliveTimer();
          // Work around Chrome stopping utterances longer than ~15s silently
          chromeKeepAliveTimer = window.setInterval(() => {
            if (token !== activeSessionToken) {
              clearKeepAliveTimer();
              return;
            }
            try {
              if (synth.speaking && !synth.paused) {
                synth.pause();
                synth.resume();
              }
            } catch {
              clearKeepAliveTimer();
            }
          }, 10000);
        };

        utterance.onend = () => finish(true);
        utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
          if (token !== activeSessionToken) {
            finish(false);
            return;
          }
          if (ev?.error === 'canceled' || ev?.error === 'interrupted') {
            finish(false);
            return;
          }
          // Retry once with plain language utterance if a device rejected the chosen voice/pitch
          if (allowRetrySimple) {
            try {
              if (synth.speaking || synth.pending) synth.cancel();
            } catch {
              // ignore
            }
            window.setTimeout(() => startUtterance(false), 60);
            return;
          }
          opts.onError?.('Impossible de lancer la lecture vocale sur cet appareil.');
          finish(false);
        };

        try {
          if (synth.paused) synth.resume();
          opts.onStart?.();
          synth.speak(utterance);
          if (synth.paused) synth.resume();
        } catch {
          if (allowRetrySimple) {
            window.setTimeout(() => startUtterance(false), 60);
          } else {
            opts.onError?.('Impossible de lancer la lecture vocale sur cet appareil.');
            finish(false);
          }
        }
      };

      try {
        const wasBusy = synth.speaking || synth.pending;
        if (wasBusy) {
          synth.cancel();
          window.setTimeout(() => startUtterance(true), 60);
        } else {
          startUtterance(true);
        }
      } catch {
        startUtterance(false);
      }
    };

    if (skipVoiceWait) {
      runSpeak();
      return;
    }

    let hasTargetVoiceNow = false;
    try {
      const currentVoices = window.speechSynthesis.getVoices() || [];
      const prefix = String(opts.bcp47 || 'fr-FR').trim().replace(/_/g, '-').toLowerCase().split('-')[0];
      const altPrefix = prefix === 'cmn' ? 'zh' : prefix;
      hasTargetVoiceNow = currentVoices.some((v) => {
        const vl = String(v.lang || '').replace(/_/g, '-').toLowerCase();
        return vl.startsWith(prefix) || vl.startsWith(altPrefix);
      });
    } catch {
      hasTargetVoiceNow = false;
    }

    if (hasTargetVoiceNow) {
      runSpeak();
    } else {
      void waitBrieflyForVoices(1200, opts.bcp47).then(runSpeak);
    }
  });
}

async function playWithAudioContext(
  audioBase64: string,
  rate: number,
  token: number,
  onStart: () => void
): Promise<boolean> {
  const ctx = getSharedAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const arrayBuf = base64ToArrayBuffer(audioBase64);
    const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));
    if (token !== activeSessionToken) return false;

    stopActiveBufferSource();
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Math.min(2, Math.max(0.5, rate));
    source.connect(ctx.destination);
    activeBufferSource = source;

    return await new Promise<boolean>((resolve) => {
      source.onended = () => {
        if (activeBufferSource === source) {
          activeBufferSource = null;
        }
        resolve(token === activeSessionToken);
      };
      onStart();
      source.start(0);
    });
  } catch {
    return false;
  }
}

/**
 * Plays a single base64 WAV clip to completion, trying Blob URL HTMLAudioElement first,
 * then data URI HTMLAudioElement, then Web AudioContext decodeAudioData as fallback.
 */
async function playBase64AudioToEnd(
  audioBase64: string,
  mimeType: string,
  rate: number,
  token: number,
  onStart: () => void
): Promise<boolean> {
  const audio = getSharedAudioElement();

  if (audio) {
    const attemptSources: string[] = [];
    let createdBlobUrl: string | null = null;
    try {
      const arrayBuf = base64ToArrayBuffer(audioBase64);
      const blob = new Blob([arrayBuf], { type: mimeType || 'audio/wav' });
      createdBlobUrl = URL.createObjectURL(blob);
      revokeActiveBlobUrl();
      activeBlobUrl = createdBlobUrl;
      attemptSources.push(createdBlobUrl);
    } catch {
      // Fallback to data URI below
    }
    attemptSources.push(`data:${mimeType || 'audio/wav'};base64,${audioBase64}`);

    for (const src of attemptSources) {
      if (token !== activeSessionToken) return false;
      const result = await new Promise<'completed' | 'failed'>((resolve) => {
        let settled = false;
        const finish = (status: 'completed' | 'failed') => {
          if (settled) return;
          settled = true;
          audio.onended = null;
          audio.onerror = null;
          resolve(status);
        };

        try {
          audio.onended = () => finish('completed');
          audio.onerror = () => finish('failed');
          audio.pause();
          audio.src = src;
          audio.muted = false;
          audio.playbackRate = Math.min(2, Math.max(0.5, rate));

          const p = audio.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (token !== activeSessionToken) {
                audio.pause();
                finish('failed');
                return;
              }
              audioElementUnlocked = true;
              onStart();
            }).catch(() => {
              finish('failed');
            });
          } else {
            onStart();
          }
        } catch {
          finish('failed');
        }
      });

      if (result === 'completed') {
        return true;
      }
      if (token !== activeSessionToken) return false;
    }
  }

  // Fallback: Web AudioContext buffer playback (works in stricter mobile/iframe environments)
  return playWithAudioContext(audioBase64, rate, token, onStart);
}

async function fetchStudioTtsClip(
  text: string,
  bcp47: string,
  voice: TtsVoiceName,
  abortRef: React.MutableRefObject<AbortController | null>,
  token: number
): Promise<{ audioBase64: string; mimeType: string } | { quotaExceeded: true; retryMs: number } | null> {
  const cacheKey = `${voice}|${bcp47}|${text.slice(0, 600)}|${text.length}`;
  const cached = clientAudioCache.get(cacheKey);
  if (cached) return cached;

  if (Date.now() < clientQuotaCooldownUntilMs) {
    return {
      quotaExceeded: true,
      retryMs: Math.max(1000, clientQuotaCooldownUntilMs - Date.now()),
    };
  }

  const controller = new AbortController();
  abortRef.current = controller;
  const timeoutId = window.setTimeout(() => controller.abort(), TTS_CLIENT_TIMEOUT_MS);

  try {
    const resp = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      signal: controller.signal,
      body: JSON.stringify({
        text,
        language: bcp47,
        voice,
      }),
    });
    window.clearTimeout(timeoutId);

    if (token !== activeSessionToken || controller.signal.aborted) return null;

    const contentType = resp.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await resp.json().catch(() => ({}))
      : {};

    if (
      resp.status === 429 ||
      data?.reason === 'quota_exceeded' ||
      resp.status === 504 ||
      data?.fallbackRecommended === true
    ) {
      const defaultCooldownMs =
        resp.status === 429 || data?.reason === 'quota_exceeded'
          ? CLIENT_QUOTA_COOLDOWN_MS
          : 60 * 1000;
      const serverRetryMs =
        typeof data?.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
          ? Math.min(data.retryAfterSeconds * 1000, CLIENT_QUOTA_COOLDOWN_MS)
          : defaultCooldownMs;
      clientQuotaCooldownUntilMs = Date.now() + serverRetryMs;
      return { quotaExceeded: true, retryMs: serverRetryMs };
    }

    if (!resp.ok || !data?.success || !data?.audioBase64) {
      return null;
    }

    if (clientAudioCache.size >= CLIENT_CACHE_MAX) {
      const oldest = clientAudioCache.keys().next().value;
      if (oldest) clientAudioCache.delete(oldest);
    }
    const entry = {
      audioBase64: data.audioBase64,
      mimeType: data.mimeType || 'audio/wav',
    };
    clientAudioCache.set(cacheKey, entry);
    return entry;
  } catch {
    window.clearTimeout(timeoutId);
    // Do not set a global cooldown on a single transient chunk timeout so remaining chunks still get studio audio
    return null;
  } finally {
    if (abortRef.current === controller) {
      abortRef.current = null;
    }
  }
}

/**
 * Smart speech playback designed to work reliably on both desktop dev URLs
 * AND mobile/shared Cloud Run preview URLs:
 * 1. Unlocks HTMLAudioElement, AudioContext, and speechSynthesis synchronously on tap.
 * 2. Splits long texts (e.g. full Market Analysis reports) into seamless sequential chunks.
 * 3. Uses studio Gemini TTS via /api/tts (with automatic lite -> flash failover + cache).
 * 4. Plays WAV via Blob URL HTMLAudioElement, falling back to AudioContext if needed.
 * 5. Falls back smoothly to browser speech with gender/pitch matching if studio TTS is unavailable.
 */
export async function speakTextSmart(opts: SpeakTextOptions): Promise<void> {
  const cleanText = (opts.text || '').trim();
  if (!cleanText) return;

  unlockAudioForGesture();
  stopAllSpeech(opts.abortRef);
  const token = activeSessionToken;

  const chunks = splitTextForSpeech(cleanText);
  if (chunks.length === 0) return;

  let startedAny = false;
  const markStart = () => {
    if (!startedAny) {
      startedAny = true;
    }
    opts.onStart?.();
  };

  // Fast path: if studio TTS is already in cooldown, speak immediately inside the gesture
  if (Date.now() < clientQuotaCooldownUntilMs) {
    for (let i = 0; i < chunks.length; i += 1) {
      if (token !== activeSessionToken) return;
      opts.onProgress?.(i + 1, chunks.length);
      await playSingleChunkWithBrowserSpeech(chunks[i], opts, token, i === 0, i === 0);
    }
    if (token === activeSessionToken) opts.onEnd?.();
    return;
  }

  // Prefetch next chunk in parallel while the current chunk is playing for gapless long reports
  const dummyAbortRef: React.MutableRefObject<AbortController | null> = { current: null };
  let nextPrefetch: Promise<
    { audioBase64: string; mimeType: string } | { quotaExceeded: true; retryMs: number } | null
  > | null = null;

  for (let i = 0; i < chunks.length; i += 1) {
    if (token !== activeSessionToken) return;
    opts.onProgress?.(i + 1, chunks.length);

    const cacheKey = `${opts.voice}|${opts.bcp47}|${chunks[i].slice(0, 600)}|${chunks[i].length}`;
    if (!nextPrefetch && !clientAudioCache.has(cacheKey) && i === 0) {
      opts.onLoading?.();
    }

    const clip = nextPrefetch
      ? await nextPrefetch
      : await fetchStudioTtsClip(chunks[i], opts.bcp47, opts.voice, opts.abortRef, token);
    nextPrefetch = null;

    if (token !== activeSessionToken) return;

    // Start prefetching chunk i+1 immediately while chunk i plays (only if studio quota is healthy)
    if (
      i + 1 < chunks.length &&
      Date.now() >= clientQuotaCooldownUntilMs &&
      !(clip && 'quotaExceeded' in clip)
    ) {
      nextPrefetch = fetchStudioTtsClip(
        chunks[i + 1],
        opts.bcp47,
        opts.voice,
        dummyAbortRef,
        token
      );
    }

    if (clip && 'audioBase64' in clip) {
      const played = await playBase64AudioToEnd(
        clip.audioBase64,
        clip.mimeType,
        opts.rate,
        token,
        markStart
      );
      if (played) continue;
      if (token !== activeSessionToken) return;
    }

    // Studio clip unavailable or blocked on this device -> fallback to browser voice and continue remaining chunks
    await playSingleChunkWithBrowserSpeech(chunks[i], opts, token, false, i === 0);
  }

  if (token === activeSessionToken) {
    opts.onEnd?.();
  }
}
