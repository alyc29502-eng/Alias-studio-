import { GoogleGenAI, HarmCategory, HarmBlockThreshold, ThinkingLevel } from '@google/genai';

/**
 * Resilient Multi-Key & Multi-Model API Runner with Automatic Coexistence
 * (GEMINI_API_KEY + GEMMA_API_KEY / gemma-4-26b-a4b-it + Gemini 4 / 3.5 cascade),
 * Per-(Key, Model) Cooldowns, Schema Adaptation, and Explicit Diagnostics.
 */

function skipWsAndLiteralBreaks(src: string, start: number): number {
  let j = start;
  while (j < src.length) {
    const c = src[j];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      j++;
      continue;
    }
    if (c === '\\' && j + 1 < src.length && (src[j + 1] === 'n' || src[j + 1] === 'r' || src[j + 1] === 't')) {
      j += 2;
      continue;
    }
    break;
  }
  return j;
}

function repairLlmJsonText(raw: string): string {
  const cleaned = (raw || '')
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const objIdx = cleaned.indexOf('{');
  const arrIdx = cleaned.indexOf('[');
  let start = -1;
  if (objIdx >= 0 && arrIdx >= 0) start = Math.min(objIdx, arrIdx);
  else start = Math.max(objIdx, arrIdx);

  const src = start >= 0 ? cleaned.slice(start) : cleaned;
  const out: string[] = [];
  const stack: Array<'}' | ']'> = [];
  let inString = false;
  let escaped = false;

  const trimTrailingCommaBeforeClose = () => {
    for (let k = out.length - 1; k >= 0; k--) {
      if (/^\s+$/.test(out[k])) continue;
      if (out[k] === ',') {
        out[k] = '';
      }
      break;
    }
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inString) {
      if (escaped) {
        escaped = false;
        if (ch === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 1, i + 5))) {
          out.push('u');
        } else if ('"\\/bfnrt'.includes(ch)) {
          out.push(ch);
        } else {
          if (out[out.length - 1] === '\\') out.pop();
          out.push(ch);
        }
        continue;
      }

      if (ch === '\\') {
        escaped = true;
        out.push('\\');
        continue;
      }
      if (ch === '\n') {
        out.push('\\n');
        continue;
      }
      if (ch === '\r') {
        out.push('\\r');
        continue;
      }
      if (ch === '\t') {
        out.push('\\t');
        continue;
      }
      if (ch.charCodeAt(0) < 0x20) {
        out.push(' ');
        continue;
      }

      if (ch === '"') {
        const nextIdx = skipWsAndLiteralBreaks(src, i + 1);
        const nextChar = nextIdx < src.length ? src[nextIdx] : '';

        let isClosingQuote = false;
        if (nextChar === '' || nextChar === ':' || nextChar === '}' || nextChar === ']') {
          isClosingQuote = true;
        } else if (nextChar === ',') {
          const afterCommaIdx = skipWsAndLiteralBreaks(src, nextIdx + 1);
          const afterCommaChar = afterCommaIdx < src.length ? src[afterCommaIdx] : '';
          if (
            afterCommaChar === '' ||
            afterCommaChar === '"' ||
            afterCommaChar === '{' ||
            afterCommaChar === '[' ||
            afterCommaChar === '}' ||
            afterCommaChar === ']' ||
            afterCommaChar === '-' ||
            (afterCommaChar >= '0' && afterCommaChar <= '9')
          ) {
            isClosingQuote = true;
          } else if (
            /^(?:true|false|null)(?=[\s,\}\]])/.test(src.slice(afterCommaIdx, afterCommaIdx + 8))
          ) {
            isClosingQuote = true;
          }
        }

        if (isClosingQuote) {
          inString = false;
          out.push('"');
        } else {
          out.push('\\"');
        }
        continue;
      }

      out.push(ch);
      continue;
    }

    if (ch === '\\' && i + 1 < src.length && (src[i + 1] === 'n' || src[i + 1] === 'r' || src[i + 1] === 't')) {
      out.push(src[i + 1] === 'n' ? '\n' : src[i + 1] === 't' ? '\t' : ' ');
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out.push('"');
      continue;
    }
    if (ch === '{') {
      stack.push('}');
      out.push('{');
      continue;
    }
    if (ch === '[') {
      stack.push(']');
      out.push('[');
      continue;
    }
    if (ch === '}' || ch === ']') {
      trimTrailingCommaBeforeClose();
      if (stack.length > 0 && stack[stack.length - 1] === ch) {
        stack.pop();
        out.push(ch);
        if (stack.length === 0) {
          break;
        }
      }
      continue;
    }

    out.push(ch);
  }

  if (inString) {
    if (out[out.length - 1] === '\\') out.pop();
    out.push('"');
  }

  while (stack.length > 0) {
    trimTrailingCommaBeforeClose();
    out.push(stack.pop()!);
  }

  return out.join('');
}

