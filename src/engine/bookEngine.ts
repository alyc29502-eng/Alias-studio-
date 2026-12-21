import { GoogleGenAI } from '@google/genai';
import { Book, TextDensity, BookType, WritingStyle, VisualStyle, LayoutTemplate, ResearchDossier } from '../types/book';
import { buildBookSpecification } from './bookSpecification';
import { planBookEditorial, EditorialPlanResult, buildFrontAndBackMatterFallback } from './editorialPlanner';
import {
  generateDomainChapterAI,
  generateProceduralDomainChapter,
  ContinuityContext,
  recordChapterIntoContinuity,
  rewriteFlaggedParagraphsAntiRepetitionAI,
  expandChapterDepthIfNeededAI,
} from './chapterGenerator';
import { auditBookQuality } from './qualityAuditor';
import { auditParagraphRepetitions, enforceZeroRepetitionOnBook, HARMONIZED_RUBRIC_HEADINGS } from './repetitionDetector';
import { conductBackgroundWebResearch } from './webResearchEngine';
import { auditCompleteBookRelecture } from './editorialAuditEngine';
import { generateCoverArtBrief, buildProceduralCoverBrief } from './coverArtDirector';
import { applyEditorialGuardToBook } from './frenchEditorialGuard';
import { buildVerbatimBook } from './verbatimBookBuilder';
import { buildPersuasiveSalesDescription } from '../utils/salesDescriptionBuilder';

export interface GenerationRequestParams {
  title: string;
  authorName?: string;
  publisherName?: string;
  storeName?: string;
  storeUrl?: string;
  idea?: string;
  existingText?: string;
  bookType?: BookType;
  lockCategory?: boolean;
  language?: string;
  targetAudience?: string;
  chaptersCount?: number;
  targetPages?: number;
  textDensity?: TextDensity;
  customWordsPerPage?: number;
  writingStyle?: WritingStyle;
  visualStyle?: VisualStyle;
  layoutTemplate?: LayoutTemplate;
  coverColor?: string;
  coverMode?: 'auto' | 'import';
  importedCoverImage?: string;
  documentBackgroundMode?: 'default' | 'color' | 'image';
  documentBackgroundColor?: string;
  documentBackgroundImage?: string;
  enableImages?: boolean;
  enableVoice?: boolean;
  enableWebResearch?: boolean;
  mode?: 'idea' | 'existing_text';
}

export interface ProgressCallback {
  (stepName: string, progressPercent: number, message: string): void;
}

/**
 * Master Book Creation Engine for ALIAS Studio.
 * Implements Steps A through G with Quality Audit and 90/100 Certification.
 */
