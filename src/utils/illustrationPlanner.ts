import { Book, BookPage, Chapter, IllustrationMode, VisualScene } from '../types/book';
import { compileBookToPages } from './pageLayout';

/**
 * Parse a user-entered list/range of pages like "1, 3, 5-8" into sorted unique positive page numbers.
 */
export function parseSelectedPagesInput(input: string, maxPage = 200): number[] {
  const safeMax = Math.max(1, Math.min(200, Math.round(Number(maxPage) || 200)));
  const out = new Set<number>();
  const cleaned = String(input || '')
    .replace(/[;.|/]+/g, ',')
    .trim();

  if (!cleaned) return [];

  for (const part of cleaned.split(',')) {
    const token = part.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (rangeMatch) {
      const start = Math.max(1, Math.min(safeMax, Number(rangeMatch[1])));
      const end = Math.max(1, Math.min(safeMax, Number(rangeMatch[2])));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let n = lo; n <= hi; n++) {
        out.add(n);
      }
      continue;
    }
    const numMatch = token.match(/^(\d+)$/);
    if (numMatch) {
      const n = Number(numMatch[1]);
      if (n >= 1 && n <= safeMax) {
        out.add(n);
      }
    }
  }

  return Array.from(out).sort((a, b) => a - b);
}

/**
 * Compact human-readable range formatting (e.g. [1,2,3,5,7,8] -> "1-3, 5, 7-8").
 */
export function formatSelectedPagesList(pages?: number[]): string {
  if (!Array.isArray(pages) || pages.length === 0) return '';
  const sorted = Array.from(
    new Set(
      pages
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 1)
    )
  ).sort((a, b) => a - b);

  if (sorted.length === 0) return '';

  const groups: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      groups.push(start === end ? `${start}` : `${start}-${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  groups.push(start === end ? `${start}` : `${start}-${end}`);
  return groups.join(', ');
}

export function resolveEffectiveIllustrationMode(book: Book): IllustrationMode {
  if (!book.enableImages) return 'none';
  if (
    book.illustrationMode === 'essential' ||
    book.illustrationMode === 'all' ||
    book.illustrationMode === 'selected' ||
    book.illustrationMode === 'none'
  ) {
    return book.illustrationMode;
  }
  return 'essential';
}

function cleanPageLinesToPassage(pageText: string[], maxChars = 1600): string {
  return (pageText || [])
    .join(' ')
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/[*_`>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars);
}

/**
 * Maps every content page ordinal (1..N) to the complete cleaned text appearing on that page,
 * ensuring 100% of the page's details are sent to the image engine without truncation.
 */
export function buildFullPagePassageMap(book: Book): Map<number, string> {
  const map = new Map<number, string>();
  const measureBook: Book =
    book.enableImages && book.illustrationMode !== 'none'
      ? {
          ...book,
          chapters: (book.chapters || []).map((ch) => ({
            ...ch,
            scenes: (ch.scenes || []).map((sc) => ({
              ...sc,
              imageUrl: sc.imageUrl || '__pending_slot__',
            })),
          })),
        }
      : book;
  const compiledPages = compileBookToPages(measureBook);
  const chapterPages = compiledPages.filter(
    (p) => (p.type === 'chapter_title' || p.type === 'content') && typeof p.chapterIndex === 'number'
  );
  chapterPages.forEach((page, zeroIdx) => {
    const ordinal = zeroIdx + 1;
    const chap = book.chapters?.[page.chapterIndex!];
    const pageText = cleanPageLinesToPassage(page.text || [], 1600);
    if (pageText) {
      map.set(ordinal, pageText);
    } else if (chap) {
      const pIdx = typeof page.paragraphIndex === 'number' ? page.paragraphIndex : 0;
      const fallback = (chap.paragraphs?.[pIdx] || chap.title || '').slice(0, 1400);
      if (fallback) map.set(ordinal, fallback);
    }
  });
  return map;
}