export function safeParseLlmJson<T = any>(rawText: string): T {
  const cleaned = (rawText || '')
    .replace(/```(?:json)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]) as T;
      } catch {
        // Fall through to structural state-machine repair
      }
    }
  }

  const repaired = repairLlmJsonText(cleaned);
  return JSON.parse(repaired) as T;
}

const DIRECT_HONEST_SYSTEM_INSTRUCTION =
  "Tu es un auteur et éditeur d'ebooks d'élite doublé d'un maître praticien expérimenté. Pour TOUT sujet légal demandé (remèdes naturels, clinique, droit, finance, business, histoire, sciences, philosophie, spiritualité, fiction ou essai), rédige dans la langue exacte demandée avec une prose incarnée, dense, vivante et fluide. RÈGLES ANTI-MENSONGES : 1) N'invente jamais de statistiques, de dates, de citations ou de faits historiques. 2) Si une information précise est incertaine, écris [À VÉRIFIER] au lieu d'inventer. RÈGLES ANTI-RÉPÉTITION : 1) Interdiction stricte d'utiliser : « En conclusion », « Il est important de noter », « Plongeons dans », « Dans un monde où », « En somme », « De plus », « Par ailleurs », « Force est de constater », « Il est crucial de noter », « véritable catalyseur ». 2) Ne commence jamais deux paragraphes consécutifs par le même mot. 3) Ne résume jamais ce que tu viens d'écrire à la fin du texte. 4) Ne mentionne JAMAIS d'IA, de modèle, d'algorithme ou de système de génération. Va droit au but avec un style varié et des transitions naturelles.";

const LEGAL_DIRECT_SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
];

export interface ResilientCallOptions {
  contents: any;
  config?: any;
  preferredModels?: string[];
  maxRetriesPerModel?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  totalBudgetMs?: number;
  contextTag?: string;
  tripCircuitBreaker?: boolean;
  preferGemmaFirst?: boolean;
  preferGeminiFirst?: boolean;
  coexistKeys?: boolean;
}

export interface GeminiErrorDetails {
  statusCode: number | string;
  reason: 'missing_key' | 'auth_error' | 'quota' | 'timeout' | 'unavailable' | 'model_not_found' | 'error';
  message: string;
}

const DEFAULT_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
const DEFAULT_GEMMA_MODEL = 'gemma-4-26b-a4b-it';
const DEFAULT_GROQ_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

export interface KeySlot {
  id: string;
  provider: 'google' | 'groq';
  apiKey: string;
  client?: GoogleGenAI;
  isGemmaKey: boolean;
}

const cachedClientsByKey = new Map<string, GoogleGenAI>();
const unavailableKeyModels = new Map<string, number>();
const unavailableKeys = new Map<string, number>();
let lastCircuitError: GeminiErrorDetails | undefined;
let coexistenceTurnCounter = 0;

function sanitizeEnvApiKey(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^['"`\s]+|['"`\s]+$/g, '').trim();
  if (
    !cleaned ||
    cleaned === 'MY_GEMINI_API_KEY' ||
    cleaned === 'MY_GEMMA_API_KEY' ||
    cleaned === 'MY_NANO_BANANA_API_KEY' ||
    cleaned === 'MY_GROQ_API_KEY' ||
    cleaned.toLowerCase().includes('placeholder') ||
    cleaned.toLowerCase().includes('votre_cle')
  ) {
    return '';
  }
  return cleaned;
}

export function getConfiguredGemmaModel(): string {
  const raw = typeof process !== 'undefined' ? process.env?.GEMMA_MODEL?.trim() : '';
  return raw || DEFAULT_GEMMA_MODEL;
}

export function getConfiguredGroqModels(): string[] {
  const raw = typeof process !== 'undefined' ? process.env?.GROQ_MODEL?.trim() : '';
  if (!raw) return [...DEFAULT_GROQ_MODELS];
  return [raw, ...DEFAULT_GROQ_MODELS.filter((m) => m !== raw)];
}

function getOrCreateAiClient(apiKey: string): GoogleGenAI {
  const existing = cachedClientsByKey.get(apiKey);
  if (existing) return existing;
  const created = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClientsByKey.set(apiKey, created);
  return created;
}

export function getCoexistingAiKeySlots(passedAi?: GoogleGenAI | null): KeySlot[] {
  const slots: KeySlot[] = [];
  const seenKeys = new Set<string>();

  const pushGoogleSlot = (id: string, rawKey: string, existingClient?: GoogleGenAI | null, isGemmaKey = false) => {
    const clean = sanitizeEnvApiKey(rawKey);
    if (!clean || seenKeys.has(clean)) return;
    seenKeys.add(clean);
    slots.push({
      id,
      provider: 'google',
      apiKey: clean,
      client: existingClient || getOrCreateAiClient(clean),
      isGemmaKey,
    });
  };

  const pushGroqSlot = (id: string, rawKey: string) => {
    const clean = sanitizeEnvApiKey(rawKey);
    if (!clean || seenKeys.has(clean)) return;
    seenKeys.add(clean);
    slots.push({
      id,
      provider: 'groq',
      apiKey: clean,
      isGemmaKey: false,
    });
  };

  const passedKey = sanitizeEnvApiKey(
    (passedAi as any)?.apiClient?.apiKey || (passedAi as any)?.apiKey || ''
  );
  const envGeminiKey =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GEMINI_API_KEY) : '';
  const envGemmaKey =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GEMMA_API_KEY) : '';
  const envGeminiKey2 =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GEMINI_API_KEY_2) : '';
  const envGroqKey =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GROQ_API_KEY) : '';

  if (passedAi && passedKey) {
    const isGemma = Boolean(envGemmaKey && passedKey === envGemmaKey && passedKey !== envGeminiKey);
    pushGoogleSlot(isGemma ? 'gemma' : 'gemini_primary', passedKey, passedAi, isGemma);
  }
  if (envGeminiKey) {
    pushGoogleSlot('gemini_primary', envGeminiKey, passedKey === envGeminiKey ? passedAi : undefined, false);
  }
  if (envGemmaKey) {
    pushGoogleSlot('gemma', envGemmaKey, passedKey === envGemmaKey ? passedAi : undefined, true);
  }
  if (envGeminiKey2) {
    pushGoogleSlot('gemini_2', envGeminiKey2, undefined, false);
  }
  if (envGroqKey) {
    pushGroqSlot('groq_primary', envGroqKey);
  }

  return slots;
}

