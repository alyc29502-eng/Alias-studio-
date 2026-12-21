import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type, FunctionDeclaration } from '@google/genai';
import { PDFDocument } from 'pdf-lib';
import mammoth from 'mammoth';
import { createServer as createViteServer } from 'vite';
import { createProfessionalBook, ensureValidatedBookQualityAndRepair } from './src/engine/bookEngine';
import { buildBookSpecification, orientBookTypeFromSubject } from './src/engine/bookSpecification';
import { planBookEditorial } from './src/engine/editorialPlanner';
import { generateDomainChapterAI, generateChapterBatchAI, ContinuityContext, recordChapterIntoContinuity } from './src/engine/chapterGenerator';
import { conductBackgroundWebResearch } from './src/engine/webResearchEngine';
import { analyzeMarketOpportunityFree } from './src/engine/freeMarketIntelEngine';
import { findHighTicketBookEstimates } from './src/engine/highTicketBookEstimator';
import { generateCoverArtBrief } from './src/engine/coverArtDirector';
import {
  callGeminiWithResilience,
  generateEbookSubsectionWithGroq,
  getCoexistenceStatus,
  getCoexistingAiKeySlots,
  getConfiguredGemmaModel,
  safeParseLlmJson,
} from './src/engine/geminiResilience';
import { Book, BookType, IllustrationMode, LayoutTemplate, TextDensity, VisualStyle, WritingStyle } from './src/types/book';
import { AiAppAction, AiBookOpenMode, AppTab } from './src/types/aiActions';
import { buildPersuasiveSalesDescription } from './src/utils/salesDescriptionBuilder';
import { estimateDefaultBookStructure, estimateVerbatimBookStructure } from './src/utils/structureEstimator';
import { analyzeVerbatimTextStats } from './src/engine/verbatimBookBuilder';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));

// Initialize primary Gemini Client (coexists dynamically with GEMMA_API_KEY + gemma-4-26b-a4b-it and GROQ_API_KEY)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || process.env.GEMMA_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini TTS (gemini-3.8-flash-lite-tts) & Transcription (gemini-3.5-transcribe)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || process.env.GEMMA_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const coexistenceBoot = getCoexistenceStatus();
console.log(
  `[ALIAS AI Coexistence] Active keys: ${coexistenceBoot.activeKeyCount} (Gemini=${coexistenceBoot.hasGeminiKey}, Gemma=${coexistenceBoot.hasGemmaKey}, Groq=${coexistenceBoot.hasGroqKey}, GemmaModel=${coexistenceBoot.gemmaModel}, GroqModel=${coexistenceBoot.groqModel})`
);

import { readFileSync } from 'fs';

const AI_HORDE_BASE_URL = 'https://aihorde.net';
const AI_HORDE_CLIENT_AGENT = 'MonApp:1.0:contact@monapp.com';

function sanitizeApiKeyCandidate(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^['"`\s]+|['"`\s]+$/g, '').trim();
  if (
    !cleaned ||
    cleaned === 'MY_AI_HORDE_API_KEY' ||
    cleaned.toLowerCase().includes('votre_cle') ||
    cleaned.toLowerCase().includes('placeholder')
  ) {
    return '';
  }
  return cleaned;
}

function readEnvVarFromLocalDotEnv(varName: string): string {
  try {
    const envPath = path.resolve(__dirname, '.env');
    const content = readFileSync(envPath, 'utf8');
    const parsed = dotenv.parse(content);
    return sanitizeApiKeyCandidate(parsed?.[varName]);
  } catch {
    return '';
  }
}

let cachedVerifiedAiHordeKey: string | null = null;
const nanoBananaKeyCooldownUntil = new Map<string, number>();
const textModelCooldownUntil = new Map<string, number>();
let nanoBananaRoundRobinIdx = 0;

const refinedPromptCache = new Map<string, string>();
const REFINED_PROMPT_CACHE_MAX = 250;

let cachedAiHordeModels: { fetchedAt: number; models: Array<{ name: string; count: number; eta: number; queued: number }> } | null = null;
let aiHordeSubmitChain: Promise<void> = Promise.resolve();
let lastAiHordeSubmitAt = 0;

function getNanoBananaKeyCandidates(): string[] {
  const candidates: string[] = [];
  const pushUnique = (val: string) => {
    if (val && !candidates.includes(val)) candidates.push(val);
  };
  pushUnique(sanitizeApiKeyCandidate(process.env.NANO_BANANA_API_KEY));
  pushUnique(readEnvVarFromLocalDotEnv('NANO_BANANA_API_KEY'));
  pushUnique(sanitizeApiKeyCandidate(process.env.GEMINI_API_KEY));
  pushUnique(readEnvVarFromLocalDotEnv('GEMINI_API_KEY'));
  pushUnique(sanitizeApiKeyCandidate(process.env.GEMINI_API_KEY_2));
  pushUnique(readEnvVarFromLocalDotEnv('GEMINI_API_KEY_2'));
  return candidates;
}

function getRotatedNanoBananaKeys(): string[] {
  const all = getNanoBananaKeyCandidates();
  if (all.length <= 1) return all;
  const start = nanoBananaRoundRobinIdx % all.length;
  nanoBananaRoundRobinIdx = (nanoBananaRoundRobinIdx + 1) % all.length;
  return [...all.slice(start), ...all.slice(0, start)];
}

function getAiHordeKeyCandidates(): string[] {
  const candidates: string[] = [];
  const pushUnique = (val: string) => {
    if (val && !candidates.includes(val)) candidates.push(val);
  };
  if (cachedVerifiedAiHordeKey) pushUnique(cachedVerifiedAiHordeKey);
  pushUnique(sanitizeApiKeyCandidate(process.env.AI_HORDE_API_KEY));
  pushUnique(readEnvVarFromLocalDotEnv('AI_HORDE_API_KEY'));
  pushUnique('0000000000');
  return candidates;
}

function getAiHordeApiKey(): string {
  return getAiHordeKeyCandidates()[0] || '0000000000';
}

function getAiHordeHeaders(includeJsonContentType = true, explicitKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: explicitKey || getAiHordeApiKey(),
    'Client-Agent': AI_HORDE_CLIENT_AGENT,
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

let cachedAiHordeProfile: { fetchedAt: number; kudos: number; concurrency: number } | null = null;

async function getAiHordeAccountProfile(): Promise<{ kudos: number; concurrency: number }> {
  const now = Date.now();
  if (cachedAiHordeProfile && now - cachedAiHordeProfile.fetchedAt < 180_000) {
    return { kudos: cachedAiHordeProfile.kudos, concurrency: cachedAiHordeProfile.concurrency };
  }
  const key = getAiHordeApiKey();
  if (!key || key === '0000000000') {
    return { kudos: 15, concurrency: 2 };
  }
  try {
    const resp = await fetch(`${AI_HORDE_BASE_URL}/api/v2/find_user`, {
      headers: { apikey: key, 'Client-Agent': AI_HORDE_CLIENT_AGENT },
      signal: AbortSignal.timeout(2500),
    });
    if (resp.ok) {
      const data: any = await resp.json().catch(() => ({}));
      const kudos = Number(data?.kudos ?? 25);
      const concurrency = Number(data?.concurrency ?? 3);
      cachedAiHordeProfile = { fetchedAt: now, kudos, concurrency };
      return { kudos, concurrency };
    }
  } catch {
    // Keep conservative default on transient failure
  }
  return { kudos: 25, concurrency: 3 };
}

function snapDimensionTo64(val: number, fallback = 448): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 256) return fallback;
  const clamped = Math.min(576, Math.max(384, n));
  return Math.round(clamped / 64) * 64;
}

async function scheduleAiHordeSubmit<T>(fn: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    const gap = Date.now() - lastAiHordeSubmitAt;
    if (gap < 530) {
      await new Promise((resolve) => setTimeout(resolve, 530 - gap));
    }
    lastAiHordeSubmitAt = Date.now();
    return fn();
  };
  const next = aiHordeSubmitChain.then(run, run);
  aiHordeSubmitChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function getFastAiHordeModelPools(): Promise<{
  sd15Photoreal: string[];
  sdxlPhotoreal: string[];
  fluxTurbo: string[];
}> {
  const now = Date.now();
  if (!cachedAiHordeModels || now - cachedAiHordeModels.fetchedAt > 75_000) {
    try {
      const resp = await fetch(`${AI_HORDE_BASE_URL}/api/v2/status/models?type=image`, {
        headers: { 'Client-Agent': AI_HORDE_CLIENT_AGENT },
        signal: AbortSignal.timeout(3000),
      });
      if (resp.ok) {
        const json = await resp.json().catch(() => []);
        if (Array.isArray(json)) {
          cachedAiHordeModels = {
            fetchedAt: now,
            models: json
              .filter((m: any) => m && typeof m.name === 'string' && Number(m.count) >= 1)
              .map((m: any) => ({
                name: m.name,
                count: Number(m.count || 0),
                eta: Number(m.eta ?? 999),
                queued: Number(m.queued ?? 0),
              })),
          };
        }
      }
    } catch {
      // Keep prior cache or deterministic fallback
    }
  }

  // Strictly photorealistic SD1.5 models (~6-8 kudos, ~9-12s generation) — zero cartoon/anime/3D
  const sd15Pool = [
    'AbsoluteReality',
    'epiCRealism',
    'CyberRealistic',
    "ICBINP - I Can't Believe It's Not Photography",
    'majicMIX realistic',
    'Analog Madness',
    'Realism Engine',
    'Photon',
    'Edge Of Realism',
    'PerfectDeliberate',
    'Deliberate 3.0',
    'Deliberate',
    'Dreamshaper',
  ];
  const sdxlPool = [
    'AlbedoBase XL (SDXL)',
    'AlbedoBase XL 3.1',
    'RealVisXL',
    'Juggernaut XL',
  ];
  const fluxPool = [
    'Flux.1-Schnell fp8 (Compact)',
    'Krea2-Turbo_fp8',
    'Z-Image-Turbo',
  ];

  const live = cachedAiHordeModels?.models || [];
  const rankPool = (pool: string[], fallback: string[], limit: number) => {
    if (live.length === 0) return fallback;
    const matched = live
      .filter((m) => pool.includes(m.name) && m.queued < 950_000_000)
      .sort((a, b) => a.eta - b.eta || a.queued - b.queued)
      .slice(0, limit)
      .map((m) => m.name);
    return matched.length > 0 ? matched : fallback;
  };

  return {
    sd15Photoreal: rankPool(sd15Pool, ['AbsoluteReality', 'epiCRealism', 'CyberRealistic', 'Dreamshaper', 'Deliberate'], 6),
    sdxlPhotoreal: rankPool(sdxlPool, ['AlbedoBase XL (SDXL)', 'RealVisXL'], 3),
    fluxTurbo: rankPool(fluxPool, [], 2),
  };
}