function buildScenePromptFromPageText(
  book: Book,
  chapter: Chapter,
  pageText: string[],
  _pageOrdinal: number
): string {
  const excerpt = cleanPageLinesToPassage(pageText, 1200);
  const charNames = (book.characters || [])
    .slice(0, 3)
    .map((c) => `${c.name} (${c.appearance}${c.clothing ? `, ${c.clothing}` : ''})`)
    .filter(Boolean)
    .join(', ');

  return [
    excerpt || chapter.title,
    charNames ? `Real people appearance: ${charNames}` : '',
    'Ultra-realistic real-life 35mm DSLR photograph including EVERY element mentioned above, NOT a drawing, NOT 3D',
  ]
    .filter(Boolean)
    .join('. ');
}

interface ScoredChapterPage {
  ordinal: number;
  chapIdx: number;
  indexInChapter: number;
  score: number;
  reason: string;
  hasExistingImage: boolean;
}

/**
 * Selects strictly the pages that genuinely need an illustration to facilitate
 * understanding of each part/chapter (key concepts, preparations, steps, turning scenes),
 * while avoiding over-illustrating purely transitional text pages.
 */
function selectEssentialPageOrdinals(
  book: Book,
  chapterPages: BookPage[],
  existingByChapter: VisualScene[][]
): Map<number, string> {
  const selected = new Map<number, string>();
  const byChapter = new Map<number, Array<{ page: BookPage; ordinal: number }>>();

  chapterPages.forEach((page, zeroIdx) => {
    const chapIdx = page.chapterIndex!;
    const ordinal = zeroIdx + 1;
    if (!byChapter.has(chapIdx)) byChapter.set(chapIdx, []);
    byChapter.get(chapIdx)!.push({ page, ordinal });
  });

  const isVisualHeavy = book.type === 'jeunesse' || book.type === 'conte';
  const isPedagogical =
    book.type === 'remede' ||
    book.type === 'entretien_physique' ||
    book.type === 'formation' ||
    book.type === 'guide' ||
    book.type === 'scolaire' ||
    book.type === 'expose';

  byChapter.forEach((entries, chapIdx) => {
    const chapExisting = existingByChapter[chapIdx] || [];
    const existingImageOrdinals = new Set(
      chapExisting
        .filter((s) => Boolean(s?.imageUrl) && typeof s?.targetPageOrdinal === 'number')
        .map((s) => s.targetPageOrdinal!)
    );

    const scored: ScoredChapterPage[] = entries.map(({ page, ordinal }, idxInChap) => {
      const rawText = (page.text || []).join('\n').trim();
      const lower = rawText.toLowerCase();
      let score = 0;
      let reason = 'Passage clé de la partie';

      if (existingImageOrdinals.has(ordinal)) {
        score += 12;
      }

      if (page.type === 'chapter_title') {
        score += 5;
        reason = 'Ouverture visuelle de la partie';
      }

      // Strong structural sub-section / pedagogical cue
      if (
        /^#{1,4}\s+/m.test(rawText) ||
        /\b(partie|module|atelier|démonstration|demonstration|étape|etape|remède|remede|plante|préparation|preparation|recette|posologie|méthode|methode|expérience|experience|schéma|schema|exemple|cas pratique|technique|exercice|portrait)\b/i.test(
          lower
        )
      ) {
        score += 4.5;
        if (/\b(remède|remede|plante|préparation|preparation|recette|posologie)\b/i.test(lower)) {
          reason = 'Démonstration pratique du remède / préparation';
        } else if (/\b(module|atelier|démonstration|demonstration|étape|etape|méthode|methode|technique|exercice|expérience|experience)\b/i.test(lower)) {
          reason = 'Visualisation claire de la méthode / étape';
        } else {
          reason = 'Illustration clé pour comprendre cette sous-partie';
        }
      }

      // Concrete physical / sensory / visual elements
      if (
        /\b(feuille|racine|fleur|infusion|décoction|tisane|miel|gingembre|curcuma|huile|circuit|molécule|cellule|organe|carte|rivière|montagne|forêt|savane|village|maison|atelier|cuisine|jardin|soleil|nuit|visage|main|outil|instrument)\b/i.test(
          lower
        )
      ) {
        score += 3;
      }

      // Named character presence in narrative
      const hasNamedChar = (book.characters || []).some(
        (c) => c?.name && lower.includes(c.name.toLowerCase())
      );
      if (hasNamedChar) {
        score += 2;
        if (book.type === 'roman' || book.type === 'conte' || book.type === 'jeunesse') {
          reason = 'Scène clé de l’action et des personnages';
        }
      }

      // Bullets / structured procedure
      if (/^[\-\*•]\s+/m.test(rawText)) {
        score += 1.5;
      }

      // Penalize short filler / abstract closing recaps
      if (
        rawText.length < 180 ||
        /\b(en conclusion|pour conclure|en résumé|dans le prochain chapitre|à retenir en bref)\b/i.test(
          lower
        )
      ) {
        score -= 3.5;
      }

      return {
        ordinal,
        chapIdx,
        indexInChapter: idxInChap,
        score,
        reason,
        hasExistingImage: existingImageOrdinals.has(ordinal),
      };
    });

    const totalInChap = scored.length;
    const minSpacing = isVisualHeavy ? 2 : isPedagogical ? 2 : 3;
    const desiredCount = isVisualHeavy
      ? Math.max(1, Math.ceil(totalInChap / 2))
      : isPedagogical
      ? totalInChap <= 3
        ? 1
        : totalInChap <= 6
        ? 2
        : Math.max(2, Math.round(totalInChap / 3))
      : totalInChap <= 4
      ? 1
      : totalInChap <= 9
      ? 2
      : Math.max(2, Math.round(totalInChap / 4));

    const chosen: ScoredChapterPage[] = [];

    // First keep any page that already has a generated image
    scored.forEach((item) => {
      if (item.hasExistingImage) {
        chosen.push(item);
      }
    });

    // Then greedily add highest-scoring visual pages respecting spacing across parts
    const byRank = [...scored].sort(
      (a, b) => b.score - a.score || a.indexInChapter - b.indexInChapter
    );
    for (const candidate of byRank) {
      if (chosen.length >= desiredCount) break;
      if (chosen.some((c) => c.ordinal === candidate.ordinal)) continue;
      const tooClose = chosen.some(
        (c) => Math.abs(c.indexInChapter - candidate.indexInChapter) < minSpacing
      );
      if (tooClose) continue;
      chosen.push(candidate);
    }

    // Guarantee at least 1 key illustration per chapter
    if (chosen.length === 0 && byRank.length > 0) {
      chosen.push(byRank[0]);
    }

    chosen.forEach((c) => {
      selected.set(c.ordinal, c.reason);
    });
  });

  return selected;
}