export function getCoexistenceStatus(): {
  activeKeyCount: number;
  hasGeminiKey: boolean;
  hasGemmaKey: boolean;
  hasGroqKey: boolean;
  gemmaModel: string;
  groqModel: string;
} {
  const envGemini =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GEMINI_API_KEY) : '';
  const envGemma =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GEMMA_API_KEY) : '';
  const envGemini2 =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GEMINI_API_KEY_2) : '';
  const envGroq =
    typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GROQ_API_KEY) : '';
  const uniqueKeys = new Set([envGemini, envGemma, envGemini2, envGroq].filter(Boolean));
  return {
    activeKeyCount: uniqueKeys.size,
    hasGeminiKey: Boolean(envGemini || envGemini2),
    hasGemmaKey: Boolean(envGemma),
    hasGroqKey: Boolean(envGroq),
    gemmaModel: getConfiguredGemmaModel(),
    groqModel: getConfiguredGroqModels()[0],
  };
}

export function resetGeminiCircuitBreaker(): void {
  unavailableKeyModels.clear();
  unavailableKeys.clear();
  lastCircuitError = undefined;
}

export function isGeminiCircuitOpen(): boolean {
  const slots = getCoexistingAiKeySlots();
  if (slots.length === 0) return false;
  const now = Date.now();
  return slots.every((s) => (unavailableKeys.get(s.id) || 0) > now);
}

function isAuthOrFatalError(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  const code = err.code || err.status;
  return (
    code === 401 ||
    code === 403 ||
    code === 'PERMISSION_DENIED' ||
    code === 'UNAUTHENTICATED' ||
    /API_KEY_INVALID|API key not valid|invalid api key|permission denied|api key expired|missing.*key/i.test(errMsg)
  );
}

function isSafetyConfigRejected(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  return /safety.?setting|harm.?category|system.?instruction/i.test(errMsg);
}

function isJsonConfigRejected(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  return /response_?mime_?type|response_?schema|json mode|structured output|not supported.*json|developer instruction/i.test(
    errMsg
  );
}

function isThinkingConfigRejected(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  return /thinking/i.test(errMsg);
}

function isModelUnavailableError(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  const code = err.code || err.status;
  return (
    code === 404 ||
    code === 'NOT_FOUND' ||
    /not found|is not supported for generateContent|model.*not.*exist/i.test(errMsg)
  );
}

function isQuotaError(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  const code = err.code || err.status;
  return (
    code === 429 ||
    code === 'RESOURCE_EXHAUSTED' ||
    /quota|rate limit|resource_exhausted|exceeded/i.test(errMsg)
  );
}

function isRetryableError(err: any): boolean {
  if (!err) return false;
  const errMsg = typeof err === 'string' ? err : err.message || JSON.stringify(err);
  const code = err.code || err.status;

  return (
    code === 503 ||
    code === 'UNAVAILABLE' ||
    /high demand|overloaded|temporarily unavailable/i.test(errMsg)
  );
}

function extractResponseText(response: any): string | null {
  if (!response) return null;
  if (typeof response.text === 'string' && response.text.trim().length > 0) {
    return response.text;
  }
  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const joined = parts
      .filter((p: any) => p && !p.thought && typeof p.text === 'string')
      .map((p: any) => p.text)
      .join('')
      .trim();
    if (joined.length > 0) return joined;
  }
  return null;
}

interface CandidateStep {
  slot: KeySlot;
  model: string;
}

function convertContentsToGroqMessages(
  contents: any,
  systemInstruction?: string
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
  if (systemInstruction && systemInstruction.trim()) {
    messages.push({ role: 'system', content: systemInstruction.trim() });
  }

  const extractPartText = (part: any): string => {
    if (typeof part === 'string') return part;
    if (part && typeof part.text === 'string') return part.text;
    return '';
  };

  if (typeof contents === 'string') {
    messages.push({ role: 'user', content: contents });
  } else if (Array.isArray(contents)) {
    const pendingUserParts: string[] = [];
    const flushPending = () => {
      if (pendingUserParts.length > 0) {
        messages.push({ role: 'user', content: pendingUserParts.join('\n') });
        pendingUserParts.length = 0;
      }
    };

    for (const item of contents) {
      if (typeof item === 'string') {
        pendingUserParts.push(item);
      } else if (item && Array.isArray(item.parts)) {
        const text = item.parts.map(extractPartText).filter(Boolean).join('\n');
        if (text) {
          flushPending();
          const role = item.role === 'model' || item.role === 'assistant' ? 'assistant' : 'user';
          messages.push({ role, content: text });
        }
      } else {
        const text = extractPartText(item);
        if (text) pendingUserParts.push(text);
      }
    }
    flushPending();
  } else if (contents && Array.isArray(contents.parts)) {
    const text = contents.parts.map(extractPartText).filter(Boolean).join('\n');
    if (text) messages.push({ role: 'user', content: text });
  } else if (contents) {
    messages.push({ role: 'user', content: String(contents) });
  }

  if (!messages.some((m) => m.role === 'user')) {
    messages.push({ role: 'user', content: 'Réponds selon les instructions ci-dessus.' });
  }

  return messages;
}

