import { BookType, TextDensity } from '../types/book';
import { orientBookTypeFromSubject } from '../engine/bookSpecification';
import { analyzeVerbatimTextStats } from '../engine/verbatimBookBuilder';

export interface EstimatedBookStructure {
  chaptersCount: number;
  targetPages: number;
  pagesPerChapter: number;
  reason: string;
  source: 'ai' | 'heuristic';
  recommendedBookType?: BookType;
  categoryReason?: string;
  wordCount?: number;
  paragraphCount?: number;
  totalBookPages?: number;
  recommendedDensity?: TextDensity;
  recommendedWordsPerPage?: number;
}

interface GenreRange {
  baseChapters: number;
  minChapters: number;
  maxChapters: number;
  pagesPerChapter: number;
  minPages: number;
  maxPages: number;
  label: string;
}

const GENRE_DEFAULTS: Record<BookType, GenreRange> = {
  expose: {
    baseChapters: 4,
    minChapters: 2,
    maxChapters: 10,
    pagesPerChapter: 3.5,
    minPages: 4,
    maxPages: 48,
    label: 'exposé clair et structuré',
  },
  jeunesse: {
    baseChapters: 5,
    minChapters: 3,
    maxChapters: 12,
    pagesPerChapter: 3.5,
    minPages: 8,
    maxPages: 56,
    label: 'album jeunesse fluide et rythmé',
  },
  conte: {
    baseChapters: 5,
    minChapters: 3,
    maxChapters: 14,
    pagesPerChapter: 4,
    minPages: 8,
    maxPages: 72,
    label: 'conte immersif équilibré',
  },
  entretien_physique: {
    baseChapters: 6,
    minChapters: 3,
    maxChapters: 18,
    pagesPerChapter: 7,
    minPages: 16,
    maxPages: 160,
    label: 'programme complet d’entretien physique et de mobilité',
  },
  formation: {
    baseChapters: 6,
    minChapters: 3,
    maxChapters: 20,
    pagesPerChapter: 7.5,
    minPages: 16,
    maxPages: 180,
    label: 'parcours de formation en modules et ateliers pratiques',
  },
  remede: {
    baseChapters: 6,
    minChapters: 3,
    maxChapters: 20,
    pagesPerChapter: 6.5,
    minPages: 14,
    maxPages: 150,
    label: 'guide pratique de remèdes et précautions',
  },
  guide: {
    baseChapters: 6,
    minChapters: 3,
    maxChapters: 20,
    pagesPerChapter: 7,
    minPages: 14,
    maxPages: 160,
    label: 'guide pratique étape par étape',
  },
  motivation: {
    baseChapters: 7,
    minChapters: 4,
    maxChapters: 16,
    pagesPerChapter: 6.5,
    minPages: 18,
    maxPages: 140,
    label: 'ouvrage de progression et d’habitudes',
  },
  scolaire: {
    baseChapters: 7,
    minChapters: 3,
    maxChapters: 22,
    pagesPerChapter: 8.5,
    minPages: 18,
    maxPages: 180,
    label: 'manuel pédagogique progressif',
  },
  professionnel: {
    baseChapters: 7,
    minChapters: 4,
    maxChapters: 20,
    pagesPerChapter: 8.5,
    minPages: 20,
    maxPages: 180,
    label: 'ouvrage professionnel complet',
  },
  religieux: {
    baseChapters: 7,
    minChapters: 3,
    maxChapters: 18,
    pagesPerChapter: 6.5,
    minPages: 16,
    maxPages: 150,
    label: 'ouvrage spirituel et méditatif',
  },
  philosophie: {
    baseChapters: 6,
    minChapters: 3,
    maxChapters: 16,
    pagesPerChapter: 8,
    minPages: 18,
    maxPages: 160,
    label: 'essai de réflexion approfondi',
  },
  roman: {
    baseChapters: 10,
    minChapters: 4,
    maxChapters: 35,
    pagesPerChapter: 9,
    minPages: 24,
    maxPages: 200,
    label: 'roman avec intrigue et développement complet',
  },
  autre: {
    baseChapters: 6,
    minChapters: 3,
    maxChapters: 20,
    pagesPerChapter: 6.5,
    minPages: 14,
    maxPages: 160,
    label: 'livre structuré équilibré',
  },
};