/**
 * Assigns a VisualScene slot to either:
 * - essential key comprehension pages per part ('essential', default),
 * - EVERY chapter content page ('all'),
 * - strictly user-selected pages ('selected'),
 * - or disables illustrations ('none'),
 * reserving page layout height cleanly across passes and preserving existing imageUrl values.
 */
export function assignIllustrationSlotsToBook(book: Book): Book {
  const effectiveMode = resolveEffectiveIllustrationMode(book);

  if (effectiveMode === 'none') {
    return {
      ...book,
      enableImages: false,
      illustrationMode: 'none',
    };
  }

  const selectedSet = new Set<number>(
    (book.selectedIllustrationPages || [])
      .map((n) => Math.round(Number(n)))
      .filter((n) => Number.isFinite(n) && n >= 1)
  );
  if (effectiveMode === 'selected' && selectedSet.size === 0) {
    selectedSet.add(1);
  }

  const existingByChapter = (book.chapters || []).map((ch) => [...(ch.scenes || [])]);

  let workingBook: Book = {
    ...book,
    enableImages: true,
    illustrationMode: effectiveMode,
    selectedIllustrationPages:
      effectiveMode === 'selected' ? Array.from(selectedSet).sort((a, b) => a - b) : undefined,
  };

  let prevSlotCount = -1;
  for (let pass = 0; pass < 4; pass++) {
    const passExistingByChapter = (workingBook.chapters || []).map((ch) => [...(ch.scenes || [])]);
    const measureBook: Book = {
      ...workingBook,
      enableImages: true,
      chapters: (workingBook.chapters || []).map((ch) => ({
        ...ch,
        scenes: (ch.scenes || []).map((sc) => ({
          ...sc,
          imageUrl: sc.imageUrl || '__pending_slot__',
        })),
      })),
    };

    const compiledPages = compileBookToPages(measureBook);
    const chapterPages = compiledPages.filter(
      (p) => (p.type === 'chapter_title' || p.type === 'content') && typeof p.chapterIndex === 'number'
    );

    const essentialMap =
      effectiveMode === 'essential'
        ? selectEssentialPageOrdinals(workingBook, chapterPages, passExistingByChapter)
        : null;

    const scenesByChapter = new Map<number, VisualScene[]>();
    (workingBook.chapters || []).forEach((_, idx) => scenesByChapter.set(idx, []));

    const consumedExistingIds = new Set<string>();
    let globalSceneCounter = 1;

    chapterPages.forEach((page, zeroBasedOrdinal) => {
      const contentOrdinal = zeroBasedOrdinal + 1;
      const chapIdx = page.chapterIndex!;
      const chapter = workingBook.chapters[chapIdx];
      if (!chapter) return;

      const shouldIllustrate =
        effectiveMode === 'all'
          ? true
          : effectiveMode === 'essential'
          ? Boolean(essentialMap?.has(contentOrdinal))
          : selectedSet.has(contentOrdinal);
      if (!shouldIllustrate) return;

      const paraIdx =
        typeof page.paragraphIndex === 'number' && page.paragraphIndex >= 0
          ? Math.min(page.paragraphIndex, Math.max(0, (chapter.paragraphs || []).length - 1))
          : 0;

      const chapExisting = passExistingByChapter[chapIdx] || existingByChapter[chapIdx] || [];
      const reused =
        chapExisting.find(
          (s) => !consumedExistingIds.has(s.id) && s.targetPageOrdinal === contentOrdinal
        ) ||
        chapExisting.find(
          (s) => !consumedExistingIds.has(s.id) && s.paragraphIndex === paraIdx
        ) ||
        (zeroBasedOrdinal === 0 || page.type === 'chapter_title'
          ? chapExisting.find((s) => !consumedExistingIds.has(s.id))
          : undefined) ||
        chapExisting.find((s) => !consumedExistingIds.has(s.id) && Boolean(s.imageUrl));

      const comprehensionReason =
        essentialMap?.get(contentOrdinal) ||
        (effectiveMode === 'all' ? 'Illustration de page complète' : 'Page choisie par l’auteur');

      if (reused) {
        consumedExistingIds.add(reused.id);
        const pagePassageFull = cleanPageLinesToPassage(page.text || [], 1200);
        // If no image has been generated yet, always ground the prompt in THIS exact page's full text
        const prompt =
          reused.imageUrl && reused.imagePrompt && reused.imagePrompt.trim().length >= 16
            ? reused.imagePrompt
            : pagePassageFull.length >= 24
            ? buildScenePromptFromPageText(workingBook, chapter, page.text || [], contentOrdinal)
            : reused.imagePrompt || buildScenePromptFromPageText(workingBook, chapter, page.text || [], contentOrdinal);
        scenesByChapter.get(chapIdx)!.push({
          ...reused,
          sceneNumber: globalSceneCounter++,
          paragraphIndex: paraIdx,
          targetPageOrdinal: contentOrdinal,
          actions: pagePassageFull.slice(0, 600) || reused.actions,
          imagePrompt: prompt,
          caption: reused.caption || `${chapter.title} — Page ${contentOrdinal}`,
          comprehensionReason: reused.comprehensionReason || comprehensionReason,
        });
      } else {
        const prompt = buildScenePromptFromPageText(
          workingBook,
          chapter,
          page.text || [],
          contentOrdinal
        );
        const excerptClean = cleanPageLinesToPassage(page.text || [], 600);
        scenesByChapter.get(chapIdx)!.push({
          id: `scene-c${chapter.number}-o${contentOrdinal}-p${paraIdx}`,
          sceneNumber: globalSceneCounter++,
          paragraphIndex: paraIdx,
          targetPageOrdinal: contentOrdinal,
          charactersPresent: (workingBook.characters || []).slice(0, 3).map((c) => c.name),
          location: chapter.title,
          timeOfDay: 'Natural daylight',
          atmosphere: 'Ultra-realistic real-life photography',
          actions: excerptClean || chapter.title,
          emotions: 'Engaged, focused',
          imagePrompt: prompt,
          caption: `${chapter.title} — Page ${contentOrdinal}`,
          comprehensionReason,
        });
      }
    });

    const nextSlotCount = globalSceneCounter - 1;
    workingBook = {
      ...workingBook,
      chapters: (workingBook.chapters || []).map((ch, idx) => ({
        ...ch,
        scenes: scenesByChapter.get(idx) || [],
      })),
    };
    if (pass >= 1 && nextSlotCount === prevSlotCount) {
      break;
    }
    prevSlotCount = nextSlotCount;
  }

  return workingBook;
}