function cleanGroqOutputText(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  // Strip any hidden <think>...</think> reasoning traces that reasoning models (e.g. Qwen 3.8) may emit
  const stripped = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  return stripped.length > 0 ? stripped : null;
}

function summarizeResponseSchema(schema: any, depth = 0): string {
  if (!schema || typeof schema !== 'object' || depth > 4) return 'any';
  const rawType = String(schema.type || '').toUpperCase();
  if (rawType === 'OBJECT' || (schema.properties && typeof schema.properties === 'object')) {
    const entries = Object.entries(schema.properties || {}).map(([k, v]) => {
      return `"${k}": ${summarizeResponseSchema(v, depth + 1)}`;
    });
    return `{ ${entries.join(', ')} }`;
  }
  if (rawType === 'ARRAY') {
    return `[${summarizeResponseSchema(schema.items, depth + 1)}]`;
  }
  if (rawType === 'INTEGER' || rawType === 'NUMBER') return 'number';
  if (rawType === 'BOOLEAN') return 'boolean';
  return 'string';
}

function appendSchemaContractToContents(contents: any, schema: any): any {
  if (!schema) return contents;
  const schemaExample = summarizeResponseSchema(schema);
  const reqKeys = Array.isArray(schema.required) && schema.required.length > 0
    ? ` Clés obligatoires : ${schema.required.join(', ')}.`
    : '';
  const contractNote = `\n\nFORMAT JSON STRICT OBLIGATOIRE (respecte exactement ces noms de clés sans en renommer ni en omettre) :\n${schemaExample}${reqKeys}`;

  if (typeof contents === 'string') {
    return `${contents}${contractNote}`;
  }
  if (Array.isArray(contents)) {
    const cloned = [...contents];
    const lastIdx = cloned.length - 1;
    if (lastIdx < 0) {
      return [{ role: 'user', parts: [{ text: contractNote.trim() }] }];
    }
    const lastItem = cloned[lastIdx];
    if (lastItem && typeof lastItem === 'object' && Array.isArray(lastItem.parts)) {
      const nextParts = [...lastItem.parts];
      const lastPartIdx = nextParts.length - 1;
      if (
        lastPartIdx >= 0 &&
        nextParts[lastPartIdx] &&
        typeof nextParts[lastPartIdx] === 'object' &&
        typeof nextParts[lastPartIdx].text === 'string'
      ) {
        nextParts[lastPartIdx] = {
          ...nextParts[lastPartIdx],
          text: `${nextParts[lastPartIdx].text}${contractNote}`,
        };
      } else {
        nextParts.push({ text: contractNote });
      }
      cloned[lastIdx] = { ...lastItem, parts: nextParts };
      return cloned;
    }
    if (typeof lastItem === 'string') {
      cloned[lastIdx] = `${lastItem}${contractNote}`;
      return cloned;
    }
    const hasContentObject = cloned.some(
      (item) => item && typeof item === 'object' && Array.isArray(item.parts)
    );
    if (hasContentObject) {
      cloned.push({ role: 'user', parts: [{ text: contractNote.trim() }] });
    } else {
      cloned.push({ text: contractNote });
    }
    return cloned;
  }
  if (contents && typeof contents === 'object' && Array.isArray(contents.parts)) {
    return {
      ...contents,
      parts: [...contents.parts, { text: contractNote }],
    };
  }
  return contents;
}

async function callGroqChatCompletion(
  apiKey: string,
  model: string,
  contents: any,
  modelConfig: any,
  timeoutMs: number
): Promise<string | null> {
  const messages = convertContentsToGroqMessages(contents, modelConfig?.systemInstruction);
  const wantsJson = modelConfig?.responseMimeType === 'application/json';
  if (wantsJson && !messages.some((m) => /\bjson\b/i.test(m.content))) {
    messages[messages.length - 1] = {
      ...messages[messages.length - 1],
      content: `${messages[messages.length - 1].content}\n\nRéponds strictement au format JSON valide.`,
    };
  }

  const isReasoningOss = /gpt-oss/i.test(model);
  const body: any = {
    model,
    messages,
    temperature:
      typeof modelConfig?.temperature === 'number'
        ? modelConfig.temperature
        : wantsJson
        ? 0.65
        : 0.78,
    top_p: typeof modelConfig?.topP === 'number' ? modelConfig.topP : 0.9,
    max_completion_tokens:
      typeof modelConfig?.maxOutputTokens === 'number'
        ? Math.min(16384, Math.max(isReasoningOss ? 1536 : 512, modelConfig.maxOutputTokens))
        : 8192,
  };
  if (isReasoningOss) {
    body.reasoning_effort = 'low';
  }
  if (wantsJson) {
    body.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('GEMINI_REQUEST_TIMEOUT')), timeoutMs);

  try {
    const resp = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err: any = new Error(
        data?.error?.message || `Groq HTTP ${resp.status} (${resp.statusText})`
      );
      err.status = resp.status;
      err.code = resp.status;
      throw err;
    }

    const content = data?.choices?.[0]?.message?.content;
    const cleaned = cleanGroqOutputText(content);
    if (cleaned) return cleaned;

    const reasoning = data?.choices?.[0]?.message?.reasoning;
    if (wantsJson && typeof reasoning === 'string') {
      const jsonMatch = reasoning.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          JSON.parse(jsonMatch[0]);
          return jsonMatch[0];
        } catch {
          // Ignore malformed JSON fragments inside reasoning trace
        }
      }
    }
    return null;
  } catch (err: any) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new Error('GEMINI_REQUEST_TIMEOUT');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const GROQ_EBOOK_SUBSECTION_SYSTEM_PROMPT = `Tu es un auteur et éditeur d'ebooks d'élite.
RÈGLES ANTI-MENSONGES :
1. N'invente jamais de statistiques, de dates, de citations ou de faits historiques.
2. Si une information précise est incertaine, écris [À VÉRIFIER] au lieu d'inventer.
RÈGLES ANTI-RÉPÉTITION :
1. Interdiction stricte d'utiliser : "En conclusion", "Il est important de noter", "Plongeons dans", "Dans un monde où", "En somme", "De plus", "Par ailleurs".
2. Ne commence jamais deux paragraphes consécutifs par le même mot.
3. Ne résume jamais ce que tu viens d'écrire à la fin du texte.
4. Va droit au but avec un style vivant, fluide et varié.`;