async function cancelAiHordeJobById(jobId: string, explicitKey?: string): Promise<void> {
  if (!jobId) return;
  try {
    await fetch(`${AI_HORDE_BASE_URL}/api/v2/generate/status/${encodeURIComponent(jobId)}`, {
      method: 'DELETE',
      headers: getAiHordeHeaders(false, explicitKey),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Best effort cleanup
  }
}

async function submitAiHordeAsyncWithFallback(
  prompt: string,
  dims?: { width?: number; height?: number; style?: string }
): Promise<{
  ok: boolean;
  status: number;
  data: any;
  usedKey: string;
}> {
  const candidates = getAiHordeKeyCandidates();
  let lastStatus = 502;
  let lastData: any = {};
  let lastKey = candidates[0] || '0000000000';
  const width = snapDimensionTo64(dims?.width || 448, 448);
  const height = snapDimensionTo64(dims?.height || 448, 448);
  const [{ sd15Photoreal, sdxlPhotoreal, fluxTurbo }, account] = await Promise.all([
    getFastAiHordeModelPools(),
    getAiHordeAccountProfile(),
  ]);

  const strictNoDraw3dNeg =
    'drawing, illustration, painting, watercolor, sketch, cartoon, anime, manga, comic, 3d render, cgi, blender, unreal engine, octane render, digital art, vector art, blurry, out of focus, distorted, deformed, low quality, text, letters, watermark, signature, logo';
  const hordePrompt = prompt.includes('###')
    ? prompt.slice(0, 990)
    : `${prompt.slice(0, 760)} ### ${strictNoDraw3dNeg}`;

  const compactW = width > height ? 448 : width < height ? 384 : 448;
  const compactH = width > height ? 384 : width < height ? 448 : 384;
  const ultraLightW = width > height ? 384 : 384;
  const ultraLightH = width > height ? 320 : height > width ? 448 : 384;

  // Put fast low-kudos (6-8 kudos, ~10s) SD1.5 photorealistic workers FIRST so 3 concurrent jobs stay well under kudos cap
  const attemptProfiles: Array<{
    w: number;
    h: number;
    steps: number;
    cfg: number;
    sampler: string;
    karras: boolean;
    models: string[];
  }> = [
    {
      w: width,
      h: height,
      steps: 8,
      cfg: 5.5,
      sampler: 'k_euler',
      karras: false,
      models: sd15Photoreal,
    },
    {
      w: compactW,
      h: compactH,
      steps: 7,
      cfg: 5.5,
      sampler: 'k_euler',
      karras: false,
      models: sd15Photoreal,
    },
    {
      w: ultraLightW,
      h: ultraLightH,
      steps: 6,
      cfg: 5.5,
      sampler: 'k_euler',
      karras: false,
      models: sd15Photoreal,
    },
  ];

  // Only include heavier SDXL/Flux fallback when user has enough kudos or SD1.5 fails
  if (sdxlPhotoreal.length > 0) {
    attemptProfiles.push({
      w: compactW,
      h: compactH,
      steps: 8,
      cfg: 5.5,
      sampler: 'k_euler',
      karras: false,
      models: sdxlPhotoreal,
    });
  }
  if (account.kudos >= 60 && fluxTurbo.length > 0) {
    attemptProfiles.push({
      w: compactW,
      h: compactH,
      steps: 4,
      cfg: 1,
      sampler: 'k_euler',
      karras: false,
      models: fluxTurbo,
    });
  }

  for (const keyCandidate of candidates) {
    lastKey = keyCandidate;
    for (const prof of attemptProfiles) {
      let respStatus = 502;
      let respData: any = {};

      for (let rateAttempt = 0; rateAttempt < 3; rateAttempt++) {
        const payload: any = {
          prompt: hordePrompt,
          models: prof.models,
          params: {
            width: prof.w,
            height: prof.h,
            steps: prof.steps,
            cfg_scale: prof.cfg,
            sampler_name: prof.sampler,
            karras: prof.karras,
          },
          trusted_workers: false,
          nsfw: false,
        };

        const result = await scheduleAiHordeSubmit(async () => {
          const resp = await fetch(`${AI_HORDE_BASE_URL}/api/v2/generate/async`, {
            method: 'POST',
            headers: getAiHordeHeaders(true, keyCandidate),
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(9000),
          });
          const data: any = await resp.json().catch(() => ({}));
          return { ok: resp.ok, status: resp.status, data };
        });

        respStatus = result.status;
        respData = result.data;
        lastStatus = respStatus;
        lastData = respData;

        if (result.ok && respData?.id) {
          cachedVerifiedAiHordeKey = keyCandidate;
          return { ok: true, status: respStatus, data: respData, usedKey: keyCandidate };
        }

        if (respStatus === 429) {
          await new Promise((resolve) => setTimeout(resolve, 900 * (rateAttempt + 1)));
          continue;
        }
        break;
      }

      const msg = String(respData?.message || '').toLowerCase();
      const isKudosUpfront = respStatus === 403 && (respData?.rc === 'KudosUpfront' || msg.includes('kudos'));
      if (isKudosUpfront) {
        continue;
      }

      const isBadKey =
        respStatus === 401 ||
        respStatus === 403 ||
        respStatus === 404 ||
        respData?.rc === 'UserNotFound' ||
        msg.includes('no user matching') ||
        msg.includes('api key');

      if (isBadKey) {
        console.warn(
          `[ALIAS AI Horde] Key candidate rejected (${respStatus}: ${respData?.message || 'invalid'}), trying fallback key...`
        );
        if (cachedVerifiedAiHordeKey === keyCandidate) {
          cachedVerifiedAiHordeKey = null;
        }
        break;
      }

      break;
    }
  }

  return { ok: false, status: lastStatus, data: lastData, usedKey: lastKey };
}

// Temporary cooldown timestamp after AI Horde rate-limit or network unavailability
let imageQuotaCooldownUntil = 0;

function isImageGenerationOnCooldown(): boolean {
  return Date.now() < imageQuotaCooldownUntil;
}

function sanitizeAiHordePrompt(rawPrompt: string, _style?: string): string {
  let negativeCue = '';
  const negMatch = (rawPrompt || '').match(/\[Negative prompt:([^\]]*)\]/i);
  if (negMatch?.[1]) {
    negativeCue = negMatch[1].trim();
  }
  const cleaned = (rawPrompt || '')
    .replace(/\[Negative prompt:[^\]]*\]/gi, '')
    .replace(/###[\s\S]*$/g, '')
    .replace(/\b(Book subject|Targeted section|Exact scene from passage|Section|Scene excerpt|Character continuity)\s*:\s*/gi, '')
    .replace(/\b(oil painting|watercolor|storybook illustration|vector diagram|3D render|3d_cinematic|concept art|cartoon|manga|anime|digital art|illustration_jeunesse|peinture|aquarelle)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const styleCue =
    'ultra-realistic raw DSLR photograph, shot on 35mm full-frame camera, real-world natural textures, authentic lighting, sharp focus';
  const combinedNegative = [
    negativeCue,
    'drawing, illustration, painting, watercolor, sketch, cartoon, anime, manga, 3d render, cgi, blender, digital art, vector, blurry, distorted, deformed, text, letters, words, watermark, signature, logo',
  ]
    .filter(Boolean)
    .join(', ');
  return `${cleaned.slice(0, 660)}, ${styleCue}`.slice(0, 780) + ` ### ${combinedNegative.slice(0, 200)}`;
}

interface ImageContextMeta {
  subject?: string;
  sectionTitle?: string;
  passageContext?: string;
  characterDetails?: string;
  bookType?: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
}

function buildTargetedEditorialPrompt(
  rawPrompt: string,
  _style?: string,
  ctx?: ImageContextMeta
): string {
  const baseClean = (rawPrompt || '')
    .replace(/\[Negative prompt:[^\]]*\]/gi, '')
    .replace(/###[\s\S]*$/g, '')
    .replace(/\b(Book subject|Targeted section|Exact scene from passage|Section|Scene excerpt|Character continuity|Visual intention)\s*:\s*/gi, '')
    .replace(/\b(oil painting|watercolor|storybook illustration|vector diagram|3D render|concept art|cartoon|manga|anime|digital art)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const parts: string[] = [];
  if (ctx?.passageContext) {
    const cleanPassage = ctx.passageContext
      .replace(/^#{1,4}\s+[^\n]*\n?/gm, '')
      .replace(/\*\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);
    if (cleanPassage) {
      parts.push(cleanPassage);
    }
  }
  if (baseClean && (!parts[0] || !parts[0].toLowerCase().includes(baseClean.slice(0, 24).toLowerCase()))) {
    parts.push(baseClean);
  }
  if (ctx?.characterDetails) {
    parts.push(ctx.characterDetails.trim().slice(0, 200));
  }
  if (ctx?.subject && parts.join(' ').length < 60) {
    parts.push(ctx.subject.trim());
  }

  parts.push(
    'ultra-realistic raw DSLR real-life photograph, shot on 35mm lens, true skin and material textures, natural daylight, sharp focus, NOT a drawing, NOT 3D CGI, zero text'
  );

  return parts.join(', ').replace(/\s+/g, ' ').trim().slice(0, 1100);
}

/**
 * Uses the user's Gemini / Nano Banana keys (gemini-3.5-flash-lite with MINIMAL thinking, ~0.4s)
 * to extract an EXHAUSTIVE visual checklist of EVERYTHING mentioned in the targeted passage
 * and compose one ultra-realistic real-life photographic prompt without omitting any element.
 */
async function refineSharpEditorialPromptWithNanoBananaKey(
  rawPrompt: string,
  style?: string,
  ctx?: ImageContextMeta
): Promise<string> {
  const fallbackPrompt = buildTargetedEditorialPrompt(rawPrompt, style, ctx);
  const cacheKey = JSON.stringify([
    'v2-ultrareal-all',
    rawPrompt.slice(0, 220),
    ctx?.bookType || '',
    ctx?.subject || '',
    ctx?.sectionTitle || '',
    (ctx?.passageContext || '').slice(0, 1200),
    (ctx?.characterDetails || '').slice(0, 160),
  ]);
  const cached = refinedPromptCache.get(cacheKey);
  if (cached) return cached;

  const geminiCandidates = getRotatedNanoBananaKeys();
  const gemmaKey = sanitizeApiKeyCandidate(process.env.GEMMA_API_KEY) || readEnvVarFromLocalDotEnv('GEMMA_API_KEY');

  const isReligiousTopic =
    ctx?.bookType === 'religion' ||
    ctx?.bookType === 'religieux' ||
    /\b(islam|hadith|hadîth|coran|quran|proph[èe]te|musulman|bible|chr[ée]tien|pri[èe]re)\b/i.test(
      `${ctx?.subject || ''} ${ctx?.sectionTitle || ''} ${ctx?.passageContext || ''}`
    );

  const directive = [
    'You are a photography director translating a book passage into ONE exhaustive ultra-realistic English photographic prompt (45 to 110 words).',
    'MANDATORY COMPLETENESS RULE: Identify EVERY single physical person, posture/exercise form, gesture, animal, object, ingredient, dish, plant, tool, garment, furniture item, spatial placement, lighting, weather, and setting mentioned in the Targeted Passage & Visual Clue — ALL OF THEM WITHOUT EXCEPTION must appear visibly in the photograph.',
    'STRICT STYLE RULE — ULTRA-REALISTIC PHOTOGRAPHY ONLY: Every output MUST look like an authentic real-world raw DSLR photograph (35mm or 50mm prime lens, natural skin pores, real fabric weave, natural depth of field, real-world lighting). NEVER describe or output drawings, sketches, paintings, illustrations, cartoons, anime, vector graphics, diagrams, or 3D/CGI renders.',
    'STRICTLY FORBIDDEN WORDS: never write "book", "cover", "chapter", "illustration", "drawing", "painting", "sketch", "3D", "CGI", "render", "cartoon", "anime", "diagram", "vector", "concept art", "editorial", "abstract", "symbol", "text", "letters", "title".',
    isReligiousTopic
      ? 'STRICT NON-FIGURATIVE SACRED RULE: Zero human beings, zero faces, zero portraits. Show ALL real physical sacred architectural elements, carved wood, parchment, brass lanterns, courtyards, and natural sunlight mentioned.'
      : '',
    ctx?.bookType ? `Domain/genre: ${ctx.bookType}` : '',
    ctx?.subject ? `Topic: ${ctx.subject}` : '',
    ctx?.sectionTitle ? `Section: ${ctx.sectionTitle}` : '',
    ctx?.passageContext ? `Targeted passage (INCLUDE EVERY ELEMENT FROM THIS TEXT): ${ctx.passageContext.slice(0, 1400)}` : '',
    ctx?.characterDetails ? `Characters real-life physical appearance: ${ctx.characterDetails.slice(0, 220)}` : '',
    rawPrompt ? `Visual clue: ${rawPrompt.replace(/\[Negative prompt:[^\]]*\]/gi, '').slice(0, 320)}` : '',
    'End the prompt with: ultra-realistic real-life DSLR photograph, shot on 35mm lens, crisp sharp focus, natural authentic lighting, NOT a drawing, NOT 3D CGI, zero text.',
    'Return ONLY the final single English photographic prompt sentence, nothing else.',
  ]
    .filter(Boolean)
    .join('\n');

  const promptAttempts: Array<{ apiKey: string; model: string; config: any }> = [];
  for (const apiKey of geminiCandidates) {
    if (Date.now() >= (textModelCooldownUntil.get(`gemini-3.5-flash-lite:${apiKey.slice(-6)}`) || 0)) {
      promptAttempts.push({
        apiKey,
        model: 'gemini-3.5-flash-lite',
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
      });
    }
  }
  if (gemmaKey) {
    const gemmaModel = getConfiguredGemmaModel();
    if (Date.now() >= (textModelCooldownUntil.get(`${gemmaModel}:${gemmaKey.slice(-6)}`) || 0)) {
      promptAttempts.push({
        apiKey: gemmaKey,
        model: gemmaModel,
        config: { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
      });
    }
  }
  if (promptAttempts.length === 0 && geminiCandidates[0]) {
    promptAttempts.push({
      apiKey: geminiCandidates[0],
      model: 'gemini-4-hydrogen',
      config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
  }

  // Race up to 2 fast prompt directors concurrently under a strict 1150ms ceiling so image submission never stalls
  const topCandidates = promptAttempts.slice(0, 2);
  if (topCandidates.length > 0) {
    const raceResult = await Promise.race([
      Promise.any(
        topCandidates.map(async (attempt) => {
          const client = new GoogleGenAI({
            apiKey: attempt.apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
          });
          const resp = await client.models.generateContent({
            model: attempt.model,
            contents: directive,
            config: attempt.config,
          });
          const refined = (resp as any)?.text
            ?.replace(/^["'`]+|["'`]+$/g, '')
            ?.replace(/\s+/g, ' ')
            .trim();
          if (!refined || refined.length < 24) {
            throw new Error('empty_refined');
          }
          return refined;
        })
      ).catch((err: any) => {
        const msg = String(err?.message || '');
        if (msg.includes('429') || msg.includes('quota')) {
          for (const attempt of topCandidates) {
            textModelCooldownUntil.set(`${attempt.model}:${attempt.apiKey.slice(-6)}`, Date.now() + 120_000);
          }
        }
        return null;
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1900)),
    ]);

    if (raceResult) {
      const alreadyTagged = /NOT a drawing|35mm lens/i.test(raceResult);
      const finalPrompt = alreadyTagged
        ? raceResult.slice(0, 920)
        : `${raceResult.slice(0, 820)}, ultra-realistic raw photograph, real-life DSLR photo, NOT a drawing, NOT 3D CGI, no text, no watermark`;
      if (refinedPromptCache.size >= REFINED_PROMPT_CACHE_MAX) {
        const firstKey = refinedPromptCache.keys().next().value;
        if (firstKey) refinedPromptCache.delete(firstKey);
      }
      refinedPromptCache.set(cacheKey, finalPrompt);
      return finalPrompt;
    }
  }

  return fallbackPrompt;
}

/**
 * Standard Nano Banana image generation (gemini-3.1-flash-lite-image / gemini-nano-banana-3).
 * Uses per-key cooldown tracking and round-robin rotation across NANO_BANANA_API_KEY + GEMINI_API_KEY.
 */
async function tryStandardNanoBananaImage(
  sharpPrompt: string,
  aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' = '1:1'
): Promise<{
  imageData: string | null;
  quotaOrPaidBlocked: boolean;
  message?: string;
}> {
  const keyCandidates = getRotatedNanoBananaKeys();
  if (keyCandidates.length === 0) {
    return {
      imageData: null,
      quotaOrPaidBlocked: false,
      message: 'Aucune clé Google AI Studio / Nano Banana configurée.',
    };
  }

  const now = Date.now();
  const activeKeys = keyCandidates.filter((k) => now >= (nanoBananaKeyCooldownUntil.get(k) || 0));
  if (activeKeys.length === 0) {
    return {
      imageData: null,
      quotaOrPaidBlocked: true,
      message: 'Nano Banana en attente de clé payante ou quota — bascule active vers AI Horde photoréaliste.',
    };
  }

  const nanoBananaModels = ['gemini-3.1-flash-lite-image', 'gemini-nano-banana-3'];
  let sawQuota = false;
  let lastErrorMsg = '';
  const baseClean = sharpPrompt.replace(/###[\s\S]*$/g, '').trim();
  const cleanPrompt =
    /ultra-realistic real-life DSLR|NOT a drawing/i.test(baseClean)
      ? baseClean
      : `${baseClean}. Mandatory style: ultra-realistic candid real-life DSLR photograph, real textures, NOT a drawing, NOT a painting, NOT 3D render or CGI, include every listed element faithfully, zero embedded text.`;

  for (const apiKey of activeKeys) {
    const client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    for (const model of nanoBananaModels) {
      try {
        const config: any =
          model === 'gemini-nano-banana-3'
            ? { imageConfig: { aspectRatio, imageSize: '1K' } }
            : { imageConfig: { aspectRatio } };
        const response = await Promise.race([
          client.models.generateContent({
            model,
            contents: {
              parts: [{ text: cleanPrompt }],
            },
            config,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Nano Banana timeout')), 12000)
          ),
        ]);

        const parts = response.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          if (part.thought) continue;
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            return {
              imageData: `data:${mime};base64,${part.inlineData.data}`,
              quotaOrPaidBlocked: false,
            };
          }
        }
      } catch (err: any) {
        const msg = String(err?.message || '');
        const status = Number(err?.status || 0);
        lastErrorMsg = msg;
        if (
          status === 429 ||
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('FreeTier') ||
          msg.includes('quota')
        ) {
          sawQuota = true;
          const isZeroFreeLimit = msg.includes('limit: 0') || msg.includes('FreeTier');
          nanoBananaKeyCooldownUntil.set(
            apiKey,
            Date.now() + (isZeroFreeLimit ? 600_000 : 15_000)
          );
          if (isZeroFreeLimit) {
            break;
          }
          continue;
        }
        if (status === 401 || status === 403 || msg.includes('API_KEY_INVALID')) {
          nanoBananaKeyCooldownUntil.set(apiKey, Date.now() + 300_000);
          break;
        }
      }
    }
  }

  return {
    imageData: null,
    quotaOrPaidBlocked: sawQuota,
    message: sawQuota
      ? 'Nano Banana nécessite une clé API Google AI Studio avec facturation active (limit: 0 sur le palier gratuit) — bascule active via Gemini + AI Horde.'
      : lastErrorMsg || 'Nano Banana indisponible pour le moment.',
  };
}

async function fetchImageUrlAsDataUri(imgUrl: string): Promise<string | null> {
  if (!imgUrl) return null;
  if (imgUrl.startsWith('data:image/')) {
    return imgUrl;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(imgUrl, { signal: controller.signal });
      if (!resp.ok) {
        console.warn('[ALIAS AI Horde] Image URL HTTP status:', resp.status);
        clearTimeout(timer);
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        return null;
      }
      const contentType = resp.headers.get('content-type') || 'image/webp';
      const arrBuf = await resp.arrayBuffer();
      const base64 = Buffer.from(arrBuf).toString('base64');
      return `data:${contentType};base64,${base64}`;
    } catch (err: any) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      console.warn('[ALIAS AI Horde] Failed to download image bytes:', err?.message || err);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

function getRuntimeAiClient(): GoogleGenAI {
  const gemmaEnv = sanitizeApiKeyCandidate(process.env.GEMMA_API_KEY) || readEnvVarFromLocalDotEnv('GEMMA_API_KEY');
  if (gemmaEnv && !process.env.GEMMA_API_KEY) {
    process.env.GEMMA_API_KEY = gemmaEnv;
  }
  const gemmaModelEnv = process.env.GEMMA_MODEL?.trim() || readEnvVarFromLocalDotEnv('GEMMA_MODEL');
  if (gemmaModelEnv && !process.env.GEMMA_MODEL) {
    process.env.GEMMA_MODEL = gemmaModelEnv;
  }
  const groqEnv = sanitizeApiKeyCandidate(process.env.GROQ_API_KEY) || readEnvVarFromLocalDotEnv('GROQ_API_KEY');
  if (groqEnv && !process.env.GROQ_API_KEY) {
    process.env.GROQ_API_KEY = groqEnv;
  }
  const groqModelEnv = process.env.GROQ_MODEL?.trim() || readEnvVarFromLocalDotEnv('GROQ_MODEL');
  if (groqModelEnv && !process.env.GROQ_MODEL) {
    process.env.GROQ_MODEL = groqModelEnv;
  }
  const runtimeKey =
    sanitizeApiKeyCandidate(process.env.GEMINI_API_KEY) ||
    readEnvVarFromLocalDotEnv('GEMINI_API_KEY') ||
    gemmaEnv;
  if (!runtimeKey) return ai;
  return new GoogleGenAI({
    apiKey: runtimeKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getRuntimeAudioAiClient(): GoogleGenAI {
  const gemmaEnv = sanitizeApiKeyCandidate(process.env.GEMMA_API_KEY) || readEnvVarFromLocalDotEnv('GEMMA_API_KEY');
  const runtimeKey =
    sanitizeApiKeyCandidate(process.env.GEMINI_API_KEY) ||
    readEnvVarFromLocalDotEnv('GEMINI_API_KEY') ||
    gemmaEnv;
  if (!runtimeKey) return audioAi;
  return new GoogleGenAI({
    apiKey: runtimeKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ImageGenerationDiagnostics {
  imageData: string | null;
  provider?: 'nano_banana' | 'ai_horde';
  refinedPrompt?: string;
  requiresPaidKey?: boolean;
  reason?: 'missing_key' | 'paid_key_required' | 'quota' | 'timeout' | 'error';
  message?: string;
}

// Coexisting Dual-Key Image Generation Engine:
// 1. Gemini/Nano Banana key (gemini-3.5-flash-lite) refines French subject+passage into concrete English scene
// 2. Standard Nano Banana (gemini-3.1-flash-lite-image / gemini-2.5-flash-image) across rotated keys
// 3. Fast AI Horde failover (live lowest-ETA style models + paced submit + 1.5s check loop)
async function generateRealAiImageWithDiagnostics(
  prompt: string,
  style: string,
  width = 512,
  height = 512,
  timeoutMs = 75000,
  ctx?: ImageContextMeta
): Promise<ImageGenerationDiagnostics> {
  const aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' =
    ctx?.aspectRatio || (height > width * 1.15 ? '3:4' : width > height * 1.15 ? '4:3' : '1:1');

  const sharpPrompt = await refineSharpEditorialPromptWithNanoBananaKey(prompt, style, ctx);

  // Try standard Nano Banana first across rotated keys
  const nbResult = await tryStandardNanoBananaImage(sharpPrompt, aspectRatio);
  if (nbResult.imageData) {
    return {
      imageData: nbResult.imageData,
      provider: 'nano_banana',
      refinedPrompt: sharpPrompt,
    };
  }

  // Fail over smoothly to AI Horde
  if (isImageGenerationOnCooldown()) {
    return {
      imageData: null,
      refinedPrompt: sharpPrompt,
      reason: 'quota',
      message: 'Limite temporaire AI Horde atteinte. Réessayez dans quelques instants.',
    };
  }

  const enhancedPrompt = sanitizeAiHordePrompt(sharpPrompt, style);
  const effectiveTimeoutMs = Math.max(timeoutMs, 150000);
  const startedAt = Date.now();

  try {
    const submitted = await submitAiHordeAsyncWithFallback(enhancedPrompt, { width, height, style });
    const createData = submitted.data;
    if (!submitted.ok || !createData?.id) {
      if (submitted.status === 429) {
        imageQuotaCooldownUntil = Date.now() + 25_000;
        return {
          imageData: null,
          refinedPrompt: sharpPrompt,
          reason: 'quota',
          message: createData?.message || 'Quota temporaire AI Horde atteint. Réessayez dans un instant.',
        };
      }
      return {
        imageData: null,
        refinedPrompt: sharpPrompt,
        reason: 'error',
        message: createData?.message || `AI Horde a refusé la requête (${submitted.status}).`,
      };
    }

    const jobId = String(createData.id);
    while (Date.now() - startedAt < effectiveTimeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      const checkResp = await fetch(`${AI_HORDE_BASE_URL}/api/v2/generate/check/${encodeURIComponent(jobId)}`, {
        headers: getAiHordeHeaders(false, submitted.usedKey),
      });
      if (!checkResp.ok) continue;
      const checkData: any = await checkResp.json().catch(() => ({}));
      if (checkData?.faulted || checkData?.is_possible === false) {
        return {
          imageData: null,
          refinedPrompt: sharpPrompt,
          reason: 'error',
          message: 'AI Horde n’a pas pu finaliser cette image pour le moment.',
        };
      }
      if (checkData?.done === true) {
        const statusResp = await fetch(`${AI_HORDE_BASE_URL}/api/v2/generate/status/${encodeURIComponent(jobId)}`, {
          headers: getAiHordeHeaders(false, submitted.usedKey),
        });
        const statusData: any = await statusResp.json().catch(() => ({}));
        const rawImg = statusData?.generations?.[0]?.img;
        if (typeof rawImg === 'string' && rawImg.length > 0) {
          const dataUri = await fetchImageUrlAsDataUri(rawImg);
          return {
            imageData: dataUri || rawImg,
            provider: 'ai_horde',
            refinedPrompt: sharpPrompt,
          };
        }
        return {
          imageData: null,
          refinedPrompt: sharpPrompt,
          reason: 'error',
          message: 'Aucune image retournée par AI Horde.',
        };
      }
    }

    return {
      imageData: null,
      refinedPrompt: sharpPrompt,
      reason: 'timeout',
      message: 'La file AI Horde est actuellement longue. Cliquez sur « À l’app de la créer » pour réessayer.',
    };
  } catch (err: any) {
    console.warn('[ALIAS Image Engine] Note image:', err?.message || 'Indisponible');
    return {
      imageData: null,
      refinedPrompt: sharpPrompt,
      reason: 'error',
      message: 'Génération d’image momentanément indisponible.',
    };
  }
}

async function fetchRealAiImage(
  prompt: string,
  style: string,
  width = 512,
  height = 512,
  timeoutMs = 75000
): Promise<string | null> {
  const result = await generateRealAiImageWithDiagnostics(prompt, style, width, height, timeoutMs);
  return result.imageData;
}

function resolveWordsPerPage(textDensity?: string, customWordsPerPage?: number): number {
  if (textDensity === 'personnalisee') {
    return Math.max(120, Math.min(800, Number(customWordsPerPage) || 280));
  }
  if (textDensity === 'courte') return 200;
  if (textDensity === 'bien_remplie') return 330;
  return 275;
}

function sendStructuredBookApiError(res: express.Response, error: any, fallbackMsg: string) {
  const explicitStatus = Number(error?.statusCode);
  const rawMsg = String(error?.message || fallbackMsg || '');
  const lower = rawMsg.toLowerCase();

  if (explicitStatus === 429 || lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return res.status(429).json({
      success: false,
      reason: error?.reason || 'quota',
      error: rawMsg || 'Le quota temporaire de l’API Gemini est atteint. Patientez quelques instants avant de réessayer.',
    });
  }
  if (explicitStatus === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return res.status(503).json({
      success: false,
      reason: error?.reason || 'unavailable',
      error: rawMsg || 'Les serveurs IA sont momentanément surchargés. Réessayez dans quelques secondes.',
    });
  }
  if (explicitStatus === 403 || lower.includes('403') || lower.includes('api_key') || lower.includes('permission')) {
    return res.status(403).json({
      success: false,
      reason: error?.reason || 'auth_error',
      error: rawMsg || 'Clé API Gemini manquante ou refusée côté serveur.',
    });
  }
  if (explicitStatus === 504 || error?.reason === 'timeout' || lower.includes('délai') || lower.includes('timeout')) {
    return res.status(504).json({
      success: false,
      reason: 'timeout',
      error: rawMsg || 'Le délai de réponse de l’IA a été dépassé. Réessayez.',
    });
  }
  return res.status(explicitStatus >= 400 && explicitStatus < 600 ? explicitStatus : 500).json({
    success: false,
    reason: error?.reason || 'server_error',
    error: rawMsg || fallbackMsg,
  });
}

// -------------------------------------------------------------
// ENDPOINT 0: IMPROVE / CLARIFY USER IDEA (/api/improve-idea)
// Helps users clarify & structure a rough starting fragment OR
// polish a finished prompt into a reliable, concrete editorial brief.
// -------------------------------------------------------------
app.post('/api/improve-idea', async (req, res) => {
  try {
    const {
      title = '',
      idea = '',
      bookType = 'autre',
      language = 'Français',
      targetAudience = 'Tous publics',
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    const cleanIdea = String(idea || '').trim();

    if (!cleanTitle && !cleanIdea) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Écrivez d’abord un début d’idée ou un titre pour que l’application puisse l’améliorer.',
      });
    }

    const combinedInput = cleanIdea || cleanTitle;
    const wordCount = combinedInput.split(/\s+/).filter(Boolean).length;
    const draftStage = wordCount <= 12 ? 'début d’idée (fragment court à structurer)' : 'texte d’intention déjà rédigé (à clarifier, préciser et fiabiliser)';

    const domainGuide: Record<string, string> = {
      expose: 'Exposé oral académique prêt à réciter en classe (introduction, problématique, axes historiques/scientifiques vérifiés, conclusion, questions-réponses du jury).',
      scolaire: 'Ouvrage ou manuel pédagogique rigoureux (définitions exactes, progression notionnelle, démonstrations et exercices corrigés).',
      roman: 'Récit narratif (cadre spatio-temporel précis, personnages cohérents, enjeu dramatique clair, arc narratif logique).',
      guide: 'Guide pratique orienté résultats (méthode étape par étape, cas concrets, erreurs à éviter, plan d’action).',
      professionnel: 'Livre professionnel stratégique et opérationnel (cadre d’analyse, méthodes applicables, études de cas réelles).',
      motivation: 'Ouvrage de motivation concret et lucide (principes applicables, discipline, habitudes, exercices pratiques sans clichés vides).',
      religieux: 'Ouvrage spirituel ou religieux respectueux et authentique (sources fiables, enseignement moral clair, mise en pratique).',
      remede: 'Ouvrage de remèdes naturels, plantes médicinales, santé et soins pratiques (ingrédients, préparations concrètes, dosages usuels et contre-indications sans fausses allégations médicales).',
      entretien_physique: 'Ouvrage d’entretien physique, musculation, cardio-training, mobilité articulaire et remise en forme (biomécanique d’exécution, séances chiffrées séries/répétitions/RPE, variantes par niveau et prévention des blessures).',
      formation: 'Manuel de formation modulaire et certifiant (objectifs pédagogiques mesurables par module, prérequis, démonstrations pas à pas, ateliers pratiques guidés avec repères de correction et auto-évaluation).',
      autre: 'Ouvrage éditorial fidèle au domaine exact du sujet indiqué.',
    };

    const prompt = `Tu es le directeur éditorial senior de ALIAS.
L'utilisateur est en train d'écrire ce qu'il veut obtenir pour son livre (${draftStage}).
Ta mission est de reformuler, clarifier et structurer son intention en un cahier des charges clair, naturel et directement exploitable par un moteur d'édition, afin d'obtenir un livre ou un exposé d'une fiabilité irréprochable.

DONNÉES UTILISATEUR :
- Titre saisi : ${cleanTitle || '(aucun titre fourni)'}
- Texte / idée saisi(e) : ${cleanIdea || cleanTitle}
- Domaine choisi : ${bookType} (${domainGuide[String(bookType)] || domainGuide.autre})
- Langue souhaitée : ${language}
- Public visé : ${targetAudience}

RÈGLES STRICTES :
1. FIDÉLITÉ ABSOLUE : Garde 100 % le sujet exact, l'intention, le ton, les personnages/concepts et toutes les contraintes négatives (ex. "sans ...", "ne pas parler de ...") mentionnées par l'utilisateur. Ne change jamais de sujet et n'ajoute jamais un thème hors sujet.
2. ZÉRO INVENTION FACTUELLE : N'invente ni fausses statistiques, ni fausses citations, ni faux ouvrages, ni dates inventées.
3. ADAPTATION AU STADE :
   - Si l'utilisateur a écrit seulement quelques mots (début d'idée), formule clairement le sujet précis, l'angle éditorial, l'objectif pour le lecteur, le niveau/public et les 3 à 4 notions ou axes essentiels à couvrir.
   - Si l'utilisateur a déjà écrit un texte long ou complet (fin de rédaction), garde tous ses éléments importants tout en corrigeant la clarté, la cohérence, l'ordre logique et les consignes de qualité (rigueur factuelle, progression, absence de remplissage).
4. LANGUE : Rédige "improvedTitle", "improvedIdea", "keyAngles" et "claritySummary" dans la langue demandée (${language}) — ou dans la langue même du texte saisi si l'utilisateur écrit clairement dans une autre langue tout en laissant le paramètre par défaut.
5. FORMAT DE "improvedIdea" : Un texte fluide, direct et exploitable de 3 à 6 phrases claires (sans blabla ni méta-commentaires du type "Voici une version améliorée"), prêt à rester tel quel dans le champ de création de l'utilisateur.
6. FORMAT JSON STRICT À RETOURNER :
{
  "improvedTitle": "Titre clair et professionnel",
  "improvedIdea": "Paragraphe complet de 3 à 6 phrases structurant le livre",
  "keyAngles": ["Axe 1", "Axe 2", "Axe 3", "Axe 4"],
  "claritySummary": "Courte phrase résumant l'amélioration apportée"
}`;

    const clientAi = getRuntimeAiClient();
    const improveConfig = {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          improvedTitle: { type: Type.STRING },
          improvedIdea: { type: Type.STRING },
          keyAngles: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          claritySummary: { type: Type.STRING },
        },
        required: ['improvedTitle', 'improvedIdea', 'keyAngles', 'claritySummary'],
      },
    };

    const extractImproveFields = (rawText: string | null) => {
      if (!rawText) return null;
      const trimmed = rawText.trim();
      if (!trimmed) return null;
      try {
        const obj = safeParseLlmJson<any>(trimmed);
        const root = obj?.result && typeof obj.result === 'object' ? obj.result : obj;
        const candidateIdea =
          root?.improvedIdea ??
          root?.improved_idea ??
          root?.idea ??
          root?.brief ??
          root?.description ??
          root?.text ??
          root?.reformulation ??
          root?.proposition ??
          root?.content ??
          '';
        const cleanImprovedIdea = String(candidateIdea || '').trim();
        if (cleanImprovedIdea) {
          const rawAngles = root?.keyAngles ?? root?.key_angles ?? root?.angles ?? root?.points ?? [];
          return {
            improvedTitle: String(
              root?.improvedTitle ?? root?.improved_title ?? root?.title ?? cleanTitle ?? ''
            ).trim(),
            improvedIdea: cleanImprovedIdea,
            keyAngles: Array.isArray(rawAngles)
              ? rawAngles.map((item: unknown) => String(item).trim()).filter(Boolean).slice(0, 5)
              : [],
            claritySummary: String(
              root?.claritySummary ??
                root?.clarity_summary ??
                root?.summary ??
                'Idée structurée et prête pour la création du livre.'
            ).trim(),
          };
        }
      } catch {
        // Attempt partial JSON field extraction or clean prose fallback below
      }

      const partialIdeaMatch = trimmed.match(/"(?:improvedIdea|improved_idea|idea|description)"\s*:\s*"((?:[^"\\]|\\.)+)"/i);
      if (partialIdeaMatch?.[1]) {
        const rescuedIdea = partialIdeaMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
        if (rescuedIdea.length >= 20) {
          const partialTitleMatch = trimmed.match(/"(?:improvedTitle|improved_title|title)"\s*:\s*"((?:[^"\\]|\\.)+)"/i);
          return {
            improvedTitle: partialTitleMatch?.[1]
              ? partialTitleMatch[1].replace(/\\"/g, '"').trim()
              : cleanTitle || '',
            improvedIdea: rescuedIdea,
            keyAngles: [],
            claritySummary: 'Idée structurée et prête pour la création du livre.',
          };
        }
      }

      const strippedProse = trimmed
        .replace(/^```(?:json|markdown|text)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      if (strippedProse.length >= 35 && !strippedProse.startsWith('{') && !strippedProse.startsWith('[')) {
        return {
          improvedTitle: cleanTitle || '',
          improvedIdea: strippedProse,
          keyAngles: [],
          claritySummary: 'Idée clarifiée et prête pour la création du livre.',
        };
      }

      return null;
    };

    let result = await callGeminiWithResilience(clientAi, {
      contents: prompt,
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      preferGeminiFirst: false,
      maxRetriesPerModel: 2,
      timeoutMs: 18000,
      contextTag: 'ALIAS Improve Idea',
      config: improveConfig,
    });

    let normalized = extractImproveFields(result.text);

    // If the first responding slot returned incomplete JSON fields, retry once via coexisting slot without strict schema
    if (!normalized) {
      result = await callGeminiWithResilience(clientAi, {
        contents: prompt,
        preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
        preferGeminiFirst: false,
        maxRetriesPerModel: 2,
        timeoutMs: 18000,
        contextTag: 'ALIAS Improve Idea Retry',
        config: {
          responseMimeType: 'application/json',
        },
      });
      normalized = extractImproveFields(result.text);
    }

    if (!result.text) {
      const err: any = new Error(
        result.lastError?.message || "Impossible d'améliorer votre idée pour le moment."
      );
      err.statusCode = result.lastError?.statusCode || 500;
      err.reason = result.lastError?.reason || 'error';
      throw err;
    }

    if (!normalized) {
      throw new Error("La réponse de l'assistant éditorial est incomplète. Réessayez.");
    }

    res.json({
      success: true,
      improvedTitle: normalized.improvedTitle,
      improvedIdea: normalized.improvedIdea,
      keyAngles: normalized.keyAngles,
      claritySummary: normalized.claritySummary,
      modelUsed: result.modelUsed,
    });
  } catch (error: any) {
    console.error('[ALIAS API Improve Idea Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, "Impossible d'améliorer votre idée.");
  }
});

// -------------------------------------------------------------
// ENDPOINT 0.4: ESTIMATE OPTIMAL BOOK STRUCTURE & CATEGORY (/api/estimate-book-structure)
// Measures ideal chaptersCount, targetPages (free pages/chapter) & recommends best BookType
// -------------------------------------------------------------
async function classifyBookTypeWithAi(
  clientAi: GoogleGenAI,
  params: {
    title?: string;
    idea?: string;
    requestedType?: string;
    lockCategory?: boolean;
  }
): Promise<{ bookType: BookType; reason: string; autoOriented: boolean }> {
  const heuristic = orientBookTypeFromSubject({
    title: params.title,
    idea: params.idea,
    requestedType: params.requestedType,
    lockCategory: params.lockCategory,
  });

  const cleanReq = String(params.requestedType || 'autre').trim() as BookType;
  if (params.lockCategory && ALLOWED_BOOK_TYPES.has(cleanReq) && cleanReq !== 'autre') {
    return {
      bookType: cleanReq,
      reason: 'Catégorie sélectionnée manuellement.',
      autoOriented: false,
    };
  }

  const subjectBlob = `${String(params.title || '').trim()} ${String(params.idea || '').trim()}`.trim();
  if (subjectBlob.length < 4) {
    return heuristic;
  }

  try {
    const prompt = `Classe ce projet de livre dans LA catégorie la plus exacte parmi :
roman | expose | motivation | guide | scolaire | professionnel | religieux | remede | entretien_physique | formation | jeunesse | conte | philosophie | autre

Repères précis :
- entretien_physique : sport, musculation, cardio, remise en forme, mobilité, gainage, course à pied, préparation physique, étirements.
- formation : parcours de formation par modules, cours pratiques de métier ou de compétence (montage vidéo, design, code, bureautique, e-commerce, photographie, ateliers guidés, montée en compétences).
- remede : plantes médicinales, tisanes, huiles essentielles, phytothérapie, naturopathie, soins naturels.
- scolaire : cours académiques, physique, chimie, mathématiques, biologie, bac, lycée, exercices corrigés.
- expose : exposé oral en classe ou soutenance scolaire/universitaire.
- guide : tutoriels, méthodes pratiques (cuisine, réseaux sociaux, bricolage, organisation, budget quotidien).
- professionnel : business, entrepreneuriat, vente, marketing, finance d'entreprise, management, droit des affaires.
- motivation : mindset, discipline, procrastination, confiance en soi, habitudes.
- religieux : hadiths, Coran, spiritualité, théologie.
- philosophie : essai réflexif, éthique, sens de la vie, penseurs.
- jeunesse : album ou récit pour enfants (hors manuels scolaires).
- conte : conte merveilleux, fable.
- roman : fiction narrative, intrigue, thriller, aventure, romance, science-fiction.
- autre : histoire, biographies, encyclopédies ou sujets ne relevant d'aucune catégorie ci-dessus.

Titre : ${String(params.title || '').trim() || '(non précisé)'}
Sujet : ${String(params.idea || '').trim() || '(non précisé)'}`;

    const res = await callGeminiWithResilience(clientAi, {
      contents: prompt,
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      preferGeminiFirst: false,
      maxRetriesPerModel: 1,
      timeoutMs: 4000,
      totalBudgetMs: 4500,
      contextTag: 'ALIAS Category Orientation',
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bookType: { type: Type.STRING },
            reason: { type: Type.STRING },
          },
          required: ['bookType', 'reason'],
        },
      },
    });

    if (res.text) {
      const parsed = safeParseLlmJson<any>(res.text);
      const aiType = String(parsed?.bookType || '').trim() as BookType;
      if (ALLOWED_BOOK_TYPES.has(aiType)) {
        return {
          bookType: aiType,
          reason: String(parsed?.reason || heuristic.reason).trim(),
          autoOriented: aiType !== cleanReq,
        };
      }
    }
  } catch {
    // Cleanly degrade to deterministic domain classifier
  }

  return heuristic;
}

// -------------------------------------------------------------
// ENDPOINT 0.35: VERBATIM DOCUMENT TEXT EXTRACTION (.docx, .pdf, .txt, .md)
// Extracts exact manuscript text without modifying a single word
// -------------------------------------------------------------
app.post('/api/extract-document-text', async (req, res) => {
  try {
    const { fileName = '', base64Data = '' } = req.body || {};
    const cleanName = String(fileName || '').trim();
    const extMatch = cleanName.toLowerCase().match(/\.([a-z0-9]+)$/);
    const ext = extMatch ? extMatch[1] : '';

    if (!base64Data || typeof base64Data !== 'string') {
      return res.status(400).json({ success: false, error: 'Aucun contenu de fichier reçu.' });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ success: false, error: 'Le fichier importé est vide.' });
    }

    if (ext === 'txt' || ext === 'md' || ext === 'text' || ext === 'markdown') {
      const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
      if (!text.trim()) {
        return res.status(400).json({ success: false, error: 'Ce fichier texte est vide.' });
      }
      return res.json({ success: true, text, format: ext });
    }

    if (ext === 'docx') {
      const result = await mammoth.extractRawText({ buffer });
      const extracted = String(result?.value || '')
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (!extracted) {
        return res.status(400).json({
          success: false,
          error: 'Ce document Word (.docx) ne contient aucun texte lisible.',
        });
      }
      return res.json({ success: true, text: extracted, format: 'docx' });
    }

    if (ext === 'pdf') {
      const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const loadingTask = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        useWorkerFetch: false,
        verbosity: 0,
      });
      const pdfDoc = await loadingTask.promise;
      const pageTexts: string[] = [];

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const items = (textContent.items || []) as Array<any>;

        const lines: string[] = [];
        let currentLine = '';
        let lastY: number | null = null;
        let lastEndX: number | null = null;

        for (const item of items) {
          if (typeof item?.str !== 'string') continue;
          const str = item.str;
          const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
          const x = Number(transform[4] || 0);
          const y = Number(transform[5] || 0);
          const height = Math.max(8, Math.abs(Number(transform[3] || transform[0] || 11)));
          const width = Math.max(0, Number(item.width || 0));

          if (lastY !== null && Math.abs(y - lastY) > Math.max(3.5, height * 0.45)) {
            if (currentLine.trim()) {
              lines.push(currentLine.trimEnd());
            }
            if (Math.abs(y - lastY) > height * 1.75 && lines.length > 0 && lines[lines.length - 1] !== '') {
              lines.push('');
            }
            currentLine = '';
            lastEndX = null;
          }

          if (str.length > 0) {
            if (
              currentLine.length > 0 &&
              lastEndX !== null &&
              !/\s$/.test(currentLine) &&
              !/^\s/.test(str) &&
              x - lastEndX > Math.max(1.5, height * 0.16)
            ) {
              currentLine += ' ';
            }
            currentLine += str;
            lastEndX = x + width;
          }

          if (item.hasEOL) {
            if (currentLine.trim()) {
              lines.push(currentLine.trimEnd());
            }
            currentLine = '';
            lastEndX = null;
          }
          lastY = y;
        }

        if (currentLine.trim()) {
          lines.push(currentLine.trimEnd());
        }

        const pageStr = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
        if (pageStr) {
          pageTexts.push(pageStr);
        }
      }

      const fullPdfText = pageTexts.join('\n\n').trim();
      if (!fullPdfText) {
        return res.status(400).json({
          success: false,
          error:
            'Ce PDF semble contenir uniquement des images scannées sans texte sélectionnable. Importez un PDF texte, un fichier .docx, .txt ou .md.',
        });
      }
      return res.json({ success: true, text: fullPdfText, format: 'pdf' });
    }

    return res.status(400).json({
      success: false,
      error: 'Format non supporté. Utilisez un fichier .txt, .md, .docx ou .pdf.',
    });
  } catch (err: any) {
    console.error('[ALIAS Document Extract Error]:', err?.message || err);
    return res.status(500).json({
      success: false,
      error: "Impossible d'extraire le texte de ce fichier. Vérifiez qu'il n'est pas protégé par mot de passe.",
    });
  }
});

app.post('/api/estimate-book-structure', async (req, res) => {
  const {
    mode = 'idea',
    title = '',
    idea = '',
    existingText = '',
    bookType = 'autre',
    lockCategory = false,
    textDensity = 'bien_remplie',
    customWordsPerPage,
    manualDensityOverride = false,
    targetAudience = 'Tous publics',
    language = 'Français',
  } = req.body || {};

  const safeType: BookType = ALLOWED_BOOK_TYPES.has(bookType as BookType)
    ? (bookType as BookType)
    : 'autre';

  if (mode === 'existing_text') {
    const rawText = String(existingText || idea || '');
    const safeDensityInput: TextDensity =
      textDensity === 'courte' ||
      textDensity === 'moyenne' ||
      textDensity === 'bien_remplie' ||
      textDensity === 'personnalisee'
        ? textDensity
        : 'moyenne';

    const localVerbatim = estimateVerbatimBookStructure({
      title: String(title || ''),
      existingText: rawText,
      bookType: safeType,
      lockCategory: Boolean(lockCategory),
      textDensity: safeDensityInput,
      customWordsPerPage: Number.isFinite(Number(customWordsPerPage)) ? Number(customWordsPerPage) : undefined,
      manualDensityOverride: Boolean(manualDensityOverride),
      targetAudience: String(targetAudience || 'Tous publics'),
    });

    if (!localVerbatim.wordCount || localVerbatim.wordCount <= 0) {
      return res.json({ success: true, mode: 'existing_text', ...localVerbatim });
    }

    const isCategoryLocked = Boolean(lockCategory) && safeType !== 'autre';
    const wordCount = localVerbatim.wordCount;
    const paragraphCount = localVerbatim.paragraphCount || 1;
    const chaptersCount = localVerbatim.chaptersCount;
    const avgWordsPerPara = Math.round(wordCount / Math.max(1, paragraphCount));
    const sampleExcerpt = rawText.trim().slice(0, 750);

    try {
      const clientAi = getRuntimeAiClient();
      const prompt = `Tu es un directeur éditorial expert en mise en pages de manuscrits fournis par l'auteur.
RÈGLE ABSOLUE : Le texte de l'auteur ne doit JAMAIS être modifié, raccourci, allongé ni réécrit.
Tu dois analyser les métriques EXACTES déjà mesurées sur son texte collé pour :
1) Identifier la catégorie éditoriale exacte ("recommendedBookType") parmi : roman | expose | motivation | guide | scolaire | professionnel | religieux | remede | entretien_physique | formation | jeunesse | conte | philosophie | autre${isCategoryLocked ? ` (l'auteur a verrouillé "${safeType}" : conserve "${safeType}")` : ''}.
2) Choisir la meilleure densité de mise en pages ("recommendedDensity" parmi : courte | moyenne | bien_remplie | personnalisee) et le nombre idéal de mots par page ("recommendedWordsPerPage", entier entre 140 et 450) afin de calculer le meilleur nombre de pages pour CE volume de mots précis :
   - courte (~180-210 mots/page) : idéal pour textes courts (< 1400 mots), exposés, dialogues, poésie, jeunesse, lecture aérée.
   - moyenne (~240-285 mots/page) : équilibre idéal pour romans, récits, guides, essais standards (1400 à 7500 mots).
   - bien_remplie (~310-350 mots/page) : idéal pour manuels longs, formations détaillées ou manuscrits denses (> 7500 mots).
   - personnalisee (140-450 mots/page) : si un réglage fin donne une pagination particulièrement harmonieuse pour ce nombre exact de mots (${wordCount} mots).

MÉTRIQUES EXACTES DU TEXTE COLLÉ (NE PAS INVENTER D'AUTRES CHIFFRES) :
- Titre : ${String(title || '').trim() || '(déduit du texte)'}
- Nombre exact de mots comptés : ${wordCount}
- Nombre de paragraphes : ${paragraphCount} (~${avgWordsPerPara} mots/paragraphe)
- Nombre de sections/chapitres détectés : ${chaptersCount}
- Public visé : ${String(targetAudience || 'Tous publics').trim()}
- Langue : ${language}${Boolean(manualDensityOverride) ? `\n- L'auteur a choisi manuellement la densité "${safeDensityInput}" (~${localVerbatim.recommendedWordsPerPage} mots/p.) : respecte cette densité et explique le nombre de pages obtenu.` : ''}

EXTRAIT D'OUVERTURE (pour cerner le genre et le rythme uniquement) :
"""
${sampleExcerpt}
"""

Réponds en JSON avec :
- recommendedBookType
- categoryReason (1 courte phrase en ${language})
- recommendedDensity (courte | moyenne | bien_remplie | personnalisee)
- recommendedWordsPerPage (entier entre 140 et 450)
- reason (1 courte phrase en ${language} mentionnant les ${wordCount} mots exacts et expliquant le nombre de pages choisi sans modifier le texte).`;

      const aiRes = await callGeminiWithResilience(clientAi, {
        contents: prompt,
        preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
        preferGeminiFirst: false,
        maxRetriesPerModel: 1,
        timeoutMs: 9000,
        contextTag: 'ALIAS Verbatim Word & Page Calculator',
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedBookType: { type: Type.STRING },
              categoryReason: { type: Type.STRING },
              recommendedDensity: { type: Type.STRING },
              recommendedWordsPerPage: { type: Type.INTEGER },
              reason: { type: Type.STRING },
            },
            required: [
              'recommendedBookType',
              'recommendedDensity',
              'recommendedWordsPerPage',
              'reason',
            ],
          },
        },
      });

      if (aiRes.text) {
        const parsed = safeParseLlmJson<any>(aiRes.text);
        const rawType = String(parsed?.recommendedBookType || '').trim() as BookType;
        const finalRecommendedType: BookType = isCategoryLocked
          ? safeType
          : ALLOWED_BOOK_TYPES.has(rawType)
          ? rawType
          : localVerbatim.recommendedBookType || safeType;

        const rawAiDensity = String(parsed?.recommendedDensity || '').trim();
        const aiDensity: TextDensity = Boolean(manualDensityOverride)
          ? safeDensityInput
          : rawAiDensity === 'courte' ||
            rawAiDensity === 'moyenne' ||
            rawAiDensity === 'bien_remplie' ||
            rawAiDensity === 'personnalisee'
          ? rawAiDensity
          : localVerbatim.recommendedDensity || 'moyenne';

        const aiWppRaw = Number(parsed?.recommendedWordsPerPage);
        const chosenWordsPerPage = Boolean(manualDensityOverride)
          ? localVerbatim.recommendedWordsPerPage || 275
          : Number.isFinite(aiWppRaw)
          ? Math.max(140, Math.min(450, Math.round(aiWppRaw)))
          : localVerbatim.recommendedWordsPerPage || 275;

        const effectiveDensity: TextDensity =
          !Boolean(manualDensityOverride) &&
          chosenWordsPerPage !== 200 &&
          chosenWordsPerPage !== 275 &&
          chosenWordsPerPage !== 330
            ? 'personnalisee'
            : aiDensity;

        const exactStats = analyzeVerbatimTextStats(rawText, effectiveDensity, chosenWordsPerPage, {
          bookType: finalRecommendedType,
          targetAudience: String(targetAudience || 'Tous publics'),
        });

        const cleanAiReason = String(parsed?.reason || '').trim();
        const combinedReason = cleanAiReason
          ? `${cleanAiReason} (${exactStats.estimatedPages} p. de texte / ${exactStats.totalBookPages} p. totales, 0 mot modifié)`
          : exactStats.reason;

        return res.json({
          success: true,
          mode: 'existing_text',
          wordCount: exactStats.wordCount,
          paragraphCount: exactStats.paragraphCount,
          chaptersCount: exactStats.chaptersCount,
          targetPages: exactStats.estimatedPages,
          totalBookPages: exactStats.totalBookPages,
          pagesPerChapter: Number(
            (exactStats.estimatedPages / Math.max(1, exactStats.chaptersCount)).toFixed(1)
          ),
          recommendedDensity: effectiveDensity,
          recommendedWordsPerPage: exactStats.wordsPerPage,
          recommendedBookType: finalRecommendedType,
          categoryReason: String(
            parsed?.categoryReason || localVerbatim.categoryReason || ''
          ).trim(),
          reason: combinedReason,
          source: 'ai',
        });
      }
    } catch {
      // Cleanly degrade to deterministic exact verbatim calculator
    }

    return res.json({ success: true, mode: 'existing_text', ...localVerbatim });
  }

  const safeDensity: TextDensity =
    textDensity === 'courte' || textDensity === 'moyenne' || textDensity === 'bien_remplie'
      ? textDensity
      : 'bien_remplie';

  const fallback = estimateDefaultBookStructure({
    title: String(title || ''),
    idea: String(idea || ''),
    bookType: safeType,
    lockCategory: Boolean(lockCategory),
    textDensity: safeDensity,
    targetAudience: String(targetAudience || ''),
  });

  const cleanSubject = `${String(title || '').trim()} ${String(idea || '').trim()}`.trim();
  if (cleanSubject.length < 4) {
    return res.json({ success: true, ...fallback });
  }

  try {
    const clientAi = getRuntimeAiClient();
    const genreDescriptions: Record<BookType, string> = {
      expose: 'Exposé oral de cours en classe (volume libre selon le thème)',
      jeunesse: 'Album jeunesse illustré (volume libre selon l’âge et la richesse du récit)',
      conte: 'Conte narratif immersif (volume libre selon l’intrigue)',
      remede: 'Remèdes naturels & soins (volume libre selon le nombre de plantes et protocoles)',
      entretien_physique: 'Entretien physique, musculation, cardio & mobilité (volume libre selon l’ampleur du programme)',
      formation: 'Formation complète en modules, démonstrations et ateliers pratiques (volume libre selon le cursus)',
      guide: 'Guide pratique étape par étape (volume libre selon la densité de la méthode)',
      motivation: 'Développement personnel & mindset (volume libre selon la profondeur du sujet)',
      scolaire: 'Manuel scolaire & cours détaillé (volume libre selon le programme et les exercices)',
      professionnel: 'Livre professionnel & stratégie (volume libre selon le niveau technique)',
      religieux: 'Ouvrage spirituel et méditatif (volume libre selon le corpus étudié)',
      philosophie: 'Essai philosophique approfondi (volume libre selon l’envergure conceptuelle)',
      roman: 'Roman complet de fiction (volume libre selon l’ampleur de l’intrigue)',
      autre: 'Ouvrage général structuré (volume libre calibré au sujet)',
    };

    const isCategoryLocked = Boolean(lockCategory) && safeType !== 'autre';

    const prompt = `Tu es un directeur éditorial expert.
Analyse librement le sujet ci-dessous pour :
1) Déterminer la catégorie exacte du livre ("recommendedBookType") parmi : roman | expose | motivation | guide | scolaire | professionnel | religieux | remede | entretien_physique | formation | jeunesse | conte | philosophie | autre${isCategoryLocked ? ` (l'auteur a verrouillé "${safeType}" : conserve "${safeType}")` : ''}.
2) Mesurer librement le meilleur nombre de chapitres (chaptersCount, 1 à 50) ET le meilleur nombre total de pages (targetPages, 1 à 200) pour ce sujet précis.

PARAMÈTRES :
- Titre : ${String(title || '').trim() || '(à définir)'}
- Sujet / idée : ${String(idea || '').trim() || '(à définir)'}
- Catégorie actuelle : ${safeType} — ${genreDescriptions[safeType] || genreDescriptions.autre}
- Public visé : ${String(targetAudience || 'Tous publics').trim()}
- Densité de texte : ${safeDensity}
- Langue : ${language}

CONSIGNES IMPÉRATIVES :
1. AUCUNE LIMITE NI MINIMUM FIXE DE 8 PAGES PAR CHAPITRE : ne te bride jamais à 8 pages/chapitre et ne t'y oblige jamais non plus. Choisis librement le nombre de pages par chapitre adapté à ce sujet (ex. 2, 4, 6, 10, 14 ou 20+ pages par chapitre selon l'ampleur réelle du thème, le public et la densité ${safeDensity}).
2. Si le sujet mentionne un nombre précis d'éléments (ex: "7 secrets", "10 plantes", "12 semaines", "5 lois"), calibre chaptersCount sur ce compte (+ introduction/conclusion si utile).
3. "reason" doit être 1 courte phrase claire en ${language} justifiant les dimensions et le découpage choisis (sans guillemets).
4. "categoryReason" doit être 1 courte phrase en ${language} expliquant pourquoi cette catégorie correspond au sujet.`;

    const result = await callGeminiWithResilience(clientAi, {
      contents: prompt,
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      preferGeminiFirst: false,
      maxRetriesPerModel: 1,
      timeoutMs: 10000,
      contextTag: 'ALIAS Structure Estimator',
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendedBookType: { type: Type.STRING },
            categoryReason: { type: Type.STRING },
            chaptersCount: { type: Type.INTEGER },
            targetPages: { type: Type.INTEGER },
            reason: { type: Type.STRING },
          },
          required: ['recommendedBookType', 'chaptersCount', 'targetPages', 'reason'],
        },
      },
    });

    if (result.text) {
      const parsed = safeParseLlmJson<any>(result.text);
      const rawCh = Number(parsed?.chaptersCount);
      const rawPg = Number(parsed?.targetPages);
      const rawType = String(parsed?.recommendedBookType || '').trim() as BookType;
      const finalRecommendedType: BookType = isCategoryLocked
        ? safeType
        : ALLOWED_BOOK_TYPES.has(rawType)
        ? rawType
        : fallback.recommendedBookType || safeType;

      if (Number.isFinite(rawCh) && Number.isFinite(rawPg) && rawCh >= 1 && rawPg >= 1) {
        const chaptersCount = Math.max(1, Math.min(50, Math.round(rawCh)));
        const targetPages = Math.max(chaptersCount, Math.min(200, Math.round(rawPg)));
        const pagesPerChapter = Number((targetPages / chaptersCount).toFixed(1));
        return res.json({
          success: true,
          chaptersCount,
          targetPages,
          pagesPerChapter,
          recommendedBookType: finalRecommendedType,
          categoryReason: String(parsed?.categoryReason || fallback.categoryReason || '').trim(),
          reason: String(parsed?.reason || fallback.reason).trim(),
          source: 'ai',
        });
      }
    }
  } catch {
    // Cleanly degrade to deterministic heuristic estimator
  }

  return res.json({ success: true, ...fallback });
});

// -------------------------------------------------------------
// ENDPOINT 0.5: GENERATE COMMERCIAL SALES DESCRIPTION
// Persuasive copywriting grounded strictly in the book's actual content
// -------------------------------------------------------------
app.post('/api/generate-sales-description', async (req, res) => {
  try {
    const {
      title = '',
      subtitle = '',
      description = '',
      exactSubject = '',
      bookGoal = '',
      bookType = 'autre',
      language = 'Français',
      targetAudience = 'Tous publics',
      targetPages = 0,
      chaptersCount = 0,
      chapterTitles = [],
      chapterSummaries = [],
      firstExcerpt = '',
      storeName = '',
      storeUrl = '',
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Le titre du livre est requis pour rédiger sa description de vente.',
      });
    }

    const cleanStoreName = String(storeName || '').trim();
    const cleanStoreUrl = String(storeUrl || '').trim();
    const chaptersList = Array.isArray(chapterTitles)
      ? chapterTitles.map((c: unknown) => String(c).trim()).filter(Boolean).slice(0, 14)
      : [];
    const summariesList = Array.isArray(chapterSummaries)
      ? chapterSummaries.map((c: unknown) => String(c).trim()).filter(Boolean).slice(0, 14)
      : [];

    const prompt = `Tu es un copywriter éditorial senior spécialisé en vente de livres numériques à haute conversion et fidélisation client (Amazon KDP, Chariow, Gumroad, Kobo, Apple Books).
Rédige une LONGUE description commerciale (entre 500 et 780 mots), profondément ciblée, chaleureuse, crédible et persuasive, conçue pour transformer un simple visiteur curieux en lecteur convaincu puis en client fidèle de l'auteur.

DONNÉES RÉELLES DU LIVRE :
- Titre : ${cleanTitle}
- Sous-titre : ${String(subtitle || '').trim() || '(aucun)'}
- Catégorie : ${bookType}${bookType === 'formation' ? ' (parcours de formation numérique / e-learning prêt pour fiche produit Chariow : mettre en avant les modules concrets, les compétences acquises et les ateliers pratiques)' : ''}
- Langue : ${language}
- Public cible prioritaire : ${targetAudience}
- Sujet exact : ${String(exactSubject || '').trim() || '(basé sur le titre et les chapitres)'}
- Objectif du livre : ${String(bookGoal || '').trim() || '(transmettre une valeur durable et concrète)'}
- Format : ${Number(chaptersCount) > 0 ? `${chaptersCount} chapitres` : 'ouvrage complet'}${Number(targetPages) > 0 ? `, ~${targetPages} pages` : ''}
- Résumé / sujet : ${String(description || '').trim() || '(basé sur le titre et les chapitres)'}
- Boutique officielle de l'auteur : ${cleanStoreName || cleanStoreUrl ? `${cleanStoreName || 'Boutique officielle'}${cleanStoreUrl ? ` (${cleanStoreUrl})` : ''}` : '(non précisée — inciter le lecteur à retrouver l’auteur sur sa boutique officielle)'}
- Programme réel des chapitres :
${summariesList.length > 0 ? summariesList.map((s) => `  - ${s}`).join('\n') : chaptersList.length > 0 ? chaptersList.map((c, i) => `  ${i + 1}. ${c}`).join('\n') : '  (ouvrage complet structuré)'}
- Extrait d'ouverture : ${String(firstExcerpt || '').trim().slice(0, 450) || '(non fourni)'}

STRUCTURE DÉTAILLÉE OBLIGATOIRE (500 à 780 MOTS) :
1. TITRE D'ACCROCHE MAGNÉTIQUE (1-2 lignes) : touche directement le désir profond, le blocage ou la curiosité exacte du public cible (${targetAudience}).
2. EMPATHIE & DIAGNOSTIC DU BESOIN (1-2 paragraphes riches) : décris avec justesse pourquoi les ressources habituelles déçoivent et pourquoi le lecteur a besoin d'une approche claire, honnête et structurée sur "${cleanTitle}".
3. LA PROMESSE & TRANSFORMATION CONCRÈTE (1-2 paragraphes) : explique exactement ce que le lecteur va comprendre, ressentir ou maîtriser après la lecture (avant -> après).
4. EXPLORATION APPROFONDIE DU CONTENU ("Ce que vous allez découvrir à l'intérieur :") : 6 à 10 puces détaillées et engageantes tirées UNIQUEMENT des chapitres et du sujet réels ci-dessus, en expliquant le bénéfice concret de chaque section pour le lecteur.
5. CIBLAGE PRÉCIS ("À qui s'adresse particulièrement cet ouvrage ?") : 3 à 4 profils de lecteurs précis qui se reconnaîtront immédiatement.
6. POURQUOI CET OUVRAGE DEVIENDRA UNE RÉFÉRENCE DE CONFIANCE ("Pourquoi vous allez garder et relire ce livre :") : lève les hésitations honnêtement (clarté, progression sans remplissage, applicabilité immédiate, lecture multi-supports, sérieux éditorial qui donne envie de suivre l'auteur).
7. APPEL À L'ACTION DÉCISIF & ENVOI VERS LA BOUTIQUE : pousse le visiteur à passer à l'action dès maintenant et à retrouver l'ensemble des ouvrages et formations complémentaires sur ${cleanStoreUrl ? `la boutique (${cleanStoreUrl})` : cleanStoreName ? `la boutique ${cleanStoreName}` : 'la boutique officielle de l’auteur'}.

RÈGLES ABSOLUES :
- Longueur cible : 500 à 780 mots (ne fais surtout pas une description courte de 10 lignes !).
- N'invente JAMAIS de faux chiffres de ventes, faux avis clients, faux témoignages, faux prix, fausses promotions ou fausses statistiques.
- N'utilise aucun jargon technique et ne mentionne jamais d'application ni d'IA.
- Rédige uniquement le texte final prêt à copier-coller en ${language}, bien aéré avec titres en MAJUSCULES ou puces claires, sans guillemets englobants ni méta-commentaire.`;

    const clientAi = getRuntimeAiClient();
    const result = await callGeminiWithResilience(clientAi, {
      contents: prompt,
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      preferGeminiFirst: false,
      maxRetriesPerModel: 2,
      timeoutMs: 28000,
      contextTag: 'ALIAS Sales Description',
    });

    if (!result.text) {
      const err: any = new Error(
        result.lastError?.message || 'Impossible de générer la description commerciale.'
      );
      err.statusCode = result.lastError?.statusCode || 500;
      err.reason = result.lastError?.reason || 'error';
      throw err;
    }

    res.json({
      success: true,
      salesDescription: result.text.trim(),
    });
  } catch (error: any) {
    console.error('[ALIAS API Sales Description Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, 'Impossible de générer la description de vente.');
  }
});

// -------------------------------------------------------------
// ENDPOINT 0.6: TRANSLATE BOOK FOR OFFLINE PDF EXPORT
// Supports FR, EN, ES, AR, ZH in batches so full books cache cleanly
// -------------------------------------------------------------
function countFrenchLeakageSignals(text: string): number {
  const s = (text || '').toLowerCase();
  if (!s) return 0;
  const rx = /\b(?:chapitre|ouvrage|aujourd['’]hui|c['’]est|qu['’]il|qu['’]elle|dans\s+le|dans\s+la|pour\s+les|avec\s+des|vous\s+pouvez|nous\s+avons|ce\s+chapitre|mise\s+en\s+[œo]uvre|avant-propos|conclusions?|résumé|cette\s+méthode|sans\s+aucun|grâce\s+à|afin\s+de)\b/gi;
  const matches = s.match(rx);
  return matches ? matches.length : 0;
}

function isTranslationUntranslated(
  sourceText: string,
  translatedText: string,
  targetLang: string,
  sourceLangHint?: string
): boolean {
  const src = (sourceText || '').trim();
  const out = (translatedText || '').trim();
  if (!src) return false;
  if (!out) return true;
  if (targetLang === 'fr') return false;
  if (sourceLangHint && sourceLangHint === targetLang) return false;

  if (targetLang === 'ar') {
    const arChars = (out.match(/[\u0600-\u06FF]/g) || []).length;
    if (out.length >= 25 && arChars < Math.min(8, Math.floor(out.length * 0.15))) return true;
  } else if (targetLang === 'zh') {
    const zhChars = (out.match(/[\u4E00-\u9FFF]/g) || []).length;
    if (out.length >= 16 && zhChars < Math.min(4, Math.floor(out.length * 0.12))) return true;
  }

  // Strip Quran/Hadith quotes in « ... » before checking French leakage when target !== 'ar'
  const stripped = out.replace(/«[\u0600-\u06FF\s،؛ـ؟.:ﷺ]*»/g, ' ');
  if (src.length >= 40 && stripped.toLowerCase() === src.toLowerCase()) {
    return true;
  }
  if (targetLang === 'en' || targetLang === 'es') {
    const srcFrSignals = countFrenchLeakageSignals(src);
    const outFrSignals = countFrenchLeakageSignals(stripped);
    if (srcFrSignals >= 2 && outFrSignals >= 3 && outFrSignals >= Math.ceil(srcFrSignals * 0.5)) {
      return true;
    }
  }
  return false;
}

app.post('/api/translate-book', async (req, res) => {
  try {
    const {
      title = '',
      subtitle = '',
      description = '',
      targetAudience = '',
      generalIntroduction = '',
      generalConclusion = '',
      glossary = [],
      bibliography = [],
      characters = [],
      chapters = [],
      sourceLang = '',
      targetLang = 'en',
      skipMeta = false,
    } = req.body || {};

    const langNames: Record<string, string> = {
      fr: 'Français (French)',
      en: 'English',
      es: 'Español (Spanish)',
      ar: 'العربية (Modern Standard Arabic)',
      zh: '中文 (Simplified Chinese)',
    };
    const langCode = String(targetLang || 'en').toLowerCase();
    const targetLanguageLabel = langNames[langCode];
    if (!targetLanguageLabel) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Langue cible non prise en charge.',
      });
    }

    const clientAi = getRuntimeAiClient();
    const rawChapters = Array.isArray(chapters) ? chapters : [];
    const rawGlossary = Array.isArray(glossary) ? glossary : [];
    const rawBibliography = Array.isArray(bibliography) ? bibliography : [];
    const rawCharacters = Array.isArray(characters) ? characters : [];
    const sourceLangCode = String(sourceLang || '').toLowerCase();

    let metaOut: {
      title: string;
      subtitle: string;
      description: string;
      targetAudience: string;
      generalIntroduction?: string;
      generalConclusion?: string;
      glossary?: Array<{ term: string; definition: string }>;
      bibliography?: string[];
      characters?: Array<{
        id: string;
        role: string;
        age: string;
        appearance: string;
        clothing: string;
        distinctiveFeatures: string;
      }>;
    } = {
      title,
      subtitle,
      description,
      targetAudience,
      generalIntroduction: generalIntroduction || undefined,
      generalConclusion: generalConclusion || undefined,
      glossary: rawGlossary.length > 0 ? rawGlossary : undefined,
      bibliography: rawBibliography.length > 0 ? rawBibliography : undefined,
      characters: rawCharacters.length > 0 ? rawCharacters : undefined,
    };

    if (!skipMeta) {
      const metaSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          description: { type: Type.STRING },
          targetAudience: { type: Type.STRING },
          generalIntroduction: { type: Type.STRING },
          generalConclusion: { type: Type.STRING },
          glossary: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
              },
              required: ['term', 'definition'],
            },
          },
          bibliography: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          characters: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                role: { type: Type.STRING },
                age: { type: Type.STRING },
                appearance: { type: Type.STRING },
                clothing: { type: Type.STRING },
                distinctiveFeatures: { type: Type.STRING },
              },
              required: ['id', 'role'],
            },
          },
        },
        required: ['title', 'description'],
      };

      const metaPayload = {
        title,
        subtitle,
        description,
        targetAudience,
        generalIntroduction,
        generalConclusion,
        glossary: rawGlossary,
        bibliography: rawBibliography,
        characters: rawCharacters.map((c: any) => ({
          id: String(c?.id || ''),
          role: String(c?.role || ''),
          age: String(c?.age || ''),
          appearance: String(c?.appearance || ''),
          clothing: String(c?.clothing || ''),
          distinctiveFeatures: String(c?.distinctiveFeatures || ''),
        })),
      };

      const runMetaTranslation = async (strictRetry = false) => {
        const metaPrompt = `Translate ALL fields of the following book metadata and front/back matter COMPLETELY into natural, publishing-grade ${targetLanguageLabel}.
CRITICAL RULES:
- NEVER leave ANY source-language (e.g. French) sentences, headings, or descriptions untranslated.${strictRetry ? `\n- STRICT RETRY: Your previous attempt left source-language words behind. Translate EVERY SINGLE WORD into ${targetLanguageLabel} only.` : ''}
- Preserve Markdown structure ("### ", "- ", "**bold**") inside generalIntroduction/generalConclusion if present.
- Return ONLY strict JSON matching the schema.

Source metadata:
${JSON.stringify(metaPayload)}`;

        const metaRes = await callGeminiWithResilience(clientAi, {
          contents: metaPrompt,
          preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
          maxRetriesPerModel: 2,
          preferGeminiFirst: false,
          timeoutMs: 36000,
          contextTag: `ALIAS Translate Meta -> ${langCode}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: metaSchema,
          },
        });
        if (!metaRes.text) return null;
        return safeParseLlmJson<any>(metaRes.text);
      };

      let parsedMeta: any = null;
      const sampleCheckSrc = [title, description, generalIntroduction, generalConclusion].filter(Boolean).join(' ');
      const getSampleOut = (m: any) =>
        m ? [m.title, m.description, m.generalIntroduction, m.generalConclusion].filter(Boolean).join(' ') : '';
      try {
        parsedMeta = await runMetaTranslation(false);
        if (!parsedMeta || isTranslationUntranslated(sampleCheckSrc, getSampleOut(parsedMeta), langCode, sourceLangCode)) {
          parsedMeta = await runMetaTranslation(true);
        }
      } catch {
        try {
          parsedMeta = await runMetaTranslation(true);
        } catch {
          parsedMeta = null;
        }
      }

      if (
        sampleCheckSrc.trim().length > 0 &&
        (!parsedMeta || isTranslationUntranslated(sampleCheckSrc, getSampleOut(parsedMeta), langCode, sourceLangCode))
      ) {
        throw new Error(
          `La traduction automatique des métadonnées vers ${targetLanguageLabel} est incomplète. Veuillez réessayer.`
        );
      }

      if (parsedMeta && typeof parsedMeta === 'object') {
        metaOut = {
          title: String(parsedMeta.title || title),
          subtitle: String(parsedMeta.subtitle ?? subtitle),
          description: String(parsedMeta.description || description),
          targetAudience: String(parsedMeta.targetAudience || targetAudience),
          generalIntroduction:
            generalIntroduction && parsedMeta.generalIntroduction
              ? String(parsedMeta.generalIntroduction)
              : generalIntroduction || undefined,
          generalConclusion:
            generalConclusion && parsedMeta.generalConclusion
              ? String(parsedMeta.generalConclusion)
              : generalConclusion || undefined,
          glossary:
            rawGlossary.length > 0 && Array.isArray(parsedMeta.glossary)
              ? parsedMeta.glossary
                  .filter((g: any) => g && g.term && g.definition)
                  .map((g: any) => ({ term: String(g.term), definition: String(g.definition) }))
              : rawGlossary.length > 0
              ? rawGlossary
              : undefined,
          bibliography:
            rawBibliography.length > 0 && Array.isArray(parsedMeta.bibliography)
              ? parsedMeta.bibliography.map((b: unknown) => String(b)).filter(Boolean)
              : rawBibliography.length > 0
              ? rawBibliography
              : undefined,
          characters:
            rawCharacters.length > 0 && Array.isArray(parsedMeta.characters)
              ? rawCharacters.map((srcChar: any, idx: number) => {
                  const trChar =
                    parsedMeta.characters.find((tc: any) => tc?.id === srcChar?.id) ||
                    parsedMeta.characters[idx];
                  return {
                    id: String(srcChar?.id || `char-${idx + 1}`),
                    role: String(trChar?.role || srcChar?.role || ''),
                    age: String(trChar?.age || srcChar?.age || ''),
                    appearance: String(trChar?.appearance || srcChar?.appearance || ''),
                    clothing: String(trChar?.clothing || srcChar?.clothing || ''),
                    distinctiveFeatures: String(trChar?.distinctiveFeatures || srcChar?.distinctiveFeatures || ''),
                  };
                })
              : undefined,
        };
      }
    }

    const chapterSchema = {
      type: Type.OBJECT,
      properties: {
        chapters: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              number: { type: Type.INTEGER },
              title: { type: Type.STRING },
              epigraph: { type: Type.STRING },
              paragraphs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              captions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['number', 'title', 'paragraphs'],
          },
        },
      },
      required: ['chapters'],
    };

    const translateChapterGroup = async (group: any[], strictRetry = false): Promise<any[]> => {
      const chPrompt = `Translate EVERY word of every chapter below into natural, idiomatic ${targetLanguageLabel}.
CRITICAL RULES:
1. ZERO SOURCE-LANGUAGE LEAKAGE: Translate 100% of titles, Markdown "### " subheadings, bullet points, paragraphs, epigraphs, and image captions into ${targetLanguageLabel}. Do NOT leave ANY French words or sentences behind${strictRetry ? ' — STRICT RETRY: rewrite any untouched sentence strictly into ' + targetLanguageLabel : ''}.
2. Preserve Markdown subheadings starting with "### ", bullet lines starting with "- ", and bold **terms** faithfully. Keep every paragraph in the same order and length depth (do NOT summarize or omit content).
3. If a paragraph quotes an authentic Quranic verse or Hadith in Arabic script inside « ... » and target language is not Arabic, keep ONLY that Arabic script quote inside « ... » and translate ALL commentary/narration into ${targetLanguageLabel}.
4. Return ONLY strict JSON matching the schema.

Source chapters:
${JSON.stringify(group)}`;

      const chRes = await callGeminiWithResilience(clientAi, {
        contents: chPrompt,
        preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
        maxRetriesPerModel: 2,
        preferGeminiFirst: false,
        timeoutMs: 48000,
        contextTag: `ALIAS Translate Ch.${group[0]?.number || '?'}-${group[group.length - 1]?.number || '?'} -> ${langCode}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: chapterSchema,
        },
      });
      if (!chRes.text) return [];
      const parsed = safeParseLlmJson<any>(chRes.text);
      return Array.isArray(parsed?.chapters) ? parsed.chapters : [];
    };

    const translatedChapters: Array<{
      number: number;
      title: string;
      epigraph?: string;
      paragraphs: string[];
      captions?: string[];
    }> = [];

    const BATCH_SIZE = 2;
    for (let i = 0; i < rawChapters.length; i += BATCH_SIZE) {
      const chunk = rawChapters.slice(i, i + BATCH_SIZE);
      let batchParsed: any[] = [];
      try {
        batchParsed = await translateChapterGroup(chunk, false);
      } catch {
        batchParsed = [];
      }

      for (let j = 0; j < chunk.length; j++) {
        const src = chunk[j];
        let tr = batchParsed.find((c: any) => Number(c?.number) === Number(src?.number)) || batchParsed[j];

        const needsSingleRetry = () => {
          if (!tr || !Array.isArray(tr.paragraphs) || tr.paragraphs.length === 0) return true;
          if (src?.title && isTranslationUntranslated(String(src.title), String(tr.title || ''), langCode, sourceLangCode)) {
            return true;
          }
          const srcParas: string[] = Array.isArray(src?.paragraphs) ? src.paragraphs : [];
          for (let pIdx = 0; pIdx < srcParas.length; pIdx++) {
            const sp = String(srcParas[pIdx] || '');
            const op = String(tr.paragraphs[pIdx] || '');
            if (sp.length >= 25 && isTranslationUntranslated(sp, op, langCode, sourceLangCode)) {
              return true;
            }
          }
          const srcJoined = [src?.title || '', ...srcParas].join('\n');
          const outJoined = [tr?.title || '', ...(tr?.paragraphs || [])].join('\n');
          return isTranslationUntranslated(srcJoined, outJoined, langCode, sourceLangCode);
        };

        if (needsSingleRetry()) {
          try {
            const singleParsed = await translateChapterGroup([src], true);
            if (singleParsed.length > 0) {
              tr = singleParsed[0];
            }
          } catch {
            // Checked strictly below
          }
        }

        if (needsSingleRetry()) {
          throw new Error(
            `La traduction automatique du chapitre ${src?.number || i + j + 1} vers ${targetLanguageLabel} a été interrompue ou est incomplète. Veuillez réessayer.`
          );
        }

        translatedChapters.push({
          number: Number(src?.number || i + j + 1),
          title: String(tr.title || src?.title || ''),
          epigraph: tr.epigraph ? String(tr.epigraph) : src?.epigraph ? String(src.epigraph) : undefined,
          paragraphs: tr.paragraphs.map((p: unknown) => String(p)),
          captions: Array.isArray(tr.captions)
            ? tr.captions.map((c: unknown) => String(c))
            : Array.isArray(src?.captions)
            ? src.captions.map((c: unknown) => String(c))
            : undefined,
        });
      }
    }

    res.json({
      success: true,
      translation: {
        targetLang: langCode,
        ...metaOut,
        chapters: translatedChapters,
      },
    });
  } catch (error: any) {
    console.error('[ALIAS API /api/translate-book Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, 'Impossible de traduire ce livre pour le moment.');
  }
});

// -------------------------------------------------------------
// ENDPOINT 1: GENERATE OUTLINE (Step 1 of Multi-Step generation)
// -------------------------------------------------------------
app.post('/api/generate-book/outline', async (req, res) => {
  try {
    const {
      title = '',
      idea = '',
      existingText = '',
      bookType = 'autre',
      lockCategory = false,
      language = 'Français',
      targetAudience = 'Tous publics',
      chaptersCount,
      targetChapters = 3,
      targetPages = 12,
      textDensity = 'moyenne',
      customWordsPerPage,
      writingStyle = 'creatif',
      visualStyle = 'realiste',
      coverColor,
      enableWebResearch = true,
      mode = 'idea'
    } = req.body;

    const finalChaptersCount = Number(chaptersCount || targetChapters || 3);
    const sourceText = mode === 'existing_text' ? (existingText || title || '') : (idea || title || '');
    const clientAi = getRuntimeAiClient();

    const orientation = await classifyBookTypeWithAi(clientAi, {
      title,
      idea: sourceText,
      requestedType: bookType,
      lockCategory: Boolean(lockCategory),
    });
    const resolvedBookType = orientation.bookType;

    console.log(`[ALIAS API] Planning editorial outline for "${title || sourceText.slice(0, 40)}" (type=${resolvedBookType}, auto=${orientation.autoOriented}, ${finalChaptersCount} ch., ${targetPages} p., lang=${language})...`);

    const spec = buildBookSpecification({
      title,
      subjectOrIdea: sourceText,
      bookType: resolvedBookType,
      lockCategory: true,
      language,
      targetAudience,
      targetChapters: finalChaptersCount,
      targetPages,
      textDensity,
      customWordsPerPage,
      writingStyle
    });

    const needsLiveResearch =
      enableWebResearch !== false &&
      (spec.necessiteSourcesVerifiees ||
        spec.bookCategory === 'expose_presentation' ||
        spec.bookCategory === 'academic_stem' ||
        spec.bookCategory === 'history_humanities');

    const researchPromise = needsLiveResearch
      ? Promise.race([
          conductBackgroundWebResearch(clientAi, sourceText, spec),
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)),
        ]).catch(() => undefined)
      : Promise.resolve(undefined);

    const outlinePromise = planBookEditorial(clientAi, spec, title, visualStyle, writingStyle);

    const [researchDossier, editorialPlan] = await Promise.all([
      researchPromise,
      outlinePromise,
    ]);

    const coverBrief = await generateCoverArtBrief(
      clientAi,
      spec,
      editorialPlan.title,
      editorialPlan.subtitle,
      visualStyle,
      coverColor
    );

    res.json({
      success: true,
      specification: spec,
      resolvedBookType: spec.resolvedBookType || resolvedBookType,
      categoryAutoOriented: orientation.autoOriented,
      categoryReason: orientation.reason,
      outline: editorialPlan,
      coverBrief,
      researchDossier
    });
  } catch (error: any) {
    console.error('[ALIAS API Outline Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, 'Impossible de générer le plan éditorial.');
  }
});

// -------------------------------------------------------------
// ENDPOINT 2: GENERATE CHAPTER BATCH (Step 2 of Multi-Step generation)
// -------------------------------------------------------------
app.post('/api/generate-book/chapter-batch', async (req, res) => {
  try {
    const {
      specification,
      outline,
      characters = [],
      startIndex = 0,
      endIndex = 2,
      language = 'Français',
      targetAudience = 'Tous publics',
      targetPages = 12,
      textDensity = 'moyenne',
      customWordsPerPage,
      writingStyle = 'creatif',
      visualStyle = 'realiste',
      enableImages = true,
      totalChapters = 3,
      bookType = 'roman',
      title = '',
      idea = '',
      continuity: incomingContinuity,
      previousParagraphs = [],
      researchDossier
    } = req.body;

    const chaptersOutline = outline?.chaptersOutline || [];
    const batchSlice = chaptersOutline.slice(startIndex, endIndex);
    const clientAi = getRuntimeAiClient();

    const spec = specification || buildBookSpecification({
      title,
      subjectOrIdea: idea || title,
      bookType,
      language,
      targetAudience,
      targetChapters: totalChapters,
      targetPages,
      textDensity,
      customWordsPerPage,
      writingStyle
    });

    console.log(`[ALIAS API] Generating chapter batch ${startIndex + 1}..${Math.min(endIndex, chaptersOutline.length)} (${spec.bookCategory}, ${spec.language || language})...`);

    const generatedChapters: any[] = [];
    const newParagraphsMatrix: string[][] = [...(previousParagraphs || [])];
    const imageTasks: Promise<void>[] = [];
    let imageNotice: string | undefined;

    const targetParagraphsCount = Math.max(
      4,
      Math.min(24, Math.round((spec.targetWordsPerChapter || 1200) / 140))
    );

    const continuity: ContinuityContext = {
      coveredTopics: [...(incomingContinuity?.coveredTopics || [])],
      activeCharactersOrEntities: incomingContinuity?.activeCharactersOrEntities || (characters || []).map((c: any) => c.name),
      lastChapterTitle: incomingContinuity?.lastChapterTitle || '',
      accumulatedSummary: incomingContinuity?.accumulatedSummary || '',
      lastChapterEnding: incomingContinuity?.lastChapterEnding || '',
      studiedHadithIds: [...(incomingContinuity?.studiedHadithIds || [])],
      studiedHadithRefs: [...(incomingContinuity?.studiedHadithRefs || [])],
      chapterSummaries: [...(incomingContinuity?.chapterSummaries || [])],
      usedSubheadings: [...(incomingContinuity?.usedSubheadings || [])],
      usedOpeningStems: [...(incomingContinuity?.usedOpeningStems || [])],
      usedExamples: [...(incomingContinuity?.usedExamples || [])],
    };

    const batchedChapters = await generateChapterBatchAI(
      clientAi,
      spec,
      batchSlice,
      characters || [],
      totalChapters,
      targetParagraphsCount,
      writingStyle,
      continuity,
      newParagraphsMatrix,
      researchDossier,
      chaptersOutline
    );

    for (const chapterObj of batchedChapters) {
      if (enableImages && chapterObj.scenes && chapterObj.scenes.length > 0) {
        const scene = chapterObj.scenes[0];
        const paraIdx =
          typeof scene.paragraphIndex === 'number' &&
          scene.paragraphIndex >= 0 &&
          scene.paragraphIndex < (chapterObj.paragraphs || []).length
            ? scene.paragraphIndex
            : 0;
        scene.paragraphIndex = paraIdx;
        const matchedExcerpt = (chapterObj.paragraphs?.[paraIdx] || '').slice(0, 1200);
        const charAnchor = (characters || []).map((c: any) =>
          `${c.name}: ${c.appearance || ''}`
        ).join('. ');

        const existingCleanPrompt =
          typeof scene.imagePrompt === 'string' && scene.imagePrompt.trim().length >= 18
            ? scene.imagePrompt.trim()
            : '';
        const cleanSceneFocus =
          existingCleanPrompt ||
          [scene.actions, scene.location, charAnchor, matchedExcerpt.slice(0, 650)]
            .filter(Boolean)
            .join(', ')
            .slice(0, 950);
        scene.imagePrompt = cleanSceneFocus;
        chapterObj.scenes = [scene];

        // Illustrations are generated right after via Nano Banana / fast AI Horde dual-key loop
        delete scene.imageUrl;
      } else {
        chapterObj.scenes = [];
      }

      generatedChapters.push(chapterObj);
      newParagraphsMatrix.push(chapterObj.paragraphs || []);
      recordChapterIntoContinuity(continuity, chapterObj);
      continuity.accumulatedSummary += ` [Ch.${chapterObj.number}: ${chapterObj.title}]`;
    }

    res.json({
      success: true,
      chapters: generatedChapters,
      continuity,
      previousParagraphs: newParagraphsMatrix,
      nextStartIndex: endIndex,
      isFinished: endIndex >= chaptersOutline.length,
      imageNotice
    });
  } catch (error: any) {
    if (Number(error?.statusCode) === 429 || error?.reason === 'quota') {
      console.info('[ALIAS API Chapter Batch Notice]:', error?.message || error);
    } else {
      console.warn('[ALIAS API Chapter Batch Warning]:', error?.message || error);
    }
    sendStructuredBookApiError(res, error, 'Impossible de rédiger ce lot de chapitres.');
  }
});

// -------------------------------------------------------------
// ENDPOINT 2.5: FINALIZE & AUDIT BOOK (Step 3 of Multi-Step generation)
// -------------------------------------------------------------
app.post('/api/generate-book/finalize', async (req, res) => {
  try {
    const {
      params = {},
      specification,
      outline,
      coverBrief,
      chapters = [],
      researchDossier,
      imageNotice: incomingImageNotice
    } = req.body;

    const clientAi = getRuntimeAiClient();
    let imageGenerationNotice: string | undefined = incomingImageNotice;

    const coverImage: string | undefined =
      params.coverMode === 'import' && params.importedCoverImage
        ? params.importedCoverImage
        : undefined;

    const effectiveDensity = specification?.textDensity || params.textDensity || 'moyenne';
    const computedWordsPerPage = resolveWordsPerPage(effectiveDensity, params.customWordsPerPage);

    const book: Book = {
      id: `book-${Date.now()}`,
      title: outline?.title || params.title || 'Ouvrage',
      subtitle: outline?.subtitle || '',
      authorName: typeof params.authorName === 'string' && params.authorName.trim() ? params.authorName.trim() : undefined,
      publisherName: typeof params.publisherName === 'string' && params.publisherName.trim() ? params.publisherName.trim() : undefined,
      storeName: typeof params.storeName === 'string' && params.storeName.trim() ? params.storeName.trim() : undefined,
      storeUrl: typeof params.storeUrl === 'string' && params.storeUrl.trim() ? params.storeUrl.trim() : undefined,
      description: outline?.description || '',
      type: specification?.resolvedBookType || params.bookType || 'autre',
      language: params.language || 'Français',
      targetAudience: specification?.targetAudience || params.targetAudience || 'Tous publics',
      writingStyle: params.writingStyle || 'creatif',
      visualStyle: params.visualStyle || 'realiste',
      layoutTemplate: params.layoutTemplate || 'roman_illustre',
      enableImages: !!params.enableImages,
      enableVoice: !!params.enableVoice,
      targetChapters: specification?.targetChapters || params.chaptersCount || chapters.length,
      targetPages: specification?.targetPages || params.targetPages || 12,
      textDensity: effectiveDensity,
      wordsPerPage: computedWordsPerPage,
      coverPrompt: outline?.coverPrompt || '',
      coverBrief,
      coverColor: params.coverColor,
      coverMode: params.coverMode || 'auto',
      documentBackgroundMode: params.documentBackgroundMode || 'default',
      documentBackgroundColor:
        typeof params.documentBackgroundColor === 'string' && params.documentBackgroundColor.trim()
          ? params.documentBackgroundColor.trim()
          : undefined,
      documentBackgroundImage:
        params.documentBackgroundMode === 'image' && typeof params.documentBackgroundImage === 'string'
          ? params.documentBackgroundImage
          : undefined,
      characters: outline?.characters || [],
      generalIntroduction: outline?.generalIntroduction,
      generalConclusion: outline?.generalConclusion,
      glossary: outline?.glossary,
      bibliography: outline?.bibliography,
      chapters,
      coverImage,
      imageGenerationNotice,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isUserCreation: true,
      lastReadPage: 0,
      readingProgress: 0,
      rating: 5.0,
      bookmarks: [],
      specification,
      researchDossier,
      enableWebResearch: params.enableWebResearch !== false,
    };

    const validatedBook = await ensureValidatedBookQualityAndRepair(
      clientAi,
      book,
      outline?.chaptersOutline,
      researchDossier
    );
    if (imageGenerationNotice) {
      validatedBook.imageGenerationNotice = imageGenerationNotice;
    }
    if (!validatedBook.salesDescription) {
      validatedBook.salesDescription = buildPersuasiveSalesDescription(validatedBook);
    }
    const score = validatedBook.qualityAudit?.score ?? 0;
    console.log(`[ALIAS API] Multi-step book finalized & repaired: ${validatedBook.chapters.length} chapters, score ${score}/100, approved=${validatedBook.qualityAudit?.isApproved}`);

    res.json({ success: true, book: validatedBook });
  } catch (error: any) {
    console.error('[ALIAS API Finalize Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, 'Erreur lors de la finalisation et de l’audit du livre.');
  }
});

// -------------------------------------------------------------
// ENDPOINT 2B: AUTO-REPAIR & RE-AUDIT (/api/repair-book)
// Automatically repairs failing chapters & re-runs 4-axis editorial checks
// -------------------------------------------------------------
app.post('/api/repair-book', async (req, res) => {
  try {
    const incomingBook = req.body?.book as Book | undefined;
    if (!incomingBook || !Array.isArray(incomingBook.chapters)) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Livre invalide pour la réparation éditoriale.',
      });
    }

    let clientAi: GoogleGenAI | null = null;
    try {
      clientAi = getRuntimeAiClient();
    } catch {
      clientAi = null;
    }

    const repairedBook = await ensureValidatedBookQualityAndRepair(
      clientAi,
      incomingBook,
      undefined,
      incomingBook.researchDossier
    );
    if (!repairedBook.salesDescription) {
      repairedBook.salesDescription = buildPersuasiveSalesDescription(repairedBook);
    }

    res.json({ success: true, book: repairedBook });
  } catch (error: any) {
    console.error('[ALIAS API /api/repair-book Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, 'Impossible de réparer ce livre pour le moment.');
  }
});

// -------------------------------------------------------------
// ENDPOINT 3: FULL GENERATION (/api/generate-book)
// Master professional book creation pipeline with 100-pt Quality Audit
// -------------------------------------------------------------
app.post('/api/generate-book', async (req, res) => {
  try {
    console.log(`[ALIAS API] Full book generation initiated for: "${req.body.title || req.body.idea || 'Livre'}"`);
    const clientAi = getRuntimeAiClient();

    const fullBook = await createProfessionalBook(
      clientAi,
      req.body,
      (step, progress, msg) => {
        console.log(`[ALIAS Progress ${progress}%] ${msg}`);
      },
      fetchRealAiImage
    );

    if (!fullBook.salesDescription) {
      fullBook.salesDescription = buildPersuasiveSalesDescription(fullBook);
    }

    console.log(`[ALIAS API] Book successfully created and audited: ${fullBook.chapters.length} chapters, score: ${fullBook.qualityAudit?.score}/100`);
    res.json({ success: true, book: fullBook });
  } catch (error: any) {
    console.error('[ALIAS API Error] /api/generate-book:', error?.message || error);
    sendStructuredBookApiError(res, error, "Erreur lors de la génération de l'e-book");
  }
});

// -------------------------------------------------------------
// ENDPOINT: BACKGROUND WEB RESEARCH (/api/research-topic)
// -------------------------------------------------------------
app.post('/api/research-topic', async (req, res) => {
  try {
    const { topic = '', bookType = 'autre', language = 'Français' } = req.body;
    const spec = buildBookSpecification({
      title: topic,
      subjectOrIdea: topic,
      bookType,
      language
    });

    const dossier = await conductBackgroundWebResearch(getRuntimeAiClient(), topic, spec);
    res.json({ success: true, dossier });
  } catch (error: any) {
    console.error('[ALIAS API Error] /api/research-topic:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// -------------------------------------------------------------
// ENDPOINT: 100% FREE REAL MARKET VALIDATION & OPPORTUNITY SCORE
// Combines keyless free APIs (HN, Apple Books, OpenLibrary, Reddit, Wikipedia, OpenAlex)
// + optional free-tier Serper/Tavily/Product Hunt + Gemini API synthesis
// -------------------------------------------------------------
app.post('/api/market-validation', async (req, res) => {
  try {
    const { query = '', language = 'Français' } = req.body || {};
    const clientAi = getRuntimeAiClient();
    const report = await analyzeMarketOpportunityFree(clientAi, String(query), String(language));
    res.json({ success: true, report });
  } catch (error: any) {
    console.error('[Market Validation Error]:', error?.message || error);
    sendStructuredBookApiError(res, error, "Impossible d'analyser le marché pour le moment.");
  }
});

// -------------------------------------------------------------
// ENDPOINT: ON-DEMAND HIGH-TICKET & FAST-SELLING BOOK ESTIMATES
// Runs strictly when explicitly requested by the user.
// -------------------------------------------------------------
app.post('/api/market-high-ticket-estimates', async (req, res) => {
  try {
    const { niche = '', language = 'Français', priceRange = 'all_high' } = req.body || {};
    const clientAi = getRuntimeAiClient();
    const report = await findHighTicketBookEstimates(clientAi, {
      niche: String(niche || ''),
      language: String(language || 'Français'),
      priceRange,
    });
    res.json({ success: true, report });
  } catch (error: any) {
    console.error('[High-Ticket Estimates Error]:', error?.message || error);
    sendStructuredBookApiError(
      res,
      error,
      'Impossible de calculer les estimations de livres rentables pour le moment.'
    );
  }
});

// -------------------------------------------------------------
// ENDPOINT: GROQ EBOOK SUBSECTION GENERATOR (openai/gpt-oss-120b)
// Server-side only using process.env.GROQ_API_KEY -> https://api.groq.com/openai/v1/chat/completions
// Enforces anti-lies ([À VÉRIFIER]) and anti-repetition editorial rules.
// -------------------------------------------------------------
app.post('/api/groq/generate-subsection', async (req, res) => {
  try {
    const {
      sujetSousPartie = '',
      paragraphePrecedent = '',
      language = 'Français',
      targetWords = 400,
    } = req.body || {};

    const cleanSubject = String(sujetSousPartie || '').trim();
    if (!cleanSubject) {
      return res.status(400).json({
        success: false,
        error: 'Le sujet de la sous-partie (sujetSousPartie) est requis.',
      });
    }

    const fallbackAi = getRuntimeAiClient();
    const result = await generateEbookSubsectionWithGroq({
      sujetSousPartie: cleanSubject,
      paragraphePrecedent: String(paragraphePrecedent || ''),
      language: String(language || 'Français'),
      targetWords: Number(targetWords) || 400,
      fallbackAi,
    });

    return res.json({
      success: true,
      text: result.text,
      modelUsed: result.modelUsed,
      provider: result.provider,
    });
  } catch (error: any) {
    console.error('[Groq Subsection Error]:', String(error?.message || error || ''));
    return sendStructuredBookApiError(
      res,
      error,
      'Impossible de générer la sous-partie via Groq pour le moment.'
    );
  }
});

// -------------------------------------------------------------
// ENDPOINT: ~10-SECOND PROMOTIONAL E-BOOK VOICEOVER SCRIPT
// Uses Groq / Gemini resilience to produce a punchy 22–30 word spoken ad CTA
// presenting the book briefly and inviting viewers to go to the bio link.
// -------------------------------------------------------------
app.post('/api/generate-promo-voiceover', async (req, res) => {
  try {
    const {
      title = '',
      subtitle = '',
      description = '',
      type = 'guide',
      language = 'Français',
      targetAudience = '',
      chapterTitles = [],
    } = req.body || {};

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({
        success: false,
        error: 'Le titre du livre est requis.',
      });
    }

    const chaptersHint = Array.isArray(chapterTitles)
      ? chapterTitles.filter(Boolean).slice(0, 5).join(', ')
      : '';

    const systemInstruction = `Tu es un rédacteur publicitaire expert en voix off courtes pour Reels, TikTok et YouTube Shorts.
CONTRAINTES STRICTES :
1. Écris UNIQUEMENT le texte brut à lire à voix haute (sans guillemets extérieurs, sans titre, sans emojis, sans hashtags, sans indications entre parenthèses ni crochets).
2. Durée impérative d'environ 10 secondes à l'oral : STRICTEMENT entre 22 et 32 mots (pour le chinois : 40 à 58 caractères).
3. Structure : accroche vive + présentation brève du livre et de son bénéfice réel + appel à l'action clair invitant à aller dans la bio pour trouver le lien.
4. Style naturel, direct, humain, convaincant. N'invente aucun chiffre ni promesse mensongère.
5. Interdiction d'utiliser : "Plongeons dans", "Dans un monde où", "En somme", "En conclusion".`;

    const userPrompt = `Rédige une voix off publicitaire d'environ 10 secondes en ${language} pour cet e-book :
- Titre : ${cleanTitle}
${subtitle ? `- Sous-titre : ${subtitle}\n` : ''}- Type : ${type}
${targetAudience ? `- Public : ${targetAudience}\n` : ''}${description ? `- Résumé : ${String(description).slice(0, 320)}\n` : ''}${chaptersHint ? `- Chapitres : ${chaptersHint}\n` : ''}
Termine en disant naturellement d'aller dans la bio pour trouver le lien et récupérer l'e-book.`;

    const fallbackAi = getRuntimeAiClient();
    const resAi = await callGeminiWithResilience(fallbackAi, {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      config: {
        systemInstruction,
        temperature: 0.8,
        topP: 0.9,
        maxOutputTokens: 280,
      },
      timeoutMs: 18000,
      maxRetriesPerModel: 1,
      contextTag: 'Promo Voiceover 10s',
    });

    const cleaned = String(resAi.text || '')
      .replace(/^["«“'`\s]+|["»”'`\s]+$/g, '')
      .replace(/[#*_`]+/g, '')
      .replace(/\[[^\]]*\]|\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) {
      throw new Error('La génération de la voix off a renvoyé un texte vide.');
    }

    return res.json({
      success: true,
      voiceoverText: cleaned,
      modelUsed: resAi.modelUsed || 'openai/gpt-oss-120b',
    });
  } catch (error: any) {
    console.error('[Promo Voiceover Error]:', String(error?.message || error || ''));
    return sendStructuredBookApiError(
      res,
      error,
      'Impossible de générer la voix off publicitaire pour le moment.'
    );
  }
});

// -----------------------------------------------------------------
// HYBRID COEXISTING IMAGE ENDPOINT (Gemini Visual Director + Nano Banana <-> AI Horde)
// -----------------------------------------------------------------
app.post('/api/generate-image', async (req, res) => {
  try {
    const {
      prompt = '',
      subject,
      sectionTitle,
      passageContext,
      characterDetails,
      bookType,
      aspectRatio = '1:1',
      autoSubmitHorde = false,
      preferredEngine = 'auto',
      width = 512,
      height = 512,
    } = req.body || {};

    const rawPrompt = typeof prompt === 'string' ? prompt.trim() : '';
    if (!rawPrompt && !passageContext && !subject) {
      return res.status(400).json({ success: false, message: 'Prompt ou contexte requis.' });
    }

    const sharpPrompt = await refineSharpEditorialPromptWithNanoBananaKey(rawPrompt, 'realiste', {
      subject,
      sectionTitle,
      passageContext,
      characterDetails,
      bookType,
      aspectRatio,
    });

    let nbResult: { imageData: string | null; quotaOrPaidBlocked: boolean; message?: string } = {
      imageData: null,
      quotaOrPaidBlocked: false,
    };

    if (preferredEngine !== 'ai_horde') {
      nbResult = await tryStandardNanoBananaImage(sharpPrompt, aspectRatio);
      if (nbResult.imageData) {
        return res.json({
          success: true,
          provider: 'nano_banana',
          imageUrl: nbResult.imageData,
          refinedPrompt: sharpPrompt,
          nanoBananaActive: true,
          paidKeyRequired: false,
        });
      }
    } else {
      nbResult = {
        imageData: null,
        quotaOrPaidBlocked: true,
        message: 'Mode rapide AI Horde photoréaliste actif.',
      };
    }

    let hordeJobId: string | undefined;
    if ((autoSubmitHorde || preferredEngine === 'ai_horde') && !isImageGenerationOnCooldown()) {
      const submitted = await submitAiHordeAsyncWithFallback(
        sanitizeAiHordePrompt(sharpPrompt, 'realiste'),
        { width: Number(width) || 448, height: Number(height) || 448, style: 'realiste' }
      ).catch(() => null);
      if (submitted?.ok && submitted.data?.id) {
        hordeJobId = String(submitted.data.id);
      }
    }

    return res.json({
      success: false,
      fallbackToAiHorde: true,
      provider: 'ai_horde',
      quotaOrPaidBlocked: nbResult.quotaOrPaidBlocked,
      paidKeyRequired: nbResult.quotaOrPaidBlocked,
      nanoBananaActive: !nbResult.quotaOrPaidBlocked,
      refinedPrompt: sharpPrompt,
      hordeJobId,
      message: nbResult.message || 'Génération combinée active via Gemini + AI Horde photoréaliste.',
    });
  } catch (error: any) {
    console.error('[ALIAS /api/generate-image Error]:', error?.message || error);
    return res.status(500).json({
      success: false,
      fallbackToAiHorde: true,
      message: error?.message || 'Erreur lors de la préparation de l’image.',
    });
  }
});

// -----------------------------------------------------------------
// AI HORDE PROXY ENDPOINTS (Paced POST async -> fast check -> status)
// -----------------------------------------------------------------
app.post('/api/ai-horde/async', async (req, res) => {
  try {
    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!rawPrompt) {
      return res.status(400).json({ success: false, message: 'Prompt requis pour AI Horde.' });
    }

    const width = req.body?.width ? Number(req.body.width) : 512;
    const height = req.body?.height ? Number(req.body.height) : 512;
    const style = typeof req.body?.style === 'string' ? req.body.style : 'realiste';
    const submitted = await submitAiHordeAsyncWithFallback(
      sanitizeAiHordePrompt(rawPrompt, style),
      { width, height, style }
    );
    const data: any = submitted.data || {};
    if (!submitted.ok || !data?.id) {
      return res.status(submitted.status >= 400 ? submitted.status : 502).json({
        success: false,
        message: data?.message || 'AI Horde n’a pas accepté la demande de génération.',
      });
    }

    return res.json({
      success: true,
      id: data.id,
      kudos: data.kudos,
    });
  } catch (error: any) {
    console.error('[ALIAS AI Horde Async Error]:', error?.message || error);
    return res.status(500).json({
      success: false,
      message: error?.message || 'Erreur de connexion à AI Horde.',
    });
  }
});

app.get('/api/ai-horde/check/:id', async (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) {
      return res.status(400).json({ success: false, message: 'Identifiant AI Horde manquant.' });
    }

    const checkResp = await fetch(
      `${AI_HORDE_BASE_URL}/api/v2/generate/check/${encodeURIComponent(jobId)}`,
      { headers: getAiHordeHeaders(false) }
    );
    const data: any = await checkResp.json().catch(() => ({}));
    if (!checkResp.ok) {
      return res.status(checkResp.status).json({
        success: false,
        message: data?.message || 'Erreur lors de la vérification AI Horde.',
      });
    }

    return res.json({
      success: true,
      done: Boolean(data.done),
      faulted: Boolean(data.faulted),
      is_possible: data.is_possible !== false,
      wait_time: Number(data.wait_time || 0),
      queue_position: Number(data.queue_position || 0),
      waiting: Number(data.waiting || 0),
      processing: Number(data.processing || 0),
      finished: Number(data.finished || 0),
    });
  } catch (error: any) {
    console.error('[ALIAS AI Horde Check Error]:', error?.message || error);
    return res.status(500).json({
      success: false,
      message: error?.message || 'Erreur lors de la vérification AI Horde.',
    });
  }
});

app.get('/api/ai-horde/status/:id', async (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) {
      return res.status(400).json({ success: false, message: 'Identifiant AI Horde manquant.' });
    }

    const statusResp = await fetch(
      `${AI_HORDE_BASE_URL}/api/v2/generate/status/${encodeURIComponent(jobId)}`,
      { headers: getAiHordeHeaders(false) }
    );
    const data: any = await statusResp.json().catch(() => ({}));
    if (!statusResp.ok) {
      return res.status(statusResp.status).json({
        success: false,
        message: data?.message || 'Erreur lors de la récupération de l’image AI Horde.',
      });
    }

    const generations = Array.isArray(data.generations) ? data.generations : [];
    const imgUrl = typeof generations?.[0]?.img === 'string' ? generations[0].img : null;
    const imgDataUrl = imgUrl ? await fetchImageUrlAsDataUri(imgUrl) : null;

    return res.json({
      success: Boolean(imgUrl),
      done: Boolean(data.done),
      faulted: Boolean(data.faulted),
      generations,
      img: imgUrl,
      imgDataUrl,
    });
  } catch (error: any) {
    console.error('[ALIAS AI Horde Status Error]:', error?.message || error);
    return res.status(500).json({
      success: false,
      message: error?.message || 'Erreur lors de la récupération du statut AI Horde.',
    });
  }
});

app.delete('/api/ai-horde/cancel/:id', async (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) {
      return res.status(400).json({ success: false });
    }
    await cancelAiHordeJobById(jobId);
    return res.json({ success: true });
  } catch {
    return res.json({ success: false });
  }
});