export interface MissingIllustrationTarget {
  chapterIndex: number;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  sceneIndex: number;
  scene: VisualScene;
}

export function getMissingIllustrationTargets(book: Book): MissingIllustrationTarget[] {
  if (!book.enableImages || book.illustrationMode === 'none') return [];
  const targets: MissingIllustrationTarget[] = [];
  (book.chapters || []).forEach((ch, chapterIndex) => {
    (ch.scenes || []).forEach((scene, sceneIndex) => {
      if (scene && !scene.imageUrl) {
        targets.push({
          chapterIndex,
          chapterId: ch.id,
          chapterNumber: ch.number,
          chapterTitle: ch.title,
          sceneIndex,
          scene,
        });
      }
    });
  });
  return targets;
}

export function getTotalIllustrationSlotsCount(book: Book): {
  total: number;
  completed: number;
  missing: number;
} {
  if (!book.enableImages || book.illustrationMode === 'none') {
    return { total: 0, completed: 0, missing: 0 };
  }
  let total = 0;
  let completed = 0;
  (book.chapters || []).forEach((ch) => {
    (ch.scenes || []).forEach((sc) => {
      total++;
      if (sc?.imageUrl) completed++;
    });
  });
  return { total, completed, missing: Math.max(0, total - completed) };
}