export interface GroqSubsectionOptions {
  sujetSousPartie: string;
  paragraphePrecedent?: string;
  language?: string;
  targetWords?: number;
  timeoutMs?: number;
  fallbackAi?: GoogleGenAI | null;
}

export interface GroqSubsectionResult {
  text: string;
  modelUsed: string;
  provider: 'groq' | 'google';
}

/**
 * Generates a single ~400-word ebook subsection via Groq (openai/gpt-oss-120b)
 * using the server-side GROQ_API_KEY and strict anti-lies / anti-repetition rules,
 * with automatic fallback to callGeminiWithResilience if Groq is temporarily unavailable.
 */
export async function generateEbookSubsectionWithGroq(
  options: GroqSubsectionOptions
): Promise<GroqSubsectionResult> {
  const sujet = String(options.sujetSousPartie || '').trim().slice(0, 600);
  if (!sujet) {
    throw new Error('Le sujet de la sous-partie est requis.');
  }

  const prev = String(options.paragraphePrecedent || '').trim().slice(-1600);
  const lang = String(options.language || 'Français').trim();
  const targetWords = Math.max(150, Math.min(900, Math.round(Number(options.targetWords) || 400)));
  const timeoutMs = Math.max(8000, Math.min(45000, Number(options.timeoutMs) || 25000));

  const userPrompt = `Rédige uniquement la sous-partie suivante en ${lang} (environ ${targetWords} mots) : "${sujet}".${
    prev
      ? `\nVoici la fin du texte précédent pour assurer une transition fluide sans répéter les mêmes idées :\n"${prev}"`
      : ''
  }`;

  const groqKey = typeof process !== 'undefined' ? sanitizeEnvApiKey(process.env?.GROQ_API_KEY) : '';
  const groqModels = getConfiguredGroqModels();

  if (groqKey) {
    for (const modelName of groqModels) {
      try {
        const text = await callGroqChatCompletion(
          groqKey,
          modelName,
          [{ role: 'user', parts: [{ text: userPrompt }] }],
          {
            systemInstruction: GROQ_EBOOK_SUBSECTION_SYSTEM_PROMPT,
            temperature: 0.78,
            topP: 0.9,
            maxOutputTokens: Math.max(1600, targetWords * 4),
          },
          timeoutMs
        );
        if (text && text.trim()) {
          return {
            text: text.trim(),
            modelUsed: modelName,
            provider: 'groq',
          };
        }
      } catch (err: any) {
        console.warn(
          `[Groq Subsection] ${modelName} error:`,
          String(err?.message || err || '').slice(0, 180)
        );
      }
    }
  }

  if (options.fallbackAi) {
    const res = await callGeminiWithResilience(options.fallbackAi, {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      config: {
        systemInstruction: GROQ_EBOOK_SUBSECTION_SYSTEM_PROMPT,
        temperature: 0.78,
        topP: 0.9,
        maxOutputTokens: Math.max(1400, targetWords * 4),
      },
      timeoutMs,
      contextTag: 'Groq Subsection Fallback',
    });
    if (res.text && res.text.trim()) {
      return {
        text: res.text.trim(),
        modelUsed: res.modelUsed || 'gemini-3.5-flash-lite',
        provider: res.keySlotUsed?.startsWith('groq') ? 'groq' : 'google',
      };
    }
  }

  throw new Error(
    groqKey
      ? 'Impossible de générer la sous-partie via Groq pour le moment.'
      : 'Clé GROQ_API_KEY absente côté serveur.'
  );
}