/**
 * Calibre instantanément la catégorie juste, le nombre de chapitres et de pages selon
 * la richesse du sujet donné — sans aucun plafond ni minimum fixe de 8 pages par chapitre.
 */
export function estimateDefaultBookStructure(params: {
  title?: string;
  idea?: string;
  bookType: BookType;
  textDensity?: TextDensity;
  targetAudience?: string;
  lockCategory?: boolean;
}): EstimatedBookStructure {
  const orientation = orientBookTypeFromSubject({
    title: params.title,
    idea: params.idea,
    requestedType: params.bookType,
    lockCategory: params.lockCategory,
  });
  const effectiveType = orientation.bookType;
  const range = GENRE_DEFAULTS[effectiveType] || GENRE_DEFAULTS.autre;
  const combined = `${params.title || ''} ${params.idea || ''}`.toLowerCase();
  const audience = (params.targetAudience || '').toLowerCase();

  let chapters = range.baseChapters;
  let pagesPerChap = range.pagesPerChapter;
  const notes: string[] = [];

  // 1. Respect explicit multi-item cues inside the subject (e.g. "7 secrets", "10 plantes", "5 exercices")
  const countedItemsMatch = combined.match(
    /\b(\d{1,2})\s+(?:chapitres?|modules?|ateliers?|compétences?|competences?|parties?|étapes?|etapes?|secrets?|clés?|cles?|remèdes?|remedes?|plantes?|principes?|lois?|habitudes?|leçons?|lecons?|règles?|regles?|astuces?|recettes?|axes?|exercices?|semaines?|jours?|séances?|seances?|mouvements?)\b/i
  );
  if (countedItemsMatch) {
    const num = Number(countedItemsMatch[1]);
    if (num >= 2 && num <= 24) {
      chapters = Math.max(range.minChapters, Math.min(range.maxChapters, num));
      notes.push(`aligné sur les ${num} axes évoqués`);
    }
  }

  // 2. Broad / encyclopedic / complete saga cues (freely goes well beyond 8 pages/chapter when justified)
  const isBroad =
    /\b(complet|complète|complete|intégral|integral|encyclopédie|encyclopedie|masterclass|trilogie|saga|de a à z|tout savoir|approfondi|ultime|bible|univers|monde|histoire mondiale|grand livre|traité|manuel complet|programme annuel)\b/i.test(
      combined
    ) || combined.split(/[,;]+/).length >= 4;

  // 3. Concise / introductory / short format cues
  const isConcise =
    /\b(court|courte|petit|petite|bref|brève|essentiel|essentiels|résumé|resume|rapide|express|mini|introduction|initiation|aperçu|fiche|découverte)\b/i.test(
      combined
    );

  if (isBroad && !countedItemsMatch) {
    chapters = Math.min(range.maxChapters, Math.round(chapters * 1.25));
    pagesPerChap = pagesPerChap * 1.45;
    notes.push('sujet vaste demandant des chapitres fouillés');
  } else if (isConcise && !countedItemsMatch) {
    chapters = Math.max(range.minChapters, Math.round(chapters * 0.72));
    pagesPerChap = Math.max(2, pagesPerChap * 0.65);
    notes.push('format ciblé et concis adapté à une lecture rapide');
  }

  // 4. Text density calibration
  if (params.textDensity === 'courte') {
    pagesPerChap *= 0.85;
  } else if (params.textDensity === 'bien_remplie') {
    pagesPerChap *= 1.05;
  }

  // 5. Young audience adjustment
  if (/(enfant|jeunesse|primaire|maternelle|4-8|6-10)/.test(audience)) {
    pagesPerChap = Math.min(pagesPerChap, 3.5);
  }

  const clampedChapters = Math.max(1, Math.min(50, Math.round(chapters)));
  const rawPages = Math.round(clampedChapters * pagesPerChap);
  const clampedPages = Math.max(
    Math.max(clampedChapters, range.minPages),
    Math.min(200, Math.max(range.minPages, Math.min(range.maxPages, rawPages)))
  );
  const computedPagesPerCh = Number((clampedPages / clampedChapters).toFixed(1));

  const reasonBase = `Calibré pour un ${range.label} (~${computedPagesPerCh} p./chapitre selon le sujet)`;
  const reason =
    notes.length > 0
      ? `${reasonBase} (${notes.join(', ')}).`
      : `${reasonBase}. Vous pouvez modifier librement ces chiffres.`;

  return {
    chaptersCount: clampedChapters,
    targetPages: clampedPages,
    pagesPerChapter: computedPagesPerCh,
    reason,
    source: 'heuristic',
    recommendedBookType: effectiveType,
    categoryReason: orientation.reason,
  };
}