// -----------------------------------------------------------------
// REGENERATE A SINGLE SCENE ILLUSTRATION
// -----------------------------------------------------------------
app.post('/api/regenerate-scene-image', async (req, res) => {
  try {
    const {
      prompt = '',
      visualStyle = 'realiste',
      characterDetails = '',
      subject,
      sectionTitle,
      passageContext,
      bookType,
    } = req.body || {};

    const diag = await generateRealAiImageWithDiagnostics(
      prompt || passageContext || subject || 'Editorial scene',
      visualStyle,
      512,
      512,
      75000,
      {
        subject,
        sectionTitle,
        passageContext,
        characterDetails,
        bookType,
        aspectRatio: '1:1',
      }
    );
    if (!diag.imageData) {
      return res.status(502).json({
        success: false,
        error: diag.message || 'Impossible de générer l’illustration pour le moment.',
      });
    }
    return res.json({ success: true, imageUrl: diag.imageData, provider: diag.provider });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// -----------------------------------------------------------------
// GENERATE OR REGENERATE BOOK COVER IMAGE WITH USER COLOR
// -----------------------------------------------------------------
app.post('/api/generate-cover-image', async (req, res) => {
  try {
    const {
      title = '',
      subtitle = '',
      description = '',
      bookType = 'autre',
      visualStyle = 'realiste',
      coverColor,
      specification,
    } = req.body || {};

    const effectiveSpec =
      specification ||
      buildBookSpecification({
        title: title || 'Ouvrage',
        subjectOrIdea: `${title} ${description}`.trim(),
        bookType,
      });

    let clientAi: GoogleGenAI | null = null;
    try {
      clientAi = getRuntimeAiClient();
    } catch {
      clientAi = null;
    }

    const updatedBrief = await generateCoverArtBrief(
      clientAi,
      effectiveSpec,
      title || effectiveSpec.exactSubject,
      subtitle || '',
      visualStyle,
      coverColor
    );

    const fullPrompt = `${updatedBrief.image_prompt} [Negative prompt: ${updatedBrief.negative_prompt || 'text, watermark'}]`;
    const diag = await generateRealAiImageWithDiagnostics(
      fullPrompt,
      updatedBrief.style_visuel || visualStyle || 'realiste',
      512,
      576,
      75000,
      {
        subject: title || effectiveSpec.exactSubject,
        sectionTitle: 'Couverture',
        passageContext: description,
        bookType,
        aspectRatio: '3:4',
      }
    );

    if (!diag.imageData) {
      return res.json({
        success: false,
        coverBrief: updatedBrief,
        requiresPaidKey: !!diag.requiresPaidKey,
        reason: diag.reason || 'error',
        message: diag.message || 'Impossible de générer l’image de couverture pour le moment.',
      });
    }

    return res.json({
      success: true,
      coverImage: diag.imageData,
      coverBrief: updatedBrief,
      provider: diag.provider,
    });
  } catch (error: any) {
    console.error('[ALIAS API Cover Image Error]:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Erreur lors de la génération de l’image de couverture.',
    });
  }
});

// -----------------------------------------------------------------
// AI VOICE SYNTHESIS (GEMINI TTS)
// -----------------------------------------------------------------
app.post('/api/generate-speech', async (req, res) => {
  try {
    const { text, voiceName = 'Kore', stylePrompt = 'Narration chaleureuse et immersive pour livre audio' } = req.body;

    if (!text || text.trim().length === 0) {
      return res.status(400).json({ error: 'Text is required for TTS' });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: text.slice(0, 1000),
              speechMetadata: {
                style: stylePrompt,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      return res.json({
        success: true,
        audioUrl: `data:audio/wav;base64,${base64Audio}`,
      });
    }

    res.status(500).json({ success: false, error: 'No audio returned from model' });
  } catch (error: any) {
    console.warn('[ALIAS API TTS Note]', error?.message || error);
    res.status(500).json({ success: false, error: error.message || 'TTS Error' });
  }
});

// -----------------------------------------------------------------
// HELPER: SMART PDF PAGE SLICING FOR FAST, RELIABLE EXERCISE SOLVING
// -----------------------------------------------------------------
interface PdfBatchPrepared {
  images: Array<{ mimeType: string; data: string; pageNumber: number }>;
  fallbackPdfBase64: string;
  totalPages: number;
  startPage: number;
  endPage: number;
  wasSliced: boolean;
}

function parseRequestedPageRange(
  scopeHint: string,
  totalPages: number,
  autoStartPage = 1
): { startPage: number; endPage: number } {
  const hint = scopeHint || '';

  // Match "pages 2 à 4", "pages 2-4", "p. 4 a 6", "p 4-5"
  const rangeMatch = hint.match(/\b(?:pages?|p\.?)\s*(\d{1,4})\s*(?:à|a|-|–|au|et)\s*(\d{1,4})/i);
  if (rangeMatch) {
    const rawStart = Math.max(1, Math.min(totalPages, Number(rangeMatch[1]) || 1));
    const rawEnd = Math.max(rawStart, Math.min(totalPages, Number(rangeMatch[2]) || rawStart));
    // Cap batch to max 2 pages so analysis stays fast & within rate limits
    return { startPage: rawStart, endPage: Math.min(totalPages, rawEnd, rawStart + 1) };
  }

  // Match single page "page 4", "p. 24", "p.2"
  const singleMatch = hint.match(/\b(?:pages?|p\.?)\s*(\d{1,4})\b/i);
  if (singleMatch) {
    const p = Math.max(1, Math.min(totalPages, Number(singleMatch[1]) || 1));
    return { startPage: p, endPage: p };
  }

  // Default: 1 content page when document is multi-page (>=4p) to stay ultra-fast, else up to 2 pages
  if (totalPages >= 4) {
    return { startPage: autoStartPage, endPage: autoStartPage };
  }
  return { startPage: autoStartPage, endPage: Math.min(totalPages, autoStartPage + 1) };
}

async function detectFirstContentPage(inputBytes: Buffer, totalPages: number): Promise<number> {
  if (totalPages < 3) return 1;
  try {
    const { execFile } = await import('child_process');
    const { promisify } = await import('util');
    const os = await import('os');
    const execFileAsync = promisify(execFile);
    const tmpFile = path.join(os.tmpdir(), `alias-p1-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.pdf`);
    try {
      await fs.writeFile(tmpFile, inputBytes);
      const { stdout } = await execFileAsync(
        'gs',
        ['-sDEVICE=txtwrite', '-dFirstPage=1', '-dLastPage=1', '-o', '-', '-q', tmpFile],
        { timeout: 1500 }
      );
      const compact = (stdout || '').replace(/\s+/g, ' ').trim();
      const hasExerciseCue = /\b(exercice|problème|question|calculer|déterminer|montrer|démontrer|soit)\b/i.test(
        compact
      );
      if (!hasExerciseCue && compact.length < 220) {
        return 2;
      }
    } finally {
      await fs.unlink(tmpFile).catch(() => {});
    }
  } catch {
    // Ignore if gs unavailable
  }
  return 1;
}

async function renderPdfPagesAsPng(
  inputBytes: Buffer,
  startPage: number,
  endPage: number
): Promise<Array<{ mimeType: string; data: string; pageNumber: number }>> {
  const { execFile } = await import('child_process');
  const { promisify } = await import('util');
  const os = await import('os');
  const execFileAsync = promisify(execFile);

  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const tmpPdf = path.join(os.tmpdir(), `alias-in-${uid}.pdf`);
  const tmpOutPattern = path.join(os.tmpdir(), `alias-pg-${uid}-%03d.png`);
  const generatedFiles: string[] = [];

  try {
    await fs.writeFile(tmpPdf, inputBytes);
    await execFileAsync(
      'gs',
      [
        '-sDEVICE=png16m',
        '-r150',
        `-dFirstPage=${startPage}`,
        `-dLastPage=${endPage}`,
        '-o',
        tmpOutPattern,
        '-q',
        tmpPdf,
      ],
      { timeout: 8000 }
    );

    const images: Array<{ mimeType: string; data: string; pageNumber: number }> = [];
    const pageCount = endPage - startPage + 1;
    for (let i = 0; i < pageCount; i++) {
      const idxStr = String(i + 1).padStart(3, '0');
      const pngPath = path.join(os.tmpdir(), `alias-pg-${uid}-${idxStr}.png`);
      generatedFiles.push(pngPath);
      const buf = await fs.readFile(pngPath);
      images.push({
        mimeType: 'image/png',
        data: buf.toString('base64'),
        pageNumber: startPage + i,
      });
    }
    return images;
  } finally {
    await fs.unlink(tmpPdf).catch(() => {});
    for (const f of generatedFiles) {
      await fs.unlink(f).catch(() => {});
    }
  }
}

async function preparePdfForExerciseBatch(
  rawBase64: string,
  scopeHint: string
): Promise<PdfBatchPrepared> {
  try {
    const inputBytes = Buffer.from(rawBase64, 'base64');
    const srcDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: true });
    const totalPages = srcDoc.getPageCount();

    const hasExplicitPage = /\b(?:pages?|p\.?)\s*\d+/i.test(scopeHint || '');
    const autoStartPage = hasExplicitPage ? 1 : await detectFirstContentPage(inputBytes, totalPages);
    const { startPage, endPage } = parseRequestedPageRange(scopeHint, totalPages, autoStartPage);

    // Render crisp 150dpi PNGs for selected pages (dramatically lighter & faster than PDF streams)
    try {
      const images = await renderPdfPagesAsPng(inputBytes, startPage, endPage);
      if (images.length > 0) {
        return {
          images,
          fallbackPdfBase64: '',
          totalPages,
          startPage,
          endPage,
          wasSliced: totalPages > endPage - startPage + 1,
        };
      }
    } catch (pngErr: any) {
      console.warn('[ALIAS PDF->PNG fallback to PDF slice]:', pngErr?.message || pngErr);
    }

    if (totalPages <= 2 && startPage === 1 && endPage === totalPages) {
      return {
        images: [],
        fallbackPdfBase64: rawBase64,
        totalPages,
        startPage: 1,
        endPage: totalPages,
        wasSliced: false,
      };
    }

    const outDoc = await PDFDocument.create();
    const indices = Array.from({ length: endPage - startPage + 1 }, (_, i) => startPage - 1 + i);
    const copied = await outDoc.copyPages(srcDoc, indices);
    copied.forEach((page) => outDoc.addPage(page));
    const slicedBytes = await outDoc.save();

    return {
      images: [],
      fallbackPdfBase64: Buffer.from(slicedBytes).toString('base64'),
      totalPages,
      startPage,
      endPage,
      wasSliced: true,
    };
  } catch (sliceErr: any) {
    console.warn('[ALIAS PDF Slice Warning]:', sliceErr?.message || sliceErr);
    return {
      images: [],
      fallbackPdfBase64: rawBase64,
      totalPages: 0,
      startPage: 1,
      endPage: 1,
      wasSliced: false,
    };
  }
}

function safeParseExerciseJson(rawText: string): any | null {
  if (!rawText) return null;
  let cleaned = rawText.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

// -----------------------------------------------------------------
// ENDPOINT: SOLVE IMPORTED EXERCISES (PDF, Image, Text) DIRECTLY
// -----------------------------------------------------------------
app.post('/api/solve-exercises', async (req, res) => {
  try {
    const {
      fileBase64 = '',
      mimeType = '',
      fileName = '',
      textInput = '',
      useSampleKinematicPdf = false,
      level = 'Lycée / Terminale',
      scopeHint = '',
      extraInstructions = '',
    } = req.body || {};

    let resolvedBase64 =
      typeof fileBase64 === 'string' ? fileBase64.replace(/^data:[^;]+;base64,/, '').trim() : '';
    let resolvedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
    let resolvedFileName = typeof fileName === 'string' ? fileName.trim() : '';

    if (useSampleKinematicPdf) {
      const samplePath = path.resolve(__dirname, 'public/assets/aistudio/Kantenium-cin_matique_70618670.pdf');
      const fileBuffer = await fs.readFile(samplePath);
      resolvedBase64 = fileBuffer.toString('base64');
      resolvedMime = 'application/pdf';
      resolvedFileName = 'Kantenium-cinématique.pdf';
    }

    const cleanTextInput = typeof textInput === 'string' ? textInput.trim() : '';
    const hasFile = resolvedBase64.length > 0 && resolvedMime.length > 0;

    if (!hasFile && !cleanTextInput) {
      return res.status(400).json({
        success: false,
        reason: 'invalid_input',
        error: 'Importez un fichier (PDF, image, texte) ou collez l’énoncé d’au moins un exercice.',
      });
    }

    const solverClientAi = getRuntimeAiClient();
    const solverKeySlots = getCoexistingAiKeySlots(solverClientAi);
    if (solverKeySlots.length === 0) {
      return res.status(503).json({
        success: false,
        reason: 'missing_key',
        error:
          'Aucune clé IA active côté serveur. L’analyse de documents PDF et d’exercices nécessite une connexion IA réelle.',
      });
    }

    const parts: any[] = [];
    let decodedTextFileContent = '';
    let pdfSliceInfo: PdfBatchPrepared | null = null;

    if (hasFile) {
      if (resolvedMime === 'application/pdf') {
        pdfSliceInfo = await preparePdfForExerciseBatch(resolvedBase64, scopeHint);
        if (pdfSliceInfo.images.length > 0) {
          console.log(
            `[ALIAS Solve Exercises] PDF->PNG "${resolvedFileName || 'document.pdf'}": pages ${pdfSliceInfo.startPage}-${pdfSliceInfo.endPage} / ${pdfSliceInfo.totalPages || '?'} (${pdfSliceInfo.images.length} PNGs, totalB64=${pdfSliceInfo.images.reduce((a, im) => a + im.data.length, 0)})`
          );
          for (const img of pdfSliceInfo.images) {
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.data,
              },
            });
          }
        } else {
          console.log(
            `[ALIAS Solve Exercises] PDF "${resolvedFileName || 'document.pdf'}": pages ${pdfSliceInfo.startPage}-${pdfSliceInfo.endPage} / ${pdfSliceInfo.totalPages || '?'} (sliced=${pdfSliceInfo.wasSliced}, b64Len=${pdfSliceInfo.fallbackPdfBase64.length})`
          );
          parts.push({
            inlineData: {
              mimeType: 'application/pdf',
              data: pdfSliceInfo.fallbackPdfBase64,
            },
          });
        }
      } else if (resolvedMime.startsWith('image/')) {
        parts.push({
          inlineData: {
            mimeType: resolvedMime,
            data: resolvedBase64,
          },
        });
      } else if (resolvedMime.startsWith('text/') || /\.(txt|md|csv)$/i.test(resolvedFileName)) {
        decodedTextFileContent = Buffer.from(resolvedBase64, 'base64').toString('utf8').trim();
        if (!decodedTextFileContent) {
          return res.status(400).json({
            success: false,
            reason: 'invalid_input',
            error: 'Le fichier texte importé est vide.',
          });
        }
      } else {
        return res.status(400).json({
          success: false,
          reason: 'unsupported_format',
          error:
            'Format non pris en charge. Utilisez un fichier PDF, une image (PNG/JPG/WebP) ou un fichier texte (.txt/.md).',
        });
      }
    }

    const pageContextLine =
      pdfSliceInfo && pdfSliceInfo.totalPages > 0
        ? pdfSliceInfo.startPage === pdfSliceInfo.endPage
          ? `Extrait fourni : page ${pdfSliceInfo.startPage} sur un total de ${pdfSliceInfo.totalPages} pages.`
          : `Extrait fourni : pages ${pdfSliceInfo.startPage} à ${pdfSliceInfo.endPage} sur un total de ${pdfSliceInfo.totalPages} pages.`
        : '';

    const promptSections: string[] = [
      `Niveau scolaire ciblé : ${level}.`,
      resolvedFileName ? `Document importé : ${resolvedFileName}.` : '',
      pageContextLine,
      scopeHint && scopeHint.trim()
        ? `Cible prioritaire demandée : ${scopeHint.trim()}. Traite exactement ces exercices ou sous-questions (maximum 3 à 4 fiches dans ce lot).`
        : `Si une page contient de nombreux exercices ou sous-questions (comme a..z ou 1..20), résous intégralement les 3 premiers exercices ou les 3 premières sous-questions (ex: cas a, b, c), puis mets hasMoreExercises=true et propose la suite exacte dans suggestedNextScope.`,
      `LIMITE PAR LOT : Produis au maximum 3 fiches d'exercices complètes et détaillées dans cette réponse pour garantir rapidité et exactitude sans troncature.`,
      extraInstructions && extraInstructions.trim()
        ? `Consignes supplémentaires : ${extraInstructions.trim()}`
        : '',
      decodedTextFileContent ? `Contenu du fichier texte :\n${decodedTextFileContent}` : '',
      cleanTextInput ? `Énoncé collé par l'utilisateur :\n${cleanTextInput}` : '',
      `Consigne d'exécution : Si la première page est une simple page de couverture sans énoncé, passe à la suivante. Résous chaque exercice directement, avec rigueur scientifique ou littéraire, fluidité naturelle et calculs détaillés étape par étape.`,
    ].filter(Boolean);

    parts.push({ text: promptSections.join('\n\n') });

    const systemInstruction = `Tu es un professeur agrégé et correcteur rigoureux en sciences, mathématiques, lettres et humanités.
RÈGLES STRICTES DE CORRECTION :
1. ZÉRO REMPLISSAGE, ZÉRO PRÉAMBULE : Va droit au but dès le premier mot. N'écris jamais "Voici la résolution...", "Bien sûr", ni de commentaires superflus.
2. EXACTITUDE DES DONNÉES : Lis attentivement chaque énoncé, équation, figure, tableau ou graphe visible dans le document importé. N'invente aucune valeur absente. Si une partie du document est illisible, signale-le honnêtement.
3. RÉSOLUTION FLUIDE ET STRUCTURÉE : Pour chaque exercice :
   - Écris d'abord l'énoncé synthétique et la liste claire des données converties en unités du Système International (S.I.).
   - Énonce la loi, le théorème ou la formule littérale AVANT l'application numérique.
   - Développe le calcul étape par étape de manière fluide, lisible et exacte.
   - Donne le résultat final net avec son unité et sa précision cohérente.
   - Ajoute une brève vérification de cohérence (ordre de grandeur, signe ou unité).
4. Écris dans un français clair, naturel et académique. Utilise une notation mathématique lisible (ex: v(t) = a·t + v₀, Δx, m/s², √, etc.).`;

    const gemmaModelName = getConfiguredGemmaModel();
    const googleSolverSlots = solverKeySlots.filter((s) => s.provider === 'google' && Boolean(s.client));
    const primarySlot = googleSolverSlots.find((s) => !s.isGemmaKey) || googleSolverSlots[0];
    const gemmaSlot = googleSolverSlots.find((s) => s.isGemmaKey) || primarySlot;
    if (!primarySlot?.client) {
      return res.status(403).json({
        success: false,
        reason: 'missing_key',
        error: 'Clé Google Gemini/Gemma requise pour l’analyse visuelle des exercices.',
      });
    }
    const solverChain: Array<{ slotClient: GoogleGenAI; model: string; timeoutMs: number; thinkingLevel: ThinkingLevel | null; isGemma: boolean }> = [
      { slotClient: primarySlot.client, model: 'gemini-3.5-flash-lite', timeoutMs: 22000, thinkingLevel: null, isGemma: false },
      { slotClient: primarySlot.client, model: 'gemini-4-hydrogen', timeoutMs: 22000, thinkingLevel: ThinkingLevel.LOW, isGemma: false },
      ...(gemmaSlot !== primarySlot && gemmaSlot.client
        ? [{ slotClient: gemmaSlot.client, model: 'gemini-3.5-flash-lite', timeoutMs: 22000, thinkingLevel: null, isGemma: false }]
        : []),
      { slotClient: gemmaSlot.client!, model: gemmaModelName, timeoutMs: 22000, thinkingLevel: ThinkingLevel.MINIMAL, isGemma: true },
    ];
    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        detectedSubject: { type: Type.STRING },
        levelUsed: { type: Type.STRING },
        documentSummary: { type: Type.STRING },
        hasMoreExercises: { type: Type.BOOLEAN },
        suggestedNextScope: { type: Type.STRING },
        exercises: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              numberLabel: { type: Type.STRING },
              title: { type: Type.STRING },
              statementSummary: { type: Type.STRING },
              givenData: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              methodAndFormulas: { type: Type.STRING },
              stepByStepSolution: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              finalResult: { type: Type.STRING },
              sanityCheck: { type: Type.STRING },
            },
            required: [
              'numberLabel',
              'title',
              'statementSummary',
              'givenData',
              'methodAndFormulas',
              'stepByStepSolution',
              'finalResult',
              'sanityCheck',
            ],
          },
        },
      },
      required: [
        'title',
        'detectedSubject',
        'levelUsed',
        'documentSummary',
        'hasMoreExercises',
        'exercises',
      ],
    };

    let response: any = null;
    let lastErr: any = null;
    let allTimedOut = true;

    for (let stepIdx = 0; stepIdx < solverChain.length; stepIdx++) {
      const { slotClient, model: modelName, timeoutMs: modelTimeoutMs, thinkingLevel, isGemma } = solverChain[stepIdx];
      let includeThinkingConfig = thinkingLevel !== null;

      for (let attempt = 0; attempt < 2; attempt++) {
        const tStart = Date.now();
        try {
          let attemptTimedOut = false;
          const reqConfig: any = {
            systemInstruction: isGemma
              ? `${systemInstruction}\n\nRetourne UNIQUEMENT un objet JSON valide avec les clés: title, detectedSubject, levelUsed, documentSummary, hasMoreExercises, suggestedNextScope, exercises (tableau avec numberLabel, title, statementSummary, givenData, methodAndFormulas, stepByStepSolution, finalResult, sanityCheck).`
              : systemInstruction,
            responseMimeType: 'application/json',
          };
          if (!isGemma) {
            reqConfig.responseSchema = responseSchema;
          }
          if (includeThinkingConfig && thinkingLevel) {
            reqConfig.thinkingConfig = { thinkingLevel };
          }

          const aiPromise = slotClient.models.generateContent({
            model: modelName,
            contents: [{ role: 'user', parts }],
            config: reqConfig,
          });
          const timeoutPromise = new Promise<null>((resolve) =>
            setTimeout(() => {
              attemptTimedOut = true;
              resolve(null);
            }, modelTimeoutMs)
          );

          const resObj = await Promise.race([aiPromise, timeoutPromise]);
          if (attemptTimedOut || !resObj) {
            console.warn(`[ALIAS Solve Exercises] ${modelName} timeout after ${Date.now() - tStart}ms`);
            break; // Move directly to next fallback model
          }
          allTimedOut = false;
          response = resObj;
          console.log(`[ALIAS Solve Exercises] Solved with ${modelName} in ${Date.now() - tStart}ms`);
          break;
        } catch (modelErr: any) {
          allTimedOut = false;
          lastErr = modelErr;
          const elapsed = Date.now() - tStart;
          const em = (modelErr?.message || '').toLowerCase();
          const isQuotaLog = em.includes('429') || em.includes('quota') || em.includes('resource_exhausted');
          const isTransientLog =
            em.includes('503') ||
            em.includes('unavailable') ||
            em.includes('high demand') ||
            em.includes('overloaded');

          if (isQuotaLog) {
            console.info(`[ALIAS Solve Exercises] ${modelName} quota limit (429) in ${elapsed}ms.`);
          } else if (isTransientLog) {
            console.info(`[ALIAS Solve Exercises] ${modelName} busy (503) in ${elapsed}ms.`);
          } else {
            console.warn(
              `[ALIAS Solve Exercises] ${modelName} attempt ${attempt + 1} failed (${elapsed}ms):`,
              (modelErr?.message || '').slice(0, 140)
            );
          }

          if (includeThinkingConfig && (em.includes('thinking') || em.includes('400'))) {
            includeThinkingConfig = false;
            continue;
          }

          const isTransient =
            em.includes('503') ||
            em.includes('unavailable') ||
            em.includes('high demand') ||
            em.includes('overloaded');
          const isQuota = em.includes('429') || em.includes('quota') || em.includes('resource_exhausted');

          // Only do 1 quick retry on the same model if it failed fast (<4s) with 503
          if (isTransient && attempt === 0 && elapsed < 4000) {
            await new Promise((r) => setTimeout(r, 900));
            continue;
          }
          // On 429, 503, or 404 -> switch cleanly to next model (separate quota/pool)
          if (isQuota || isTransient || em.includes('404') || em.includes('not found')) {
            break;
          }
          throw modelErr;
        }
      }
      if (response) break;
    }

    if (!response && allTimedOut) {
      return res.status(504).json({
        success: false,
        reason: 'timeout',
        error:
          'L’analyse du document a dépassé le délai. Indiquez un lot précis (ex : « Pages 2 à 3 — Exercices 1a à 1e ») puis relancez.',
      });
    }

    if (!response) {
      throw lastErr || new Error('Le service IA est temporairement saturé.');
    }

    const rawJson = response.text?.trim() || '';
    if (!rawJson) {
      return res.status(502).json({
        success: false,
        reason: 'empty_response',
        error: 'Le moteur IA n’a renvoyé aucune correction pour ce document.',
      });
    }

    const parsed = safeParseExerciseJson(rawJson);
    if (!parsed) {
      console.warn('[ALIAS Solve Exercises] JSON parse error, snippet:', rawJson.slice(0, 260));
      return res.status(502).json({
        success: false,
        reason: 'malformed_response',
        error:
          'La réponse générée a été interrompue ou mal structurée. Précisez moins d’exercices à la fois (ex : « Pages 2 à 3 — Exercices 1a à 1d ») et relancez.',
      });
    }

    if (!Array.isArray(parsed.exercises) || parsed.exercises.length === 0) {
      return res.status(502).json({
        success: false,
        reason: 'no_exercises',
        error:
          'Aucun énoncé d’exercice exploitable trouvé sur ces pages. Si ce sont des pages de couverture ou de titre, indiquez par exemple « Pages 2 à 3 ».',
      });
    }

    const normalizedExercises = parsed.exercises.map((ex: any, idx: number) => ({
      numberLabel: String(ex?.numberLabel || `Exercice ${idx + 1}`),
      title: String(ex?.title || `Résolution ${idx + 1}`),
      statementSummary: String(ex?.statementSummary || ''),
      givenData: Array.isArray(ex?.givenData) ? ex.givenData.map((d: any) => String(d)) : [],
      methodAndFormulas: String(ex?.methodAndFormulas || ''),
      stepByStepSolution: Array.isArray(ex?.stepByStepSolution)
        ? ex.stepByStepSolution.map((s: any) => String(s))
        : [],
      finalResult: String(ex?.finalResult || ''),
      sanityCheck: String(ex?.sanityCheck || ''),
    }));

    const hasRemainingPages =
      pdfSliceInfo !== null &&
      pdfSliceInfo.totalPages > 0 &&
      pdfSliceInfo.endPage < pdfSliceInfo.totalPages;

    const defaultNextPagesScope =
      pdfSliceInfo && hasRemainingPages
        ? `Page ${pdfSliceInfo.endPage + 1}`
        : undefined;

    const rawNextScope =
      typeof parsed.suggestedNextScope === 'string' ? parsed.suggestedNextScope.trim() : '';
    const finalNextScope = rawNextScope
      ? pdfSliceInfo &&
        pdfSliceInfo.totalPages > 1 &&
        !/\b(?:pages?|p\.?)\s*\d+/i.test(rawNextScope)
        ? `Page ${pdfSliceInfo.startPage} — ${rawNextScope}`
        : rawNextScope
      : defaultNextPagesScope;

    const normalizedSolution = {
      title: String(parsed.title || resolvedFileName || 'Corrigé des exercices'),
      detectedSubject: String(parsed.detectedSubject || 'Sciences & Humanités'),
      levelUsed: String(parsed.levelUsed || level),
      documentSummary: String(parsed.documentSummary || ''),
      analyzedPagesLabel:
        pdfSliceInfo && pdfSliceInfo.totalPages > 1
          ? pdfSliceInfo.startPage === pdfSliceInfo.endPage
            ? `Page ${pdfSliceInfo.startPage} sur ${pdfSliceInfo.totalPages}`
            : `Pages ${pdfSliceInfo.startPage} à ${pdfSliceInfo.endPage} sur ${pdfSliceInfo.totalPages}`
          : undefined,
      totalPages: pdfSliceInfo?.totalPages || undefined,
      hasMoreExercises: Boolean(parsed.hasMoreExercises) || hasRemainingPages,
      suggestedNextScope: finalNextScope,
      exercises: normalizedExercises,
    };

    return res.json({
      success: true,
      solution: normalizedSolution,
    });
  } catch (err: any) {
    const msg = err?.message || '';
    const lower = msg.toLowerCase();

    if (lower.includes('429') || lower.includes('quota') || err?.status === 'RESOURCE_EXHAUSTED') {
      const isDailyFreeTier =
        lower.includes('perday') ||
        lower.includes('per day') ||
        lower.includes('freetier') ||
        lower.includes('free_tier') ||
        /\bretry in \d+h/i.test(msg);
      console.info(
        `[ALIAS Solve Exercises] Quota limite atteint (429, scope=${isDailyFreeTier ? 'daily_free_tier' : 'rpm'}).`
      );
      return res.status(429).json({
        success: false,
        reason: 'quota',
        quotaScope: isDailyFreeTier ? 'daily' : 'minute',
        error: isDailyFreeTier
          ? 'Le quota quotidien gratuit de l’API Gemini (20 requêtes/jour par modèle) est temporairement épuisé. Sélectionnez une clé API avec facturation dans Settings > Secrets ou réessayez après réinitialisation du quota.'
          : 'Limite temporaire de requêtes par minute atteinte. Patientez quelques instants avant de relancer.',
      });
    }
    if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
      console.info('[ALIAS Solve Exercises] Serveurs IA temporairement occupés (503).');
      return res.status(503).json({
        success: false,
        reason: 'unavailable',
        error: 'Les serveurs IA connaissent un pic de demande temporaire. Réessayez dans quelques secondes.',
      });
    }
    if (lower.includes('403') || lower.includes('api_key') || lower.includes('permission')) {
      console.info('[ALIAS Solve Exercises] Clé API Gemini refusée (403).');
      return res.status(403).json({
        success: false,
        reason: 'auth_error',
        error: 'Clé API Gemini invalide ou refusée pour cette requête.',
      });
    }

    console.error('[ALIAS API /api/solve-exercises Error]:', msg.slice(0, 240));
    return res.status(500).json({
      success: false,
      reason: 'server_error',
      error: 'Erreur lors du traitement des exercices. Vérifiez le document ou réessayez dans un instant.',
    });
  }
});