function buildCoexistenceSchedule(
  slots: KeySlot[],
  preferredModels: string[] | undefined,
  options: { preferGemmaFirst?: boolean; preferGeminiFirst?: boolean; hasSearchTools?: boolean }
): CandidateStep[] {
  const gemmaModel = getConfiguredGemmaModel();
  const groqModels = getConfiguredGroqModels();
  const baseModels =
    preferredModels && preferredModels.length > 0 ? [...preferredModels] : [...DEFAULT_MODELS];
  const geminiModels = baseModels.filter((m) => !m.startsWith('gemma-'));
  const effectiveGeminiModels = geminiModels.length > 0 ? geminiModels : [...DEFAULT_MODELS];

  const geminiSlots = slots.filter((s) => s.provider === 'google' && !s.isGemmaKey);
  const gemmaSlots = slots.filter((s) => s.provider === 'google' && s.isGemmaKey);
  const groqSlots = slots.filter((s) => s.provider === 'groq');

  const schedule: CandidateStep[] = [];
  const seenStep = new Set<string>();
  const addStep = (slot: KeySlot | undefined, model: string) => {
    if (!slot || !model) return;
    const key = `${slot.id}::${model}`;
    if (seenStep.has(key)) return;
    seenStep.add(key);
    schedule.push({ slot, model });
  };

  // Search-grounded or Gemini-first requests (idea improvement, AI chat, estimation) exhaust Gemini models first, keeping Gemma/Groq as backups
  if (options.hasSearchTools || (options.preferGeminiFirst && geminiSlots.length > 0)) {
    for (const gs of geminiSlots) {
      for (const model of effectiveGeminiModels) addStep(gs, model);
    }
    for (const gms of gemmaSlots) {
      for (const model of effectiveGeminiModels) addStep(gms, model);
    }
    for (const gms of gemmaSlots) addStep(gms, gemmaModel);
    for (const gs of geminiSlots) addStep(gs, gemmaModel);
    for (const gm of groqModels) {
      for (const grs of groqSlots) addStep(grs, gm);
    }
    return schedule;
  }

  const turn = coexistenceTurnCounter++;
  const primaryGemini = geminiSlots[0];
  const primaryGemma = gemmaSlots[0];
  const primaryGroq = groqSlots[0];
  const secondaryGemini = geminiSlots.slice(1);

  // Rotate lead across available providers (Gemini <-> Gemma <-> Groq) so all active keys share book writing workload evenly
  const activeBands: Array<'gemini' | 'gemma' | 'groq'> = [];
  if (primaryGemini) activeBands.push('gemini');
  if (primaryGemma) activeBands.push('gemma');
  if (primaryGroq) activeBands.push('groq');

  const leadBand =
    options.preferGemmaFirst === true && primaryGemma
      ? 'gemma'
      : activeBands.length > 0
      ? activeBands[turn % activeBands.length]
      : 'gemini';

  if (leadBand === 'groq' && primaryGroq) {
    addStep(primaryGroq, groqModels[0]);
    if (primaryGemini) addStep(primaryGemini, effectiveGeminiModels[0]);
    if (primaryGemma) addStep(primaryGemma, gemmaModel);
    for (const gm of groqModels.slice(1)) addStep(primaryGroq, gm);
  } else if (leadBand === 'gemma' && primaryGemma) {
    addStep(primaryGemma, gemmaModel);
    if (primaryGroq) addStep(primaryGroq, groqModels[0]);
    if (primaryGemini) {
      for (const m of effectiveGeminiModels) addStep(primaryGemini, m);
    }
    for (const m of effectiveGeminiModels) addStep(primaryGemma, m);
    if (primaryGemini) addStep(primaryGemini, gemmaModel);
  } else {
    if (primaryGemini) addStep(primaryGemini, effectiveGeminiModels[0]);
    if (primaryGroq) addStep(primaryGroq, groqModels[0]);
    if (primaryGemma) addStep(primaryGemma, gemmaModel);
    if (primaryGemini) {
      for (const m of effectiveGeminiModels.slice(1)) addStep(primaryGemini, m);
    }
    if (primaryGemma) {
      for (const m of effectiveGeminiModels) addStep(primaryGemma, m);
    }
    if (primaryGemini) addStep(primaryGemini, gemmaModel);
  }

  // Ensure every configured key & fallback model is reachable before failing
  for (const gm of groqModels) {
    for (const grs of groqSlots) addStep(grs, gm);
  }
  for (const m of baseModels) {
    for (const gs of [primaryGemini, ...secondaryGemini, primaryGemma]) {
      addStep(gs, m);
    }
  }
  for (const gs of secondaryGemini) {
    for (const m of effectiveGeminiModels) addStep(gs, m);
    addStep(gs, gemmaModel);
  }

  return schedule;
}

