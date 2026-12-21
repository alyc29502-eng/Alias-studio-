import { Book, CoverArtBrief } from '../types/book';
import { buildBookSpecification } from '../engine/bookSpecification';
import { generateCoverArtBrief } from '../engine/coverArtDirector';

export interface AiHordeImageOptions {
  style?: string;
  maxWidth?: number;
  maxHeight?: number;
  jpegQuality?: number;
  subject?: string;
  sectionTitle?: string;
  passageContext?: string;
  characterDetails?: string;
  bookType?: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  preferredEngine?: 'auto' | 'nano_banana' | 'ai_horde';
  maxWaitMs?: number;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  onMeta?: (meta: { provider?: 'nano_banana' | 'ai_horde'; paidKeyRequired?: boolean }) => void;
}

const MAX_POLL_WAIT_MS = 180000;
let nanoBananaPaidBlockedUntil = 0;

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function buildCleanEditorialImagePrompt(
  rawPrompt: string,
  _style = 'realiste',
  ctx?: Pick<AiHordeImageOptions, 'subject' | 'sectionTitle' | 'passageContext' | 'characterDetails'>
): string {
  const cleaned = (rawPrompt || '')
    .replace(/\[Negative prompt:[^\]]*\]/gi, '')
    .replace(/###[\s\S]*$/g, '')
    .replace(/\b(Book subject|Targeted section|Exact scene from passage|Section|Scene excerpt|Character continuity)\s*:\s*/gi, '')
    .replace(/\b(oil painting|watercolor|storybook illustration|vector diagram|3D render|concept art|cartoon|manga|anime|digital art)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const contextParts: string[] = [];
  if (ctx?.passageContext) {
    const cleanPassage = ctx.passageContext
      .replace(/^#{1,4}\s+[^\n]*\n?/gm, '')
      .replace(/\*\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);
    if (cleanPassage) {
      contextParts.push(cleanPassage);
    }
  }
  if (cleaned && (!contextParts[0] || !contextParts[0].toLowerCase().includes(cleaned.slice(0, 24).toLowerCase()))) {
    contextParts.push(cleaned);
  }
  if (ctx?.characterDetails) {
    contextParts.push(ctx.characterDetails.trim().slice(0, 180));
  }
  if (ctx?.subject && contextParts.join(' ').length < 60) {
    contextParts.push(ctx.subject.trim());
  }

  const styleCue =
    'ultra-realistic real-life DSLR photograph, shot on 35mm lens, authentic skin and material textures, natural daylight, sharp focus, NOT a drawing, NOT 3D CGI, no text, no watermark';

  return `${contextParts.join(', ')}, ${styleCue}`.slice(0, 1100);
}

async function convertImageSourceToJpegDataUrl(
  source: string,
  maxWidth = 640,
  maxHeight = 480,
  jpegQuality = 0.82
): Promise<string> {
  if (!source) {
    throw new Error('Source image vide reçue.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!source.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width || 512;
        const srcH = img.naturalHeight || img.height || 512;
        const scale = Math.min(1, maxWidth / Math.max(1, srcW), maxHeight / Math.max(1, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(source);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', jpegQuality));
      } catch {
        resolve(source);
      }
    };
    img.onerror = () => {
      if (source.startsWith('http')) {
        resolve(source);
        return;
      }
      reject(new Error("Impossible de décoder l'image renvoyée."));
    };
    img.src = source;
  });
}

function resolveHordeDims(aspectRatio?: AiHordeImageOptions['aspectRatio']): { width: number; height: number } {
  if (aspectRatio === '3:4') return { width: 384, height: 448 };
  if (aspectRatio === '4:3') return { width: 448, height: 384 };
  if (aspectRatio === '16:9') return { width: 512, height: 320 };
  if (aspectRatio === '9:16') return { width: 320, height: 512 };
  return { width: 448, height: 448 };
}

/**
 * Generates a sharp, passage-grounded image using coexisting dual APIs:
 * 1. Calls /api/generate-image (Gemini/Gemma Visual Director + rotated Nano Banana keys)
 * 2. If Nano Banana returns an image directly, converts & returns in ~2-5s
 * 3. Otherwise rolls over immediately via preSubmittedHordeJobId -> fast check loop -> status
 */
export async function generateAiHordeImageDataUrl(
  prompt: string,
  options: AiHordeImageOptions = {}
): Promise<string> {
  const {
    style = 'realiste',
    maxWidth = 640,
    maxHeight = 480,
    jpegQuality = 0.82,
    subject,
    sectionTitle,
    passageContext,
    characterDetails,
    bookType,
    aspectRatio = maxHeight > maxWidth * 1.15 ? '3:4' : '1:1',
    preferredEngine = 'auto',
    maxWaitMs = MAX_POLL_WAIT_MS,
    signal,
    onStatus,
    onMeta,
  } = options;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  let effectivePrompt = buildCleanEditorialImagePrompt(prompt, style, {
    subject,
    sectionTitle,
    passageContext,
    characterDetails,
  });

  const dims = resolveHordeDims(aspectRatio);
  let preSubmittedJobId: string | null = null;
  const effectiveEngine =
    preferredEngine === 'auto' && Date.now() < nanoBananaPaidBlockedUntil
      ? 'ai_horde'
      : preferredEngine;

  onStatus?.('Analyse du passage & lancement photo ultra-réaliste...');

  try {
    const hybridResp = await fetch('/api/generate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        prompt,
        style: 'realiste',
        subject,
        sectionTitle,
        passageContext,
        characterDetails,
        bookType,
        aspectRatio,
        preferredEngine: effectiveEngine,
        autoSubmitHorde: true,
        width: dims.width,
        height: dims.height,
      }),
    });
    const hybridData = await hybridResp.json().catch(() => ({}));
    if (hybridData?.refinedPrompt && typeof hybridData.refinedPrompt === 'string') {
      effectivePrompt = hybridData.refinedPrompt;
    }
    if (hybridData?.hordeJobId && typeof hybridData.hordeJobId === 'string') {
      preSubmittedJobId = hybridData.hordeJobId;
    }
    if (hybridResp.ok && hybridData?.success && typeof hybridData?.imageUrl === 'string') {
      onMeta?.({ provider: 'nano_banana', paidKeyRequired: false });
      onStatus?.('Photo ultra-réaliste prête...');
      return convertImageSourceToJpegDataUrl(hybridData.imageUrl, maxWidth, maxHeight, jpegQuality);
    }
    const isPaidBlocked = Boolean(hybridData?.paidKeyRequired || hybridData?.quotaOrPaidBlocked);
    if (isPaidBlocked) {
      nanoBananaPaidBlockedUntil = Date.now() + 600_000;
    }
    onMeta?.({
      provider: 'ai_horde',
      paidKeyRequired: isPaidBlocked,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  let jobId = preSubmittedJobId;
  if (!jobId) {
    onStatus?.('Envoi rapide vers le moteur photoréaliste...');

    let createData: any = {};
    let createRespOk = false;

    for (let submitAttempt = 0; submitAttempt < 2; submitAttempt++) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const createResp = await fetch('/api/ai-horde/async', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          prompt: effectivePrompt,
          width: dims.width,
          height: dims.height,
          style: 'realiste',
        }),
      });
      createData = await createResp.json().catch(() => ({}));
      createRespOk = createResp.ok;
      if (createRespOk && createData?.id) {
        break;
      }
      if ((createResp.status === 429 || createResp.status >= 500) && submitAttempt === 0) {
        onStatus?.('File occupée — nouvelle tentative rapide...');
        await sleepWithAbort(1000, signal);
        continue;
      }
      break;
    }

    if (!createRespOk || !createData?.id) {
      throw new Error(createData?.message || 'Impossible de lancer la génération d’image.');
    }
    jobId = String(createData.id);
  }

  const startedAt = Date.now();
  const effectiveMaxWaitMs = Math.max(15000, Number(maxWaitMs) || MAX_POLL_WAIT_MS);
  onStatus?.('Rendu photo ultra-réaliste en cours...');

  let pollCount = 0;
  let completedSuccessfully = false;
  try {
    while (Date.now() - startedAt < effectiveMaxWaitMs) {
      pollCount++;
      await sleepWithAbort(pollCount <= 12 ? 550 : 850, signal);

      const checkResp = await fetch(`/api/ai-horde/check/${encodeURIComponent(jobId)}`, { signal });
      const checkData = await checkResp.json().catch(() => ({}));
      if (!checkResp.ok) {
        continue;
      }

      if (checkData.faulted || checkData.is_possible === false) {
        throw new Error('AI Horde n’a pas pu traiter cette demande d’image.');
      }

      if (checkData.done === true) {
        onStatus?.('Image nette prête, récupération...');
        const statusResp = await fetch(`/api/ai-horde/status/${encodeURIComponent(jobId)}`, { signal });
        const statusData = await statusResp.json().catch(() => ({}));
        const rawImg = statusData?.generations?.[0]?.img || statusData?.img;
        const source = statusData?.imgDataUrl || rawImg;
        if (!source || typeof source !== 'string') {
          throw new Error('Aucune image trouvée dans generations[0].img.');
        }
        completedSuccessfully = true;
        onMeta?.({ provider: 'ai_horde' });
        return convertImageSourceToJpegDataUrl(source, maxWidth, maxHeight, jpegQuality);
      }

      const waitSec = Number(checkData.wait_time || 0);
      const queuePos = Number(checkData.queue_position || 0);
      if (queuePos > 0) {
        onStatus?.(
          `Création en cours via AI Horde (position : ${queuePos}${waitSec > 0 ? ` · ~${waitSec}s` : ''})...`
        );
      } else if (waitSec > 0) {
        onStatus?.(`Rendu de l’image en cours via AI Horde (~${waitSec}s restantes)...`);
      } else {
        onStatus?.('Génération de l’image en cours via AI Horde...');
      }
    }

    throw new Error('La file AI Horde est momentanément chargée. Cliquez sur « Continuer les illustrations » pour reprendre.');
  } finally {
    if (!completedSuccessfully && jobId) {
      void fetch(`/api/ai-horde/cancel/${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }
}

export async function buildCoverBriefForBook(
  book: Book,
  overrides?: { title?: string; subtitle?: string; coverColor?: string }
): Promise<CoverArtBrief> {
  const effectiveTitle = (overrides?.title || book.title || 'Ouvrage').trim();
  const effectiveSubtitle = (overrides?.subtitle ?? book.subtitle ?? '').trim();
  const effectiveColor =
    overrides?.coverColor || book.coverColor || book.coverBrief?.palette_dominante?.[0] || '#1E3A8A';

  const spec =
    book.specification ||
    buildBookSpecification({
      title: effectiveTitle,
      subjectOrIdea: `${effectiveTitle} ${book.description || ''}`.trim(),
      bookType: book.type,
      language: book.language,
      targetAudience: book.targetAudience,
      targetChapters: book.targetChapters,
      targetPages: book.targetPages,
    });

  return generateCoverArtBrief(
    null,
    spec,
    effectiveTitle,
    effectiveSubtitle,
    'realiste',
    effectiveColor
  );
}

export async function generateCoverImageWithAiHorde(
  book: Book,
  overrides?: { title?: string; subtitle?: string; coverColor?: string; maxWaitMs?: number; signal?: AbortSignal },
  onStatus?: (message: string) => void
): Promise<{ coverImage: string; coverBrief: CoverArtBrief }> {
  const coverBrief = await buildCoverBriefForBook(book, overrides);
  const colorHex = overrides?.coverColor || book.coverColor;
  const colorCue = colorHex ? `Dominant color tone ${colorHex}. ` : '';
  const existingBriefIsGeneric =
    !book.coverBrief?.image_prompt ||
    /majestic book cover background|clean modern workspace|oil painting|watercolor|3d render|cartoon|illustration/i.test(
      book.coverBrief.image_prompt
    );
  const chosenPrompt = existingBriefIsGeneric
    ? coverBrief.image_prompt
    : book.coverBrief!.image_prompt;
  const fullPrompt = `${colorCue}${chosenPrompt}`;
  const effectiveTitle = (overrides?.title || book.title || 'Ouvrage').trim();
  const firstChapterPeek = book.chapters?.[0]?.title
    ? `${book.chapters[0].title}: ${(book.chapters[0].paragraphs?.[0] || '').slice(0, 320)}`
    : '';
  const passageSummary = [book.description, book.subtitle, firstChapterPeek]
    .filter(Boolean)
    .join(' — ')
    .slice(0, 900);

  const dataUrl = await generateAiHordeImageDataUrl(fullPrompt, {
    style: 'realiste',
    maxWidth: 720,
    maxHeight: 960,
    jpegQuality: 0.88,
    subject: effectiveTitle,
    sectionTitle: 'Couverture officielle',
    passageContext: passageSummary || effectiveTitle,
    bookType: book.type,
    aspectRatio: '3:4',
    maxWaitMs: overrides?.maxWaitMs,
    signal: overrides?.signal,
    onStatus,
  });

  return {
    coverImage: dataUrl,
    coverBrief,
  };
}