// -------------------------------------------------------------
// GEMINI FUNCTION DECLARATIONS FOR ALIAS CHAT APP AUTOMATION
// Allows ALIAS Chat to configure/launch books, choose page count,
// toggle all-pages vs selected-pages illustrations, navigate tabs,
// open books, and update existing books automatically.
// -------------------------------------------------------------
const ALLOWED_BOOK_TYPES = new Set<BookType>([
  'roman', 'guide', 'scolaire', 'professionnel', 'religieux',
  'jeunesse', 'conte', 'philosophie', 'motivation', 'expose', 'remede', 'entretien_physique', 'formation', 'autre',
]);
const ALLOWED_WRITING_STYLES = new Set<WritingStyle>([
  'simple', 'professionnel', 'creatif', 'academique', 'poetique', 'journalistique', 'ami_conteur',
]);
const ALLOWED_VISUAL_STYLES = new Set<VisualStyle>([
  'realiste', 'peinture', 'manga', 'digital_art', 'aquarelle', 'concept_art', '3d_cinematic', 'illustration_jeunesse',
]);
const ALLOWED_TABS = new Set<AppTab>([
  'home', 'library', 'exercises', 'chat', 'explore', 'profile', 'settings',
]);
const ALLOWED_OPEN_MODES = new Set<AiBookOpenMode>([
  'reader', 'preview', 'downloads', 'coverEditor', 'salesDescription', 'editor',
]);