export function estimateVerbatimBookStructure(params: {
  title?: string;
  existingText?: string;
  bookType: BookType;
  textDensity?: TextDensity;
  customWordsPerPage?: number;
  manualDensityOverride?: boolean;
  targetAudience?: string;
  lockCategory?: boolean;
}): EstimatedBookStructure {
  const rawText = params.existingText || '';
  const excerpt = rawText.trim().slice(0, 1200);
  const orientation = orientBookTypeFromSubject({
    title: params.title,
    idea: excerpt,
    requestedType: params.bookType,
    lockCategory: params.lockCategory,
  });

  const stats = analyzeVerbatimTextStats(
    rawText,
    params.manualDensityOverride ? params.textDensity : undefined,
    params.manualDensityOverride ? params.customWordsPerPage : undefined,
    {
      bookType: orientation.bookType,
      targetAudience: params.targetAudience,
    }
  );

  const chosenDensity = params.manualDensityOverride
    ? params.textDensity || stats.recommendedDensity
    : stats.recommendedDensity;
  const chosenWpp = params.manualDensityOverride
    ? stats.wordsPerPage
    : stats.recommendedWordsPerPage;

  return {
    chaptersCount: stats.chaptersCount,
    targetPages: stats.estimatedPages,
    pagesPerChapter: Number((stats.estimatedPages / Math.max(1, stats.chaptersCount)).toFixed(1)),
    reason: stats.reason,
    source: 'heuristic',
    recommendedBookType: orientation.bookType,
    categoryReason: orientation.reason,
    wordCount: stats.wordCount,
    paragraphCount: stats.paragraphCount,
    totalBookPages: stats.totalBookPages,
    recommendedDensity: chosenDensity,
    recommendedWordsPerPage: chosenWpp,
  };
}

