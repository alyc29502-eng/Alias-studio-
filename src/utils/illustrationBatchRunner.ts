import { Book } from '../types/book';
import { generateAiHordeImageDataUrl } from './aiHordeImage';
import {
  assignIllustrationSlotsToBook,
  buildFullPagePassageMap,
  getIllustrationSlotDetails,
  getMissingIllustrationTargets,
  resolveEffectiveIllustrationMode,
} from './illustrationPlanner';

export interface IllustrationBatchProgress {
  completed: number;
  total: number;
  remaining: number;
  generatedInRun: number;
  failedInRun: number;
  currentPageOrdinal?: number;
  currentChapterTitle?: string;
  statusMessage: string;
}

export interface RunIllustrationBatchOptions {
  book: Book;
  signal?: AbortSignal;
  timeBudgetMs?: number;
  perImageMaxWaitMs?: number;
  onProgress?: (progress: IllustrationBatchProgress) => void;
  onBookUpdated?: (updatedBook: Book) => void;
}

export interface RunIllustrationBatchResult {
  book: Book;
  generatedCount: number;
  failedCount: number;
  remainingCount: number;
  aborted: boolean;
  lastError: string | null;
}

/**
 * Runs resilient, high-speed parallel illustration generation across any number of pages:
 * - Resolves slots cleanly once before starting (no layout drift mid-run)
 * - Runs 3 parallel workers with zero artificial countdown pause between batches
 * - Saves immediately after EVERY completed image
 * - Supports instant user Pause/Abort via AbortSignal with full progress preservation
 */