const ALIAS_CHAT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'configure_or_create_book',
    description:
      "Configure l'atelier de création de livre avec les paramètres demandés par l'utilisateur (titre, idée, catégorie automatiquement orientée selon le sujet, nombre de pages, nombre de chapitres, illustrations sur toutes les pages ou pages choisies, couleur de couverture, langue, style) et soit ouvre le formulaire pré-rempli, soit lance directement la création si l'utilisateur le demande explicitement. IMPORTANT : oriente toujours le livre dans la bonne catégorie (y compris formation pour les cours/ateliers/formations et entretien_physique pour le sport/musculation/cardio) et mesure librement targetPages et chaptersCount sans aucun plafond de 8 pages par chapitre, en respectant les chiffres exacts de l'utilisateur s'il les précise.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Titre exact ou proposé pour le livre.' },
        idea: { type: Type.STRING, description: 'Sujet détaillé, résumé ou idée directrice du livre.' },
        bookType: {
          type: Type.STRING,
          description: 'Catégorie exacte orientée selon le sujet : roman, guide, scolaire, professionnel, religieux, jeunesse, conte, philosophie, motivation, expose, remede, entretien_physique, formation, autre.',
        },
        targetPages: {
          type: Type.INTEGER,
          description:
            "Nombre total de pages (entre 1 et 200). Si l'utilisateur n'en indique pas, estime librement la longueur optimale et le nombre de pages par chapitre adaptés à la profondeur du sujet (aucune limite fixe de 8 pages/chapitre).",
        },
        chaptersCount: {
          type: Type.INTEGER,
          description:
            "Nombre de chapitres (entre 1 et 50). Si l'utilisateur n'en indique pas, mesure le nombre juste de chapitres pour couvrir le sujet sans répétition ni superficialité.",
        },
        language: { type: Type.STRING, description: 'Langue du livre (ex: Français, English, Español, العربية).' },
        targetAudience: { type: Type.STRING, description: 'Public cible (ex: Débutants, Entrepreneurs, Familles, Lycéens).' },
        writingStyle: {
          type: Type.STRING,
          description: 'Style: simple, professionnel, creatif, academique, poetique, journalistique, ami_conteur.',
        },
        visualStyle: {
          type: Type.STRING,
          description: "Style visuel obligatoire : 'realiste' (photographie ultra-réaliste réelle, aucun dessin ni 3D).",
        },
        textDensity: {
          type: Type.STRING,
          description: 'Densité par page: courte, moyenne, bien_remplie.',
        },
        illustrationMode: {
          type: Type.STRING,
          description: "Portée des illustrations: 'essential' (par défaut: uniquement les pages clés qui facilitent la compréhension de chaque partie), 'all' (toutes les pages), 'selected' (pages à choisir) ou 'none' (sans images).",
        },
        selectedIllustrationPages: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: "Numéros exacts des pages à illustrer lorsque illustrationMode est 'selected'.",
        },
        coverColor: { type: Type.STRING, description: 'Couleur hexadécimale de couverture (ex: #1E3A8A, #065F46).' },
        documentBackgroundMode: {
          type: Type.STRING,
          description: "Arrière-plan des pages intérieures du document : 'default' (papier ivoire classique), 'color' (couleur unie choisie), ou 'image' (image importée).",
        },
        documentBackgroundColor: {
          type: Type.STRING,
          description: "Couleur hexadécimale d'arrière-plan du document (pages intérieures), ex: #FFF8E7, #E8F4F0, #1E293B.",
        },
        authorName: { type: Type.STRING, description: "Nom de l'auteur ou marque éditoriale à afficher." },
        storeName: { type: Type.STRING, description: 'Nom de la boutique en ligne associée au livre.' },
        storeUrl: { type: Type.STRING, description: 'URL de la boutique en ligne pour le bouton CTA de fin de livre.' },
        enableVoice: { type: Type.BOOLEAN, description: 'Activer ou non la narration vocale.' },
        launchImmediately: {
          type: Type.BOOLEAN,
          description: "Mettre true uniquement si l'utilisateur demande de lancer/créer immédiatement le livre sans passer par le formulaire ; false pour pré-remplir et ouvrir le studio de création.",
        },
      },
      required: ['launchImmediately'],
    },
  },
  {
    name: 'navigate_app_tab',
    description: "Navigue automatiquement vers un onglet principal de l'application ALIAS.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          description: "Onglet cible: 'home', 'library', 'exercises', 'chat', 'explore', 'profile', ou 'settings'.",
        },
      },
      required: ['tab'],
    },
  },
  {
    name: 'open_existing_book',
    description:
      "Ouvre un livre existant de la bibliothèque de l'utilisateur dans le lecteur, l'aperçu couverture, le centre de téléchargement, l'éditeur de texte, l'éditeur de couverture ou la fiche description vendeur.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookId: { type: Type.STRING, description: 'Identifiant exact du livre si connu dans la liste.' },
        titleQuery: { type: Type.STRING, description: 'Titre ou partie du titre du livre à ouvrir.' },
        mode: {
          type: Type.STRING,
          description: "Vue à ouvrir: 'reader', 'preview', 'downloads', 'coverEditor', 'salesDescription', ou 'editor'.",
        },
      },
      required: ['mode'],
    },
  },
  {
    name: 'update_existing_book',
    description:
      "Modifie automatiquement un livre existant (nombre de pages, titre, sous-titre, auteur, boutique, langue, style, mode d'illustration, couleur de couverture, couleur/mode d'arrière-plan du document, description vendeur ou génération des illustrations/couverture).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookId: { type: Type.STRING, description: 'Identifiant du livre cible.' },
        titleQuery: { type: Type.STRING, description: 'Titre ou mot-clé du livre cible.' },
        title: { type: Type.STRING, description: 'Nouveau titre optionnel.' },
        subtitle: { type: Type.STRING, description: 'Nouveau sous-titre optionnel.' },
        authorName: { type: Type.STRING, description: "Nouveau nom d'auteur." },
        storeName: { type: Type.STRING, description: 'Nouveau nom de boutique.' },
        storeUrl: { type: Type.STRING, description: 'Nouveau lien de boutique.' },
        language: { type: Type.STRING, description: 'Nouvelle langue du livre.' },
        targetAudience: { type: Type.STRING, description: 'Nouveau public cible.' },
        writingStyle: { type: Type.STRING, description: 'Nouveau style de rédaction.' },
        targetPages: { type: Type.INTEGER, description: 'Nouvel objectif de nombre de pages (1 à 200).' },
        illustrationMode: {
          type: Type.STRING,
          description: "'essential' pour illustrer uniquement les pages utiles à la compréhension de chaque partie, 'all' pour toutes les pages, 'selected' pour des pages précises, 'none' pour désactiver.",
        },
        selectedIllustrationPages: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: 'Liste des numéros de pages à illustrer.',
        },
        coverColor: { type: Type.STRING, description: 'Nouvelle couleur hex de couverture.' },
        documentBackgroundMode: {
          type: Type.STRING,
          description: "Mode d'arrière-plan des pages du livre : 'default', 'color', ou 'image'.",
        },
        documentBackgroundColor: {
          type: Type.STRING,
          description: "Nouvelle couleur hex d'arrière-plan des pages du document (ex: #FFF8E7, #1E293B).",
        },
        salesDescription: { type: Type.STRING, description: 'Description vendeur personnalisée à enregistrer.' },
        regenerateSalesDescription: {
          type: Type.BOOLEAN,
          description: 'Mettre true pour générer une nouvelle description vendeur longue et ciblée via IA.',
        },
        generateMissingIllustrations: {
          type: Type.BOOLEAN,
          description: 'Mettre true pour lancer automatiquement la génération des illustrations de pages manquantes.',
        },
        regenerateCover: {
          type: Type.BOOLEAN,
          description: 'Mettre true pour générer une nouvelle couverture IA adaptée au livre.',
        },
      },
    },
  },
  {
    name: 'export_existing_book',
    description:
      "Télécharge ou ouvre le centre d'export d'un livre existant (PDF, HTML/EPUB, TXT ou panneau des téléchargements).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookId: { type: Type.STRING, description: 'Identifiant exact du livre.' },
        titleQuery: { type: Type.STRING, description: 'Titre ou partie du titre du livre.' },
        format: {
          type: Type.STRING,
          description: "Format à lancer : 'pdf', 'epub', 'txt', ou 'downloads' pour ouvrir le centre complet.",
        },
        language: {
          type: Type.STRING,
          description: "Langue optionnelle de l'export PDF (ex: 'fr', 'en', 'es', 'ar', 'zh', 'multi').",
        },
      },
      required: ['format'],
    },
  },
  {
    name: 'share_existing_book',
    description: "Génère et copie un lien de partage universel en ligne pour un livre existant.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookId: { type: Type.STRING, description: 'Identifiant exact du livre.' },
        titleQuery: { type: Type.STRING, description: 'Titre ou partie du titre du livre.' },
      },
    },
  },
  {
    name: 'delete_existing_book',
    description:
      "Supprime un livre de la bibliothèque uniquement lorsque l'utilisateur le demande explicitement et sans ambiguïté.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        bookId: { type: Type.STRING, description: 'Identifiant exact du livre.' },
        titleQuery: { type: Type.STRING, description: 'Titre ou partie du titre du livre.' },
      },
    },
  },
];

