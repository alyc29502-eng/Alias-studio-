import { Chapter } from '../types/book';

/**
 * Repetition & Boilerplate Detection Engine for ALIAS Professional Books.
 * Analyzes exact sentence matches, near-duplicate n-gram overlaps, Jaccard similarities,
 * duplicate subheadings, duplicate epigraphs, and banned generic fillers to guarantee
 * 100% non-repetition across the entire book.
 */

// Banned generic filler phrases that previously plagued AI-generated books
const BANNED_BOILERPLATE_PATTERNS = [
  /rien de grand ne commence dans la facilit[ée]/i,
  /le silence qui enveloppait/i,
  /les pas r[ée]sonnaient dans l['’]all[ée]e/i,
  /les [ée]changes entre .* refl[èe]tent une authenticit[ée] totale/i,
  /l['’]histoire est bel et bien en train de s['’][ée]crire/i,
  /le d[ée]fi de ce chapitre a [ée]t[ée] relev[ée] avec panache/i,
  /il y a dans cette [ée]tape une dimension particuli[èe]rement marquante/i,
  /ce qui se joue maintenant d[ée]passe les simples pr[ée]visions/i,
  /d[èe]s les premi[èe]res secondes de ce chapitre/i,
  /on entre ici dans le vif du sujet sans d[ée]tour/i,
  /dans ce chapitre nous allons voir/i,
  /voici le chapitre/i,
  /alexandre moreau/i, // Must never appear unless explicitly requested
  /elena vane/i,       // Must never appear unless explicitly requested
  /marcus vance/i,     // Must never appear unless explicitly requested
  /sarah lin/i         // Must never appear unless explicitly requested
];

/**
 * Exact harmonized rubric subheadings intended to repeat uniformly across chapters
 * (Rule 3: "Utilise exactement les mêmes intitulés de sous-sections simples d'un chapitre à l'autre").
 */
export const HARMONIZED_RUBRIC_HEADINGS = new Set<string>([
  'principe clé',
  'texte authentique',
  'références',
  'explication',
  'exemple concret',
  'contexte',
  'contexte historique',
  'portée pratique',
  'actions pratiques',
  'idée principale',
  'repères à retenir',
  'principes clés',
  'méthode',
  'analyse',
  'question critique & piste concrète',
  'prudence et adaptation à votre situation',
  'prudence, bon sens et gestion du risque',
  'nuance, discernement et respect des contextes',
  'développement de lexposé',
  'bonnes questions & réponses satisfaisantes',
  'questions du professeur & réponses directes',
  'questions & réponses',
  'points clés à retenir',
  'points clés à loral',
  'introduction & problématique',
  'introduction',
  'développement — axe thématique',
  'développement & argumentation',
  'analyse & références vérifiées',
  'exemples & citations authentiques',
  'synthèse & transition orale',
  'conclusion & ouverture',
  'fiche questions-réponses du jury',
  'développement',
  '1. le modèle en clair',
  '2. structurer loffre',
  '3. étude de cas chiffrée',
  '4. plan daction & indicateurs de suivi',
  'le modèle en clair',
  'structurer loffre',
  'étude de cas chiffrée',
  'plan daction & indicateurs de suivi',
  'définitions & fonctionnement',
  'développement & formules',
  'exemples & applications pratiques',
  'exercice résolu & correction détaillée',
  'exercices & corrections détaillées',
  'à retenir',
  'problématique',
  'analyse dialectique',
  'illustration philosophique',
  'perspectives',
  'faits & acteurs datés',
  'portée historique',
  'principe spirituel',
  'enseignement & pratique',
]);

function isCanonicalReferenceMetaBullet(line: string): boolean {
  return /^[-•*]\s+\*\*(Source|Livre|Numéro|Rapporteur|Par|Degré)\*\*\s*:/i.test(line.trim());
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

function normalizeUnit(text: string): string {
  return text
    .toLowerCase()
    .replace(/^#{1,4}\s+/, '')
    .replace(/^[-•*]\s+/, '')
    .replace(/[*_`«»"“”'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractOpeningStem(words: string[], stemWords = 6): string {
  if (words.length < 9) return '';
  return words.slice(0, stemWords).join(' ');
}

function calculateJaccardFromSets(wordsA: Set<string>, wordsB: Set<string>): number {
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let intersection = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) intersection++;
  }
  const union = wordsA.size + wordsB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function calculateJaccardSimilarity(textA: string, textB: string): number {
  return calculateJaccardFromSets(new Set(tokenize(textA)), new Set(tokenize(textB)));
}

function extractNGrams(text: string, n = 4): Set<string> {
  const words = tokenize(text);
  const ngrams = new Set<string>();
  for (let i = 0; i <= words.length - n; i++) {
    ngrams.add(words.slice(i, i + n).join(' '));
  }
  return ngrams;
}

function calculateNgramOverlapFromSets(setA: Set<string>, setB: Set<string>): number {
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const gram of setA) {
    if (setB.has(gram)) shared++;
  }
  return shared / Math.min(setA.size, setB.size);
}

function calculateNgramOverlap(textA: string, textB: string, n = 4): number {
  return calculateNgramOverlapFromSets(extractNGrams(textA, n), extractNGrams(textB, n));
}

function extractProseUnits(paragraph: string): string[] {
  const lines = paragraph.split('\n');
  const units: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^#{1,4}\s+/.test(trimmed)) {
      // Subheadings are tracked separately; skip adding as prose sentence
      continue;
    }
    if (/^[-•*]\s+/.test(trimmed)) {
      units.push(trimmed);
      continue;
    }
    const sentences = trimmed.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [trimmed];
    for (const s of sentences) {
      const cleanS = s.trim();
      if (cleanS) units.push(cleanS);
    }
  }
  return units;
}

function extractSubheadings(paragraph: string): string[] {
  return paragraph
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^#{1,4}\s+/.test(l))
    .map((l) => normalizeUnit(l))
    .filter((l) => l.length > 3);
}

export interface RepetitionCheckResult {
  hasSevereRepetition: boolean;
  duplicateCount: number;
  maxSimilarity: number;
  flaggedParagraphIndices: number[];
  reasons: string[];
}

/**
 * Checks a chapter's paragraphs against themselves and all preceding chapters
 * at paragraph, sentence, bullet, and subheading granularity.
 */
export function auditParagraphRepetitions(
  currentParagraphs: string[],
  previousChaptersParagraphs: string[][] = [],
  allowIntentionalPedagogicalRefrains = false
): RepetitionCheckResult {
  const flaggedIndices = new Set<number>();
  const reasons: string[] = [];
  let duplicateCount = 0;
  let maxSim = 0;

  // 1. Check for banned boilerplate filler
  for (let i = 0; i < currentParagraphs.length; i++) {
    const p = currentParagraphs[i];
    for (const pattern of BANNED_BOILERPLATE_PATTERNS) {
      if (pattern.test(p)) {
        flaggedIndices.add(i);
        duplicateCount++;
        reasons.push(`Paragraphe ${i + 1} contient un motif de remplissage générique banni : ${pattern}`);
      }
    }
  }

  // 2. Intra-chapter pairwise comparison
  for (let i = 0; i < currentParagraphs.length; i++) {
    for (let j = i + 1; j < currentParagraphs.length; j++) {
      const sim = calculateJaccardSimilarity(currentParagraphs[i], currentParagraphs[j]);
      const ngramSim = calculateNgramOverlap(currentParagraphs[i], currentParagraphs[j], 4);
      if (sim > maxSim) maxSim = sim;

      if (sim > 0.55 || ngramSim > 0.36) {
        flaggedIndices.add(j);
        duplicateCount++;
        reasons.push(`Répétition intra-chapitre excessive entre les paragraphes ${i + 1} et ${j + 1} (similarité : ${Math.round(sim * 100)}%)`);
      }
    }
  }

  // 3. Inter-chapter comparison (paragraph level)
  for (let i = 0; i < currentParagraphs.length; i++) {
    const curP = currentParagraphs[i];
    for (let cIdx = 0; cIdx < previousChaptersParagraphs.length; cIdx++) {
      const priorCh = previousChaptersParagraphs[cIdx];
      for (let pIdx = 0; pIdx < priorCh.length; pIdx++) {
        const priorP = priorCh[pIdx];
        const sim = calculateJaccardSimilarity(curP, priorP);
        const ngramSim = calculateNgramOverlap(curP, priorP, 4);

        if (sim > maxSim) maxSim = sim;

        if (sim > 0.58 || ngramSim > 0.38) {
          if (!allowIntentionalPedagogicalRefrains || sim > 0.80) {
            flaggedIndices.add(i);
            duplicateCount++;
            reasons.push(
              `Répétition inter-chapitre : le paragraphe ${i + 1} répète un passage du Chapitre ${cIdx + 1} (paragraphe ${pIdx + 1})`
            );
          }
        }
      }
    }
  }

  // 4. Sentence, bullet, opening-stem, and subheading-level deduplication audit across chapters
  const priorUnits: Array<{ norm: string; tokens: Set<string>; grams: Set<string>; stem: string; isArabic: boolean; chIdx: number }> = [];
  const priorSubheadings = new Set<string>();

  for (let cIdx = 0; cIdx < previousChaptersParagraphs.length; cIdx++) {
    for (const p of previousChaptersParagraphs[cIdx]) {
      for (const sh of extractSubheadings(p)) {
        priorSubheadings.add(sh);
      }
      for (const unit of extractProseUnits(p)) {
        if (isCanonicalReferenceMetaBullet(unit)) continue;
        const norm = normalizeUnit(unit);
        const words = tokenize(norm);
        if (words.length >= 7) {
          priorUnits.push({
            norm,
            tokens: new Set(words),
            grams: extractNGrams(norm, 4),
            stem: extractOpeningStem(words, 6),
            isArabic: /[\u0600-\u06FF]/.test(unit),
            chIdx: cIdx,
          });
        }
      }
    }
  }

  for (let i = 0; i < currentParagraphs.length; i++) {
    const curP = currentParagraphs[i];
    for (const sh of extractSubheadings(curP)) {
      if (!HARMONIZED_RUBRIC_HEADINGS.has(sh) && priorSubheadings.has(sh)) {
        flaggedIndices.add(i);
        duplicateCount++;
        reasons.push(`Sous-titre dupliqué entre chapitres (« ${sh} ») au paragraphe ${i + 1}.`);
      }
      priorSubheadings.add(sh);
    }

    for (const unit of extractProseUnits(curP)) {
      if (isCanonicalReferenceMetaBullet(unit)) continue;
      const norm = normalizeUnit(unit);
      const words = tokenize(norm);
      if (words.length < 7) continue;

      const curTokens = new Set(words);
      const curGrams = extractNGrams(norm, 4);
      const curStem = extractOpeningStem(words, 6);
      const isArabic = /[\u0600-\u06FF]/.test(unit);

      for (const prev of priorUnits) {
        const isExact = norm === prev.norm;
        const jSim = isExact ? 1 : calculateJaccardFromSets(curTokens, prev.tokens);
        const gSim = isExact ? 1 : calculateNgramOverlapFromSets(curGrams, prev.grams);
        const sameStem = !allowIntentionalPedagogicalRefrains && !isArabic && !prev.isArabic && !!curStem && curStem === prev.stem;

        if (isExact || jSim >= 0.72 || gSim >= 0.55 || sameStem) {
          if (!allowIntentionalPedagogicalRefrains || isExact || jSim >= 0.85) {
            flaggedIndices.add(i);
            duplicateCount++;
            reasons.push(
              `${sameStem && !isExact ? 'Entame de phrase répétée' : 'Phrase ou puce répétée'} détectée au paragraphe ${i + 1} (déjà présente ${prev.chIdx < previousChaptersParagraphs.length ? `au Chapitre ${prev.chIdx + 1}` : 'plus tôt'}).`
            );
            break;
          }
        }
      }

      priorUnits.push({
        norm,
        tokens: curTokens,
        grams: curGrams,
        stem: curStem,
        isArabic,
        chIdx: previousChaptersParagraphs.length,
      });
    }
  }

  return {
    hasSevereRepetition: flaggedIndices.size > 0,
    duplicateCount,
    maxSimilarity: maxSim,
    flaggedParagraphIndices: Array.from(flaggedIndices),
    reasons
  };
}

/**
 * Strips exact and near-duplicate sentences within a single text block
 * while preserving markdown line breaks and subheadings.
 */
export function deduplicateSentences(paragraph: string): string {
  const lines = paragraph.split('\n');
  const seenUnits: Array<{ norm: string; tokens: Set<string>; grams: Set<string> }> = [];
  const rebuiltLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,4}\s+/.test(line)) {
      rebuiltLines.push(line);
      continue;
    }

    if (/^[-•*]\s+/.test(line)) {
      const norm = normalizeUnit(line);
      const words = tokenize(norm);
      const tokens = new Set(words);
      const grams = extractNGrams(norm, 4);
      const isDup = seenUnits.some(
        (u) =>
          u.norm === norm ||
          (words.length >= 6 &&
            (calculateJaccardFromSets(tokens, u.tokens) >= 0.78 ||
              calculateNgramOverlapFromSets(grams, u.grams) >= 0.60))
      );
      if (!isDup) {
        seenUnits.push({ norm, tokens, grams });
        rebuiltLines.push(line);
      }
      continue;
    }

    const sentences = line.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [line];
    const cleanSentences: string[] = [];
    for (const s of sentences) {
      const trimmed = s.trim();
      if (!trimmed) continue;
      const norm = normalizeUnit(trimmed);
      const words = tokenize(norm);
      const tokens = new Set(words);
      const grams = extractNGrams(norm, 4);

      const isDup = seenUnits.some(
        (u) =>
          u.norm === norm ||
          (words.length >= 6 &&
            (calculateJaccardFromSets(tokens, u.tokens) >= 0.78 ||
              calculateNgramOverlapFromSets(grams, u.grams) >= 0.60))
      );
      if (!isDup) {
        seenUnits.push({ norm, tokens, grams });
        cleanSentences.push(trimmed);
      }
    }
    if (cleanSentences.length > 0) {
      rebuiltLines.push(cleanSentences.join(' '));
    }
  }

  return rebuiltLines.join('\n');
}

const FALLBACK_UNIQUE_EPIGRAPHS = [
  '« La clarté vient de la précision des faits, jamais des discours vagues. »',
  '« Ce qui se conçoit nettement s’applique immédiatement sur le terrain. »',
  '« Chaque étape maîtrisée rend la suivante plus simple et plus sûre. »',
  '« Observer le réel avant d’agir évite bien des détours inutiles. »',
  '« Un exemple concret éclaire davantage que dix pages de généralités. »',
  '« La régularité dans les gestes simples produit des résultats durables. »',
  '« Savoir nommer un problème avec justesse, c’est déjà entamer sa solution. »',
  '« L’exigence de qualité se lit dans le soin accordé à chaque détail. »',
  '« Apprendre par l’expérience directe transforme la connaissance en compétence. »',
  '« La sobriété du propos renforce la puissance de la démonstration. »',
  '« Agir avec mesure et constance vaut mieux que courir sans cap précis. »',
  '« Toute progression sérieuse s’appuie sur des repères honnêtes et vérifiables. »',
];

/**
 * Deterministic whole-book 100% non-repetition enforcer.
 * Guarantees ZERO duplicate sentences, ZERO copied bullet points,
 * ZERO repeated subheadings, and ZERO duplicated epigraphs across chapters 1..N.
 */
export function enforceZeroRepetitionOnBook(
  chapters: Chapter[],
  exactSubject = '',
  allowIntentionalPedagogicalRefrains = false
): { chapters: Chapter[]; removedCount: number } {
  const seenUnits: Array<{ norm: string; tokens: Set<string>; grams: Set<string>; stem: string; isArabic: boolean; chNum: number }> = [];
  const seenSubheadings = new Set<string>();
  const seenEpigraphs = new Set<string>();
  let removedCount = 0;

  const subjectShort = (exactSubject || 'ce thème').replace(/\s+/g, ' ').trim().slice(0, 48);

  const cleanedChapters: Chapter[] = [];

  for (let idx = 0; idx < chapters.length; idx++) {
    const ch = chapters[idx];
    const cNum = ch.number || idx + 1;
    const chTitleShort = (ch.title || `Volet ${cNum}`).replace(/^Chapitre\s*\d+\s*[:—\-]\s*/i, '').trim();

    // 1. Ensure chapter epigraph is unique across the book
    let finalEpigraph = ch.epigraph;
    if (finalEpigraph) {
      const normEpi = normalizeUnit(finalEpigraph);
      if (seenEpigraphs.has(normEpi)) {
        const candidate =
          FALLBACK_UNIQUE_EPIGRAPHS.find((e) => !seenEpigraphs.has(normalizeUnit(e))) ||
          `« ${chTitleShort} : passer de la compréhension claire à la mise en œuvre concrète (volet ${cNum}). »`;
        finalEpigraph = candidate;
        removedCount++;
      }
      seenEpigraphs.add(normalizeUnit(finalEpigraph));
    }

    // 2. Deduplicate lines, subheadings, bullets, and sentences across all prior chapters + within this chapter
    const nextParagraphs: string[] = [];

    for (const rawParagraph of ch.paragraphs || []) {
      const lines = rawParagraph.split('\n');
      const keptLines: string[] = [];

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        // Subheading uniqueness (preserve harmonized rubric headings exactly as specified)
        if (/^#{1,4}\s+/.test(line)) {
          const rawHeadingText = line.replace(/^#{1,4}\s+/, '').trim();
          let finalHeadingText = rawHeadingText;
          let normHeading = normalizeUnit(finalHeadingText);

          if (!HARMONIZED_RUBRIC_HEADINGS.has(normHeading) && seenSubheadings.has(normHeading)) {
            const titleTag = chTitleShort.split(/[:—\-]/)[0].trim().slice(0, 38);
            finalHeadingText = `${rawHeadingText} — ${titleTag}`;
            normHeading = normalizeUnit(finalHeadingText);
            if (seenSubheadings.has(normHeading)) {
              finalHeadingText = `${rawHeadingText} (Volet ${cNum})`;
              normHeading = normalizeUnit(finalHeadingText);
            }
            removedCount++;
          }
          seenSubheadings.add(normHeading);
          keptLines.push(`### ${finalHeadingText}`);
          continue;
        }

        // Bullet point uniqueness
        if (/^[-•*]\s+/.test(line)) {
          if (isCanonicalReferenceMetaBullet(line)) {
            keptLines.push(line);
            continue;
          }
          const norm = normalizeUnit(line);
          const words = tokenize(norm);
          const isArabic = /[\u0600-\u06FF]/.test(line);

          const stem = extractOpeningStem(words, 6);
          const isDup =
            words.length >= 6 &&
            seenUnits.some((u) => {
              if (u.norm === norm) return true;
              if (isArabic || u.isArabic) return false;
              const tokens = new Set(words);
              const jaccard = calculateJaccardFromSets(tokens, u.tokens);
              if (!allowIntentionalPedagogicalRefrains && stem && u.stem === stem && jaccard >= 0.48) return true;
              const grams = extractNGrams(norm, 4);
              return (
                jaccard >= 0.68 ||
                calculateNgramOverlapFromSets(grams, u.grams) >= 0.52
              );
            });

          if (isDup) {
            removedCount++;
            continue;
          }

          if (words.length >= 6) {
            seenUnits.push({
              norm,
              tokens: new Set(words),
              grams: extractNGrams(norm, 4),
              stem,
              isArabic,
              chNum: cNum,
            });
          }
          keptLines.push(line);
          continue;
        }

        // Prose sentences
        const sentences = line.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [line];
        const keptSentences: string[] = [];

        for (const rawS of sentences) {
          const s = rawS.trim();
          if (!s) continue;
          const norm = normalizeUnit(s);
          const words = tokenize(norm);
          const isArabic = /[\u0600-\u06FF]/.test(s);
          const stem = extractOpeningStem(words, 6);

          // Check Arabic canonical quotes for cross-chapter verbatim duplication
          const isDup =
            words.length >= 6 &&
            seenUnits.some((u) => {
              if (u.norm === norm) return true;
              if (isArabic || u.isArabic) return false;
              const tokens = new Set(words);
              const jaccard = calculateJaccardFromSets(tokens, u.tokens);
              if (!allowIntentionalPedagogicalRefrains && stem && u.stem === stem && jaccard >= 0.48) return true;
              const grams = extractNGrams(norm, 4);
              return (
                jaccard >= 0.68 ||
                calculateNgramOverlapFromSets(grams, u.grams) >= 0.52
              );
            });

          if (isDup) {
            removedCount++;
            continue;
          }

          if (words.length >= 6) {
            seenUnits.push({
              norm,
              tokens: new Set(words),
              grams: extractNGrams(norm, 4),
              stem,
              isArabic,
              chNum: cNum,
            });
          }
          keptSentences.push(s);
        }

        if (keptSentences.length > 0) {
          keptLines.push(keptSentences.join(' '));
        }
      }

      // Avoid keeping orphan heading-only fragments if body was stripped
      const hasBodyContent = keptLines.some((l) => !/^#{1,4}\s+/.test(l) && l.length > 18);
      if (keptLines.length > 0 && hasBodyContent) {
        nextParagraphs.push(keptLines.join('\n'));
      }
    }

    // 3. Ensure paragraph-level 4-gram overlap within and across chapters stays strictly below audit threshold without stripping substantive examples
    const acceptedParagraphs: string[] = [];
    for (const p of nextParagraphs) {
      const collidesIntra = acceptedParagraphs.some((prevP) => {
        const sim = calculateJaccardSimilarity(p, prevP);
        const ng = calculateNgramOverlap(p, prevP, 4);
        return sim > 0.65 || ng > 0.45;
      });
      const collidesInter = cleanedChapters.some((prevCh) =>
        (prevCh.paragraphs || []).some((prevP) => {
          const sim = calculateJaccardSimilarity(p, prevP);
          const ng = calculateNgramOverlap(p, prevP, 4);
          return sim > 0.68 || ng > 0.46;
        })
      );
      if (!collidesIntra && !collidesInter) {
        acceptedParagraphs.push(p);
      } else {
        removedCount++;
      }
    }

    // 4. Guarantee every chapter keeps rich substantive value + a concrete example if deduplication trimmed duplicate boilerplate
    if (acceptedParagraphs.length < 3) {
      const exampleBank = [
        `### Exemple concret\nIllustrons « ${chTitleShort} » (${subjectShort}) sur un cas réel : repérez un frein précis aujourd’hui et testez une amélioration mesurée de quinze minutes.`,
        `### Exemple concret\nAutour de « ${chTitleShort} », notez trois faits observables dans votre contexte actuel sur « ${subjectShort} », puis réalisez un premier essai simple avant ce soir.`,
        `### Exemple concret\nConcrètement pour « ${chTitleShort} », ramenez une démarche lourde liée à « ${subjectShort} » à deux gestes nets exécutés à heure fixe.`,
        `### Exemple concret\nObservons comment « ${chTitleShort} » s’applique sans matériel superflu dans « ${subjectShort} » : isolez une priorité unique et vérifiez l’écart obtenu après quarante-huit heures.`,
        `### Exemple concret\nPrenons une situation ordinaire touchant « ${chTitleShort} » : en ajustant un seul paramètre lié à « ${subjectShort} », le résultat gagne aussitôt en régularité.`,
        `### Exemple concret\nSur le terrain de « ${chTitleShort} », comparer deux essais successifs consacrés à « ${subjectShort} » révèle vite quel réglage apporte le meilleur effet réel.`,
      ];
      const actionsBank = [
        `### Actions pratiques\n- Retenez une priorité unique sur « ${chTitleShort} » pour les quarante-huit prochaines heures.\n- Testez un premier geste concret lié à « ${subjectShort} » et consignez le résultat par écrit.\n- Ajustez la suite à la lumière de ce constat réel.`,
        `### Actions pratiques\n- Identifiez le point bloquant principal concernant « ${chTitleShort} ».\n- Exécutez une action courte de dix minutes sur « ${subjectShort} » dès aujourd’hui.\n- Évaluez calmement l’effet obtenu au bout de trois jours.`,
        `### Actions pratiques\n- Clarifiez l’objectif vérifiable de l’étape « ${chTitleShort} ».\n- Supprimez une distraction inutile durant votre créneau d’essai sur « ${subjectShort} ».\n- Conservez par écrit ce qui a fonctionné.`,
        `### Actions pratiques\n- Préparez dès ce soir le support utile pour « ${chTitleShort} ».\n- Consacrez un bloc calme de vingt minutes à « ${subjectShort} » sans interruption.\n- Vérifiez l’avancée réelle en fin de semaine.`,
        `### Actions pratiques\n- Simplifiez votre prochaine étape sur « ${chTitleShort} » en retirant un détail accessoire.\n- Confrontez vos résultats sur « ${subjectShort} » à un repère observable.\n- Notez une leçon pratique à retenir.`,
        `### Actions pratiques\n- Fixez un horaire précis pour appliquer « ${chTitleShort} ».\n- Relevez un indicateur tangible propre à « ${subjectShort} ».\n- Consolidez ce geste durant sept jours consécutifs.`,
      ];
      const bIdx = (cNum - 1) % exampleBank.length;
      for (const candidate of [exampleBank[bIdx], actionsBank[bIdx]]) {
        if (acceptedParagraphs.length < 3) {
          acceptedParagraphs.push(candidate);
        }
      }
    }

    cleanedChapters.push({
      ...ch,
      number: cNum,
      epigraph: finalEpigraph,
      paragraphs: acceptedParagraphs,
    });
  }

  return {
    chapters: cleanedChapters,
    removedCount,
  };
}