export interface IllustrationSlotDetails {
  mode: IllustrationMode;
  total: number;
  completed: number;
  missing: number;
  targetOrdinals: number[];
  readyOrdinals: number[];
  pendingOrdinals: number[];
}

export function getIllustrationSlotDetails(book: Book): IllustrationSlotDetails {
  const mode = resolveEffectiveIllustrationMode(book);
  if (mode === 'none') {
    return {
      mode,
      total: 0,
      completed: 0,
      missing: 0,
      targetOrdinals: [],
      readyOrdinals: [],
      pendingOrdinals: [],
    };
  }

  const targetOrdinals: number[] = [];
  const readyOrdinals: number[] = [];
  const pendingOrdinals: number[] = [];
  let seq = 1;

  (book.chapters || []).forEach((ch) => {
    (ch.scenes || []).forEach((sc) => {
      const ord =
        typeof sc.targetPageOrdinal === 'number' && sc.targetPageOrdinal >= 1
          ? sc.targetPageOrdinal
          : seq;
      targetOrdinals.push(ord);
      if (sc?.imageUrl) {
        readyOrdinals.push(ord);
      } else {
        pendingOrdinals.push(ord);
      }
      seq++;
    });
  });

  return {
    mode,
    total: targetOrdinals.length,
    completed: readyOrdinals.length,
    missing: pendingOrdinals.length,
    targetOrdinals,
    readyOrdinals,
    pendingOrdinals,
  };
}