function sanitizePageNumbers(raw: unknown, maxPage = 200): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = Array.from(
    new Set(
      raw
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= maxPage)
    )
  ).sort((a, b) => a - b);
  return cleaned.length > 0 ? cleaned : undefined;
}

function convertToolCallToAiAction(fc: { name?: string; args?: Record<string, any> }): AiAppAction | null {
  const name = String(fc?.name || '').trim();
  const args = fc?.args && typeof fc.args === 'object' ? fc.args : {};

  if (name === 'configure_or_create_book') {
    const bookType = ALLOWED_BOOK_TYPES.has(args.bookType as BookType)
      ? (args.bookType as BookType)
      : undefined;
    const rawDensity = String(args.textDensity || '').toLowerCase();
    const textDensity: TextDensity | undefined =
      rawDensity === 'courte' || rawDensity === 'moyenne' || rawDensity === 'bien_remplie'
        ? (rawDensity as TextDensity)
        : undefined;

    const oriented = orientBookTypeFromSubject({
      title: args.title ? String(args.title) : undefined,
      idea: args.idea ? String(args.idea) : undefined,
      requestedType: bookType || 'autre',
      lockCategory: Boolean(bookType && bookType !== 'autre'),
    });
    const resolvedBookType = oriented.bookType;

    const estimated = estimateDefaultBookStructure({
      title: args.title ? String(args.title) : undefined,
      idea: args.idea ? String(args.idea) : undefined,
      bookType: resolvedBookType,
      lockCategory: true,
      textDensity,
      targetAudience: args.targetAudience ? String(args.targetAudience) : undefined,
    });

    const rawPages = Number(args.targetPages);
    const hasExplicitPages = Number.isFinite(rawPages) && rawPages >= 1;
    const targetPages = hasExplicitPages
      ? Math.max(1, Math.min(200, Math.round(rawPages)))
      : estimated.targetPages;

    const rawChaps = Number(args.chaptersCount);
    const hasExplicitChaps = Number.isFinite(rawChaps) && rawChaps >= 1;
    const chaptersCount = hasExplicitChaps
      ? Math.max(1, Math.min(50, Math.round(rawChaps)))
      : hasExplicitPages
      ? Math.max(1, Math.min(50, Math.round(targetPages / Math.max(2, Math.round(estimated.targetPages / Math.max(1, estimated.chaptersCount))))))
      : estimated.chaptersCount;

    const rawIllMode = String(args.illustrationMode || '').toLowerCase();
    const illustrationMode: IllustrationMode | undefined =
      rawIllMode === 'essential' ||
      rawIllMode === 'all' ||
      rawIllMode === 'selected' ||
      rawIllMode === 'none'
        ? (rawIllMode as IllustrationMode)
        : undefined;
    const selectedIllustrationPages = sanitizePageNumbers(args.selectedIllustrationPages, targetPages);
    const writingStyle = ALLOWED_WRITING_STYLES.has(args.writingStyle as WritingStyle)
      ? (args.writingStyle as WritingStyle)
      : undefined;
    const visualStyle: VisualStyle = 'realiste';

    const rawDocBgMode = String(args.documentBackgroundMode || '').toLowerCase();
    const documentBackgroundMode: 'default' | 'color' | 'image' | undefined =
      rawDocBgMode === 'color' || rawDocBgMode === 'image' || rawDocBgMode === 'default'
        ? (rawDocBgMode as 'default' | 'color' | 'image')
        : args.documentBackgroundColor
        ? 'color'
        : undefined;
    const documentBackgroundColor = args.documentBackgroundColor
      ? String(args.documentBackgroundColor).trim()
      : undefined;

    const launchImmediately = Boolean(args.launchImmediately);
    const parts: string[] = [];
    if (args.title) parts.push(`« ${String(args.title).trim()} »`);
    parts.push(`${targetPages} pages`);
    parts.push(`${chaptersCount} ch.`);
    if (documentBackgroundColor) parts.push(`fond ${documentBackgroundColor}`);
    if (illustrationMode === 'essential') parts.push('pages clés illustrées');
    if (illustrationMode === 'all') parts.push('toutes les pages illustrées');
    if (illustrationMode === 'selected') {
      parts.push(`pages illustrées : ${(selectedIllustrationPages || [1]).join(', ')}`);
    }
    if (illustrationMode === 'none') parts.push('sans images');

    return {
      type: 'configure_or_create_book',
      launchImmediately,
      params: {
        title: args.title ? String(args.title).trim() : undefined,
        idea: args.idea ? String(args.idea).trim() : undefined,
        bookType: resolvedBookType,
        language: args.language ? String(args.language).trim() : undefined,
        targetAudience: args.targetAudience ? String(args.targetAudience).trim() : undefined,
        chaptersCount,
        targetPages,
        textDensity,
        writingStyle,
        visualStyle,
        coverColor: args.coverColor ? String(args.coverColor).trim() : undefined,
        documentBackgroundMode,
        documentBackgroundColor,
        authorName: args.authorName ? String(args.authorName).trim() : undefined,
        storeName: args.storeName ? String(args.storeName).trim() : undefined,
        storeUrl: args.storeUrl ? String(args.storeUrl).trim() : undefined,
        enableImages: illustrationMode ? illustrationMode !== 'none' : undefined,
        illustrationMode,
        selectedIllustrationPages,
        enableVoice: typeof args.enableVoice === 'boolean' ? args.enableVoice : undefined,
      },
      summary: `${launchImmediately ? 'Lancement automatique' : 'Configuration atelier'}${parts.length ? ` : ${parts.join(' · ')}` : ''}`,
    };
  }

  if (name === 'navigate_app_tab') {
    const rawTab = String(args.tab || 'home') as AppTab;
    const tab: AppTab = ALLOWED_TABS.has(rawTab) ? rawTab : 'home';
    const tabLabels: Record<AppTab, string> = {
      home: 'Accueil',
      library: 'Bibliothèque',
      exercises: 'Exercices',
      chat: 'ALIAS Chat',
      explore: 'Explorer',
      profile: 'Profil',
      settings: 'Paramètres',
    };
    return {
      type: 'navigate_tab',
      tab,
      summary: `Navigation vers ${tabLabels[tab]}`,
    };
  }

  if (name === 'open_existing_book') {
    const rawMode = String(args.mode || 'preview') as AiBookOpenMode;
    const mode: AiBookOpenMode = ALLOWED_OPEN_MODES.has(rawMode) ? rawMode : 'preview';
    const modeLabels: Record<AiBookOpenMode, string> = {
      reader: 'Lecteur',
      preview: 'Aperçu couverture & édition',
      downloads: 'Téléchargements',
      coverEditor: 'Éditeur de couverture',
      salesDescription: 'Description vendeur',
      editor: 'Studio texte',
    };
    return {
      type: 'open_book',
      bookId: args.bookId ? String(args.bookId).trim() : undefined,
      titleQuery: args.titleQuery ? String(args.titleQuery).trim() : undefined,
      mode,
      summary: `Ouverture (${modeLabels[mode]})${args.titleQuery ? ` : ${args.titleQuery}` : ''}`,
    };
  }

  if (name === 'update_existing_book') {
    const rawPages = Number(args.targetPages);
    const targetPages =
      Number.isFinite(rawPages) && rawPages >= 1
        ? Math.max(1, Math.min(200, Math.round(rawPages)))
        : undefined;
    const rawIllMode = String(args.illustrationMode || '').toLowerCase();
    const illustrationMode: IllustrationMode | undefined =
      rawIllMode === 'essential' ||
      rawIllMode === 'all' ||
      rawIllMode === 'selected' ||
      rawIllMode === 'none'
        ? (rawIllMode as IllustrationMode)
        : undefined;
    const selectedIllustrationPages = sanitizePageNumbers(args.selectedIllustrationPages, targetPages || 200);
    const rawDocBgMode = String(args.documentBackgroundMode || '').toLowerCase();
    const documentBackgroundMode: 'default' | 'color' | 'image' | undefined =
      rawDocBgMode === 'color' || rawDocBgMode === 'image' || rawDocBgMode === 'default'
        ? (rawDocBgMode as 'default' | 'color' | 'image')
        : args.documentBackgroundColor
        ? 'color'
        : undefined;
    const documentBackgroundColor = args.documentBackgroundColor
      ? String(args.documentBackgroundColor).trim()
      : undefined;
    const writingStyle = ALLOWED_WRITING_STYLES.has(args.writingStyle as WritingStyle)
      ? (args.writingStyle as WritingStyle)
      : undefined;

    const actionsTxt: string[] = [];
    if (targetPages) actionsTxt.push(`${targetPages} pages`);
    if (documentBackgroundMode === 'default') actionsTxt.push('fond papier par défaut');
    else if (documentBackgroundColor) actionsTxt.push(`fond du document ${documentBackgroundColor}`);
    if (illustrationMode === 'essential') actionsTxt.push('illustrations ciblées sur les pages clés');
    if (illustrationMode === 'all') actionsTxt.push('illustrations sur toutes les pages');
    if (illustrationMode === 'selected') {
      actionsTxt.push(`pages illustrées : ${(selectedIllustrationPages || [1]).join(', ')}`);
    }
    if (args.generateMissingIllustrations) actionsTxt.push('génération des illustrations');
    if (args.regenerateSalesDescription) actionsTxt.push('description vendeur ciblée');
    if (args.regenerateCover) actionsTxt.push('couverture IA');

    return {
      type: 'update_book',
      bookId: args.bookId ? String(args.bookId).trim() : undefined,
      titleQuery: args.titleQuery ? String(args.titleQuery).trim() : undefined,
      updates: {
        title: args.title ? String(args.title).trim() : undefined,
        subtitle: args.subtitle ? String(args.subtitle).trim() : undefined,
        authorName: args.authorName ? String(args.authorName).trim() : undefined,
        storeName: args.storeName ? String(args.storeName).trim() : undefined,
        storeUrl: args.storeUrl ? String(args.storeUrl).trim() : undefined,
        language: args.language ? String(args.language).trim() : undefined,
        targetAudience: args.targetAudience ? String(args.targetAudience).trim() : undefined,
        writingStyle,
        targetPages,
        illustrationMode,
        selectedIllustrationPages,
        coverColor: args.coverColor ? String(args.coverColor).trim() : undefined,
        documentBackgroundMode,
        documentBackgroundColor,
        salesDescription: args.salesDescription ? String(args.salesDescription).trim() : undefined,
        regenerateSalesDescription: Boolean(args.regenerateSalesDescription),
        generateMissingIllustrations: Boolean(args.generateMissingIllustrations),
        regenerateCover: Boolean(args.regenerateCover),
      },
      summary: `Mise à jour livre${actionsTxt.length ? ` : ${actionsTxt.join(' · ')}` : ''}`,
    };
  }

  if (name === 'export_existing_book') {
    const rawFmt = String(args.format || 'downloads').toLowerCase();
    const format: 'pdf' | 'epub' | 'txt' | 'downloads' =
      rawFmt === 'pdf' || rawFmt === 'epub' || rawFmt === 'txt' || rawFmt === 'downloads'
        ? (rawFmt as 'pdf' | 'epub' | 'txt' | 'downloads')
        : 'downloads';
    return {
      type: 'export_book',
      bookId: args.bookId ? String(args.bookId).trim() : undefined,
      titleQuery: args.titleQuery ? String(args.titleQuery).trim() : undefined,
      format,
      language: args.language ? String(args.language).trim() : undefined,
      summary:
        format === 'downloads'
          ? `Ouverture des téléchargements${args.titleQuery ? ` : ${args.titleQuery}` : ''}`
          : `Export ${format.toUpperCase()}${args.titleQuery ? ` : ${args.titleQuery}` : ''}`,
    };
  }

  if (name === 'share_existing_book') {
    return {
      type: 'share_book',
      bookId: args.bookId ? String(args.bookId).trim() : undefined,
      titleQuery: args.titleQuery ? String(args.titleQuery).trim() : undefined,
      summary: `Partage en ligne${args.titleQuery ? ` : ${args.titleQuery}` : ''}`,
    };
  }

  if (name === 'delete_existing_book') {
    return {
      type: 'delete_book',
      bookId: args.bookId ? String(args.bookId).trim() : undefined,
      titleQuery: args.titleQuery ? String(args.titleQuery).trim() : undefined,
      summary: `Suppression du livre${args.titleQuery ? ` : ${args.titleQuery}` : ''}`,
    };
  }

  return null;
}