export async function callGeminiWithResilience(
  ai: GoogleGenAI | null,
  options: ResilientCallOptions
): Promise<{
  text: string | null;
  modelUsed: string | null;
  keySlotUsed?: string | null;
  response?: any;
  lastError?: GeminiErrorDetails;
}> {
  const slots = getCoexistingAiKeySlots(ai);
  if (slots.length === 0) {
    return {
      text: null,
      modelUsed: null,
      lastError: {
        statusCode: 403,
        reason: 'missing_key',
        message: 'Clé API IA manquante côté serveur. Configurez GEMINI_API_KEY, GEMMA_API_KEY ou GROQ_API_KEY.',
      },
    };
  }

  const now = Date.now();
  const hasSearchTools = Array.isArray(options.config?.tools) && options.config.tools.length > 0;
  const fullSchedule = buildCoexistenceSchedule(slots, options.preferredModels, {
    preferGemmaFirst: options.preferGemmaFirst,
    preferGeminiFirst: options.preferGeminiFirst,
    hasSearchTools,
  });

  const activeSchedule = fullSchedule.filter(({ slot, model }) => {
    if ((unavailableKeys.get(slot.id) || 0) > now) return false;
    if ((unavailableKeyModels.get(`${slot.id}::${model}`) || 0) > now) return false;
    return true;
  });

  if (activeSchedule.length === 0) {
    return {
      text: null,
      modelUsed: null,
      lastError: lastCircuitError || {
        statusCode: 429,
        reason: 'quota',
        message: 'Toutes les clés/modèles IA sont temporairement en pause ou indisponibles. Réessayez dans un instant.',
      },
    };
  }

  const maxRetries = options.maxRetriesPerModel ?? 2;
  const baseDelay = options.baseDelayMs ?? 300;
  const timeoutMs = options.timeoutMs ?? 35000;
  const deadlineAt =
    typeof options.totalBudgetMs === 'number' && options.totalBudgetMs > 0
      ? Date.now() + options.totalBudgetMs
      : Infinity;
  const tag = options.contextTag || 'ALIAS AI';

  const baseConfig: any = {
    ...(options.config || {}),
    systemInstruction: options.config?.systemInstruction || DIRECT_HONEST_SYSTEM_INSTRUCTION,
    safetySettings: options.config?.safetySettings || LEGAL_DIRECT_SAFETY_SETTINGS,
  };

  let lastError: GeminiErrorDetails | undefined;

  for (let stepIdx = 0; stepIdx < activeSchedule.length; stepIdx++) {
    if (Date.now() >= deadlineAt) {
      if (!lastError) {
        lastError = {
          statusCode: 504,
          reason: 'timeout',
          message: `Budget temps dépassé (${options.totalBudgetMs}ms) sur ${tag}.`,
        };
      }
      break;
    }
    const { slot, model } = activeSchedule[stepIdx];
    const isGroqSlot = slot.provider === 'groq';
    const isGemmaModel = !isGroqSlot && model.startsWith('gemma-');
    let allowThinking = true;
    let stripJsonFormatting = false;
    let allowTools = !isGemmaModel && !isGroqSlot;
    let allowSafetyAndSystem = true;
    let allowSystemInstruction = true;

    const attemptsAllowed = isGemmaModel || isGroqSlot ? Math.max(2, maxRetries) : maxRetries;

    for (let attempt = 1; attempt <= attemptsAllowed; attempt++) {
      const remainingBudget = deadlineAt - Date.now();
      if (remainingBudget <= 800) {
        if (!lastError) {
          lastError = {
            statusCode: 504,
            reason: 'timeout',
            message: `Budget temps dépassé (${options.totalBudgetMs}ms) sur ${tag}.`,
          };
        }
        break;
      }
      const attemptTimeoutMs = Number.isFinite(deadlineAt)
        ? Math.max(1500, Math.min(timeoutMs, remainingBudget))
        : timeoutMs;

      try {
        const modelConfig: any = { ...baseConfig };

        if (!allowSafetyAndSystem) {
          delete modelConfig.safetySettings;
        }
        if (!allowSystemInstruction) {
          delete modelConfig.systemInstruction;
        }
        if (!allowTools) {
          delete modelConfig.tools;
        }

        const effectiveContents =
          (isGroqSlot || isGemmaModel) && modelConfig.responseSchema
            ? appendSchemaContractToContents(options.contents, modelConfig.responseSchema)
            : options.contents;

        if (isGroqSlot) {
          delete modelConfig.safetySettings;
          delete modelConfig.responseSchema;
          delete modelConfig.thinkingConfig;
          if (stripJsonFormatting) {
            delete modelConfig.responseMimeType;
          }

          const groqText = await callGroqChatCompletion(
            slot.apiKey,
            model,
            effectiveContents,
            modelConfig,
            attemptTimeoutMs
          );
          if (groqText) {
            return {
              text: groqText,
              modelUsed: model,
              keySlotUsed: slot.id,
            };
          }

          const hasMoreSteps = stepIdx < activeSchedule.length - 1;
          if (modelConfig.responseMimeType && !stripJsonFormatting && !hasMoreSteps) {
            stripJsonFormatting = true;
            continue;
          }

          lastError = {
            statusCode: 502,
            reason: 'error',
            message: `Le modèle Groq ${model} a renvoyé une réponse vide.`,
          };
          break;
        }

        if (isGemmaModel) {
          // Gemma 4 returns undefined .text if responseSchema is combined with JSON mode; rely on prompt + JSON MIME / plain JSON
          delete modelConfig.responseSchema;
          if (stripJsonFormatting) {
            delete modelConfig.responseMimeType;
          }
          if (allowThinking && !modelConfig.thinkingConfig) {
            modelConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
          }
        } else if (model.startsWith('gemini-4')) {
          delete modelConfig.temperature;
          delete modelConfig.topP;
          delete modelConfig.topK;
          delete modelConfig.candidateCount;
          if (allowThinking && !modelConfig.thinkingConfig) {
            modelConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }
        }

        if (!allowThinking) {
          delete modelConfig.thinkingConfig;
        }

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('GEMINI_REQUEST_TIMEOUT')), attemptTimeoutMs)
        );

        const response: any = await Promise.race([
          slot.client!.models.generateContent({
            model,
            contents: effectiveContents,
            config: modelConfig,
          }),
          timeoutPromise,
        ]);

        const extracted = extractResponseText(response);
        if (extracted) {
          return {
            text: extracted,
            modelUsed: model,
            keySlotUsed: slot.id,
            response,
          };
        }

        // If Gemma/Gemini returned empty text under JSON MIME constraints, retry once in plain text mode
        if (modelConfig.responseMimeType && !stripJsonFormatting) {
          stripJsonFormatting = true;
          continue;
        }

        lastError = {
          statusCode: 502,
          reason: 'error',
          message: `Le modèle ${model} a renvoyé une réponse vide.`,
        };
        break;
      } catch (err: any) {
        const rawMsg = typeof err === 'string' ? err : err?.message || JSON.stringify(err);
        const statusCode =
          err?.status || err?.code || (err?.message === 'GEMINI_REQUEST_TIMEOUT' ? 504 : 500);

        if (isThinkingConfigRejected(err) && allowThinking) {
          allowThinking = false;
          continue;
        }

        if (isJsonConfigRejected(err) && !stripJsonFormatting) {
          stripJsonFormatting = true;
          continue;
        }

        if (isSafetyConfigRejected(err) && (allowSafetyAndSystem || allowSystemInstruction)) {
          allowSafetyAndSystem = false;
          if (/system.?instruction|developer.?instruction/i.test(rawMsg)) {
            allowSystemInstruction = false;
          }
          continue;
        }

        if (isAuthOrFatalError(err)) {
          lastError = {
            statusCode: 403,
            reason: 'auth_error',
            message: `Clé API refusée sur ${slot.id} (${statusCode}). Bascule sur autre clé disponible.`,
          };
          unavailableKeys.set(slot.id, Date.now() + 90_000);
          lastCircuitError = lastError;
          console.warn(`[${tag}] Key slot ${slot.id} auth/key error (${statusCode}). Trying coexisting slot if available.`);
          break;
        }

        if (isModelUnavailableError(err)) {
          unavailableKeyModels.set(`${slot.id}::${model}`, Date.now() + 600_000);
          lastError = {
            statusCode: 404,
            reason: 'model_not_found',
            message: `Modèle ${model} indisponible sur ${slot.id}.`,
          };
          console.info(`[${tag}] ${slot.id}::${model} unavailable (404). Switching.`);
          break;
        }

        if (isQuotaError(err)) {
          const isHardQuota = /perday|per day|freetier|free_tier|retry in \d+h|exceeded your current quota|check your plan|billing details|quota exceeded/i.test(
            rawMsg
          );
          if (!isHardQuota && allowTools && baseConfig?.tools && baseConfig.tools.length > 0) {
            allowTools = false;
            continue;
          }
          lastError = {
            statusCode: 429,
            reason: 'quota',
            message: isHardQuota
              ? `Quota atteint sur ${slot.id} (${model}). Bascule automatique sur clé/modèle coexistant.`
              : `Limite temporaire RPM atteinte sur ${slot.id} (${model}).`,
          };
          if (isHardQuota) {
            unavailableKeyModels.set(`${slot.id}::${model}`, Date.now() + 600_000);
            lastCircuitError = lastError;
            break;
          }
          // If more keys/models remain in coexistence schedule, fail over immediately instead of blocking!
          const hasRemainingAlternateSlot = activeSchedule
            .slice(stepIdx + 1)
            .some((next) => next.slot.id !== slot.id || next.model !== model);
          if (!hasRemainingAlternateSlot && attempt < attemptsAllowed) {
            const rpmDelay = 1600 + Math.floor(Math.random() * 500);
            console.info(`[${tag}] ${slot.id}::${model} transient 429; waiting ${rpmDelay}ms...`);
            await new Promise((resolve) => setTimeout(resolve, rpmDelay));
            continue;
          }
          unavailableKeyModels.set(`${slot.id}::${model}`, Date.now() + 12_000);
          break;
        }

        if (err?.message === 'GEMINI_REQUEST_TIMEOUT') {
          lastError = {
            statusCode: 504,
            reason: 'timeout',
            message: `Délai dépassé (${Math.round(timeoutMs / 1000)}s) sur ${slot.id} (${model}).`,
          };
          console.warn(`[${tag}] ${slot.id}::${model} timeout after ${timeoutMs}ms. Switching.`);
          break;
        }

        if (allowTools && baseConfig?.tools && baseConfig.tools.length > 0) {
          allowTools = false;
          continue;
        }

        lastError = {
          statusCode: isRetryableError(err) ? 503 : statusCode,
          reason: isRetryableError(err) ? 'unavailable' : 'error',
          message: isRetryableError(err)
            ? `Pic de demande temporaire sur ${model}. Bascule en cours...`
            : rawMsg.slice(0, 220) || 'Erreur lors de l’appel au modèle IA.',
        };

        console.info(`[${tag}] ${slot.id}::${model} attempt ${attempt}/${attemptsAllowed} status: ${statusCode}.`);

        // For 503 high demand, fail over immediately if another key/model is waiting; only backoff briefly on last step
        const hasFallbackWaiting = stepIdx < activeSchedule.length - 1;
        if (isRetryableError(err) && attempt < attemptsAllowed && !hasFallbackWaiting) {
          const jitter = Math.floor(Math.random() * 150);
          await new Promise((resolve) => setTimeout(resolve, baseDelay * attempt + jitter));
          continue;
        }

        break;
      }
    }
  }

  return { text: null, modelUsed: null, keySlotUsed: null, lastError };
}