export async function runResilientIllustrationBatch(
  options: RunIllustrationBatchOptions
): Promise<RunIllustrationBatchResult> {
  const {
    book,
    signal,
    timeBudgetMs,
    perImageMaxWaitMs = 95000,
    onProgress,
    onBookUpdated,
  } = options;

  const effectiveMode = resolveEffectiveIllustrationMode({
    ...book,
    enableImages: true,
    illustrationMode: book.illustrationMode === 'none' ? 'essential' : book.illustrationMode,
  });

  let workingBook = assignIllustrationSlotsToBook({
    ...book,
    enableImages: true,
    illustrationMode: effectiveMode,
  });

  const initialTargets = getMissingIllustrationTargets(workingBook);

  if (initialTargets.length === 0) {
    return {
      book: {
        ...workingBook,
        imageGenerationNotice: undefined,
      },
      generatedCount: 0,
      failedCount: 0,
      remainingCount: 0,
      aborted: false,
      lastError: null,
    };
  }

  const startedAt = Date.now();
  let generatedCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;
  let aborted = false;
  let paidKeyRequired = false;
  let concurrency = 3;

  const pagePassageMap = buildFullPagePassageMap(workingBook);
  const charDetails = (workingBook.characters || [])
    .map((c) => `${c.name}: ${c.appearance}${c.clothing ? `, ${c.clothing}` : ''}`)
    .join('. ');

  const commitSceneSuccess = (
    chapterIndex: number,
    sceneIndex: number,
    sceneId: string,
    prompt: string,
    dataUrl: string
  ) => {
    const nextChapters = workingBook.chapters.map((ch, cIdx) => {
      if (cIdx !== chapterIndex) return ch;
      return {
        ...ch,
        scenes: (ch.scenes || []).map((sc, sIdx) =>
          sc.id === sceneId || sIdx === sceneIndex
            ? { ...sc, imagePrompt: prompt, imageUrl: dataUrl }
            : sc
        ),
      };
    });

    const statsAfter = getIllustrationSlotDetails({
      ...workingBook,
      chapters: nextChapters,
    });

    workingBook = {
      ...workingBook,
      chapters: nextChapters,
      imageGenerationNotice:
        statsAfter.missing > 0
          ? `${statsAfter.completed}/${statsAfter.total} page(s) illustrée(s) — ${statsAfter.missing} restante(s). Vous pouvez continuer les illustrations à tout moment.`
          : undefined,
      updatedAt: new Date().toISOString(),
    };

    onBookUpdated?.(workingBook);
  };

  let nextIdx = 0;
  const maxWorkers = Math.min(concurrency, initialTargets.length);

  const workerLoop = async (workerId: number) => {
    while (true) {
      if (signal?.aborted) {
        aborted = true;
        return;
      }
      if (typeof timeBudgetMs === 'number' && Date.now() - startedAt >= timeBudgetMs - 7000) {
        return;
      }

      const myIdx = nextIdx++;
      if (myIdx >= initialTargets.length) {
        return;
      }

      const target = initialTargets[myIdx];
      const ch = workingBook.chapters[target.chapterIndex];
      const scene = target.scene;
      if (!ch || !scene) continue;

      const paraIdx =
        typeof scene.paragraphIndex === 'number' &&
        scene.paragraphIndex >= 0 &&
        scene.paragraphIndex < (ch.paragraphs || []).length
          ? scene.paragraphIndex
          : 0;
      const fullPagePassage =
        (typeof scene.targetPageOrdinal === 'number'
          ? pagePassageMap.get(scene.targetPageOrdinal)
          : undefined) ||
        (ch.paragraphs?.[paraIdx] || '').slice(0, 1400);
      const prompt =
        fullPagePassage ||
        scene.imagePrompt ||
        `${scene.actions || ch.title}, ${scene.location || ''}`.trim();

      const currentStats = getIllustrationSlotDetails(workingBook);
      onProgress?.({
        completed: currentStats.completed,
        total: currentStats.total,
        remaining: currentStats.missing,
        generatedInRun: generatedCount,
        failedInRun: failedCount,
        currentPageOrdinal: scene.targetPageOrdinal,
        currentChapterTitle: ch.title,
        statusMessage: `Illustration page ${scene.targetPageOrdinal || target.sceneIndex + 1} (${currentStats.completed}/${currentStats.total} prête${currentStats.completed > 1 ? 's' : ''})...`,
      });

      let attemptErr: any = null;
      let succeeded = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal?.aborted) {
          aborted = true;
          return;
        }
        try {
          const remainingBudget =
            typeof timeBudgetMs === 'number'
              ? Math.max(14000, timeBudgetMs - (Date.now() - startedAt))
              : perImageMaxWaitMs;

          const dataUrl = await generateAiHordeImageDataUrl(prompt, {
            style: 'realiste',
            maxWidth: 640,
            maxHeight: 480,
            jpegQuality: 0.84,
            subject: workingBook.title,
            sectionTitle: `Chapitre ${ch.number} : ${ch.title}`,
            passageContext: fullPagePassage,
            characterDetails: charDetails,
            bookType: workingBook.type,
            aspectRatio: '4:3',
            preferredEngine: paidKeyRequired ? 'ai_horde' : 'auto',
            maxWaitMs: Math.min(perImageMaxWaitMs, remainingBudget),
            signal,
            onMeta: (meta) => {
              if (meta.paidKeyRequired) {
                paidKeyRequired = true;
              }
            },
            onStatus: (msg) => {
              if (workerId === 0) {
                const liveStats = getIllustrationSlotDetails(workingBook);
                onProgress?.({
                  completed: liveStats.completed,
                  total: liveStats.total,
                  remaining: liveStats.missing,
                  generatedInRun: generatedCount,
                  failedInRun: failedCount,
                  currentPageOrdinal: scene.targetPageOrdinal,
                  currentChapterTitle: ch.title,
                  statusMessage: `Page ${scene.targetPageOrdinal || '?'} : ${msg}`,
                });
              }
            },
          });

          commitSceneSuccess(target.chapterIndex, target.sceneIndex, scene.id, prompt, dataUrl);
          generatedCount++;
          succeeded = true;

          const afterStats = getIllustrationSlotDetails(workingBook);
          onProgress?.({
            completed: afterStats.completed,
            total: afterStats.total,
            remaining: afterStats.missing,
            generatedInRun: generatedCount,
            failedInRun: failedCount,
            currentPageOrdinal: scene.targetPageOrdinal,
            currentChapterTitle: ch.title,
            statusMessage: `${afterStats.completed}/${afterStats.total} illustrées · ${afterStats.missing} restante(s)`,
          });
          break;
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal?.aborted) {
            aborted = true;
            return;
          }
          attemptErr = err;
          const msg = String(err?.message || '').toLowerCase();
          const isRetryable =
            attempt === 0 &&
            (msg.includes('429') ||
              msg.includes('quota') ||
              msg.includes('kudos') ||
              msg.includes('charg') ||
              msg.includes('timeout') ||
              msg.includes('network') ||
              msg.includes('temporairement'));
          if (isRetryable) {
            await new Promise((r) => setTimeout(r, msg.includes('kudos') ? 2200 : 700));
            continue;
          }
          break;
        }
      }

      if (!succeeded) {
        failedCount++;
        lastError = attemptErr?.message || lastError;
      }
    }
  };

  await Promise.all(Array.from({ length: maxWorkers }, (_, idx) => workerLoop(idx)));

  const finalStats = getIllustrationSlotDetails(workingBook);
  workingBook = {
    ...workingBook,
    imageGenerationNotice:
      finalStats.missing > 0
        ? `${finalStats.completed}/${finalStats.total} page(s) illustrée(s) — ${finalStats.missing} restante(s). Cliquez sur « Continuer les illustrations » pour reprendre exactement où vous en étiez.`
        : undefined,
    updatedAt: new Date().toISOString(),
  };

  onBookUpdated?.(workingBook);
  onProgress?.({
    completed: finalStats.completed,
    total: finalStats.total,
    remaining: finalStats.missing,
    generatedInRun: generatedCount,
    failedInRun: failedCount,
    statusMessage:
      finalStats.missing === 0
        ? `Toutes les illustrations (${finalStats.total}/${finalStats.total}) sont terminées !`
        : aborted
        ? `Mis en pause : ${finalStats.completed}/${finalStats.total} illustrées · ${finalStats.missing} restante(s).`
        : `${generatedCount} ajoutée(s) · ${finalStats.missing} restante(s).`,
  });

  return {
    book: workingBook,
    generatedCount,
    failedCount,
    remainingCount: finalStats.missing,
    aborted,
    lastError,
  };
}