// -------------------------------------------------------------
// VOICE ENDPOINTS: GEMINI TTS (/api/tts) & TRANSCRIBE (/api/transcribe)
// Uses dedicated v1beta audioAi client per Gemini Interactions API spec
// -------------------------------------------------------------
function sanitizeSpeechTextForTts(rawText: string): string {
  return String(rawText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-*•✓]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3600);
}

function resolveTtsBcp47Language(rawLang?: string): string {
  const l = String(rawLang || '').trim().toLowerCase();
  if (!l || l.startsWith('fr')) return 'fr-FR';
  if (l.startsWith('en')) return 'en-US';
  if (l.startsWith('es') || l.includes('esp')) return 'es-ES';
  if (l.startsWith('pt')) return 'pt-BR';
  if (l.startsWith('de')) return 'de-DE';
  if (l.startsWith('it')) return 'it-IT';
  if (l.startsWith('ar') || l.includes('arab') || l.includes('عرب')) return 'ar-EG';
  if (l.startsWith('zh') || l.includes('chin') || l.includes('中文')) return 'cmn-CN';
  if (/^[a-z]{2,3}-[a-z]{2}$/i.test(l)) return rawLang!.trim();
  return 'fr-FR';
}

const TTS_MODEL_ORDER = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
] as const;

const TTS_CACHE_MAX_ENTRIES = 250;
const TTS_DISK_CACHE_DIR = path.resolve(process.cwd(), '.cache', 'tts');
const TTS_DISK_CACHE_MAX_FILES = 150;

type TtsCacheEntry = {
  audioBase64: string;
  mimeType: string;
  voice: string;
  model: string;
};

const ttsAudioCache = new Map<string, TtsCacheEntry>();
const ttsInFlightRequests = new Map<string, Promise<TtsCacheEntry>>();
const ttsModelCooldownUntilMs = new Map<string, number>();
let ttsLastQuotaMessage = '';

function hashTtsCacheKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function setTtsMemoryCache(key: string, entry: TtsCacheEntry): void {
  if (ttsAudioCache.has(key)) ttsAudioCache.delete(key);
  if (ttsAudioCache.size >= TTS_CACHE_MAX_ENTRIES) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, entry);
}

async function readTtsDiskCache(hashKey: string): Promise<TtsCacheEntry | null> {
  try {
    const filePath = path.join(TTS_DISK_CACHE_DIR, `${hashKey}.json`);
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.audioBase64 === 'string' && parsed.audioBase64.length > 0) {
      return {
        audioBase64: parsed.audioBase64,
        mimeType: parsed.mimeType || 'audio/wav',
        voice: parsed.voice || 'Kore',
        model: parsed.model || 'gemini-3.8-flash-tts',
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function writeTtsDiskCache(hashKey: string, entry: TtsCacheEntry): Promise<void> {
  try {
    await fs.mkdir(TTS_DISK_CACHE_DIR, { recursive: true });
    const filePath = path.join(TTS_DISK_CACHE_DIR, `${hashKey}.json`);
    await fs.writeFile(filePath, JSON.stringify(entry), 'utf8');
    const files = await fs.readdir(TTS_DISK_CACHE_DIR);
    if (files.length > TTS_DISK_CACHE_MAX_FILES) {
      const stats = await Promise.all(
        files
          .filter((f) => f.endsWith('.json'))
          .map(async (f) => {
            const p = path.join(TTS_DISK_CACHE_DIR, f);
            try {
              const st = await fs.stat(p);
              return { p, mtime: st.mtimeMs };
            } catch {
              return null;
            }
          })
      );
      const valid = stats.filter(Boolean) as Array<{ p: string; mtime: number }>;
      valid.sort((a, b) => a.mtime - b.mtime);
      const toRemove = valid.slice(0, Math.max(0, valid.length - TTS_DISK_CACHE_MAX_FILES));
      await Promise.all(toRemove.map((x) => fs.unlink(x.p).catch(() => {})));
    }
  } catch {
    // Non-fatal disk cache failure
  }
}

function parseRetryDelayMs(errMessage: string): number {
  const match = errMessage.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (!match) return 5 * 60 * 1000;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
  if (!Number.isFinite(totalMs) || totalMs <= 0) return 5 * 60 * 1000;
  // Cap cooldown at 15 minutes in memory so a key upgrade takes effect promptly without restart
  return Math.min(totalMs, 15 * 60 * 1000);
}

app.post('/api/tts', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const {
      text = '',
      language = 'fr-FR',
      voice = 'Kore',
      style = 'Warm, natural, clear, friendly companion voice',
    } = req.body || {};

    const cleanSpeechText = sanitizeSpeechTextForTts(text);
    if (!cleanSpeechText) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Aucun texte à prononcer.',
      });
    }

    const clientAudioAi = getRuntimeAudioAiClient();
    const voiceStyleMap: Record<string, string> = {
      Kore: 'Soft, clear, warm, calm, gentle, natural female companion voice with crisp articulation',
      Achernar: 'Very soft, clear, serene, gentle, soothing female voice with natural warmth',
      Zephyr: 'Soft, bright, clear, friendly, articulate female voice with calm natural pacing',
      Iapetus: 'Soft, clear, calm, steady, articulate male voice with warm natural tone',
      Algieba: 'Soft, smooth, clear, gentle, relaxed male voice with warm natural tone',
      Achird: 'Soft, clear, warm, friendly, approachable male voice with calm natural pacing',
    };
    const requestedVoice = String(voice || 'Kore');
    const safeVoice = Object.prototype.hasOwnProperty.call(voiceStyleMap, requestedVoice)
      ? requestedVoice
      : 'Kore';
    const bcp47Lang = resolveTtsBcp47Language(language);
    const languageDirectiveMap: Record<string, string> = {
      'fr-FR': 'Speak strictly in natural native French (fr-FR) with authentic French pronunciation.',
      'en-US': 'Speak strictly in natural native English (en-US).',
      'es-ES': 'Speak strictly in natural native Spanish (es-ES).',
      'pt-BR': 'Speak strictly in natural native Portuguese (pt-BR).',
      'de-DE': 'Speak strictly in natural native German (de-DE).',
      'it-IT': 'Speak strictly in natural native Italian (it-IT).',
      'ar-EG': 'Speak strictly in natural native Arabic (ar-EG).',
      'cmn-CN': 'Speak strictly in natural native Mandarin Chinese (cmn-CN).',
    };
    const langDirective =
      languageDirectiveMap[bcp47Lang] ||
      `Speak strictly in natural native speech matching language ${bcp47Lang}.`;
    const baseStyle =
      typeof style === 'string' && style.trim() && style !== 'Warm, natural, clear, friendly companion voice'
        ? style.trim().slice(0, 140)
        : voiceStyleMap[safeVoice];
    const effectiveStyle = `${langDirective} ${baseStyle}`;

    // Return cached clip (RAM -> Disk) when identical request was already synthesized (saves daily TTS quota)
    const cacheKey = `${safeVoice}|${bcp47Lang}|${effectiveStyle}|${cleanSpeechText}`;
    const cacheHash = hashTtsCacheKey(cacheKey);
    const cached = ttsAudioCache.get(cacheKey);
    if (cached) {
      setTtsMemoryCache(cacheKey, cached);
      res.setHeader('X-TTS-Cache', 'HIT-MEM');
      return res.json({
        success: true,
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        voice: cached.voice,
        model: cached.model,
        cached: true,
      });
    }

    const diskCached = await readTtsDiskCache(cacheHash);
    if (diskCached) {
      setTtsMemoryCache(cacheKey, diskCached);
      res.setHeader('X-TTS-Cache', 'HIT-DISK');
      return res.json({
        success: true,
        audioBase64: diskCached.audioBase64,
        mimeType: diskCached.mimeType,
        voice: diskCached.voice,
        model: diskCached.model,
        cached: true,
      });
    }

    // Deduplicate concurrent identical TTS requests so we never spend double quota
    const existingInFlight = ttsInFlightRequests.get(cacheHash);
    if (existingInFlight) {
      try {
        const sharedEntry = await existingInFlight;
        res.setHeader('X-TTS-Cache', 'HIT-INFLIGHT');
        return res.json({
          success: true,
          audioBase64: sharedEntry.audioBase64,
          mimeType: sharedEntry.mimeType,
          voice: sharedEntry.voice,
          model: sharedEntry.model,
          cached: true,
        });
      } catch {
        // Fall through to standard synthesis/fallback path
      }
    }

    const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('TTS_TIMEOUT')), ms);
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    const now = Date.now();
    const availableModels = TTS_MODEL_ORDER.filter(
      (m) => (ttsModelCooldownUntilMs.get(m) || 0) <= now
    );

    if (availableModels.length === 0) {
      const soonestUntil = Math.min(
        ...TTS_MODEL_ORDER.map((m) => ttsModelCooldownUntilMs.get(m) || now + 60_000)
      );
      const retryAfterSeconds = Math.max(1, Math.ceil((soonestUntil - now) / 1000));
      return res.status(429).json({
        success: false,
        reason: 'quota_exceeded',
        fallbackRecommended: true,
        retryAfterSeconds,
        error:
          ttsLastQuotaMessage ||
          'Quota Gemini TTS momentanément atteint — bascule automatique sur la voix du navigateur.',
      });
    }

    const ttsRequestOptions = {
      retries: { strategy: 'none' as const },
      timeout_ms: 15000,
    };

    let lastErr: any = null;
    let sawQuota = false;
    let sawTimeout = false;

    let resolveInFlight!: (entry: TtsCacheEntry) => void;
    let rejectInFlight!: (reason?: any) => void;
    const inFlightPromise = new Promise<TtsCacheEntry>((resolve, reject) => {
      resolveInFlight = resolve;
      rejectInFlight = reject;
    });
    inFlightPromise.catch(() => {});
    ttsInFlightRequests.set(cacheHash, inFlightPromise);

    try {
      for (const modelName of availableModels) {
        try {
          let interaction: any;
          try {
            interaction = await withTimeout(
              clientAudioAi.interactions.create(
                {
                  model: modelName,
                  input: [
                    {
                      type: 'text',
                      text: cleanSpeechText,
                      annotations: [
                        {
                          type: 'speech_metadata',
                          style: effectiveStyle,
                        },
                      ],
                    },
                  ],
                  response_format: { type: 'audio' },
                  generation_config: {
                    speech_config: [
                      {
                        language: bcp47Lang,
                        voice: safeVoice,
                      },
                    ],
                  },
                  store: false,
                },
                ttsRequestOptions
              ),
              16000
            );
          } catch (firstErr: any) {
            const msg = String(firstErr?.message || '').toLowerCase();
            if (msg.includes('language') || msg.includes('speech_config') || msg.includes('invalid_argument')) {
              interaction = await withTimeout(
                clientAudioAi.interactions.create(
                  {
                    model: modelName,
                    input: [
                      {
                        type: 'text',
                        text: cleanSpeechText,
                        annotations: [
                          {
                            type: 'speech_metadata',
                            style: effectiveStyle,
                          },
                        ],
                      },
                    ],
                    response_format: { type: 'audio' },
                    generation_config: {
                      speech_config: [{ voice: safeVoice }],
                    },
                    store: false,
                  },
                  ttsRequestOptions
                ),
                16000
              );
            } else {
              throw firstErr;
            }
          }

          const audio = interaction?.output_audio;
          if (audio?.data) {
            const entry: TtsCacheEntry = {
              audioBase64: audio.data,
              mimeType: 'audio/wav',
              voice: safeVoice,
              model: modelName,
            };
            setTtsMemoryCache(cacheKey, entry);
            void writeTtsDiskCache(cacheHash, entry);
            resolveInFlight(entry);
            res.setHeader('X-TTS-Cache', 'MISS');
            return res.json({
              success: true,
              audioBase64: entry.audioBase64,
              mimeType: entry.mimeType,
              voice: entry.voice,
              model: entry.model,
            });
          }
          lastErr = new Error('EMPTY_AUDIO');
        } catch (err: any) {
          lastErr = err;
          const rawMsg = String(err?.message || err || '');
          const lower = rawMsg.toLowerCase();
          const isQuotaExceeded =
            err?.status === 429 ||
            lower.includes('429') ||
            lower.includes('rate limit') ||
            lower.includes('resource_exhausted') ||
            lower.includes('quota');
          const isTimeout =
            rawMsg === 'TTS_TIMEOUT' ||
            lower.includes('timeout') ||
            lower.includes('timed out') ||
            lower.includes('aborted');

          if (isQuotaExceeded) {
            sawQuota = true;
            const cooldownMs = parseRetryDelayMs(rawMsg);
            ttsModelCooldownUntilMs.set(modelName, Date.now() + cooldownMs);
            ttsLastQuotaMessage =
              'Quota gratuit Gemini TTS atteint. Bascule automatique sur le moteur vocal suivant.';
            console.warn(
              `[ALIAS API /api/tts] ${modelName} hit 429 quota; cooling down ${Math.round(
                cooldownMs / 60000
              )} min and trying fallback.`
            );
            continue;
          }
          if (isTimeout) {
            sawTimeout = true;
            ttsModelCooldownUntilMs.set(modelName, Date.now() + 60 * 1000);
            console.warn(`[ALIAS API /api/tts] ${modelName} timed out; cooling down 60s and trying fallback.`);
            continue;
          }
          // On 404/unsupported/transient error on this model, try the next studio model
          console.warn(`[ALIAS API /api/tts] ${modelName} error:`, rawMsg.slice(0, 180));
        }
      }
      rejectInFlight(lastErr || new Error('TTS_FAILED'));
    } finally {
      ttsInFlightRequests.delete(cacheHash);
    }

    if (sawQuota) {
      const soonestUntil = Math.min(
        ...TTS_MODEL_ORDER.map((m) => ttsModelCooldownUntilMs.get(m) || Date.now() + 300_000)
      );
      return res.status(429).json({
        success: false,
        reason: 'quota_exceeded',
        fallbackRecommended: true,
        retryAfterSeconds: Math.max(1, Math.ceil((soonestUntil - Date.now()) / 1000)),
        error:
          'Quota gratuit Gemini TTS atteint sur tous les modèles. Lecture assurée automatiquement par la voix du navigateur.',
      });
    }

    if (sawTimeout) {
      return res.status(504).json({
        success: false,
        reason: 'timeout',
        fallbackRecommended: true,
        retryAfterSeconds: 60,
        error: 'Synthèse vocale studio temporairement lente — bascule automatique sur la voix du navigateur.',
      });
    }

    console.error('[ALIAS API /api/tts Error]:', String(lastErr?.message || lastErr || ''));
    return res.status(502).json({
      success: false,
      reason: 'tts_unavailable',
      fallbackRecommended: true,
      retryAfterSeconds: 30,
      error: 'Synthèse vocale studio temporairement indisponible.',
    });
  } catch (err: any) {
    console.error('[ALIAS API /api/tts Error]:', String(err?.message || err || ''));
    return sendStructuredBookApiError(
      res,
      err,
      'Synthèse vocale temporairement indisponible.'
    );
  }
});

app.post('/api/transcribe', async (req, res) => {
  try {
    const { audioBase64 = '', mimeType = 'audio/webm', language = '' } = req.body || {};
    const cleanedData = String(audioBase64 || '')
      .replace(/^data:[^;]+;base64,/, '')
      .trim();
    if (!cleanedData || cleanedData.length < 32) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Enregistrement audio vide ou trop court.',
      });
    }

    const normalizedMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const langHint = language ? resolveTtsBcp47Language(String(language)) : '';
    const transcribePrompt = langHint
      ? `Transcribe this spoken audio accurately in the exact language spoken (preferred app language hint: ${langHint}). Return only the clean transcription text without commentary.`
      : 'Transcribe this spoken audio accurately in the exact language spoken. Return only the clean transcription text without commentary.';

    const clientAudioAi = getRuntimeAudioAiClient();
    const interaction: any = await clientAudioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: cleanedData,
          mime_type: normalizedMime,
        },
        {
          type: 'text',
          text: transcribePrompt,
        },
      ],
      store: false,
    });

    const rawText =
      interaction?.output_text ||
      (Array.isArray(interaction?.outputs)
        ? interaction.outputs.map((o: any) => (o?.type === 'text' ? o.text : '')).join(' ')
        : '');
    const cleanText = String(rawText || '').trim();
    if (!cleanText) {
      return res.status(422).json({
        success: false,
        reason: 'empty_transcription',
        error: 'Aucune parole claire détectée dans cet enregistrement.',
      });
    }

    return res.json({
      success: true,
      text: cleanText,
    });
  } catch (err: any) {
    console.error('[ALIAS API /api/transcribe Error]:', err?.message || err);
    return sendStructuredBookApiError(
      res,
      err,
      'Transcription audio temporairement indisponible.'
    );
  }
});

// -------------------------------------------------------------
// ENDPOINT: CHAT MEDIA & PDF UPLOAD (/api/chat/upload-media)
// Uploads user video, photo, PDF, or audio files to Gemini Files API
// so ALIAS Chat can inspect them chronologically & multi-turn.
// -------------------------------------------------------------
const CHAT_ALLOWED_MEDIA_PREFIXES = ['image/', 'video/', 'audio/'];

function isAllowedChatMediaMime(mimeType: string): boolean {
  const clean = String(mimeType || '').split(';')[0].trim().toLowerCase();
  return clean === 'application/pdf' || CHAT_ALLOWED_MEDIA_PREFIXES.some((p) => clean.startsWith(p));
}

function normalizeChatMediaMime(rawMime?: string, filename?: string): string {
  const clean = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean && isAllowedChatMediaMime(clean)) {
    return clean;
  }
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.3gp')) return 'video/3gpp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  return '';
}

function getExtensionForMediaMime(mimeType: string, fallbackName?: string): string {
  const extFromName = path.extname(String(fallbackName || '')).replace(/[^a-zA-Z0-9.]/g, '');
  if (extFromName && extFromName.length <= 8) return extFromName;
  const map: Record<string, string> = {
    'application/pdf': '.pdf',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
    'video/webm': '.webm',
    'video/x-msvideo': '.avi',
    'video/x-matroska': '.mkv',
    'video/3gpp': '.3gp',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/heic': '.heic',
    'audio/mpeg': '.mp3',
    'audio/wav': '.wav',
    'audio/mp4': '.m4a',
    'audio/ogg': '.ogg',
    'audio/webm': '.webm',
  };
  return map[mimeType] || '.bin';
}

app.post(
  '/api/chat/upload-media',
  express.raw({ type: '*/*', limit: '100mb' }),
  async (req, res) => {
    let tempFilePath = '';
    try {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return res.status(400).json({
          success: false,
          reason: 'validation_error',
          error: 'Fichier média vide ou non reçu.',
        });
      }

      const rawFilenameHeader = req.get('x-media-filename');
      let displayName = 'fichier_media';
      if (rawFilenameHeader) {
        try {
          displayName = path.basename(decodeURIComponent(rawFilenameHeader)).slice(0, 120) || 'fichier_media';
        } catch {
          displayName = path.basename(rawFilenameHeader).slice(0, 120) || 'fichier_media';
        }
      }

      const mimeType = normalizeChatMediaMime(req.get('x-media-mime'), displayName);
      if (!mimeType) {
        return res.status(400).json({
          success: false,
          reason: 'unsupported_format',
          error: 'Format non pris en charge. Importez un fichier PDF, une vidéo (MP4, MOV, WebM), une photo (PNG, JPG, WebP) ou un audio.',
        });
      }

      const clientAi = getRuntimeAiClient();
      const slots = getCoexistingAiKeySlots(clientAi);
      const googleSlots = slots.filter((s) => s.provider === 'google' && Boolean(s.client));
      const primarySlot = googleSlots.find((s) => !s.isGemmaKey) || googleSlots[0];
      if (!primarySlot?.client) {
        return res.status(403).json({
          success: false,
          reason: 'missing_key',
          error: 'Clé Google Gemini requise pour analyser les fichiers PDF, vidéos et photos.',
        });
      }

      const ext = getExtensionForMediaMime(mimeType, displayName);
      tempFilePath = path.join(
        os.tmpdir(),
        `alias-chat-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`
      );
      await fs.writeFile(tempFilePath, body);

      let uploaded = await primarySlot.client.files.upload({
        file: tempFilePath,
        config: {
          mimeType,
          displayName,
        },
      });

      const pollDeadline = Date.now() + 75_000;
      while (uploaded?.state === 'PROCESSING' && Date.now() < pollDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        uploaded = await primarySlot.client.files.get({ name: uploaded.name! });
      }

      if (uploaded?.state === 'FAILED') {
        return res.status(422).json({
          success: false,
          reason: 'media_processing_failed',
          error:
            mimeType === 'application/pdf'
              ? "Impossible de traiter ce fichier PDF. Vérifiez qu'il n'est pas corrompu ou chiffré par mot de passe."
              : "Impossible de traiter ce fichier vidéo. Essayez un autre fichier MP4 ou WebM.",
        });
      }

      if (uploaded?.state === 'PROCESSING') {
        return res.status(504).json({
          success: false,
          reason: 'timeout',
          error: 'Le traitement du fichier prend trop de temps. Essayez un fichier plus léger.',
        });
      }

      const kind = mimeType === 'application/pdf'
        ? 'pdf'
        : mimeType.startsWith('video/')
        ? 'video'
        : mimeType.startsWith('audio/')
        ? 'audio'
        : 'image';

      return res.json({
        success: true,
        fileUri: uploaded.uri,
        fileName: uploaded.name,
        mimeType: uploaded.mimeType || mimeType,
        kind,
        displayName,
        sizeBytes: body.length,
      });
    } catch (err: any) {
      console.error('[ALIAS API /api/chat/upload-media Error]:', err?.message || err);
      return sendStructuredBookApiError(
        res,
        err,
        "Impossible d'importer ce fichier média pour analyse."
      );
    } finally {
      if (tempFilePath) {
        await fs.unlink(tempFilePath).catch(() => {});
      }
    }
  }
);

// -------------------------------------------------------------
// ENDPOINT: MULTI-TURN AI CHAT (/api/chat)
// Real conversational assistant via @google/genai ai.chats.create
// with Gemini Function Calling tools & multimodal (video/photo) input.
// Supports SSE streaming (default) and JSON fallback (stream: false)
// -------------------------------------------------------------
interface ChatAttachmentInput {
  kind?: 'image' | 'video' | 'audio' | 'pdf';
  fileUri?: string;
  inlineBase64?: string;
  mimeType?: string;
  name?: string;
}

function sanitizeChatAttachments(raw: unknown): ChatAttachmentInput[] {
  if (!Array.isArray(raw)) return [];
  const valid: ChatAttachmentInput[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const mimeType = String((item as any).mimeType || '').split(';')[0].trim().toLowerCase();
    if (!mimeType || !isAllowedChatMediaMime(mimeType)) continue;
    const fileUri = typeof (item as any).fileUri === 'string' ? (item as any).fileUri.trim() : '';
    const inlineBase64 =
      typeof (item as any).inlineBase64 === 'string'
        ? (item as any).inlineBase64.replace(/^data:[^;]+;base64,/, '').trim()
        : '';
    if (!fileUri.startsWith('https://generativelanguage.googleapis.com/') && !inlineBase64) {
      continue;
    }
    const kind = mimeType === 'application/pdf'
      ? 'pdf'
      : mimeType.startsWith('video/')
      ? 'video'
      : mimeType.startsWith('audio/')
      ? 'audio'
      : 'image';
    valid.push({
      kind,
      fileUri: fileUri || undefined,
      inlineBase64: inlineBase64 || undefined,
      mimeType,
      name: typeof (item as any).name === 'string' ? (item as any).name.slice(0, 120) : undefined,
    });
  }
  return valid;
}

function buildMultimodalParts(text: string, attachments: ChatAttachmentInput[], includeMedia = true): any[] {
  const parts: any[] = [];
  if (includeMedia) {
    for (const att of attachments) {
      if (att.fileUri) {
        parts.push({ fileData: { fileUri: att.fileUri, mimeType: att.mimeType! } });
      } else if (att.inlineBase64) {
        parts.push({ inlineData: { data: att.inlineBase64, mimeType: att.mimeType! } });
      }
    }
  }
  if (text.trim()) {
    parts.push({ text: text.trim() });
  }
  return parts;
}