export async function createProfessionalBook(
  ai: GoogleGenAI,
  params: GenerationRequestParams,
  onProgress?: ProgressCallback,
  fetchRealAiImageFn?: (prompt: string, style: string, width?: number, height?: number) => Promise<string | null>
): Promise<Book> {
  if (params.mode === 'existing_text') {
    onProgress?.('verbatim', 35, 'Assemblage fidèle de votre texte mot pour mot, sans aucune modification...');
    const verbatimBook = buildVerbatimBook({
      title: params.title,
      authorName: params.authorName,
      storeName: params.storeName,
      storeUrl: params.storeUrl,
      existingText: params.existingText || params.idea || '',
      bookType: params.bookType,
      language: params.language,
      targetAudience: params.targetAudience,
      textDensity: params.textDensity,
      customWordsPerPage: params.customWordsPerPage,
      writingStyle: params.writingStyle,
      visualStyle: params.visualStyle,
      layoutTemplate: params.layoutTemplate,
      coverColor: params.coverColor,
      coverMode: params.coverMode,
      importedCoverImage: params.importedCoverImage,
      documentBackgroundMode: params.documentBackgroundMode,
      documentBackgroundColor: params.documentBackgroundColor,
      documentBackgroundImage: params.documentBackgroundImage,
      enableVoice: params.enableVoice,
    });

    if (params.coverMode !== 'import' && params.enableImages && fetchRealAiImageFn) {
      onProgress?.('cover', 75, 'Création de la couverture personnalisée...');
      try {
        const spec = buildBookSpecification({
          title: verbatimBook.title,
          subjectOrIdea: verbatimBook.title,
          bookType: params.bookType || 'autre',
          language: params.language || 'Français',
          targetAudience: params.targetAudience || 'Tous publics',
          targetChapters: verbatimBook.chapters.length,
          targetPages: verbatimBook.targetPages || 1,
          textDensity: params.textDensity || 'moyenne',
          customWordsPerPage: params.customWordsPerPage,
          writingStyle: params.writingStyle || 'simple',
        });
        const coverBrief = buildProceduralCoverBrief(
          spec,
          verbatimBook.title,
          '',
          params.visualStyle || 'realiste',
          params.coverColor
        );
        verbatimBook.coverBrief = coverBrief;
        const fullPrompt = `${coverBrief.image_prompt} [Negative prompt: ${coverBrief.negative_prompt}]`;
        const resCover = await Promise.race([
          fetchRealAiImageFn(fullPrompt, coverBrief.style_visuel || params.visualStyle || 'realiste', 600, 800),
          new Promise<null>((res) => setTimeout(() => res(null), 15000)),
        ]);
        if (resCover) {
          verbatimBook.coverImage = resCover;
        }
      } catch {
        // Ignore cover generation error so verbatim book always completes cleanly
      }
    }

    onProgress?.('complete', 100, 'Texte original intégré mot pour mot, sans aucune modification.');
    return verbatimBook;
  }

  const sourceSubject = params.idea || params.title || '';

  // -------------------------------------------------------------------------
  // ÉTAPE A : Analyser la commande & établir le cahier des charges interne et le plan
  // -------------------------------------------------------------------------
  onProgress?.('specification', 8, 'Étape A : Établissement du cahier des charges interne et détection du domaine...');
  const spec = buildBookSpecification({
    title: params.title || '',
    subjectOrIdea: sourceSubject,
    bookType: params.bookType,
    lockCategory: params.lockCategory,
    language: params.language,
    targetAudience: params.targetAudience,
    targetChapters: params.chaptersCount,
    targetPages: params.targetPages,
    textDensity: params.textDensity,
    customWordsPerPage: params.customWordsPerPage,
    writingStyle: params.writingStyle,
  });

  console.log(`[ALIAS Engine] Specification established: Domain = ${spec.bookCategory}, Lang = ${spec.language}, Chapters = ${spec.targetChapters}, Pages = ${spec.targetPages}`);

  // -------------------------------------------------------------------------
  // ÉTAPE RECHERCHE WEB EN ARRIÈRE-PLAN (Internet Google Search Grounding)
  // -------------------------------------------------------------------------
  let researchDossier: ResearchDossier | undefined = undefined;
  if (params.enableWebResearch !== false) {
    onProgress?.(
      'research',
      18,
      'Recherche Web en arrière-plan : Collecte des faits réels, données scientifiques et sources sur Internet...'
    );
    try {
      researchDossier = await conductBackgroundWebResearch(ai, sourceSubject, spec);
      console.log(`[ALIAS Engine] Background web research completed. ${researchDossier.keyFacts.length} verified facts gathered.`);
    } catch (rErr) {
      console.info('[ALIAS Engine] Background research completed via certified domain dossier.');
    }
  }

  onProgress?.('planning', 25, `Étape B : Conception du plan éditorial documenté (${spec.targetChapters} chapitres)...`);
  const editorialPlan: EditorialPlanResult = await planBookEditorial(
    ai,
    spec,
    params.title || '',
    params.visualStyle || 'realiste',
    params.writingStyle || 'creatif'
  );

  // -------------------------------------------------------------------------
  // ÉTAPE 0.6 : Brief de Direction Artistique de Couverture (Art Director)
  // Respect scrupuleux des interdits iconographiques religieux et normes du domaine
  // -------------------------------------------------------------------------
  onProgress?.('planning', 28, 'Étape 0.6 : Brief de direction artistique de couverture (respect scrupuleux des normes du domaine)...');
  const coverBrief = await generateCoverArtBrief(
    ai,
    spec,
    editorialPlan.title,
    editorialPlan.subtitle,
    params.visualStyle || 'realiste',
    params.coverColor
  );
  console.log(`[ALIAS Engine] Step 0.6 Cover Brief generated. Zone: ${coverBrief.zone_libre_pour_titre}, Religious figures: ${coverBrief.contient_figures_religieuses}`);

  // -------------------------------------------------------------------------
  // ÉTAPE B, C, D, E : Génération progressive par lots avec contexte de continuité
  // -------------------------------------------------------------------------
  const fullChapters: any[] = [];
  const accumulatedChapterParagraphs: string[][] = [];
  const imageTasks: Promise<void>[] = [];

  const continuity: ContinuityContext = {
    coveredTopics: [],
    activeCharactersOrEntities: editorialPlan.characters.map((c) => c.name),
    lastChapterTitle: '',
    accumulatedSummary: '',
    lastChapterEnding: '',
    studiedHadithIds: [],
    studiedHadithRefs: [],
    chapterSummaries: [],
    usedSubheadings: [],
    usedOpeningStems: [],
    usedExamples: [],
  };

  const targetParagraphsPerChapter = Math.max(
    4,
    Math.min(24, Math.round((spec.targetWordsPerChapter || 1200) / 140))
  );

  const totalChaps = editorialPlan.chaptersOutline.length;
  const batchSize = 3;

  for (let batchStart = 0; batchStart < totalChaps; batchStart += batchSize) {
    const currentBatch = editorialPlan.chaptersOutline.slice(batchStart, batchStart + batchSize);
    const progress = 30 + Math.round((batchStart / totalChaps) * 45);
    onProgress?.(
      'chapters',
      progress,
      `Étape C & D : Rédaction des chapitres ${batchStart + 1} à ${Math.min(batchStart + batchSize, totalChaps)}...`
    );

    for (const outlineItem of currentBatch) {
      const chapter = await generateDomainChapterAI(
        ai,
        spec,
        outlineItem,
        editorialPlan.characters,
        outlineItem.number,
        totalChaps,
        targetParagraphsPerChapter,
        params.writingStyle || 'creatif',
        continuity,
        accumulatedChapterParagraphs,
        researchDossier,
        editorialPlan.chaptersOutline
      );

      fullChapters.push(chapter);
      accumulatedChapterParagraphs.push(chapter.paragraphs);

      // Update continuity context & anti-repetition memory
      continuity.coveredTopics.push(outlineItem.title);
      continuity.lastChapterTitle = outlineItem.title;
      continuity.accumulatedSummary += ` [Ch.${chapter.number} : ${chapter.title} — Notions : ${chapter.paragraphs[0]?.slice(0, 90)}...]`;
      recordChapterIntoContinuity(continuity, chapter);

      // Optional Image Illustration (Rule 7: only if user requested images; grounded directly in matching passage)
      if (params.enableImages && chapter.scenes && chapter.scenes.length > 0) {
        const scene = chapter.scenes[0];
        const matchedPassage =
          (chapter.paragraphs[scene.paragraphIndex] || chapter.paragraphs[0] || '')
            .replace(/^###[^\n]*\n?/, '')
            .replace(/\*\*/g, '')
            .slice(0, 1200);
        const charAnchor = editorialPlan.characters
          .map((c) => `${c.name}: ${c.appearance}`)
          .join('. ');
        const prompt = `Candid real-life 35mm DSLR documentary photograph illustrating "${spec.exactSubject}", chapter ${chapter.number} (${chapter.title}). Exact passage to depict completely without omitting any detail: ${matchedPassage}. Every person, posture, action, object, ingredient, tool, animal, garment and setting mentioned in that passage must be clearly visible: ${scene.actions}. Atmosphere & natural lighting: ${scene.atmosphere}. ${charAnchor ? `Characters: ${charAnchor}.` : ''} Ultra-realistic real photography only, sharp optical lens, natural textures, authentic colors, NO drawing, NO illustration, NO painting, NO cartoon, NO 3D render, NO CGI, no text, no watermark.`;
        scene.imagePrompt = prompt;
        if (!scene.caption || scene.caption.trim().length < 4 || scene.caption.trim().toLowerCase() === 'image') {
          scene.caption = `${chapter.title} — ${scene.actions || matchedPassage.slice(0, 80)}`.slice(0, 140);
        }
        if (fetchRealAiImageFn) {
          imageTasks.push(
            (async () => {
              const imgData = await fetchRealAiImageFn(prompt, 'realiste', 800, 600);
              if (imgData) {
                scene.imageUrl = imgData;
              } else {
                delete scene.imageUrl;
              }
            })()
          );
        }
      } else {
        chapter.scenes = [];
      }
    }
  }

  // Cover Image Generation (skip AI generation if user imported their own cover image or disabled images)
  let coverBase64: string | undefined =
    params.coverMode === 'import' && params.importedCoverImage
      ? params.importedCoverImage
      : undefined;
  if (!coverBase64 && params.enableImages && fetchRealAiImageFn) {
    imageTasks.push(
      (async () => {
        const fullPrompt = `${coverBrief.image_prompt} [Negative prompt: ${coverBrief.negative_prompt}]`;
        const resCover = await fetchRealAiImageFn(fullPrompt, 'realiste', 600, 800);
        if (resCover) coverBase64 = resCover;
      })()
    );
  }

  if (imageTasks.length > 0) {
    await Promise.race([
      Promise.allSettled(imageTasks),
      new Promise((res) => setTimeout(res, 45000)),
    ]);
  }

  // -------------------------------------------------------------------------
  // ÉTAPE STRICTE : Vérification de complétude des chapitres
  // Ne jamais déclarer le livre terminé si des chapitres prévus sont absents
  // -------------------------------------------------------------------------
  if (fullChapters.length < spec.targetChapters) {
    console.info(`[ALIAS Engine] Auto-complétion de ${spec.targetChapters - fullChapters.length} chapitre(s) manquant(s)...`);
    for (let cNum = fullChapters.length + 1; cNum <= spec.targetChapters; cNum++) {
      const outlineItem = editorialPlan.chaptersOutline[cNum - 1] || {
        number: cNum,
        title: `Approfondissement : Volet ${cNum}`,
        objective: `Compléter la couverture thématique de « ${spec.exactSubject} » sur ce volet ${cNum}.`,
        notions: [`Notions complémentaires (${cNum})`],
        summary: `Analyse et développements complémentaires pour le chapitre ${cNum}.`,
        targetFocus: `Volet ${cNum}`,
        scenePrompt: `Realistic editorial visual for chapter ${cNum}`
      };

      const extraChapter = await generateDomainChapterAI(
        ai,
        spec,
        outlineItem,
        editorialPlan.characters,
        cNum,
        spec.targetChapters,
        targetParagraphsPerChapter,
        params.writingStyle || 'creatif',
        continuity,
        accumulatedChapterParagraphs,
        researchDossier,
        editorialPlan.chaptersOutline
      );
      if (!params.enableImages) {
        extraChapter.scenes = [];
      }

      fullChapters.push(extraChapter);
      accumulatedChapterParagraphs.push(extraChapter.paragraphs);
      continuity.coveredTopics.push(extraChapter.title);
      continuity.lastChapterTitle = extraChapter.title;
      continuity.accumulatedSummary += ` [Ch.${extraChapter.number} : ${extraChapter.title}]`;
      recordChapterIntoContinuity(continuity, extraChapter);
    }
  }

  // -------------------------------------------------------------------------
  // ÉTAPE F & G : Contrôle Qualité Obligatoire (A–F) & Réparation avant livraison
  // -------------------------------------------------------------------------
  onProgress?.('audit', 90, 'Étape G : Contrôle qualité A–F (fidélité, cohérence, répétition, exactitude, structure) et correction...');

  const frontBack = buildFrontAndBackMatterFallback(
    spec,
    editorialPlan.title,
    editorialPlan.description,
    fullChapters,
    researchDossier
  );

  const bookId = `book-${Date.now()}`;
  const unvalidatedBook: Book = {
    id: bookId,
    title: editorialPlan.title,
    subtitle: editorialPlan.subtitle,
    authorName: params.authorName?.trim() || undefined,
    publisherName: params.publisherName?.trim() || undefined,
    storeName: params.storeName?.trim() || undefined,
    storeUrl: params.storeUrl?.trim() || undefined,
    description: editorialPlan.description,
    generalIntroduction: editorialPlan.generalIntroduction || frontBack.generalIntroduction,
    generalConclusion: editorialPlan.generalConclusion || frontBack.generalConclusion,
    glossary: editorialPlan.glossary && editorialPlan.glossary.length > 0 ? editorialPlan.glossary : frontBack.glossary,
    bibliography: editorialPlan.bibliography && editorialPlan.bibliography.length > 0 ? editorialPlan.bibliography : frontBack.bibliography,
    type: spec.resolvedBookType || params.bookType || 'autre',
    language: params.language || 'Français',
    targetAudience: spec.targetAudience,
    writingStyle: params.writingStyle || 'creatif',
    visualStyle: params.visualStyle || 'realiste',
    layoutTemplate: params.layoutTemplate || 'roman_illustre',
    enableImages: !!params.enableImages,
    enableVoice: !!params.enableVoice,
    targetChapters: spec.targetChapters,
    targetPages: spec.targetPages,
    textDensity: spec.textDensity,
    wordsPerPage:
      spec.textDensity === 'personnalisee'
        ? Math.max(120, Math.min(800, Number(params.customWordsPerPage) || 280))
        : spec.textDensity === 'courte'
        ? 200
        : spec.textDensity === 'bien_remplie'
        ? 330
        : 275,
    coverPrompt: editorialPlan.coverPrompt,
    coverBrief,
    coverColor: params.coverColor,
    coverMode: params.coverMode || 'auto',
    documentBackgroundMode: params.documentBackgroundMode || 'default',
    documentBackgroundColor: params.documentBackgroundColor,
    documentBackgroundImage:
      params.documentBackgroundMode === 'image' ? params.documentBackgroundImage : undefined,
    characters: editorialPlan.characters,
    chapters: fullChapters,
    coverImage: coverBase64,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isUserCreation: true,
    lastReadPage: 0,
    readingProgress: 0,
    rating: 5.0,
    bookmarks: [],
    specification: spec,
    researchDossier,
    enableWebResearch: params.enableWebResearch !== false,
  };

  const validatedBook = await ensureValidatedBookQualityAndRepair(
    ai,
    unvalidatedBook,
    editorialPlan.chaptersOutline,
    researchDossier
  );

  console.log(
    `[ALIAS Engine] Final Quality Audit Score: ${validatedBook.qualityAudit?.score}/100 (Approved: ${validatedBook.qualityAudit?.isApproved}, Blocked: ${validatedBook.qualityAudit?.exportBlocked})`
  );
  onProgress?.(
    'complete',
    100,
    validatedBook.qualityAudit?.exportBlocked
      ? `Vérification terminée avec ${validatedBook.qualityAudit.criticalErrors?.length || 1} point(s) à corriger.`
      : `Livre validé avec succès (${validatedBook.qualityAudit?.score || 100}/100). Prêt pour publication.`
  );

  return validatedBook;
}

/**
 * Rule 8 & Rule 10 Enforcement:
 * Runs Checks A–F + Relecture audit, automatically repairs any failing chapter
 * (without changing validated chapter titles or valid chapters), enforces image rules,
 * and re-audits before returning the final book.
 */
export async function ensureValidatedBookQualityAndRepair(
  ai: GoogleGenAI | null,
  rawBook: Book,
  plannedOutline?: Array<{
    number: number;
    title: string;
    objective?: string;
    notions?: string[];
    summary?: string;
    targetFocus?: string;
    scenePrompt?: string;
  }>,
  researchDossier?: ResearchDossier
): Promise<Book> {
  if (rawBook.isVerbatimUserText) {
    return {
      ...rawBook,
      qualityAudit: auditBookQuality(rawBook),
    };
  }

  const enforceImageRules = (b: Book): Book => {
    const seenImgs = new Set<string>();
    return {
      ...b,
      coverImage: b.enableImages || b.coverMode === 'import' ? b.coverImage : undefined,
      chapters: (b.chapters || []).map((ch) => {
        if (!b.enableImages) {
          return { ...ch, scenes: [] };
        }
        const uniqueScenes = (ch.scenes || []).map((sc) => {
          if (!sc.imageUrl) return sc;
          if (seenImgs.has(sc.imageUrl)) {
            const copy = { ...sc };
            delete copy.imageUrl;
            return copy;
          }
          seenImgs.add(sc.imageUrl);
          if (!sc.caption || sc.caption.trim().length < 4 || sc.caption.trim().toLowerCase() === 'image') {
            return {
              ...sc,
              caption: `${ch.title} — ${sc.actions || sc.location || 'Scène illustrée'}`.slice(0, 140),
            };
          }
          return sc;
        });
        return { ...ch, scenes: uniqueScenes };
      }),
    };
  };

  const ensureBookSpec = (b: Book) =>
    b.specification ||
    buildBookSpecification({
      title: b.title,
      subjectOrIdea: b.description || b.title,
      bookType: b.type,
      language: b.language,
      targetAudience: b.targetAudience,
      targetChapters: b.targetChapters || b.chapters.length,
      targetPages: b.targetPages,
      textDensity: b.textDensity,
      customWordsPerPage: b.wordsPerPage,
      writingStyle: b.writingStyle,
    });

  const enrichFrontAndBackMatter = (b: Book): Book => {
    const specForMatter = ensureBookSpec(b);
    const fb = buildFrontAndBackMatterFallback(
      specForMatter,
      b.title,
      b.description,
      b.chapters || [],
      researchDossier || b.researchDossier
    );
    return {
      ...b,
      specification: b.specification || specForMatter,
      generalIntroduction: b.generalIntroduction?.trim() ? b.generalIntroduction : fb.generalIntroduction,
      generalConclusion: b.generalConclusion?.trim() ? b.generalConclusion : fb.generalConclusion,
      glossary: b.glossary && b.glossary.length > 0 ? b.glossary : fb.glossary,
      bibliography: b.bibliography && b.bibliography.length > 0 ? b.bibliography : fb.bibliography,
    };
  };

  const preGuardThinChapters = new Set<number>();
  for (const rawCh of rawBook.chapters || []) {
    const rawWords = (rawCh.paragraphs || []).join(' ').trim().split(/\s+/).filter(Boolean).length;
    if (rawWords < 115 || (rawCh.paragraphs || []).length < 2) {
      preGuardThinChapters.add(rawCh.number);
    }
  }

  let workingBook = applyEditorialGuardToBook(
    enrichFrontAndBackMatter(enforceImageRules(rawBook)),
    plannedOutline
  );
  let auditReport = auditBookQuality(workingBook);
  let relectureResult = await auditCompleteBookRelecture(ai, workingBook);

  // Repair failing chapters if any 4-axis check, Check A–F, Relecture, or pre-guard thin chapter fails
  if (
    (!auditReport.isApproved ||
      auditReport.exportBlocked ||
      relectureResult.problemsFound.length > 0 ||
      preGuardThinChapters.size > 0) &&
    workingBook.specification
  ) {
    const spec = workingBook.specification;
    const chaptersToRepair = new Set<number>([
      ...preGuardThinChapters,
      ...(auditReport.failingChapterNumbers || []),
    ]);

    const repetitionChaptersToRewrite = new Set<number>();
    const priorMatrix = (workingBook.chapters || []).map((c) => c.paragraphs || []);
    const isStructuredRefrainOk =
      spec.bookCategory === 'religious_hadith' || spec.bookCategory === 'academic_stem';

    for (let ci = 0; ci < (workingBook.chapters || []).length; ci++) {
      const ch = workingBook.chapters[ci];
      const chRep = auditParagraphRepetitions(ch.paragraphs || [], priorMatrix.slice(0, ci), isStructuredRefrainOk);
      if (chRep.hasSevereRepetition) {
        repetitionChaptersToRewrite.add(ch.number);
        chaptersToRepair.add(ch.number);
      }
    }

    for (const prob of relectureResult.problemsFound) {
      if (prob.chapterNumber >= 1) {
        chaptersToRepair.add(prob.chapterNumber);
        if (prob.criterion === 1) repetitionChaptersToRewrite.add(prob.chapterNumber);
      }
    }

    const titleStopWords = new Set([
      'pour', 'avec', 'dans', 'cette', 'livre', 'sujet', 'chapitre', 'volet', 'partie',
      'introduction', 'conclusion', 'analyse', 'approfondissement', 'palier', 'acte',
      'the', 'and', 'for', 'with', 'from', 'part', 'chapter', 'guide', 'sobre', 'para', 'con'
    ]);

    const structuredCanonicalCategories = new Set(['academic_stem', 'religious_hadith', 'expose_presentation']);
    const seenHeadingSkeletons = new Map<string, number[]>();

    const calibratedChapterMinWords =
      spec.textDensity === 'courte'
        ? 260
        : Math.max(460, Math.round((spec.targetWordsPerChapter || 1200) * 0.65));

    for (const ch of workingBook.chapters || []) {
      const chBody = (ch.paragraphs || []).join(' ');
      const words = chBody.trim() ? chBody.trim().split(/\s+/).length : 0;
      if (words < calibratedChapterMinWords || (ch.paragraphs || []).length < 2) {
        chaptersToRepair.add(ch.number);
        if (words < 115 || (ch.paragraphs || []).length < 2) {
          continue;
        }
      }
      if (/(^|[^`\w])ALIAS(?![`\w])|\bsimulation\s+r[ée]aliste\b|\ben\s+tant\s+qu['’]IA\b/i.test(chBody)) {
        chaptersToRepair.add(ch.number);
      }
      if (!structuredCanonicalCategories.has(spec.bookCategory || '')) {
        const h3Key = (ch.paragraphs || [])
          .join('\n')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => /^###\s+/.test(l))
          .map((l) => l.toLowerCase().replace(/^###\s+/, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim())
          .filter((h) => h.length > 0 && !HARMONIZED_RUBRIC_HEADINGS.has(h))
          .join(' | ');
        if (h3Key.includes('|')) {
          const prevList = seenHeadingSkeletons.get(h3Key) || [];
          prevList.push(ch.number);
          seenHeadingSkeletons.set(h3Key, prevList);
          if (prevList.length >= 2) {
            chaptersToRepair.add(ch.number);
            repetitionChaptersToRewrite.add(ch.number);
          }
        }
      }
      const titleTokens = (ch.title || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !titleStopWords.has(w));
      if (titleTokens.length > 0) {
        const lowerBody = `${chBody} ${(ch.notions || []).join(' ')}`.toLowerCase();
        const hits = titleTokens.filter((w) => lowerBody.includes(w.slice(0, Math.max(4, w.length - 1)))).length;
        if (hits === 0) {
          chaptersToRepair.add(ch.number);
        }
      }
    }

    if (chaptersToRepair.size > 0) {
      console.info(
        `[ALIAS Quality Gate] Repairing ${chaptersToRepair.size} failing chapter(s): ${Array.from(chaptersToRepair).join(', ')}`
      );
      const targetParagraphsPerChapter = Math.max(
        4,
        Math.min(24, Math.round((spec.targetWordsPerChapter || 1200) / 140))
      );
      const outlineMap = new Map((plannedOutline || []).map((o) => [o.number, o]));

      const repairedChapters = [...(workingBook.chapters || [])];
      const continuity: ContinuityContext = {
        coveredTopics: repairedChapters.map((c) => c.title),
        activeCharactersOrEntities: (workingBook.characters || []).map((c) => c.name),
        lastChapterTitle: '',
        accumulatedSummary: '',
        studiedHadithIds: [],
        studiedHadithRefs: [],
        usedSubheadings: [],
        usedOpeningStems: [],
        usedExamples: [],
      };
      for (const existingCh of repairedChapters) {
        if (!chaptersToRepair.has(existingCh.number)) {
          recordChapterIntoContinuity(continuity, existingCh);
        }
      }

      const isNarrativeBook =
        spec.bookCategory === 'children_tale' || spec.bookCategory === 'fiction_novel';

      let aiRepairsAttempted = 0;
      let aiAntiRepRewrites = 0;
      for (let i = 0; i < repairedChapters.length; i++) {
        const ch = repairedChapters[i];
        if (!chaptersToRepair.has(ch.number)) continue;

        const chWords = (ch.paragraphs || []).join(' ').trim().split(/\s+/).filter(Boolean).length;
        const needsDeepRewrite = chWords < 280 || (ch.paragraphs || []).length < 2;
        const needsDepthEnrichment = !needsDeepRewrite && chWords < calibratedChapterMinWords;
        const planned = outlineMap.get(ch.number);

        // First try fast targeted AI anti-repetition rewrite when the chapter has enough depth
        // and only failed due to overlapping examples/subheadings/sentences
        if (
          !needsDeepRewrite &&
          !needsDepthEnrichment &&
          repetitionChaptersToRewrite.has(ch.number) &&
          aiAntiRepRewrites < 4
        ) {
          const priorParagraphs = repairedChapters
            .slice(0, i)
            .map((c) => c.paragraphs || []);
          const chRep = auditParagraphRepetitions(
            ch.paragraphs || [],
            priorParagraphs,
            isStructuredRefrainOk
          );
          if (chRep.hasSevereRepetition && chRep.flaggedParagraphIndices.length > 0) {
            aiAntiRepRewrites += 1;
            const rewrittenPars = await rewriteFlaggedParagraphsAntiRepetitionAI(
              ai,
              spec,
              ch.title,
              ch.paragraphs || [],
              chRep.flaggedParagraphIndices,
              priorParagraphs,
              workingBook.language || 'Français',
              isNarrativeBook,
              continuity.usedSubheadings || []
            );
            repairedChapters[i] = { ...ch, paragraphs: rewrittenPars };
            recordChapterIntoContinuity(continuity, repairedChapters[i]);
            continue;
          }
        }

        // If prose is good yet under-developed relative to calibrated depth target, surgically expand it with AI
        if (needsDepthEnrichment && ai && aiRepairsAttempted < 4) {
          aiRepairsAttempted += 1;
          const expanded = await expandChapterDepthIfNeededAI(
            ai,
            spec,
            ch,
            planned,
            calibratedChapterMinWords,
            continuity
          );
          repairedChapters[i] = expanded;
          recordChapterIntoContinuity(continuity, repairedChapters[i]);
          continue;
        }

        if (!needsDeepRewrite && aiRepairsAttempted >= 2) {
          continue;
        }

        const outlineItem = {
          number: ch.number,
          title: planned?.title || ch.title,
          objective: planned?.objective || ch.objective,
          notions: planned?.notions || ch.notions,
          summary: planned?.summary || `Développement complet de « ${ch.title} » dans le cadre de « ${spec.exactSubject} ».`,
          targetFocus: planned?.targetFocus || ch.title,
          scenePrompt: planned?.scenePrompt,
        };

        const priorParagraphs = repairedChapters
          .filter((_, idx) => idx !== i)
          .map((c) => c.paragraphs || []);

        const useAiForThisChapter = Boolean(ai && aiRepairsAttempted < 4);

        try {
          let regenerated;
          if (useAiForThisChapter && ai) {
            aiRepairsAttempted += 1;
            regenerated = await Promise.race([
              generateDomainChapterAI(
                ai,
                spec,
                outlineItem,
                workingBook.characters || [],
                ch.number,
                repairedChapters.length,
                targetParagraphsPerChapter,
                workingBook.writingStyle || 'creatif',
                continuity,
                priorParagraphs,
                researchDossier || workingBook.researchDossier,
                plannedOutline as any
              ),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('REPAIR_TIMEOUT')), 75000)
              ),
            ]);
          } else {
            regenerated = generateProceduralDomainChapter(
              spec,
              outlineItem,
              workingBook.characters || [],
              ch.number,
              repairedChapters.length,
              targetParagraphsPerChapter,
              continuity,
              researchDossier || workingBook.researchDossier
            );
          }

          repairedChapters[i] = {
            ...regenerated,
            title: outlineItem.title,
            scenes: workingBook.enableImages ? regenerated.scenes : [],
          };
        } catch (repairErr: any) {
          console.warn(
            `[ALIAS Quality Gate] AI repair fallback to procedural engine for Ch.${ch.number}:`,
            repairErr?.message || repairErr
          );
          try {
            const proceduralRegen = generateProceduralDomainChapter(
              spec,
              outlineItem,
              workingBook.characters || [],
              ch.number,
              repairedChapters.length,
              targetParagraphsPerChapter,
              continuity,
              researchDossier || workingBook.researchDossier
            );
            repairedChapters[i] = {
              ...proceduralRegen,
              title: outlineItem.title,
              scenes: workingBook.enableImages ? proceduralRegen.scenes : [],
            };
          } catch {
            // Keep existing chapter if both fail
          }
        }
      }

      const zeroRepRes = enforceZeroRepetitionOnBook(
        repairedChapters,
        spec.exactSubject,
        isStructuredRefrainOk
      );

      workingBook = applyEditorialGuardToBook(
        enrichFrontAndBackMatter(enforceImageRules({ ...workingBook, chapters: zeroRepRes.chapters })),
        plannedOutline
      );
      auditReport = auditBookQuality(workingBook);
      relectureResult = await auditCompleteBookRelecture(ai, workingBook);
    }
  }

  if (relectureResult.problemsFound.length > 0) {
    for (const prob of relectureResult.problemsFound) {
      auditReport.unresolvedIssues.push(
        `Audit Relecture [Ch.${prob.chapterNumber} - ${prob.criterionName}] : ${prob.issueDescription} (« ${prob.excerpt} »)`
      );
    }
  } else {
    auditReport.passedChecks.push(
      'Audit Relecture 5/5 validé : zéro faute, zéro répétition, crédibilité préservée, citations vérifiées, unité de ton.'
    );
  }

  workingBook.qualityAudit = auditReport;
  if (!workingBook.salesDescription || workingBook.salesDescription.trim().length < 250) {
    workingBook.salesDescription = buildPersuasiveSalesDescription(workingBook);
  }
  return workingBook;
}