export async function requestAiBookStructureEstimate(params: {
  mode?: 'idea' | 'existing_text';
  title?: string;
  idea?: string;
  existingText?: string;
  bookType: BookType;
  textDensity?: TextDensity;
  customWordsPerPage?: number;
  manualDensityOverride?: boolean;
  targetAudience?: string;
  language?: string;
  lockCategory?: boolean;
  signal?: AbortSignal;
}): Promise<EstimatedBookStructure> {
  if (params.mode === 'existing_text') {
    const rawText = params.existingText ?? params.idea ?? '';
    const localVerbatim = estimateVerbatimBookStructure({
      title: params.title,
      existingText: rawText,
      bookType: params.bookType,
      textDensity: params.textDensity,
      customWordsPerPage: params.customWordsPerPage,
      manualDensityOverride: params.manualDensityOverride,
      targetAudience: params.targetAudience,
      lockCategory: params.lockCategory,
    });

    if (!localVerbatim.wordCount || localVerbatim.wordCount === 0) {
      return localVerbatim;
    }

    try {
      const resp = await fetch('/api/estimate-book-structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.signal,
        body: JSON.stringify({
          mode: 'existing_text',
          title: params.title || '',
          existingText: rawText,
          bookType: params.bookType,
          textDensity: params.textDensity || localVerbatim.recommendedDensity || 'moyenne',
          customWordsPerPage: params.customWordsPerPage || localVerbatim.recommendedWordsPerPage || 275,
          manualDensityOverride: Boolean(params.manualDensityOverride),
          targetAudience: params.targetAudience || 'Tous publics',
          language: params.language || 'Français',
          lockCategory: Boolean(params.lockCategory),
        }),
      });

      const data = await resp.json().catch(() => null);
      if (
        resp.ok &&
        data?.success &&
        Number.isFinite(Number(data?.chaptersCount)) &&
        Number.isFinite(Number(data?.targetPages))
      ) {
        const ch = Math.max(1, Math.min(200, Math.round(Number(data.chaptersCount))));
        const pg = Math.max(1, Math.round(Number(data.targetPages)));
        return {
          chaptersCount: ch,
          targetPages: pg,
          pagesPerChapter: Number((pg / ch).toFixed(1)),
          reason: String(data.reason || localVerbatim.reason).trim(),
          source: data.source === 'heuristic' ? 'heuristic' : 'ai',
          recommendedBookType: data.recommendedBookType || localVerbatim.recommendedBookType,
          categoryReason: data.categoryReason
            ? String(data.categoryReason).trim()
            : localVerbatim.categoryReason,
          wordCount: Number.isFinite(Number(data.wordCount)) ? Number(data.wordCount) : localVerbatim.wordCount,
          paragraphCount: Number.isFinite(Number(data.paragraphCount))
            ? Number(data.paragraphCount)
            : localVerbatim.paragraphCount,
          totalBookPages: Number.isFinite(Number(data.totalBookPages))
            ? Number(data.totalBookPages)
            : localVerbatim.totalBookPages,
          recommendedDensity: data.recommendedDensity || localVerbatim.recommendedDensity,
          recommendedWordsPerPage: Number.isFinite(Number(data.recommendedWordsPerPage))
            ? Number(data.recommendedWordsPerPage)
            : localVerbatim.recommendedWordsPerPage,
        };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }

    return localVerbatim;
  }

  const localFallback = estimateDefaultBookStructure(params);
  const hasSubjectText =
    Boolean((params.title || '').trim()) || Boolean((params.idea || '').trim().length >= 5);
  if (!hasSubjectText) {
    return localFallback;
  }

  try {
    const resp = await fetch('/api/estimate-book-structure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        mode: 'idea',
        title: params.title || '',
        idea: params.idea || '',
        bookType: params.bookType,
        textDensity: params.textDensity || 'bien_remplie',
        targetAudience: params.targetAudience || 'Tous publics',
        language: params.language || 'Français',
        lockCategory: Boolean(params.lockCategory),
      }),
    });

    const data = await resp.json().catch(() => null);
    if (
      resp.ok &&
      data?.success &&
      Number.isFinite(Number(data?.chaptersCount)) &&
      Number.isFinite(Number(data?.targetPages))
    ) {
      const ch = Math.max(1, Math.min(50, Math.round(Number(data.chaptersCount))));
      const pg = Math.max(ch, Math.min(200, Math.round(Number(data.targetPages))));
      return {
        chaptersCount: ch,
        targetPages: pg,
        pagesPerChapter: Number((pg / ch).toFixed(1)),
        reason: String(data.reason || localFallback.reason).trim(),
        source: data.source === 'heuristic' ? 'heuristic' : 'ai',
        recommendedBookType: data.recommendedBookType || localFallback.recommendedBookType,
        categoryReason: data.categoryReason ? String(data.categoryReason).trim() : localFallback.categoryReason,
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  return localFallback;
}