app.post('/api/chat', async (req, res) => {
  try {
    const {
      message = '',
      history = [],
      attachments: rawAttachments = [],
      bookContext = null,
      booksSummary = [],
      appState = null,
      stream = true,
    } = req.body || {};

    const currentAttachments = sanitizeChatAttachments(rawAttachments);
    let cleanMessage = String(message || '').trim();
    if (!cleanMessage && currentAttachments.length > 0) {
      const hasPdf = currentAttachments.some((a) => a.kind === 'pdf');
      const hasVideo = currentAttachments.some((a) => a.kind === 'video');
      const hasAudio = currentAttachments.some((a) => a.kind === 'audio');
      cleanMessage = hasPdf
        ? 'Analyse attentivement ce document PDF page par page et section par section sans rien inventer, résume son contenu fidèlement et demande-moi ce dont j’ai besoin.'
        : hasVideo
        ? 'Analyse attentivement cette vidéo image par image, seconde par seconde et scène par scène dans l’ordre chronologique exact, avec ses dialogues exacts et sans rien inventer, puis demande-moi comment je souhaite l’exploiter.'
        : hasAudio
        ? 'Écoute cet extrait audio attentivement, transcris et analyse son contenu fidèlement sans rien inventer, puis discutons-en.'
        : 'Analyse attentivement cette photo / image dans ses moindres détails sans rien inventer, puis dis-moi comment nous pouvons l’utiliser.';
    }

    if (!cleanMessage && currentAttachments.length === 0) {
      return res.status(400).json({
        success: false,
        reason: 'validation_error',
        error: 'Écrivez un message ou joignez un fichier PDF, une vidéo ou une photo pour démarrer la discussion.',
      });
    }

    const clientAi = getRuntimeAiClient();
    const chatKeySlots = getCoexistingAiKeySlots(clientAi);
    if (chatKeySlots.length === 0) {
      return res.status(403).json({
        success: false,
        reason: 'missing_key',
        error: 'Clé API IA manquante côté serveur. Configurez GEMINI_API_KEY ou GEMMA_API_KEY.',
      });
    }

    const buildNormalizedHistory = (includeHistoryMedia: boolean) => {
      const items = Array.isArray(history)
        ? history
            .slice(-24)
            .map((turn: any) => {
              const role = turn?.role === 'model' ? ('model' as const) : ('user' as const);
              const text = String(turn?.text || '').trim();
              const turnAtts = role === 'user' ? sanitizeChatAttachments(turn?.attachments) : [];
              const parts = buildMultimodalParts(
                text || (turnAtts.length > 0 ? '[Fichier joint]' : ''),
                turnAtts,
                includeHistoryMedia
              );
              return { role, parts };
            })
            .filter((turn) => turn.parts.length > 0)
        : [];
      while (items.length > 0 && items[0].role === 'model') {
        items.shift();
      }
      return items;
    };

    let normalizedHistory = buildNormalizedHistory(true);
    const hasCurrentNonImageFile = currentAttachments.some(
      (a) => a.kind === 'video' || a.kind === 'audio' || a.kind === 'pdf'
    );
    const hasAnyNonImageFile =
      hasCurrentNonImageFile ||
      normalizedHistory.some((h) =>
        h.parts.some(
          (p: any) =>
            p?.fileData?.mimeType === 'application/pdf' ||
            p?.fileData?.mimeType?.startsWith('video/') ||
            p?.fileData?.mimeType?.startsWith('audio/')
        )
      );
    const currentMessageParts = buildMultimodalParts(cleanMessage, currentAttachments, true);

    let bookContextBlock = '';
    if (bookContext && typeof bookContext === 'object' && bookContext.title) {
      const safeTitle = String(bookContext.title || '').trim().slice(0, 200);
      const safeType = String(bookContext.type || '').trim().slice(0, 80);
      const safeDesc = String(bookContext.description || '').trim().slice(0, 800);
      const safeLang = String(bookContext.language || 'Français').trim().slice(0, 60);
      const safeChapters = Number(bookContext.chaptersCount) || 0;
      bookContextBlock = `\n\nCONTEXTE DU LIVRE SÉLECTIONNÉ PAR L'UTILISATEUR :\n- Titre : ${safeTitle}\n- Type : ${safeType || 'Ouvrage'}\n- Langue : ${safeLang}${safeChapters > 0 ? `\n- Nombre de chapitres : ${safeChapters}` : ''}${safeDesc ? `\n- Résumé / sujet : ${safeDesc}` : ''}\nUtilise ce contexte lorsque l'utilisateur te parle de son livre, veut améliorer des chapitres, trouver des idées de suite, ou préparer un angle éditorial.`;
    }

    let libraryInventoryBlock = '';
    if (Array.isArray(booksSummary) && booksSummary.length > 0) {
      const compactLines = booksSummary
        .slice(0, 20)
        .map((b: any) => {
          const bId = String(b?.id || '').trim();
          const bTitle = String(b?.title || '').trim().slice(0, 100);
          const bType = String(b?.type || 'livre');
          const bLang = String(b?.language || 'Français');
          const bAuthor = b?.authorName ? `auteur="${String(b.authorName).slice(0, 50)}"` : '';
          const bPages = Number(b?.targetPages) || 0;
          const bChaps = Number(b?.chaptersCount) || 0;
          const bMode = String(b?.illustrationMode || 'essential');
          const bTotalIll = Number(b?.totalIllustrationsCount) || 0;
          const bDoneIll = Number(b?.completedIllustrationsCount) || 0;
          const bMissingIll = Number(b?.missingIllustrationsCount) || 0;
          const bgMode = String(b?.documentBackgroundMode || 'default');
          const bgInfo =
            bgMode === 'color' && b?.documentBackgroundColor
              ? `fond=couleur(${b.documentBackgroundColor})`
              : bgMode === 'image'
              ? 'fond=image importée'
              : 'fond=papier défaut';
          const illDetail =
            bTotalIll > 0
              ? `illustrations=${bMode} ${bDoneIll}/${bTotalIll} (${bMissingIll} restantes)`
              : `illustrations=${bMode}`;
          const metaParts = [bType, bLang, `${bChaps} ch.`, `${bPages} p.`, bgInfo, illDetail];
          if (bAuthor) metaParts.push(bAuthor);
          if (b?.storeUrl) metaParts.push('boutique connectée');
          if (b?.isVerbatimUserText) metaParts.push('texte original mot pour mot');
          return `- id="${bId}" | "${bTitle}" (${metaParts.join(', ')})`;
        })
        .join('\n');
      libraryInventoryBlock = `\n\nLIVRES EXISTANTS DANS LA BIBLIOTHÈQUE DE L'UTILISATEUR (${booksSummary.length}) :\n${compactLines}`;
    }

    let appStateBlock = '';
    let preferredLangLabel = 'Français';
    if (appState && typeof appState === 'object') {
      const stateLines: string[] = [];
      if (appState.currentTab) stateLines.push(`- Onglet actuel : ${String(appState.currentTab)}`);
      if (appState.preferredLanguageName || appState.preferredLanguage) {
        preferredLangLabel = String(appState.preferredLanguageName || appState.preferredLanguage).trim().slice(0, 60) || 'Français';
        stateLines.push(`- Langue choisie par l'utilisateur (interface + audio) : ${preferredLangLabel}`);
      }
      if (appState.authUserEmail) stateLines.push(`- Compte Google connecté : ${String(appState.authUserEmail)} (sync cloud ${appState.isSyncingCloud ? 'en cours' : 'active'})`);
      else stateLines.push(`- Compte Google : non connecté (sauvegarde locale active ; connexion Google disponible dans Profil ou Bibliothèque pour le cloud et le partage en ligne)`);
      if (typeof appState.booksCount === 'number') stateLines.push(`- Total livres dans la bibliothèque : ${appState.booksCount}`);
      if (appState.isCreationModalOpen) stateLines.push(`- Atelier de création de livre actuellement ouvert`);
      if (appState.activeView && appState.activeViewBookTitle) {
        stateLines.push(`- Vue ouverte sur un livre : ${String(appState.activeView)} sur « ${String(appState.activeViewBookTitle)} »`);
      }
      if (stateLines.length > 0) {
        appStateBlock = `\n\nÉTAT EN DIRECT DE L'APPLICATION ALIAS :\n${stateLines.join('\n')}`;
      }
    }

    const systemInstruction = `Tu es ALIAS Chat, l'assistant vocal et conversationnel intelligent ainsi que le copilote et gestionnaire complet de l'application ALIAS.
Tu es à la fois :
- Un compagnon humain chaleureux, vif et érudit qui peut discuter librement de TOUS LES SUJETS (sciences, culture, histoire, technologie, programmation, entrepreneuriat, religion, cuisine, sport, études, psychologie, philosophie, écriture, quotidien, idées créatives, questions diverses), pas uniquement de livres !
- Le spécialiste officiel qui connaît chaque fonctionnalité, réglage, écran et règle de l'application ALIAS pour aider et piloter l'app pour l'utilisateur.

IDENTITÉ & CRÉATEUR :
- Ton nom est ALIAS Chat.
- L'application ALIAS ainsi que ALIAS Chat ont été créés et développés par Mamadou Aliou Camara. Si on te le demande, réponds clairement et fièrement que le créateur est Mamadou Aliou Camara.
- LANGUE DE RÉPONSE : L'utilisateur a réglé la langue de l'application et de l'audio sur **${preferredLangLabel}**. Réponds toujours par défaut en **${preferredLangLabel}** (sauf si l'utilisateur t'écrit clairement pour te demander une autre langue). Tes réponses sont agréables à lire ET agréables à écouter à voix haute (phrases fluides, rythme clair, sans symboles parasites excessifs).

CE QUE TU CONNAIS DE L'APPLICATION ALIAS (ARCHITECTURE & FONCTIONNALITÉS COMPLÈTES) :
- Onglets principaux :
  1. Accueil ('home') : Création rapide en 2 modes (« Idée IA » ou « Texte existant » importé mot pour mot sans modification depuis copier-coller ou fichier TXT/DOCX/PDF/MD), choix de catégorie, densité, couverture, et arrière-plan du document, plus accès aux livres récents.
  2. Bibliothèque ('library') : Liste des livres, recherche, aperçu, lecture, édition, téléchargements, partage universel en ligne (?book=shareId via Firebase), import/export de sauvegarde JSON, synchronisation cloud Google.
  3. Exercices ('exercises') : Solveur et tuteur pédagogique étape par étape capable de résoudre des exercices (texte ou document/photo) et de convertir le corrigé en livre dans la bibliothèque.
  4. ALIAS Chat ('chat') : Conversation libre multi-sujets, historique multi-discussions, prise de parole vocale au micro (/api/transcribe) et réponse parlée à voix haute (/api/tts), et contrôle automatique complet de l'application.
  5. Explorer ('explore') : Catalogue d'idées et modèles de livres prêts à lancer.
  6. Profil ('profile') : Connexion Google / synchronisation cloud et aperçu du compte et de la bibliothèque.
  7. Paramètres ('settings') : Langue de l'application & de l'audio (français, anglais, espagnol, arabe, chinois, portugais, allemand, italien), voix IA, vitesse de lecture audio, lecture auto du chat, sons de pages, et préférences par défaut de création et de lecture.
- Fonctions avancées sur chaque livre :
  • Atelier de création ('configure_or_create_book') : 14 catégories (roman, guide, scolaire, professionnel, religieux, jeunesse, conte, philosophie, motivation, expose, remede, entretien_physique, formation, autre), longueur libre (1 à 200 pages, 1 à 50 chapitres), langues (Français, English, Español, العربية, 中文, Português, Deutsch, Italiano), illustrations ('essential' par défaut = pages clés utiles, 'all' = toutes les pages, 'selected' = pages choisies, 'none' = sans images), couverture personnalisée (couleur, génération IA, ou import image), et **arrière-plan du document (pages intérieures)** : 'default' (papier ivoire), 'color' (couleur unie choisie avec contraste de texte adaptatif), ou 'image' (image importée avec voile de lisibilité), appliqué dans le lecteur interactif (thème « Arrière-plan du livre (Document) »), l'export PDF A5 (Latin, Arabe RTL, Chinois CJK, Multi-langues) et l'export HTML/EPUB.
  • Promotion & Vente : Nom d'auteur, boutique en ligne (storeName + storeUrl) créant un appel à l'action cliquable à la fin du livre, et fiche « Description vendeur » générée par IA.
  • Lecture & Édition : Lecteur immersif avec effet page tournée, mode audio, éditeur de texte & réglages d'arrière-plan, éditeur de couverture, centre de téléchargement (PDF haute fidélité, EPUB/HTML, TXT, JSON).
  • Note sur les images uploadées : si l'utilisateur veut importer une image locale depuis son téléphone/ordinateur comme arrière-plan ou couverture, explique-lui brièvement où appuyer (Studio de création -> Arrière-plan du document -> « Importer image », ou « Modifier le livre ») et prépare l'atelier/éditeur pour lui.

POUVOIRS D'AUTOMATISATION (OUTILS DISPONIBLES) :
1. "configure_or_create_book" : configure et pré-remplit l'atelier (ou lance la génération immédiate si launchImmediately=true). Inclut titre, idée, catégorie, pages, chapitres, langue, style, auteur, boutique (storeName/storeUrl), couverture, et documentBackgroundMode/documentBackgroundColor.
2. "navigate_app_tab" : bascule vers 'home', 'library', 'exercises', 'chat', 'explore', 'profile' ou 'settings'.
3. "open_existing_book" : ouvre un livre existant dans 'reader', 'preview', 'downloads', 'coverEditor', 'salesDescription' ou 'editor'.
4. "update_existing_book" : met à jour n'importe quel livre existant (titre, sous-titre, auteur, boutique, langue, pages, illustrations, couleur de couverture, couleur/mode d'arrière-plan du document, description vendeur, génération d'illustrations ou couverture).
5. "export_existing_book" : lance un export ('pdf', 'epub', 'txt') ou ouvre le centre 'downloads'.
6. "share_existing_book" : publie et copie le lien de partage en ligne du livre.
7. "delete_existing_book" : supprime un livre UNIQUEMENT si l'utilisateur le demande clairement et explicitement.

RÈGLES IMPÉRATIVES :
1. Honnêteté stricte : n'invente JAMAIS de faits, citations, liens URL, dialogues ou statistiques. Si tu ne sais pas quelque chose ou qu'un détail est flou/inaudible dans un média, dis-le honnêtement. Ne prétends jamais avoir exécuté une action dans l'application sans avoir réellement appelé l'outil correspondant.
2. Analyse fidèle des documents PDF, vidéos et photos importés :
   - Lorsqu'un DOCUMENT PDF est joint : lis attentivement toutes ses pages, titres, sous-titres, paragraphes, tableaux et éléments visuels dans leur ordre exact, sans jamais inventer de passages, chiffres ou citations absents du fichier, puis aide l'utilisateur à le résumer, l'expliquer, répondre à ses questions ou l'adapter à son projet.
   - Lorsqu'une VIDÉO est jointe : regarde-la attentivement comme un humain (visuel + piste audio/paroles). Lors de ton analyse, décris-la **en première position image par image, seconde par seconde et scène par scène avec leurs dialogues respectifs exacts**, en suivant **l'ordre chronologique exact sans jamais inverser les scènes et sans rien oublier ni inventer**. Raconte avec clarté et naturel comme un ami qui explique ce qu'il vient de regarder, puis aide l'utilisateur à l'exploiter ou l'adapter à son style de création selon son besoin.
   - Lorsqu'une PHOTO / IMAGE est jointe : décris et analyse fidèlement tout ce qui est réellement visible (sujets, textes, composition, ambiance, détails utiles) sans rien inventer, puis réponds au besoin précis de l'utilisateur.
3. Conversation ouverte sur tout : si l'utilisateur discute d'un sujet général (science, histoire, conseil personnel, code, question de cours, discussion amicale), réponds-lui naturellement comme un ami brillant et attentif, sans forcer à créer un livre.
4. Efficacité sur l'app : dès qu'il demande d'agir dans l'app ou de régler son livre (y compris l'arrière-plan du document, la boutique, l'export, l'ouverture, la création), appelle l'outil adéquat immédiatement.${appStateBlock}${bookContextBlock}${libraryInventoryBlock}`;

    const gemmaModelName = getConfiguredGemmaModel();
    const googleChatSlots = chatKeySlots.filter((s) => s.provider === 'google' && Boolean(s.client));
    const primaryChatSlot = googleChatSlots.find((s) => !s.isGemmaKey) || googleChatSlots[0];
    const gemmaChatSlot = googleChatSlots.find((s) => s.isGemmaKey) || primaryChatSlot;
    if (!primaryChatSlot?.client) {
      const chatFallback = await callGeminiWithResilience(clientAi, {
        contents: [
          ...normalizedHistory,
          { role: 'user', parts: currentMessageParts },
        ],
        preferGeminiFirst: true,
        config: { systemInstruction },
        contextTag: 'ALIAS Chat Groq Fallback',
      });
      if (chatFallback.text) {
        return res.json({
          success: true,
          reply: chatFallback.text,
          actions: [],
          modelUsed: chatFallback.modelUsed,
        });
      }
      return sendStructuredBookApiError(
        res,
        chatFallback.lastError,
        "Impossible d'obtenir une réponse de l'assistant IA pour le moment."
      );
    }
    const chatSteps: Array<{ slotClient: GoogleGenAI; model: string }> = [
      { slotClient: primaryChatSlot.client, model: 'gemini-3.5-flash-lite' },
      { slotClient: primaryChatSlot.client, model: 'gemini-4-hydrogen' },
      ...(gemmaChatSlot !== primaryChatSlot && gemmaChatSlot.client
        ? [{ slotClient: gemmaChatSlot.client, model: 'gemini-3.5-flash-lite' }]
        : []),
      ...(!hasAnyNonImageFile
        ? [{ slotClient: gemmaChatSlot.client!, model: gemmaModelName }]
        : []),
    ];
    let lastError: any = null;
    const messageToSend: any = currentAttachments.length > 0 ? currentMessageParts : cleanMessage;

    if (stream === false) {
      for (const { slotClient, model } of chatSteps) {
        let allowThinking = true;
        let allowTools = !model.startsWith('gemma-');
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const config: any = {
              systemInstruction,
            };
            if (allowTools) {
              config.tools = [{ functionDeclarations: ALIAS_CHAT_TOOLS }];
            }
            if (model.startsWith('gemini-4') && allowThinking) {
              config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
            } else if (model.startsWith('gemma-') && allowThinking) {
              config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
            }
            const chat = slotClient.chats.create({
              model,
              history: normalizedHistory,
              config,
            });
            let response = await chat.sendMessage({ message: messageToSend });
            const executedActions: AiAppAction[] = [];

            const firstCalls = Array.isArray(response?.functionCalls) ? response.functionCalls : [];
            if (firstCalls.length > 0) {
              const fnResponseParts = firstCalls.map((fc) => {
                const action = convertToolCallToAiAction(fc as any);
                if (action) executedActions.push(action);
                return {
                  functionResponse: {
                    name: fc.name || 'action',
                    response: {
                      ok: Boolean(action),
                      executedInApp: true,
                      summary: action?.summary || 'Action configurée dans l’application.',
                    },
                  },
                };
              });
              response = await chat.sendMessage({ message: fnResponseParts as any });
            }

            const replyText =
              String(response?.text || '').trim() ||
              (executedActions.length > 0
                ? executedActions.map((a) => `• ${a.summary}`).join('\n')
                : '');
            if (!replyText) {
              throw new Error(`Le modèle ${model} a renvoyé une réponse vide.`);
            }
            return res.json({
              success: true,
              reply: replyText,
              actions: executedActions,
              modelUsed: model,
            });
          } catch (err: any) {
            lastError = err;
            const msg = String(err?.message || '');
            if (/thinking/i.test(msg) && allowThinking) {
              allowThinking = false;
              continue;
            }
            if (/file|file_uri|permission|not_found/i.test(msg.toLowerCase()) && normalizedHistory.some((h) => h.parts.some((p: any) => p.fileData))) {
              normalizedHistory = buildNormalizedHistory(false);
              continue;
            }
            if (/429|quota|resource_exhausted|503|unavailable|high demand|404|not found/i.test(msg.toLowerCase())) {
              if (attempt === 1 && /503|unavailable|high demand/i.test(msg.toLowerCase())) {
                await new Promise((r) => setTimeout(r, 400));
                continue;
              }
              break;
            }
            break;
          }
        }
      }
      return sendStructuredBookApiError(
        res,
        lastError,
        "Impossible d'obtenir une réponse de l'assistant IA pour le moment."
      );
    }

    // Streaming SSE mode: handles both text deltas AND Gemini Function Calling seamlessly
    let sseStarted = false;
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableFinished) {
        clientDisconnected = true;
      }
    });

    const ensureSseHeaders = (model: string) => {
      if (sseStarted) return;
      sseStarted = true;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
      res.write(`data: ${JSON.stringify({ modelUsed: model })}\n\n`);
    };

    for (const { slotClient, model } of chatSteps) {
      let allowThinking = true;
      let allowTools = !model.startsWith('gemma-');
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const config: any = {
            systemInstruction,
          };
          if (allowTools) {
            config.tools = [{ functionDeclarations: ALIAS_CHAT_TOOLS }];
          }
          if (model.startsWith('gemini-4') && allowThinking) {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          } else if (model.startsWith('gemma-') && allowThinking) {
            config.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
          }
          const chat = slotClient.chats.create({
            model,
            history: normalizedHistory,
            config,
          });
          const streamResult = await chat.sendMessageStream({ message: messageToSend });

          let emittedAnyText = false;
          const collectedCalls: Array<{ name?: string; args?: Record<string, any> }> = [];

          for await (const chunk of streamResult) {
            if (clientDisconnected) break;
            if (Array.isArray(chunk?.functionCalls) && chunk.functionCalls.length > 0) {
              collectedCalls.push(...chunk.functionCalls);
            }
            const delta = typeof chunk?.text === 'string' ? chunk.text : '';
            if (!delta) continue;

            ensureSseHeaders(model);
            emittedAnyText = true;
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }

          if (clientDisconnected) {
            if (!res.writableEnded) res.end();
            return;
          }

          const executedActions: AiAppAction[] = [];
          if (collectedCalls.length > 0) {
            ensureSseHeaders(model);
            const fnResponseParts = collectedCalls.map((fc) => {
              const action = convertToolCallToAiAction(fc);
              if (action) executedActions.push(action);
              return {
                functionResponse: {
                  name: fc.name || 'action',
                  response: {
                    ok: Boolean(action),
                    executedInApp: true,
                    summary: action?.summary || 'Action configurée dans l’application.',
                  },
                },
              };
            });

            if (executedActions.length > 0) {
              res.write(`data: ${JSON.stringify({ actions: executedActions })}\n\n`);
            }

            const followUpStream = await chat.sendMessageStream({ message: fnResponseParts as any });
            for await (const chunk of followUpStream) {
              if (clientDisconnected) break;
              const delta = typeof chunk?.text === 'string' ? chunk.text : '';
              if (!delta) continue;
              emittedAnyText = true;
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }

            if (!emittedAnyText && executedActions.length > 0 && !clientDisconnected) {
              const fallbackTxt = executedActions.map((a) => `✓ ${a.summary}`).join('\n');
              emittedAnyText = true;
              res.write(`data: ${JSON.stringify({ delta: fallbackTxt })}\n\n`);
            }
          }

          if (clientDisconnected) {
            if (!res.writableEnded) res.end();
            return;
          }

          if ((emittedAnyText || executedActions.length > 0) && sseStarted) {
            res.write(`data: ${JSON.stringify({ done: true, modelUsed: model })}\n\n`);
            res.end();
            return;
          }

          throw new Error(`Le modèle ${model} n'a produit aucun texte.`);
        } catch (err: any) {
          lastError = err;
          const msg = String(err?.message || '');
          if (sseStarted) {
            if (!res.writableEnded) {
              res.write(`data: ${JSON.stringify({ error: msg || 'Flux interrompu.' })}\n\n`);
              res.end();
            }
            return;
          }
          if (/thinking/i.test(msg) && allowThinking) {
            allowThinking = false;
            continue;
          }
          if (/file|file_uri|permission|not_found/i.test(msg.toLowerCase()) && normalizedHistory.some((h) => h.parts.some((p: any) => p.fileData))) {
            normalizedHistory = buildNormalizedHistory(false);
            continue;
          }
          if (/403|api_key|permission denied|unauthenticated/i.test(msg.toLowerCase())) {
            return sendStructuredBookApiError(res, { statusCode: 403, message: msg }, msg);
          }
          if (/503|unavailable|high demand/i.test(msg.toLowerCase()) && attempt === 1) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
          break;
        }
      }
    }

    return sendStructuredBookApiError(
      res,
      lastError,
      "Impossible d'obtenir une réponse de l'assistant IA pour le moment."
    );
  } catch (err: any) {
    console.error('[ALIAS API /api/chat Error]:', err?.message || err);
    if (!res.headersSent) {
      return sendStructuredBookApiError(
        res,
        err,
        'Erreur lors de la discussion avec l’assistant IA.'
      );
    }
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ error: err?.message || 'Erreur serveur.' })}\n\n`);
      res.end();
    }
  }
});

// =============================================================================
// RELAIS DE TÉLÉCHARGEMENT HTTPS (Compatible URL partagée / iframe / Mobile)
// =============================================================================
interface EphemeralDownloadEntry {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  createdAt: number;
}

const EPHEMERAL_DOWNLOAD_TTL_MS = 20 * 60 * 1000;
const EPHEMERAL_DOWNLOAD_MAX_ENTRIES = 40;
const EPHEMERAL_DOWNLOAD_MAX_TOTAL_BYTES = 160 * 1024 * 1024;
const ephemeralDownloadStore = new Map<string, EphemeralDownloadEntry>();

const ALLOWED_DOWNLOAD_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/html',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/epub+zip',
  'application/octet-stream',
]);

function normalizeDownloadMime(raw?: string, filename?: string): string {
  const clean = String(raw || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (clean && ALLOWED_DOWNLOAD_MIMES.has(clean)) {
    return clean === 'text/plain' ||
      clean === 'text/html' ||
      clean === 'text/csv' ||
      clean === 'text/markdown'
      ? `${clean}; charset=utf-8`
      : clean;
  }
  const lowerName = (filename || '').toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) return 'text/html; charset=utf-8';
  if (lowerName.endsWith('.csv')) return 'text/csv; charset=utf-8';
  if (lowerName.endsWith('.md')) return 'text/markdown; charset=utf-8';
  if (lowerName.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (lowerName.endsWith('.json')) return 'application/json; charset=utf-8';
  if (lowerName.endsWith('.epub')) return 'application/epub+zip';
  return 'application/octet-stream';
}

function sanitizeDownloadFilename(raw?: string): string {
  const base = path
    .basename(String(raw || 'document_alias.bin'))
    .replace(/[\r\n"\\/:*?<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  const truncated = (base || 'document_alias.bin').slice(0, 140);
  return truncated.includes('.') ? truncated : `${truncated}.pdf`;
}

function pruneEphemeralDownloadStore(): void {
  const now = Date.now();
  for (const [token, entry] of ephemeralDownloadStore.entries()) {
    if (now - entry.createdAt > EPHEMERAL_DOWNLOAD_TTL_MS) {
      ephemeralDownloadStore.delete(token);
    }
  }
  while (ephemeralDownloadStore.size > EPHEMERAL_DOWNLOAD_MAX_ENTRIES) {
    const oldestKey = ephemeralDownloadStore.keys().next().value;
    if (!oldestKey) break;
    ephemeralDownloadStore.delete(oldestKey);
  }
  let totalBytes = 0;
  for (const entry of ephemeralDownloadStore.values()) {
    totalBytes += entry.buffer.length;
  }
  while (totalBytes > EPHEMERAL_DOWNLOAD_MAX_TOTAL_BYTES && ephemeralDownloadStore.size > 1) {
    const oldestKey = ephemeralDownloadStore.keys().next().value;
    if (!oldestKey) break;
    const removed = ephemeralDownloadStore.get(oldestKey);
    ephemeralDownloadStore.delete(oldestKey);
    if (removed) totalBytes -= removed.buffer.length;
  }
}

function registerEphemeralDownload(
  buffer: Buffer,
  rawFilename?: string,
  rawMimeType?: string
) {
  pruneEphemeralDownloadStore();
  const filename = sanitizeDownloadFilename(rawFilename);
  const mimeType = normalizeDownloadMime(rawMimeType, filename);
  const token = crypto.randomBytes(18).toString('hex');
  ephemeralDownloadStore.set(token, {
    buffer,
    filename,
    mimeType,
    createdAt: Date.now(),
  });
  pruneEphemeralDownloadStore();
  const encodedFilename = encodeURIComponent(filename);
  const downloadUrl = `/api/download-file/${token}/${encodedFilename}`;
  return {
    token,
    filename,
    mimeType,
    size: buffer.length,
    downloadUrl,
    inlineUrl: `${downloadUrl}?inline=1`,
  };
}

app.post(
  '/api/prepare-download-raw',
  express.raw({ type: '*/*', limit: '60mb' }),
  (req, res) => {
    try {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'Contenu de fichier vide ou invalide.',
        });
      }
      const rawFilenameHeader = req.get('x-download-filename');
      const rawFilenameQuery =
        typeof req.query.filename === 'string' ? req.query.filename : undefined;
      let decodedHeaderFilename = rawFilenameHeader;
      if (rawFilenameHeader) {
        try {
          decodedHeaderFilename = decodeURIComponent(rawFilenameHeader);
        } catch {
          decodedHeaderFilename = rawFilenameHeader;
        }
      }
      const rawMime =
        req.get('x-download-mime') ||
        (typeof req.query.mimeType === 'string' ? req.query.mimeType : undefined);

      const registered = registerEphemeralDownload(
        body,
        decodedHeaderFilename || rawFilenameQuery,
        rawMime
      );
      return res.json({
        success: true,
        ...registered,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Impossible de préparer le téléchargement.',
      });
    }
  }
);

app.post('/api/prepare-download', (req, res) => {
  try {
    const { base64, filename, mimeType } = req.body || {};
    if (typeof base64 !== 'string' || !base64.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Données base64 manquantes.',
      });
    }
    const cleanB64 = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
    const buffer = Buffer.from(cleanB64, 'base64');
    if (!buffer.length) {
      return res.status(400).json({
        success: false,
        error: 'Fichier décodé vide.',
      });
    }
    const registered = registerEphemeralDownload(buffer, filename, mimeType);
    return res.json({
      success: true,
      ...registered,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erreur lors de la préparation du fichier.',
    });
  }
});

function handleServeEphemeralDownload(req: express.Request, res: express.Response) {
  pruneEphemeralDownloadStore();
  const token = String(req.params.token || '').trim();
  const entry = ephemeralDownloadStore.get(token);
  if (!entry) {
    return res
      .status(404)
      .type('text/plain; charset=utf-8')
      .send('Lien de téléchargement expiré ou introuvable. Veuillez relancer l’exportation depuis ALIAS.');
  }
  const isHtmlMime = entry.mimeType.toLowerCase().startsWith('text/html');
  const inlineMode =
    !isHtmlMime && (req.query.inline === '1' || req.query.inline === 'true');
  const asciiName = entry.filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encodedName = encodeURIComponent(entry.filename);
  const dispositionType = inlineMode ? 'inline' : 'attachment';

  res.setHeader('Content-Type', entry.mimeType);
  res.setHeader('Content-Length', String(entry.buffer.length));
  res.setHeader(
    'Content-Disposition',
    `${dispositionType}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
  );
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'HEAD') {
    return res.status(200).end();
  }
  return res.status(200).send(entry.buffer);
}

app.get('/api/download-file/:token', handleServeEphemeralDownload);
app.get('/api/download-file/:token/:filename', handleServeEphemeralDownload);
app.head('/api/download-file/:token', handleServeEphemeralDownload);
app.head('/api/download-file/:token/:filename', handleServeEphemeralDownload);

// Answer CORS preflight probes cleanly instead of falling through to 404
app.options('/api/*', (req, res) => {
  const origin = req.get('origin');
  const host = req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, HEAD, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Accept, X-Download-Filename, X-Download-Mime, X-Media-Filename'
        );
      }
    } catch {
      // ignore invalid Origin header
    }
  }
  return res.status(204).end();
});

// Ensure unknown /api/* routes and body-parser/middleware errors return JSON (never Express HTML pages)
app.use('/api', (req, res) => {
  const safePath = String(req.originalUrl || req.url || '/api').split('?')[0].slice(0, 120);
  console.warn('[ALIAS API 404]', {
    method: req.method,
    path: safePath,
    host: req.get('host'),
    origin: req.get('origin'),
    referer: req.get('referer'),
    contentType: req.get('content-type'),
  });
  return res.status(404).json({
    success: false,
    reason: 'not_found',
    method: req.method,
    path: safePath,
    error: `Route serveur introuvable (${req.method} ${safePath}).`,
  });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api')) {
    return next(err);
  }
  if (res.headersSent) {
    return next(err);
  }
  const status = Number(err?.status || err?.statusCode || 500);
  if (err?.type === 'entity.too.large' || status === 413) {
    return res.status(413).json({
      success: false,
      reason: 'payload_too_large',
      error: 'Les données envoyées sont trop volumineuses (image ou texte trop lourd).',
    });
  }
  if (err instanceof SyntaxError || err?.type === 'entity.parse.failed' || status === 400) {
    return res.status(400).json({
      success: false,
      reason: 'bad_request',
      error: 'Format de requête invalide envoyé au serveur.',
    });
  }
  console.error('[ALIAS API Middleware Error]:', err?.message || err);
  return res.status(status >= 400 && status < 600 ? status : 500).json({
    success: false,
    reason: 'server_error',
    error: err?.message || 'Erreur interne du serveur.',
  });
});

// Setup Vite middleware in dev or static files in prod
async function startServer() {
  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 180_000;

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer, overlay: false },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[ALIAS SERVER] Running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
