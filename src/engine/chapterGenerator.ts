import { GoogleGenAI, Type } from '@google/genai';
import { BookSpecification, CharacterSheet, Chapter, VisualScene, ResearchDossier } from '../types/book';
import { PlannedChapterOutline, sanitizeChapterTitle } from './editorialPlanner';
import { auditParagraphRepetitions, deduplicateSentences, HARMONIZED_RUBRIC_HEADINGS } from './repetitionDetector';
import { CANONICAL_HADITHS_WOMEN, CANONICAL_HADITHS_MOTIVATION, formatHadithStudyChapter, getUniqueHadithForChapter } from './hadithCorpus';
import { callGeminiWithResilience, GeminiErrorDetails, safeParseLlmJson } from './geminiResilience';
import { buildChapterVerifiedFacts } from './verifiedFactsManager';
import {
  polishFrenchEditorialText,
  detectSensitiveDomain,
  getSensitiveDomainPrudenceParagraph,
  stripOffGenreNarrativeHeadings,
} from './frenchEditorialGuard';
import { buildTopicGroundedChapterContent, isMotivationSubject } from './topicProceduralComposer';
import { normalizeMathAndChemistryNotation } from './formulaNotationEngine';

export interface ChapterSummaryItem {
  number: number;
  title: string;
  summary3Lines: string;
}

export interface ContinuityContext {
  coveredTopics: string[];
  activeCharactersOrEntities: string[];
  lastChapterTitle: string;
  accumulatedSummary: string;
  lastChapterEnding?: string;
  studiedHadithIds?: string[];
  studiedHadithRefs?: string[];
  chapterSummaries?: ChapterSummaryItem[];
  usedSubheadings?: string[];
  usedOpeningStems?: string[];
  usedExamples?: string[];
}

function extractChapterEndingSnippet(paragraphs: string[], maxLen = 520): string {
  const nonEmpty = (paragraphs || []).map((p) => (p || '').trim()).filter(Boolean);
  if (nonEmpty.length === 0) return '';
  const tail = nonEmpty.slice(-2).map((p) =>
    p.replace(/^###[^\n]*\n?/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
  );
  const combined = tail.join(' … ');
  return combined.length > maxLen ? `…${combined.slice(-(maxLen - 1))}` : combined;
}

function buildCompactArcSummary(paragraphs: string[]): string {
  const nonEmpty = (paragraphs || []).map((p) => (p || '').trim()).filter(Boolean);
  if (nonEmpty.length === 0) return '';
  const cleanFirst = nonEmpty[0].replace(/^###[^\n]*\n?/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 150);
  const cleanMid = nonEmpty.length > 2
    ? nonEmpty[Math.floor(nonEmpty.length / 2)].replace(/^###[^\n]*\n?/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 140)
    : '';
  const cleanLast = nonEmpty.length > 1
    ? nonEmpty[nonEmpty.length - 1].replace(/^###[^\n]*\n?/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, 170)
    : '';
  return [cleanFirst, cleanMid, cleanLast].filter(Boolean).join('\n  ');
}

/**
 * Extracts subheadings, opening stems, example anchors, and ending state from a generated chapter
 * into ContinuityContext so every subsequent chapter receives explicit anti-repetition and transition memory.
 */
export function recordChapterIntoContinuity(continuity: ContinuityContext, chapter: Chapter): void {
  if (!continuity.coveredTopics) continuity.coveredTopics = [];
  if (!continuity.usedSubheadings) continuity.usedSubheadings = [];
  if (!continuity.usedOpeningStems) continuity.usedOpeningStems = [];
  if (!continuity.usedExamples) continuity.usedExamples = [];
  if (!continuity.chapterSummaries) continuity.chapterSummaries = [];

  if (chapter.title && !continuity.coveredTopics.includes(chapter.title)) {
    continuity.coveredTopics.push(chapter.title);
  }
  if (chapter.title) {
    continuity.lastChapterTitle = chapter.title;
  }
  const ending = extractChapterEndingSnippet(chapter.paragraphs || []);
  if (ending) {
    continuity.lastChapterEnding = ending;
  }

  const existingSummaryIdx = continuity.chapterSummaries.findIndex((s) => s.number === chapter.number);
  const arcSummary = buildCompactArcSummary(chapter.paragraphs || []);
  if (arcSummary) {
    const entry: ChapterSummaryItem = {
      number: chapter.number,
      title: chapter.title,
      summary3Lines: arcSummary,
    };
    if (existingSummaryIdx >= 0) {
      continuity.chapterSummaries[existingSummaryIdx] = entry;
    } else {
      continuity.chapterSummaries.push(entry);
    }
  }

  const subSet = new Set(continuity.usedSubheadings.map((s) => s.toLowerCase()));
  const stemSet = new Set(continuity.usedOpeningStems.map((s) => s.toLowerCase()));
  const exSet = new Set(continuity.usedExamples.map((s) => s.toLowerCase()));

  for (const p of chapter.paragraphs || []) {
    for (const rawLine of p.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^#{1,4}\s+/.test(line)) {
        const heading = line.replace(/^#{1,4}\s+/, '').trim();
        const norm = heading.toLowerCase();
        if (heading.length >= 4 && !HARMONIZED_RUBRIC_HEADINGS.has(norm) && !subSet.has(norm)) {
          subSet.add(norm);
          continuity.usedSubheadings.push(heading);
        }
        continue;
      }

      if (/^[-•*]\s+\*\*(Source|Livre|Numéro|Rapporteur|Par|Degré)\*\*\s*:/i.test(line)) continue;
      const cleanLine = line.replace(/^[-•*]\s+/, '').replace(/[*_`«»"]/g, '').trim();
      const firstSentence = (cleanLine.match(/^.*?[.!?…](?=\s|$)/)?.[0] || cleanLine).trim();
      const words = firstSentence.split(/\s+/).filter((w) => w.length > 0);
      if (words.length >= 8) {
        const stem = words.slice(0, 6).join(' ');
        const stemNorm = stem.toLowerCase();
        if (!stemSet.has(stemNorm)) {
          stemSet.add(stemNorm);
          continuity.usedOpeningStems.push(stem);
        }
      }
      if (/exemple|cas pratique|prenons|observons|considérons|illustrons/i.test(firstSentence) && firstSentence.length >= 25) {
        const exSnippet = firstSentence.slice(0, 95);
        const exNorm = exSnippet.toLowerCase();
        if (!exSet.has(exNorm)) {
          exSet.add(exNorm);
          continuity.usedExamples.push(exSnippet);
        }
      }
    }
  }

  if (continuity.usedSubheadings.length > 42) {
    continuity.usedSubheadings = continuity.usedSubheadings.slice(-42);
  }
  if (continuity.usedOpeningStems.length > 36) {
    continuity.usedOpeningStems = continuity.usedOpeningStems.slice(-36);
  }
  if (continuity.usedExamples.length > 24) {
    continuity.usedExamples = continuity.usedExamples.slice(-24);
  }
}

function buildAntiRepetitionPromptBlock(continuity: ContinuityContext): string {
  const blocks: string[] = [];
  if (continuity.usedSubheadings && continuity.usedSubheadings.length > 0) {
    blocks.push(
      `- Sous-titres déjà utilisés dans les chapitres précédents (INTERDIT de les réutiliser) : ${continuity.usedSubheadings
        .slice(-24)
        .join(' | ')}`
    );
  }
  if (continuity.usedOpeningStems && continuity.usedOpeningStems.length > 0) {
    blocks.push(
      `- Entames de phrases déjà employées (INTERDIT de recommencer une phrase pareil) : ${continuity.usedOpeningStems
        .slice(-16)
        .map((s) => `« ${s}... »`)
        .join(' ; ')}`
    );
  }
  if (continuity.usedExamples && continuity.usedExamples.length > 0) {
    blocks.push(
      `- Exemples/cas déjà traités (propose un angle et un exemple 100 % neufs) : ${continuity.usedExamples
        .slice(-12)
        .join(' ; ')}`
    );
  }
  return blocks.length > 0
    ? `\nMÉMOIRE ANTI-RÉPÉTITION STRICTE (OBLIGATOIRE) :\n${blocks.join('\n')}\n`
    : '';
}

function buildInterChapterContinuityBlock(params: {
  cNum: number;
  totalChapters: number;
  outlineItem: PlannedChapterOutline;
  continuity: ContinuityContext;
  previousChaptersParagraphs: string[][];
  allOutline?: PlannedChapterOutline[];
  isNarrative: boolean;
  includeOpening?: boolean;
  includeClosing?: boolean;
}): string {
  const {
    cNum,
    totalChapters,
    outlineItem,
    continuity,
    previousChaptersParagraphs,
    allOutline = [],
    isNarrative,
    includeOpening = true,
    includeClosing = true,
  } = params;

  const lines: string[] = [];
  const prevOutline = cNum > 1 ? allOutline.find((o) => o.number === cNum - 1) : undefined;
  const nextOutline = cNum < totalChapters ? allOutline.find((o) => o.number === cNum + 1) : undefined;

  if (includeOpening && cNum > 1) {
    const prevTitle = prevOutline?.title || continuity.lastChapterTitle || `Chapitre ${cNum - 1}`;
    const lastPrevParagraphs =
      previousChaptersParagraphs.length > 0
        ? previousChaptersParagraphs[previousChaptersParagraphs.length - 1]
        : [];
    const endingSnippet =
      continuity.lastChapterEnding || extractChapterEndingSnippet(lastPrevParagraphs, 520);
    lines.push(
      `- REPRISE DIRECTE DU CHAPITRE PRÉCÉDENT (Ch.${cNum - 1} : « ${prevTitle} ») :${
        outlineItem.bridgeFromPrevious ? `\n  Fil conducteur prévu : ${outlineItem.bridgeFromPrevious}` : ''
      }${endingSnippet ? `\n  Dernier passage exact du Ch.${cNum - 1} : « ${endingSnippet} »` : ''}\n  EXIGENCE D'OUVERTURE : Enchaîne dès les premières phrases dans la continuité immédiate de ce qui précède (même fil, conséquences logiques ou poursuite de la scène/progression), SANS résumer ni ré-expliquer le chapitre précédent.`
    );
  } else if (includeOpening && cNum === 1 && outlineItem.bridgeFromPrevious) {
    lines.push(`- POINT D’ENTRÉE DU LIVRE : ${outlineItem.bridgeFromPrevious}`);
  }

  if (includeClosing && cNum < totalChapters) {
    const nextTitle = nextOutline?.title || `Chapitre ${cNum + 1}`;
    const transitionHint =
      outlineItem.transitionToNext ||
      nextOutline?.targetFocus ||
      nextOutline?.summary ||
      nextTitle;
    lines.push(
      `- PASSAGE DE RELAIS NATUREL VERS LE CHAPITRE SUIVANT (Ch.${cNum + 1} : « ${nextTitle} ») :\n  Horizon du chapitre suivant : ${transitionHint}\n  EXIGENCE DE FIN DE CHAPITRE : Termine ce chapitre sur un mouvement, une question ouverte ou une tension ${isNarrative ? 'narrative' : 'pratique/intellectuelle'} qui appelle organiquement « ${nextTitle} » — sans jamais utiliser de formule scolaire ou méta (« Dans le prochain chapitre nous verrons… ») et sans dévoiler ni traiter prématurément les notions propres au chapitre ${cNum + 1}.`
    );
  }

  return lines.length > 0
    ? `\nCHAÎNAGE ORGANIQUE & RELATIONS INTER-CHAPITRES (OBLIGATOIRE) :\n${lines.join('\n')}\n`
    : '';
}

/**
 * Rewrites ONLY flagged duplicated paragraphs using the coexisting Gemma 4 / Gemini pool
 * while preserving chapter depth, structure, and strict anti-repetition constraints.
 */
export async function rewriteFlaggedParagraphsAntiRepetitionAI(
  ai: GoogleGenAI | null,
  spec: BookSpecification,
  chapterTitle: string,
  paragraphs: string[],
  flaggedIndices: number[],
  previousChaptersParagraphs: string[][],
  language = 'Français',
  isNarrative = false,
  forbiddenSubheadings: string[] = []
): Promise<string[]> {
  if (!flaggedIndices || flaggedIndices.length === 0 || paragraphs.length === 0) {
    return paragraphs;
  }

  const targetIndices = flaggedIndices
    .filter((idx) => idx >= 0 && idx < paragraphs.length)
    .slice(0, 5);
  if (targetIndices.length === 0) return paragraphs;

  const priorSnippets = previousChaptersParagraphs
    .flat()
    .slice(-18)
    .map((p) => p.replace(/\s+/g, ' ').trim().slice(0, 140))
    .filter(Boolean);

  const itemsPayload = targetIndices.map((idx) => ({
    index: idx,
    original: paragraphs[idx],
  }));

  const prompt = `Tu es éditeur littéraire et expert métier chargé d'éliminer TOUTE répétition dans un chapitre prêt à publier sur « ${spec.exactSubject} » (Chapitre : « ${chapterTitle} », langue : ${language}).
Réécris INTÉGRALEMENT les paragraphes ci-dessous qui présentaient des redites d'idées, de sous-titres, d'exemples ou d'entames de phrases par rapport au reste du livre.

EXIGENCES ABSOLUES :
1. ZÉRO RÉPÉTITION : Change complètement les exemples concrets, les formulations d'ouverture, les angles d'analyse et ${isNarrative ? 'les scènes/dialogues (aucune rubrique technique)' : 'les sous-titres "### ..." (aucun des sous-titres interdits ci-dessous)'}.
2. MÊME PROFONDEUR COMMERCIALE : Conserve une longueur au moins égale à l'original, avec une prose humaine, fluide, concrète et immédiatement publiable sur le marché.
3. INTERDITS : Zéro cliché IA (« Force est de constater », « Il est crucial de », « Dans un monde en constante évolution »), zéro trace technique, zéro fausse statistique.
${forbiddenSubheadings.length > 0 ? `- Sous-titres interdits : ${forbiddenSubheadings.slice(-24).join(' | ')}\n` : ''}${priorSnippets.length > 0 ? `- Passages déjà publiés ailleurs à ne jamais paraphraser :\n  ${priorSnippets.slice(0, 8).join('\n  ')}\n` : ''}
PARAGRAPHES À RÉÉCRIRE :
${JSON.stringify(itemsPayload)}

GÉNÈRE UNIQUEMENT UN JSON STRICT :
{
  "rewrites": [
    { "index": 0, "text": "..." }
  ]
}`;

  try {
    const res = await callGeminiWithResilience(ai, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: { responseMimeType: 'application/json' },
      timeoutMs: 12000,
      totalBudgetMs: 12000,
      maxRetriesPerModel: 1,
      preferGemmaFirst: true,
      contextTag: `AntiRepetition Rewrite (${chapterTitle.slice(0, 28)})`,
    });

    if (res.text) {
      const parsed = safeParseLlmJson<any>(res.text);
      const list = Array.isArray(parsed?.rewrites) ? parsed.rewrites : [];
      if (list.length > 0) {
        const next = [...paragraphs];
        const isFrench = /^fr/i.test(language);
        for (const item of list) {
          const idx = Number(item?.index);
          const txt = typeof item?.text === 'string' ? item.text.trim() : '';
          if (Number.isInteger(idx) && targetIndices.includes(idx) && txt.length > 40) {
            const sanitized = isNarrative ? stripOffGenreNarrativeHeadings(txt) : txt;
            next[idx] = isFrench
              ? polishFrenchEditorialText(deduplicateSentences(sanitized))
              : normalizeMathAndChemistryNotation(deduplicateSentences(sanitized)).trim();
          }
        }
        return next;
      }
    }
  } catch {
    // Cleanly degrade to deterministic deduplication below
  }

  return paragraphs;
}

/**
 * Procedural Chapter Fallback that strictly generates domain-appropriate content
 * with NO "Alexandre Moreau", NO novel clichés, NO business jargon in religious/history books,
 * and 100% authentic substance.
 */
export function generateProceduralDomainChapter(
  spec: BookSpecification,
  outlineItem: PlannedChapterOutline,
  characters: CharacterSheet[],
  cNum: number,
  totalChapters: number,
  targetParagraphsCount: number,
  continuity?: ContinuityContext,
  researchDossier?: ResearchDossier
): Chapter {
  const ch = generateProceduralDomainChapterCore(
    spec,
    outlineItem,
    characters,
    cNum,
    totalChapters,
    targetParagraphsCount,
    continuity,
    researchDossier
  );
  const lockedTitle = polishFrenchEditorialText(sanitizeChapterTitle(outlineItem.title || ch.title));
  return {
    ...ch,
    title: lockedTitle,
    objective: outlineItem.objective || ch.objective,
    notions: outlineItem.notions || ch.notions,
  };
}

function generateProceduralDomainChapterCore(
  spec: BookSpecification,
  outlineItem: PlannedChapterOutline,
  characters: CharacterSheet[],
  cNum: number,
  totalChapters: number,
  targetParagraphsCount: number,
  continuity?: ContinuityContext,
  researchDossier?: ResearchDossier
): Chapter {
  const category = spec.bookCategory;
  const paragraphs: string[] = [];
  const focus = outlineItem.targetFocus || outlineItem.summary;
  const cleanTitle = sanitizeChapterTitle(outlineItem.title);

  if (category === 'religious_hadith' || category === 'spiritual_humanities') {
    const isWomenTopic = /femme|femmes|m[èe]re|[ée]pouse|fille|mariage|soeur/i.test(`${spec.exactSubject} ${cleanTitle}`);
    const corpus = category === 'religious_hadith' && isWomenTopic
      ? CANONICAL_HADITHS_WOMEN
      : CANONICAL_HADITHS_MOTIVATION;

    const usedIds = continuity?.studiedHadithIds || [];
    const corpusExhausted = corpus.every((h) => usedIds.includes(h.id));

    // If chapters exceed canonical corpus count, transition cleanly to theme-grounded spiritual chapters without duplicating hadiths
    if ((category === 'spiritual_humanities' || category === 'religious_hadith') && corpusExhausted) {
      const composed = buildTopicGroundedChapterContent({
        category: 'motivation',
        exactSubject: spec.exactSubject || cleanTitle,
        cleanTitle,
        focus,
        cNum,
        totalChapters,
        targetParagraphsCount: Math.max(4, targetParagraphsCount),
        audienceLevel: spec.targetAudience || 'Tous publics',
        characters,
        researchDossier,
      });
      composed.paragraphs.push(
        `### Portée spirituelle\nDans l’horizon de « ${cleanTitle} » (${spec.exactSubject || cleanTitle}), la patience active (Sabr), la sincérité de l’intention (Niyyah) et la confiance agissante en Allah (Tawakkul) transforment chaque épreuve en constance durable.`
      );
      return {
        id: `chap-${cNum}`,
        number: cNum,
        title: cleanTitle,
        epigraph: composed.epigraph,
        paragraphs: composed.paragraphs,
        scenes: [composed.scene],
      };
    }

    // 100% CANONICAL HADITH STUDY CHAPTER (Guaranteed unique per chapter)
    const hadith = getUniqueHadithForChapter(cNum, usedIds, corpus);
    if (continuity?.studiedHadithIds && !continuity.studiedHadithIds.includes(hadith.id)) {
      continuity.studiedHadithIds.push(hadith.id);
    }
    if (continuity?.studiedHadithRefs) {
      continuity.studiedHadithRefs.push(`${hadith.sourceCollection} (${hadith.hadithNumber})`);
    }

    const hadithParagraphs = formatHadithStudyChapter(hadith, cNum, targetParagraphsCount);
    paragraphs.push(...hadithParagraphs);

    if (category === 'spiritual_humanities') {
      const subjLabel = spec.exactSubject || cleanTitle;
      const actionByHadithId: Record<string, string> = {
        'motiv-intention-niyyah':
          `### Actions pratiques\n- Avant votre prochaine session dédiée à « ${subjLabel} », écrivez en une phrase précise pourquoi cet effort compte devant Allah et qui en bénéficiera aujourd'hui.`,
        'motiv-croyant-fort-action':
          `### Actions pratiques\n- Sur l'axe « ${cleanTitle} », identifiez l'unique étape que vous repoussez par fatigue, implorez l'aide d'Allah, et exécutez le premier pas en dix minutes.`,
        'motiv-attacher-chamelle-tawakkul':
          `### Actions pratiques\n- Pour progresser sur « ${subjLabel} », notez trois préparatifs concrets à boucler dès ce soir (horaire, outil, première tâche) avant de vous en remettre sereinement à Allah.`,
        'motiv-constance-petits-actes':
          `### Actions pratiques\n- Ramenez votre effort sur « ${cleanTitle} » au seuil quotidien tenable même les journées chargées : quinze minutes régulières chaque matin surpassent tout effort brutal vite abandonné.`,
        'motiv-endurance-sabr-lumiere':
          `### Actions pratiques\n- Lorsqu'un contretemps freine votre avancée sur « ${subjLabel} », relevez une correction concrète sous votre contrôle et remerciez Allah pour un acquis déjà obtenu.`,
        'motiv-excellence-ihsan':
          `### Actions pratiques\n- Sur votre tâche du jour liée à « ${cleanTitle} », soignez un détail précis au-delà du strict minimum tout en respectant l'heure de clôture prévue.`,
      };
      paragraphs.push(
        actionByHadithId[hadith.id] ||
          `### Actions pratiques\n- Traduisez « ${cleanTitle} » en un geste fidèle et mesurable dès aujourd'hui.`
      );
    }

    const scene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: [],
      location: category === 'spiritual_humanities'
        ? `Illustration géométrique et lumineuse — ${cleanTitle}`
        : `Bibliothèque scripturaire et manuscrit d'étude du Hadith`,
      timeOfDay: 'Aube dorée sereine',
      atmosphere: 'Recueillement, clarté intérieure et détermination spirituelle',
      actions: `${cleanTitle} (${hadith.sourceCollection})`,
      emotions: 'Sérénité, courage et élévation',
      imagePrompt: outlineItem.scenePrompt || `Non-figurative Islamic geometric illumination and open classical manuscript under warm dawn sunlight, deep sapphire and gold palette, no humans, no faces`,
      caption: `${cleanTitle}`
    };

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: cleanTitle,
      epigraph: `« ${hadith.topicTitle} » — Source : ${hadith.sourceCollection} (${hadith.hadithNumber})`,
      paragraphs,
      scenes: [scene]
    };
  }

  if (category === 'history_humanities') {
    // FACTUAL HISTORICAL CHAPTER (e.g. French Revolution or documented history)
    const isFrenchRev = /r[ée]volution\s+fran[çc]aise|1789|bastille/i.test(`${spec.exactSubject} ${cleanTitle}`);
    if (isFrenchRev) {
      if (cNum === 1) {
        paragraphs.push(
          `Ce premier chapitre analyse les prémices et l'embrasement initial : ${cleanTitle}. Au printemps 1789, le royaume de France traverse une crise systémique sans précédent. L'endettement colossal de la Couronne, aggravé par le soutien financier à la guerre d'indépendance américaine, place les finances publiques au bord de la banqueroute. Face au refus de l'Assemblée des notables et des Parlements d'entériner de nouveaux impôts fonciers, Louis XVI se voit contraint de convoquer les États généraux, qui ne s'étaient pas réunis depuis 1614.`
        );
        paragraphs.push(
          `La rédaction des cahiers de doléances dans chaque bailliage suscite un immense espoir au sein du Tiers État, qui représente plus de 96 % de la population mais ne dispose que d'une voix collective face au Clergé et à la Noblesse. Lors de l'ouverture solennelle à Versailles le 5 mai 1789, la déception est immédiate : le roi et Necker n'abordent que les questions fiscales en occultant les réformes constitutionnelles. Menés par l'abbé Sieyès et le comte de Mirabeau, les députés du Tiers se proclament Assemblée nationale le 17 juin.`
        );
        paragraphs.push(
          `Le 20 juin 1789, trouvant les portes de leur salle fermées par ordre royal, les députés se rassemblent dans la salle du Jeu de Paume sous la présidence de Jean Sylvain Bailly. Ils prêtent alors le serment historique de « ne jamais se séparer, et de se rassembler partout où les circonstances l'exigeront, jusqu'à ce que la Constitution du royaume soit établie et affermie sur des fondements solides ». Cet acte de désobéissance pacifique brise définitivement la souveraineté absolue de droit divin.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `Face à la fermeté des députés réaffirmée par Mirabeau (« Nous sommes ici par la volonté du peuple et nous n'en sortirons que par la force des baïonnettes »), Louis XVI capitule le 27 juin en ordonnant aux ordres privilégiés de rejoindre l'Assemblée, qui devient le 9 juillet Assemblée nationale constituante.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Bilan historique : En moins de trois mois, la nation s'est substituée au monarque comme source suprême de la légitimité politique, ouvrant une ère de transformations radicales.`
          );
        }
      } else if (cNum === 2) {
        paragraphs.push(
          `Ce deuxième chapitre retrace l'insurrection populaire et la chute de la forteresse : ${cleanTitle}. ${focus} À Paris, la concentration de troupes royales étrangères autour de la capitale et le renvoi brutal du ministre Necker le 11 juillet mettent le feu aux poudres. Au Palais-Royal, Camille Desmoulins harangue la foule et appelle les citoyens aux armes.`
        );
        paragraphs.push(
          `Le matin du 14 juillet 1789, le peuple insurgé pille d'abord l'Hôtel des Invalides pour s'emparer de 30 000 fusils et de canons, avant de converger vers la forteresse de la Bastille où sont stockées d'importantes réserves de poudre. Symbole craint de l'arbitraire royal et des lettres de cachet, la Bastille est défendue par une garnison de suisses et d'invalides sous le commandement du marquis de Launay.`
        );
        paragraphs.push(
          `Après plusieurs heures de siège et le ralliement décisif des gardes françaises munis d'artillerie, la forteresse capitule. La prise de la Bastille marque l'entrée irréversible des masses populaires urbaines dans le cours de la Révolution. Le lendemain, Louis XVI se rend à l'Assemblée pour annoncer le retrait des troupes, et accepte à l'Hôtel de Ville de Paris la cocarde tricolore unissant le blanc royal au bleu et rouge de Paris.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `Dans les campagnes, la rumeur d'un « complot aristocratique » déclenche la Grande Peur durant la seconde quinzaine de juillet : les paysans s'arment de faux et de fourches, assaillent les châteaux seigneuriaux et brûlent les terriers contenant les titres de redevances féodales.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Portée historiographique : En faisant tomber la Bastille, le peuple a sanctifié par l'action l'avènement de la liberté civique et contraint la monarchie à composer avec la souveraineté populaire.`
          );
        }
      } else if (cNum === 3) {
        paragraphs.push(
          `Ce troisième chapitre consacre l'effondrement de l'Ancien Régime social et l'avènement des droits universels : ${cleanTitle}. ${focus} Face à l'embrasement des campagnes par la Grande Peur, les députés de l'Assemblée constituante comprennent qu'il faut accorder des réformes radicales pour rétablir la concorde civile.`
        );
        paragraphs.push(
          `Durant la nuit mémorable du 4 août 1789, dans un élan d'enthousiasme patriotique initié par le vicomte de Noailles et le duc d'Aiguillon, l'Assemblée décrète l'abolition complète du régime féodal, des privilèges seigneuriaux, des justices d'ordre et de la dîme ecclésiastique. En quelques heures de débats enflammés, treize siècles de société d'ordres hiérarchisée volent en éclats au profit de l'égalité civile.`
        );
        paragraphs.push(
          `Le couronnement philosophique intervient le 26 août 1789 avec l'adoption solennelle de la Déclaration des Droits de l'Homme et du Citoyen. Inspirée des Lumières (Rousseau, Montesquieu, Voltaire), elle proclame dès son article premier : « Les hommes naissent et demeurent libres et égaux en droits. » Elle sanctuarise la liberté d'opinion, la souveraineté de la Nation, la présomption d'innocence et le droit de propriété.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `Les journées révolutionnaires des 5 et 6 octobre 1789, menées par les femmes de Paris marchant sur Versailles sous la pluie, forcent la famille royale à quitter le château pour s'installer aux Tuileries, plaçant désormais la monarchie sous le contrôle visuel permanent des sections populaires.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Portée universelle : En proclamant des droits naturels inaliénables, l'été 1789 jette les fondations juridiques et éthiques des démocraties contemporaines.`
          );
        }
      } else if (cNum === 4) {
        paragraphs.push(
          `Ce quatrième chapitre analyse la tentative de monarchie constitutionnelle et ses fractures : ${cleanTitle}. ${focus} L'année 1790 s'ouvre sous le signe d'une volonté apparente d'apaisement institutionnel, dont la Fête de la Fédération du 14 juillet 1790 au Champ-de-Mars constitue l'apogée symbolique, rassemblant 300 000 spectateurs et les gardes nationales unies.`
        );
        paragraphs.push(
          `Cependant, la réorganisation de l'Église par la Constitution civile du clergé votée le 12 juillet 1790 fissure profondément l'unité nationale. L'obligation imposée aux prêtres de prêter serment de fidélité à la Nation divise le clergé entre « jureurs » constitutionnels et « réfractaires » soutenus par Rome, dressant une partie fervente des campagnes contre les autorités parisiennes.`
        );
        paragraphs.push(
          `La rupture définitive de confiance survient dans la nuit du 20 au 21 juin 1791 avec la fuite de la famille royale. Arrêté à Varennes alors qu'il cherchait à rejoindre les troupes loyalistes du marquis de Bouillé à la frontière impériale, Louis XVI est ramené à Paris sous une escorte silencieuse. Cet épisode discrédite irrémédiablement la figure royale et galvanise les partisans de la République réunis au club des Cordeliers.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `La fusillade du Champ-de-Mars le 17 juillet 1791, où la garde nationale commandée par La Fayette tire sur des pétitionnaires républicains, consomme la fracture entre patriotes modérés désireux de clore la Révolution et patriotes avancés résolus à l'approfondir.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Analyse politique : La fuite manquée de Varennes brise le mythe du roi patriote et démontre l'incompatibilité fondamentale entre légitimité dynastique absolue et souveraineté nationale.`
          );
        }
      } else if (cNum === 5) {
        paragraphs.push(
          `Ce cinquième chapitre retrace l'embrasement militaire et l'écroulement du trône : ${cleanTitle}. ${focus} En avril 1792, l'Assemblée législative déclare la guerre au roi de Bohême et de Hongrie, inaugurant plus de deux décennies de conflits européens. Les premières déroutes militaires et la menace d'invasion étrangère radicalisent le climat politique parisien.`
        );
        paragraphs.push(
          `Le manifeste du duc de Brunswick, menaçant Paris d'une subversion totale si le moindre outrage était fait au roi, met le comble à l'indignation populaire. Le matin du 10 août 1792, les sans-culottes parisiens et les fédérés marseillais prennent d'assaut le palais des Tuileries. Après un combat sanglant contre les gardes suisses, l'Assemblée suspend Louis XVI de ses fonctions et convoque une Convention nationale élue au suffrage universel.`
        );
        paragraphs.push(
          `Le 20 septembre 1792, l'armée révolutionnaire commandée par Dumouriez et Kellermann remporte la bataille de Valmy contre l'armée prussienne au cri de « Vive la Nation ! ». Le lendemain, 21 septembre 1792, la Convention nationale nouvellement réunie proclame solennellement l'abolition de la royauté. La France entre dans l'an I de la République une et indivisible.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `Le poète Goethe, présent dans les rangs prussiens à Valmy, consigne alors ce mot prémonitoire : « De ce lieu et de ce jour date une nouvelle époque dans l'histoire du monde, et vous pourrez dire : j'y étais. »`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Portée géopolitique : En repoussant les armées de coalition, la République naissante prouve que la ferveur citoyenne peut triompher des forces militaires traditionnelles les plus aguerries.`
          );
        }
      } else {
        paragraphs.push(
          `Ce sixième chapitre éclaire la crise paroxystique de la République et son legs pérenne : ${cleanTitle}. ${focus} Entre 1793 et 1794, la toute jeune République fait face à une coalition extérieure générale et à des soulèvements intérieurs dramatiques, notamment la guerre de Vendée et les insurrections fédéralistes.`
        );
        paragraphs.push(
          `Après un procès retentissant devant la Convention où s'affrontent Girondins modérés et Montagnards intransigeants, Louis XVI est condamné à mort pour haute trahison et guillotiné le 21 janvier 1793 place de la Révolution. Face au péril mortel, le Comité de salut public dirigé par Maximilien de Robespierre et Saint-Just instaure le gouvernement révolutionnaire d'exception et la levée en masse décrétant la mobilisation totale de la Nation.`
        );
        paragraphs.push(
          `Cette période tragique de la Terreur voit s'affronter des visions opposées de la société républicaine : les Enragés réclamant le contrôle strict des prix, les Indulgents de Danton plaidant pour l'apaisement, et les robespierristes érigeant la vertu civique en dogme d'État. La chute de Robespierre le 9 thermidor an II (27 juillet 1794) marque la fin de la dictature jacobine et ouvre la voie à la stabilisation thermidorienne.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `Malgré ses violences et ses déchirements internes, la Révolution lègue au monde contemporain des créations institutionnelles décisives : le système métrique décimal, l'unification juridique du territoire, l'état civil laïcisé et l'idéal intangible d'égalité démocratique.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Bilan philosophique et historique : Deux siècles plus tard, la Révolution française demeure le grand laboratoire de la modernité politique, où se forgèrent les concepts de citoyenneté, de droits humains et d'émancipation collective.`
          );
        }
      }
    } else {
      const built = buildTopicGroundedChapterContent({
        category: 'general_history',
        exactSubject: spec.exactSubject,
        cleanTitle,
        focus,
        cNum,
        totalChapters,
        targetParagraphsCount,
        audienceLevel: spec.audienceLevel,
        characters,
        researchDossier,
      });
      return {
        id: `chap-${cNum}`,
        number: cNum,
        title: polishFrenchEditorialText(cleanTitle),
        epigraph: built.epigraph,
        paragraphs: built.paragraphs,
        scenes: [{ ...built.scene, imagePrompt: outlineItem.scenePrompt || built.scene.imagePrompt }],
      };
    }

    const histEpigraphs = [
      `« La liberté politique commence là où la loi protège chacun contre l'arbitraire. »`,
      `« Le 14 juillet 1789 rappelle qu'aucune forteresse ne résiste longtemps à un peuple résolu. »`,
      `« Les hommes naissent et demeurent libres et égaux en droits. » — Déclaration de 1789`,
      `« La souveraineté réside essentiellement dans la Nation ; nul ne peut exercer d'autorité qui n'en émane. »`,
      `« De ce lieu et de ce jour date une nouvelle époque dans l'histoire du monde. » — Goethe à Valmy (1792)`,
      `« La mémoire historique exige l'exactitude des faits autant que la lucidité du jugement. »`,
    ];

    const histScene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: [],
      location: `Tableau historique : ${cleanTitle}`,
      timeOfDay: 'Clarté dramatique',
      atmosphere: 'Gravité historique et tension épique',
      actions: focus,
      emotions: 'Détermination et intensité',
      imagePrompt: outlineItem.scenePrompt || `Ultra-realistic historical documentary 35mm photograph of authentic stone architecture and period setting for ${cleanTitle}, natural daylight`,
      caption: `${cleanTitle}`
    };

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: cleanTitle,
      epigraph: histEpigraphs[(cNum - 1) % histEpigraphs.length],
      paragraphs,
      scenes: [histScene]
    };
  }

  if (category === 'academic_stem') {
    const isChemistry = /chimie|mol[ée]cule|organique|atome|acide|alcan|halog|liaison/i.test(`${spec.exactSubject} ${cleanTitle}`);
    if (isChemistry) {
      if (cNum === 1) {
        paragraphs.push(
          `Ce premier chapitre pose les bases structurales indispensables : ${cleanTitle}. La chimie organique étudie les composés du carbone, dont la versatilité électronique s'explique par le phénomène d'hybridation des orbitales atomiques 2s et 2p. ${focus}`
        );
        paragraphs.push(
          `Dans l'hybridation sp³, le carbone engage ses quatre électrons de valence dans des liaisons covalentes simples selon une géométrie tétraédrique avec des angles de 109,5°, comme dans le méthane (CH₄). Dans l'hybridation sp², trois orbitales équivalentes forment un plan à 120° pour les liaisons σ, tandis que l'orbitale p pure restante forme une liaison π caractéristique des alcènes. L'hybridation sp conduit enfin à une géométrie linéaire à 180° propre aux alcynes.`
        );
        paragraphs.push(
          `La représentation tridimensionnelle des molécules fait appel aux conventions de Cram, de Newman et de Fischer. La polarisation des liaisons, quantifiée par la différence d'électronégativité de Pauling (Δχ), induit des moments dipolaires et conditionne la présence de sites électrophiles (acides de Lewis) ou nucléophiles (bases de Lewis).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Propène (CH₂=CH-CH₃), C1 en bout de chaîne doublement lié, C2 central, C3 groupe méthyle terminal.\n- **Formule utilisée :** Règle du nombre stérique NS = nombre de liaisons σ + nombre de doublets non liants.\n- **Méthode & Calculs intermédiaires :** C1 forme 3 liaisons σ (2 avec H, 1 avec C2) et 1 liaison π (NS = 3 → sp²). C2 forme 3 liaisons σ (avec C1, H, C3) et 1 liaison π (NS = 3 → sp²). C3 forme 4 liaisons simples σ (1 avec C2, 3 avec H, NS = 4 → sp³).\n- **Résultat final :** C1 = sp² (120°), C2 = sp² (120°), C3 = sp³ (109,5°).\n- **Vérification de cohérence :** Total = 4 valences respectées sur chaque atome de carbone sans charge formelle.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Bilan des notions maîtresses : La géométrie spatiale et la répartition de la densité électronique constituent les clés prédictives indispensables pour anticiper la réactivité chimique étudiée dans les chapitres suivants.`
          );
        }
      } else if (cNum === 2) {
        paragraphs.push(
          `Ce deuxième chapitre est consacré à la stéréochimie et aux hydrocarbures : ${cleanTitle}. ${focus} L'organisation spatiale des atomes confère aux molécules organiques des propriétés physiques et biologiques fondamentales.`
        );
        paragraphs.push(
          `Un atome de carbone portant quatre substituants différents est dit asymétrique (noté C*). La molécule correspondante est chirale et ne se superpose pas à son image dans un miroir plan. Les deux formes énantiomères possèdent des propriétés physiques et chimiques identiques en milieu achiral, mais dévient le plan de polarisation de la lumière en sens opposés et interagissent différemment avec les récepteurs enzymatiques biologiques.`
        );
        paragraphs.push(
          `Les règles de priorité de Cahn-Ingold-Prelog (CIP) permettent d'attribuer sans équivoque la configuration absolue R (rectus, sens horaire) ou S (sinister, sens trigonométrique). Pour les alcènes, la rotation empêchée autour de la double liaison C=C engendre la diastéréoisomérie géométrique Z (zusammen, du même côté) ou E (entgegen, opposés).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Molécule de 2-bromobutane : CH₃-C*H(Br)-CH₂-CH₃ ; numéros atomiques Z(Br)=35, Z(C)=6, Z(H)=1.\n- **Formule utilisée :** Règles séquentielles de priorité Cahn-Ingold-Prelog (CIP) par numéro atomique Z décroissant.\n- **Méthode & Calculs intermédiaires :** Classement des substituants sur C2 : 1 : -Br (Z=35) > 2 : -CH₂-CH₃ (C lié à C, H, H) > 3 : -CH₃ (C lié à H, H, H) > 4 : -H (Z=1). En plaçant le groupe 4 (-H) en arrière du plan, le sens de lecture 1 → 2 → 3 tourne dans le sens horaire.\n- **Résultat final :** Configuration absolue (2R)-2-bromobutane.\n- **Vérification de cohérence :** Le carbone C2 porte bien 4 substituants distincts (chiralité vérifiée).`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Enjeux industriels et pharmaceutiques : La pureté optique et la séparation énantiomérique sont cruciales en pharmacologie, où souvent un seul énantiomère possède l'effet thérapeutique recherché tandis que l'autre peut s'avérer inactif ou toxique.`
          );
        }
      } else if (cNum === 3) {
        paragraphs.push(
          `Ce troisième chapitre aborde les mécanismes fondamentaux de substitution nucléophile : ${cleanTitle}. ${focus} L'analyse des mécanismes SN1 et SN2 repose sur l'étude cinétique, la stéréochimie et les profils d'énergie potentielle.`
        );
        paragraphs.push(
          `Le mécanisme SN2 procède en une étape élémentaire concertée : le nucléophile attaque le carbone électrophile du côté opposé au groupe partant (attaque dorsale à 180°). L'état de transition pentacoordonné bipyramidal trigonal conduit à l'inversion de configuration stérique dite inversion de Walden. Sa cinétique est du second ordre global : v = k·[R-X]·[Nu⁻]. Il est favorisé par un faible encombrement stérique (dérivés primaires et secondaires) et un solvant aprotique polaire (DMSO, DMF, acétone).`
        );
        paragraphs.push(
          `À l'inverse, le mécanisme SN1 procède en deux étapes distinctes : la première étape, lente et cinétiquement déterminante, est l'hétérolyse de la liaison C-X générant un carbocation intermédiaire plan hybridé sp². La seconde étape, rapide, consiste en l'attaque du nucléophile sur l'une ou l'autre face du carbocation, conduisant à une racémisation. Sa cinétique est du premier ordre : v = k·[R-X]. Il est favorisé sur les substrats tertiaires stables et dans les solvants protiques polaires (eau, éthanol).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Substrat (2R)-2-iodobutane traité par soude diluée OH⁻ dans un solvant mixte polaire.\n- **Formule utilisée :** Loi cinétique SN2 : v = k·[R-I]·[OH⁻] avec inversion stéréochimique de Walden (angle d'attaque 180°).\n- **Méthode & Calculs intermédiaires :** L'ion hydroxyle OH⁻ attaque par la face opposée au groupe partant I⁻. La priorité CIP de -OH (Z(O)=8) reste identique en rang à celle de -I (Z=53) par rapport à l'éthyle, le méthyle et l'hydrogène.\n- **Résultat final :** Formation majoritaire de (2S)-butan-2-ol (inversion de configuration de 2R vers 2S).\n- **Vérification de cohérence :** Si une voie SN1 minoritaire intervient en solvant protique, le carbocation plan entraîne une baisse partielle du pouvoir rotatoire [α].`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Critères de diagnostic réactionnel : La nature du substrat (primaire, secondaire, tertiaire), la force nucléophile et la constante diélectrique du solvant permettent d'orienter sélectivement la synthèse vers le produit désiré.`
          );
        }
      } else if (cNum === 4) {
        paragraphs.push(
          `Ce quatrième chapitre traite des réactions d'élimination et de la compétition avec les substitutions : ${cleanTitle}. ${focus} L'élimination d'un proton en position β et d'un nucléofuge engendre la formation d'une liaison double carbone-carbone.`
        );
        paragraphs.push(
          `Le mécanisme E2 est une réaction concertée bimoléculaire où la base arrache le proton β simultanément au départ du groupe partant. Cette réaction exige une conformation géométrique anti-périplanaire stricte (angle dièdre H-C-C-X de 180°). La régiosélectivité suit généralement la règle de Zaitsev, favorisant l'alcène thermodynamiquement le plus substitué et le plus stable. Cependant, l'usage d'une base très encombrée (comme le tert-butylate de potassium t-BuOK) oriente la déprotonation vers le carbone le moins encombré, menant à l'alcène de Hofmann.`
        );
        paragraphs.push(
          `Le mécanisme E1 partage son premier intermédiaire carbocationique avec la SN1. L'élimination du proton par une base faible concurrente dans un solvant polaire chaud génère l'alcène sans contrainte stéréochimique anti-périplanaire rigide, bien que l'isomère trans (E) prédomine pour minimiser l'encombrement stérique des substituants volumineux.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** 2-chloro-2-méthylbutane (C₅H₁₁Cl) chauffé en présence de NaOH (base non encombrée).\n- **Formule utilisée :** Règle de régiosélectivité de Zaitsev (alcène le plus substitué thermodynamiquement favorisé).\n- **Méthode & Calculs intermédiaires :** Arrachement d'un proton β soit sur C3 (→ 2-méthylbut-2-ène, alcène trisubstitué) soit sur C1 (→ 2-méthylbut-1-ène, alcène disubstitué).\n- **Résultat final :** Produit majoritaire = 2-méthylbut-2-ène (~70 % en mélange classique), produit minoritaire = 2-méthylbut-1-ène (~30 %).\n- **Vérification de cohérence :** L'alcène trisubstitué possède une enthalpie d'hydrogénation plus faible, confirmant sa stabilité supérieure.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Loi de prédiction SN/E : Une élévation de température favorise systématiquement les éliminations par rapport aux substitutions en raison du terme entropique positif ΔS° > 0 associé à l'augmentation du nombre de molécules produites.`
          );
        }
      } else if (cNum === 5) {
        paragraphs.push(
          `Ce cinquième chapitre explore la réactivité des fonctions oxygénées et carbonylées : ${cleanTitle}. ${focus} Le groupe carbonyle C=O, fortement polarisé (Cδ+ - Oδ-), constitue l'un des centres électrophiles les plus polyvalents de la synthèse organique.`
        );
        paragraphs.push(
          `Les aldéhydes et les cétones subissent principalement l'addition nucléophile (AN). Les organomagnésiens mixtes (réactifs de Grignard R-MgX) attaquent le carbone carbonyle pour former, après hydrolyse acide ménagée, des alcools primaires (avec le formaldéhyde), secondaires (avec les aldéhydes) ou tertiaires (avec les cétones). La réduction douce par NaBH₄ ou forte par LiAlH₄ convertit sélectivement les carbonyles en leurs alcools correspondants.`
        );
        paragraphs.push(
          `Au niveau du carbone en position α du carbonyle, l'acidité accrue des protons permet l'arrachement par une base pour former un énolate mésomère stabilisé par résonance. Cette espèce nucléophile ambidente est à l'origine de la condensation aldolique (aldolisation/cétolisation) et de la crotonisation thermique, créant des squelettes carbonés complexes indispensables à la synthèse totale.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Acétophénone (Ph-CO-CH₃, masse molaire 120,15 g·mol⁻¹) et bromure de méthylmagnésium (CH₃MgBr) en éther anhydre, suivis d'hydrolyse aqueuse par NH₄Cl.\n- **Formule utilisée :** Addition nucléophile Ph-CO-CH₃ + CH₃MgBr → Ph-C(OMgBr)(CH₃)₂ → Ph-C(OH)(CH₃)₂ (alcool tertiaire).\n- **Méthode & Calculs intermédiaires :** Pour n = 0,10 mol d'acétophénone réagissant avec 1,1 équivalent de CH₃MgBr (0,11 mol), la masse molaire du produit (2-phénylpropan-2-ol, C₉H₁₂O) vaut 136,19 g·mol⁻¹ ; masse théorique = 0,10 × 136,19 = 13,62 g.\n- **Résultat final :** Formation de 2-phénylpropan-2-ol (11,58 g isolés pour un rendement typique de 85 %, soit 0,085 mol).\n- **Vérification de cohérence :** Disparition de la bande C=O en IR (1715 cm⁻¹) et apparition d'une large bande O-H vers 3350 cm⁻¹.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Considérations spectrales : L'identification des fonctions oxygénées est immédiate en spectroscopie infrarouge (IR) grâce à la bande d'élongation intense et fine du carbonyle C=O vers 1715 cm⁻¹ et la large bande O-H vers 3300 cm⁻¹.`
          );
        }
      } else {
        paragraphs.push(
          `Ce sixième chapitre couronne le cours par les stratégies de rétrosynthèse et de synthèse moderne : ${cleanTitle}. ${focus} Concevoir la préparation d'une molécule cible exige une démarche logique déconstructive théorisée par E.J. Corey.`
        );
        paragraphs.push(
          `La déconnexion méthodique des liaisons carbone-carbone clés permet de remonter de la structure complexe aux synthons nucléophiles ou électrophiles théoriques, puis aux réactifs équivalents synthétiques commerciaux. La chimiosélectivité impose souvent l'usage de groupes protecteurs temporaires : protection des alcools sous forme d'éthers silylés (TBDMS) ou des carbonyles sous forme d'acétals cycliques résistant aux bases fortes.`
        );
        paragraphs.push(
          `Les réactions péricycliques, au premier rang desquelles la cycloaddition de Diels-Alder [4+2] thermique entre un diène conjugué s-cis et un diénophile pauvre en électrons, forment des cycles à six chaînons avec un contrôle stéréochimique endo absolu régi par les interactions d'orbitales frontières (HOMO-LUMO).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Cible : acide 4-oxohexanoïque (CH₃-CH₂-CO-CH₂-CH₂-COOH, composé 1,4-dicarbonylé).\n- **Formule utilisée :** Déconnexion C-C en α/β d'un carbonyle via addition conjuguée de Michael ou réaction de Stetter sur un ester α,β-insaturé.\n- **Méthode & Calculs intermédiaires :** Coupure de la liaison C3-C4 donnant un synthon acyle nucléophile (propanal activé CH₃-CH₂-CHO) et un accepteur de Michael (acrylate d'éthyle CH₂=CH-COOEt), suivie de saponification et d'acidification.\n- **Résultat final :** Voie synthétique en 2 étapes chimiques (addition catalysée puis hydrolyse de l'ester) avec un squelette à 6 atomes de carbone conservé.\n- **Vérification de cohérence :** Bilan atomique respecté : 3 C (propanal) + 3 C (acrylate après hydrolyse de l'éthoxy) = 6 C dans l'acide 4-oxohexanoïque.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Perspective industrielle : La chimie organique verte moderne intègre aujourd'hui l'économie d'atomes, la catalyse organométallique (couplages de Suzuki et Heck récompensés par le prix Nobel) et la substitution des solvants chlorés pour un développement durable rigoureux.`
          );
        }
      }
    } else {
      const isPhysics = /physique|m[ée]canique|cin[ée]matique|dynamique|newton|optique|[ée]lectromagn|quantique|nucl[ée]aire|thermodynamique|onde|oscill/i.test(`${spec.exactSubject} ${cleanTitle}`);
      if (!isPhysics) {
        const built = buildTopicGroundedChapterContent({
          category: 'general_stem',
          exactSubject: spec.exactSubject,
          cleanTitle,
          focus,
          cNum,
          totalChapters,
          targetParagraphsCount,
          audienceLevel: spec.audienceLevel,
          characters,
          researchDossier,
        });
        return {
          id: `chap-${cNum}`,
          number: cNum,
          title: polishFrenchEditorialText(cleanTitle),
          epigraph: built.epigraph,
          paragraphs: built.paragraphs,
          scenes: [{ ...built.scene, imagePrompt: outlineItem.scenePrompt || built.scene.imagePrompt }],
        };
      } else {
      // Physics chapters
      if (cNum === 1) {
        paragraphs.push(
          `Ce premier chapitre pose le socle cinématique formel : ${cleanTitle}. En physique classique au niveau ${spec.audienceLevel}, la description d’un mouvement exige la définition préalable d’un référentiel d’espace et de temps. ${focus}`
        );
        paragraphs.push(
          `Le vecteur position OM⃗(t) = x(t)·i⃗ + y(t)·j⃗ + z(t)·k⃗ définit la trajectoire du mobile ponctuel. Le vecteur vitesse instantanée correspond à sa dérivée temporelle première : v⃗(t) = dOM⃗/dt = ẋ·i⃗ + ẏ·j⃗ + ż·k⃗. L'accélération résulte de la dérivée seconde : a⃗(t) = dv⃗/dt = d²OM⃗/dt². Dans le repère de Frenet (M, u⃗t, u⃗n), l'accélération se décompose en a⃗ = (dv/dt)·u⃗t + (v²/ρ)·u⃗n, où ρ est le rayon de courbure local de la trajectoire.`
        );
        paragraphs.push(
          `Dans le cas d'un mouvement rectiligne uniformément varié (MRUV) selon l'axe Ox, avec a = a₀ constante, l'intégration donne la vitesse horaire v(t) = a₀·t + v₀ et la position x(t) = ½ a₀·t² + v₀·t + x₀. L'élimination du paramètre temps conduit à la relation indépendante du temps : v² - v₀² = 2·a₀·(x - x₀).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Tir parabolique depuis l'origine (x₀ = 0 m, y₀ = 0 m) avec vitesse initiale v₀ = 20 m·s⁻¹, angle α = 30°, g = 9,81 m·s⁻² (sans frottements).\n- **Formule utilisée :** x(t) = (v₀·cos α)·t ; y(t) = -½ g·t² + (v₀·sin α)·t ; équation de trajectoire y(x) = -g·x² / (2·v₀²·cos² α) + x·tan α.\n- **Méthode & Calculs intermédiaires :** v₀·cos 30° ≈ 17,32 m·s⁻¹ et v₀·sin 30° = 10,0 m·s⁻¹. Portée horizontale pour y = 0 (t > 0) : t = 2·v₀·sin α / g = 20,0 / 9,81 ≈ 2,04 s ; d'où x = 17,32 × 2,04 ≈ 35,3 m.\n- **Résultat final :** Portée xmax ≈ 35,3 m (temps de vol t ≈ 2,04 s ; flèche ymax = (v₀·sin α)² / (2g) ≈ 5,10 m).\n- **Vérification de cohérence :** [v₀² / g] = (m²·s⁻²) / (m·s⁻²) = m : homogénéité dimensionnelle vérifiée et ordre de grandeur réaliste.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Compétences maîtresses : L'apprenant doit maîtriser l'écriture vectorielle, la projection rigoureuse sur les axes du repère choisi et la prise en compte scrupuleuse des conditions initiales à l'instant t = 0 s.`
          );
        }
      } else if (cNum === 2) {
        paragraphs.push(
          `Ce chapitre traite des fondements de la dynamique newtonienne : ${cleanTitle}. ${focus} Nous établissons les liens de cause à effet reliant les interactions mécaniques aux variations du vecteur vitesse.`
        );
        paragraphs.push(
          `Dans un référentiel galiléen, la deuxième loi de Newton énonce que la somme vectorielle des forces extérieures appliquées à un système matériel est égale à la dérivée temporelle de sa quantité de mouvement : Σ F⃗ext = dp⃗/dt = d(m·v⃗)/dt. Pour un système à masse constante, cette relation prend la forme canonique : Σ F⃗ext = m · a⃗.`
        );
        paragraphs.push(
          `Le théorème de l'énergie cinétique établit que la variation d'énergie cinétique entre deux états 1 et 2 est égale à la somme des travaux des forces extérieures : ΔEc = Ec₂ - Ec₁ = Σ W₁₋₂(F⃗). Pour une force conservative dérivant d'une énergie potentielle Ep (telle que F⃗ = -∇⃗ Ep), l'énergie mécanique totale Em = Ec + Ep se conserve rigoureusement en l'absence de frottements dissipatifs.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Solide de masse m = 0,50 kg sur un plan incliné d'angle θ = 30°, force de frottement dynamique f = 0,80 N, g = 9,81 m·s⁻².\n- **Formule utilisée :** Deuxième loi de Newton projetée selon l'axe descendant : m·g·sin θ - f = m·a.\n- **Méthode & Calculs intermédiaires :** a = g·sin θ - f/m = (9,81 × sin 30°) - (0,80 / 0,50) = (9,81 × 0,50) - 1,60 = 4,905 - 1,60 = 3,305 m·s⁻².\n- **Résultat final :** Accélération a = 3,31 m·s⁻².\n- **Vérification de cohérence :** Valeur positive (< g·sin 30° = 4,91 m·s⁻²) confirmant le glissement vers le bas freiné par les frottements, unité SI cohérente (m·s⁻²).`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Validation dimensionnelle : Vérification systématique des unités du Système International : [F] = kg·m·s⁻² = N, [W] = N·m = J, [p] = kg·m·s⁻¹. Toute équation doit être homogène.`
          );
        }
      } else if (cNum % 7 === 3) {
        paragraphs.push(
          `Ce chapitre étudie les systèmes oscillants mécaniques et la résonance : ${cleanTitle}. ${focus} Les phénomènes périodiques constituent une pierre angulaire de la modélisation en sciences de l'ingénieur.`
        );
        paragraphs.push(
          `Pour un oscillateur harmonique horizontal constitué d'un solide de masse m fixé à un ressort de raideur k, le bilan des forces selon l'axe horizontal Ox s'écrit -k·x = m·ẍ, soit l'équation différentielle canonique : ẍ + ω₀²·x = 0, où la pulsation propre vaut ω₀ = √(k/m). La période propre des oscillations libres non amorties est T₀ = 2π / ω₀ = 2π·√(m/k).`
        );
        paragraphs.push(
          `En présence d'un fluide exerçant un frottement visqueux f⃗ = -λ·v⃗, l'équation devient ẍ + 2γ·ẋ + ω₀²·x = 0 avec γ = λ/(2m). Selon la valeur de γ par rapport à ω₀, trois régimes sont observés : pseudo-périodique (oscillations amorties de pseudo-période T ≈ T₀), apériodique (retour à l'équilibre sans oscillation) ou critique (retour à l'équilibre le plus rapide sans dépassement).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Pendule élastique : masse m = 0,20 kg, raideur k = 50 N·m⁻¹, élongation initiale x₀ = 4,0 cm = 0,040 m, v₀ = 0 m·s⁻¹.\n- **Formule utilisée :** ω₀ = √(k/m) ; T₀ = 2π / ω₀ ; Em = ½ k·x₀² ; vmax = ω₀·x₀.\n- **Méthode & Calculs intermédiaires :** ω₀ = √(50 / 0,20) = √250 ≈ 15,81 rad·s⁻¹. T₀ = 2π / 15,81 ≈ 0,397 s. Em = 0,5 × 50 × (0,040)² = 0,040 J. vmax = 15,81 × 0,040 ≈ 0,632 m·s⁻¹.\n- **Résultat final :** ω₀ = 15,8 rad·s⁻¹, T₀ = 0,397 s, Em = 40 mJ, vmax = 0,632 m·s⁻¹.\n- **Vérification de cohérence :** ½ m·vmax² = 0,5 × 0,20 × (0,632)² ≈ 0,040 J = Em (conservation de l'énergie mécanique confirmée).`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Phénomène de résonance : Lorsqu'un excitateur périodique impose sa fréquence f, l'oscillateur entre en résonance d'amplitude pour f proche de sa fréquence propre f₀, ce qui entraîne des contraintes mécaniques maximales.`
          );
        }
      } else if (cNum % 7 === 4) {
        paragraphs.push(
          `Ce chapitre aborde l'électromagnétisme et les circuits oscillants RLC : ${cleanTitle}. ${focus} L'interaction entre charges en mouvement et champs magnétiques régit le transport et la conversion d'énergie.`
        );
        paragraphs.push(
          `La loi d'induction de Faraday énonce qu'une variation temporelle du flux magnétique Φ à travers un circuit conducteur fermé engendre une force électromotrice induite : e = -dΦ/dt. Une bobine d'inductance propre L s'oppose aux variations d'intensité par l'apparition d'une tension d'auto-induction uL = L·(di/dt) + r·i.`
        );
        paragraphs.push(
          `Dans un circuit oscillant série comprenant un condensateur de capacité C chargé et une bobine pure L, la loi des mailles donne uC + uL = 0, d'où q/C + L·(d²q/dt²) = 0, soit q̈ + (1/(L·C))·q = 0. La charge q(t) oscille harmoniquement avec la pulsation propre ω₀ = 1/√(L·C). Il y a transfert perpétuel d'énergie entre le champ électrique du condensateur (Ee = ½ q²/C) et le champ magnétique de la bobine (Em = ½ L·i²).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Circuit RLC série : inductance L = 0,10 H, capacité C = 10 µF = 1,0 × 10⁻⁵ F, résistance R = 20 Ω.\n- **Formule utilisée :** f₀ = 1 / (2π·√(L·C)) et facteur de qualité Q = (1/R)·√(L/C).\n- **Méthode & Calculs intermédiaires :** L·C = 0,10 × 10⁻⁵ = 10⁻⁶ s², d'où √(L·C) = 10⁻³ s. f₀ = 1 / (2π × 10⁻³) ≈ 159,2 Hz. Rapport L/C = 0,10 / 10⁻⁵ = 10⁴ Ω², √(L/C) = 100 Ω, donc Q = 100 / 20 = 5,0.\n- **Résultat final :** Fréquence propre f₀ = 159 Hz ; facteur de qualité Q = 5,0 (sans unité).\n- **Vérification de cohérence :** Q > 0,5 confirme un régime faiblement amorti à résonance nette.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Analogie électromécanique : La charge q correspond à la position x, l'intensité i à la vitesse v, l'inductance L à la masse m, et l'inverse de la capacité 1/C à la raideur élastique k du ressort.`
          );
        }
      } else if (cNum % 7 === 5) {
        paragraphs.push(
          `Ce chapitre examine la propagation des ondes et l'optique ondulatoire : ${cleanTitle}. ${focus} La nature ondulatoire de la lumière et du son se manifeste par les phénomènes d'interférences et de diffraction.`
        );
        paragraphs.push(
          `Une onde progressive sinusoïdale se propageant à la célérité c transporte de l'énergie sans transport de matière. Sa double périodicité temporelle T (ou fréquence ν = 1/T) et spatiale λ (longueur d'onde) est régie par la relation fondamentale : λ = c · T = c / ν.`
        );
        paragraphs.push(
          `Dans le dispositif des fentes d'Young séparées d'une distance a et éclairées par une source monochromatique de longueur d'onde λ, deux ondes cohérentes interfèrent sur un écran situé à la distance D. La différence de marche au point d'abscisse x vaut δ = a·x / D. Les franges brillantes correspondent à δ = k·λ (interférences constructives), déterminant un interfrange constant : i = λ · D / a.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Laser He-Ne λ = 632,8 nm = 6,328 × 10⁻⁷ m, écartement des fentes a = 0,20 mm = 2,0 × 10⁻⁴ m, distance écran D = 1,50 m.\n- **Formule utilisée :** Interfrange i = λ · D / a.\n- **Méthode & Calculs intermédiaires :** i = (6,328 × 10⁻⁷ × 1,50) / (2,0 × 10⁻⁴) = 9,492 × 10⁻⁷ / 2,0 × 10⁻⁴ = 4,746 × 10⁻³ m.\n- **Résultat final :** Interfrange i = 4,75 mm (soit 47,5 mm mesurés pour 10 interfranges).\n- **Vérification de cohérence :** [λ·D / a] = (m × m) / m = m : homogénéité vérifiée et échelle millimétrique observable expérimentalement.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Diffraction de Fraunhofer : Lorsqu'une onde traverse une fente d'ouverture a du même ordre de grandeur que λ, elle s'évase d'un demi-angle de diffraction θ ≈ λ / a, confirmant que la propagation rectiligne de l'optique géométrique n'est qu'une approximation aux limites.`
          );
        }
      } else if (cNum % 7 === 6) {
        paragraphs.push(
          `Ce chapitre traite des transformations nucléaires et de la relation d'Einstein : ${cleanTitle}. ${focus} L'exploration du noyau atomique révèle l'origine des énergies de liaison subatomiques.`
        );
        paragraphs.push(
          `Un noyau atomique noté Z^A X est composé de Z protons et N = A - Z neutrons. La masse totale d'un noyau lié est systématiquement inférieure à la somme des masses de ses nucléons constitutifs pris isolément. Ce défaut de masse Δm = [Z·mp + (A - Z)·mn] - m(noyau) correspond à l'énergie de liaison libérée lors de sa formation : Eℓ = Δm · c², selon la relativité restreinte.`
        );
        paragraphs.push(
          `La loi statistique de décroissance radioactive d'un échantillon comportant N₀ noyaux radioactifs instables à t = 0 s s'écrit N(t) = N₀ · e^(-λ·t), où λ est la constante radioactive propre au radionucléide. La demi-vie ou période radioactive t₁/₂ est la durée au bout de laquelle la moitié des noyaux initiaux s'est désintégrée : t₁/₂ = ln 2 / λ ≈ 0,693 / λ.`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Carbone 14 de demi-vie t₁/₂ = 5 730 ans ; activité résiduelle mesurée A(t) = 0,25 · A₀ (soit 25 % de l'activité initiale).\n- **Formule utilisée :** A(t) / A₀ = (½)^(t / t₁/₂).\n- **Méthode & Calculs intermédiaires :** Comme 0,25 = (½)², l'égalité donne (½)^(t / 5730) = (½)², d'où t / 5730 = 2 et t = 2 × 5 730 ans.\n- **Résultat final :** Âge de l'échantillon t = 11 460 ans.\n- **Vérification de cohérence :** Après deux périodes radioactives (2 × 5 730 ans), l'activité est bien divisée par 2² = 4 (25 %).`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Fission et fusion : La courbe d'Aston d'énergie de liaison par nucléon Eℓ/A montre que les noyaux très lourds (U-235) peuvent fissionner et que les noyaux très légers (deutérium, tritium) peuvent fusionner en libérant d'immenses quantités d'énergie.`
          );
        }
      } else {
        // Module 7: Physique quantique
        paragraphs.push(
          `Ce chapitre aborde la dualité onde-corpuscule et la physique quantique : ${cleanTitle}. ${focus} L'échec de la mécanique classique face au rayonnement du corps noir et à l'effet photoélectrique a imposé la quantification de l'énergie.`
        );
        paragraphs.push(
          `En 1900, Max Planck postule que l'énergie des oscillateurs matériels ne varie que par paquets discrets ou quanta : E = n · h · ν, avec h ≈ 6,626 × 10⁻³⁴ J·s. Albert Einstein étend cette hypothèse en 1905 en établissant que la lumière est constituée de corpuscules énergétiques appelés photons, d'énergie cinétique nulle au repos et transportant chacun un quantum E = h·ν = h·c / λ.`
        );
        paragraphs.push(
          `Dans l'effet photoélectrique, l'extraction d'un électron d'une plaque métallique sous illumination exige que l'énergie du photon incident surpasse le travail d'extraction W₀ du matériau : h·ν ≥ W₀ = h·ν₀. L'énergie cinétique maximale de l'électron éjecté obéit à l'équation d'Einstein : Ec,max = h·ν - W₀. Louis de Broglie généralise en 1924 cette dualité à toute particule matérielle en associant une longueur d'onde quantique : λ = h / p = h / (m·v).`
        );
        if (targetParagraphsCount >= 4) {
          paragraphs.push(
            `### Exercice résolu & Correction détaillée\n- **Données :** Cible en césium : W₀ = 2,14 eV (3,43 × 10⁻¹⁹ J), radiation incidente λ = 450 nm = 4,50 × 10⁻⁷ m, h = 6,626 × 10⁻³⁴ J·s, c = 3,00 × 10⁸ m·s⁻¹, me = 9,11 × 10⁻³¹ kg.\n- **Formule utilisée :** E = h·c / λ ; Ec,max = E - W₀ ; v = √(2·Ec,max / me).\n- **Méthode & Calculs intermédiaires :** E = (6,626 × 10⁻³⁴ × 3,00 × 10⁸) / (4,50 × 10⁻⁷) ≈ 4,42 × 10⁻¹⁹ J = 2,76 eV. Puis Ec,max = 2,76 - 2,14 = 0,62 eV = 9,93 × 10⁻²⁰ J. Enfin v = √(2 × 9,93 × 10⁻²⁰ / 9,11 × 10⁻³¹) ≈ 4,67 × 10⁵ m·s⁻¹.\n- **Résultat final :** Ec,max = 9,93 × 10⁻²⁰ J (0,62 eV) et vitesse maximale v ≈ 4,67 × 10⁵ m·s⁻¹.\n- **Vérification de cohérence :** E > W₀ (2,76 eV > 2,14 eV), extraction possible et vitesse non relativiste (v ≪ c) cohérente avec la mécanique classique de l'électron.`
          );
        }
        if (targetParagraphsCount >= 5) {
          paragraphs.push(
            `Synthèse épistémologique : La physique quantique remplace le déterminisme trajectoriel newtonien par une description probabiliste régie par la fonction d'onde de Schrödinger, ouvrant la voie aux semi-conducteurs, aux lasers et à l'informatique moderne.`
          );
        }
      }
      }
    }

    const stemEpigraphs = [
      `« La nature est écrite en langage mathématique. » — Galilée`,
      `« Rien ne se perd, rien ne se crée, tout se transforme. » — Antoine Lavoisier`,
      `« Une théorie physique claire se vérifie d'abord par le calcul et l'expérience. »`,
      `« Mesurer avec précision transforme une intuition en loi scientifique. »`,
      `« Chaque équation résume un rapport constant entre grandeurs observables. »`,
      `« La rigueur scientifique unit la logique formelle au contrôle expérimental. »`,
      `« Observer un phénomène simple révèle souvent des principes universels. »`,
    ];

    const stemScene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: [],
      location: `Schéma didactique : ${cleanTitle}`,
      timeOfDay: 'Lumière blanche de laboratoire',
      atmosphere: 'Précision géométrique et clarté démonstrative',
      actions: focus,
      emotions: 'Concentration intellectuelle',
      imagePrompt: outlineItem.scenePrompt || `Ultra-realistic DSLR photograph of real physics laboratory instruments and experimental setup for ${cleanTitle}, crisp natural daylight`,
      caption: `${cleanTitle}`
    };

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: cleanTitle,
      epigraph: stemEpigraphs[(cNum - 1) % stemEpigraphs.length],
      paragraphs,
      scenes: [stemScene]
    };
  }

  if (category === 'essay_philosophy') {
    const philoModules = [
      {
        epigraph: `« L'angoisse est le vertige de la liberté. » — Søren Kierkegaard`,
        p1: `### Regarder la fissure en face\nAborder « ${spec.exactSubject} » sans faux-fuyant exige de regarder ce moment où les repères habituels cèdent. ${focus} La douleur ou le doute brisent l'illusion d'une maîtrise totale et obligent la conscience à penser par elle-même.`,
        p2: `### L'épreuve de la perte et du tri\nImaginons un lecteur confronté à une perte soudaine ou à un échec prolongé qui rend ses anciens objectifs caducs : au lieu de fuir dans l'agitation, il s'arrête une heure pour distinguer ce qui dépend encore de sa volonté de ce qui lui échappe.`,
        p3: `### Ce qu'enseigne la lucidité philosophique\nD'Arthur Schopenhauer à Søren Kierkegaard, la philosophie montre que cette fêlure n'est pas seulement subie : elle arrache l'être humain à l'automatisme quotidien et fait naître une lucidité nouvelle.`
      },
      {
        epigraph: `« Il faut imaginer Sisyphe heureux dans sa lucidité même. » — Albert Camus`,
        p1: `### Refuser la capitulation intérieure\nFace au silence du monde devant nos attentes de justice ou de clarté, le refus de capituler fonde la dignité humaine. ${focus} Albert Camus nomme révolte lucide cette fermeté qui refuse autant le découragement cynique que les illusions faciles.`,
        p2: `### Mesure et droiture devant l'injustice\nLorsqu'une injustice professionnelle ou personnelle survient sans explication satisfaisante, choisir de répondre avec mesure et droiture plutôt que par amertume manifeste concrètement cette souveraineté intérieure.`,
        p3: `### L'attention vraie selon Simone Weil\nSimone Weil rappelle que traverser l'épreuve sans mensonge dépouille l'esprit de sa vanité et ouvre une capacité d'attention vraie au réel.`
      },
      {
        epigraph: `« Deviens ce que tu es. » — Friedrich Nietzsche`,
        p1: `### Quand les formules toutes faites cèdent\nLorsque les réponses toutes faites s'effondrent, la question n'est plus « pourquoi cela arrive-t-il ? » mais « qu'allons-nous construire à partir de ce fait ? ». ${focus}`,
        p2: `### L'exercice du journal de lucidité\nTenir un journal philosophique de trois lignes chaque soir — fait observé, émotion ressentie, décision choisie — transforme une situation subie en matière de réflexion ordonnée.`,
        p3: `### Forger la valeur dans l'acte\nPour l'existentialisme critique, la valeur d'une vie ne précède pas l'action : elle se forge dans la cohérence concrète des décisions prises sous contrainte.`
      },
      {
        epigraph: `« Le silence intérieur rend audible ce que le bruit masque. »`,
        p1: `### Sortir du tumulte pour juger sainement\nLe tumulte permanent anesthésie la réflexion. ${focus} Se retirer brièvement de l'urgence sociale permet de trier l'essentiel de l'accessoire et d'apaiser les peurs disproportionnées.`,
        p2: `### Vingt minutes de recul hebdomadaire\nConsacrer vingt minutes par semaine sans écran ni distraction à relire ses choix récents éclaire souvent davantage qu'une accumulation de conseils extérieurs.`,
        p3: `### La citadelle du jugement stoïcien\nÉpictète et Marc Aurèle rappelaient déjà que la tranquillité de l'esprit repose sur le calme jugement porté sur les événements, bien plus que sur les événements eux-mêmes.`
      },
      {
        epigraph: `« Le visage d'autrui nous appelle à la responsabilité. » — Emmanuel Lévinas`,
        p1: `### La fragilité comme ouverture à l'autre\nEmmanuel Lévinas montre que la vulnérabilité reconnue brise l'enfermement sur soi. ${focus} Comprendre sa propre fragilité rend immédiatement plus attentif à celle d'autrui.`,
        p2: `### L'éthique concrète de la présence\nÉcouter sans juger un proche qui traverse une difficulté — sans chercher à tout régler par des formules toutes faites — incarne cette éthique concrète de la présence.`,
        p3: `### De la compassion au respect effectif\nLa compassion authentique ne naît pas d'un sentiment flou mais du respect concret de l'autre dans son épreuve.`
      },
      {
        epigraph: `« Créer du sens au cœur du tragique demeure la victoire de l'esprit. »`,
        p1: `### Transformer l'obstacle en fécondité\nFriedrich Nietzsche évoquait l'amor fati : non pas aimer la douleur pour elle-même, mais refuser qu'elle demeure stérile. ${focus}`,
        p2: `### Transmettre et bâtir à partir du vécu\nTransformer une expérience difficile en transmission écrite, en projet utile ou en accompagnement d'autres personnes redonne une direction tangible au vécu.`,
        p3: `### Disciplines de reconstruction\n- Formulez clairement l'enseignement pratique tiré d'une difficulté passée.\n- Transformez une plainte récurrente en objectif concret et mesurable.`
      },
      {
        epigraph: `« La paix intérieure est une lucidité habitée, non une fuite hors du monde. »`,
        p1: `### La sérénité au cœur de l'incertain\nAu terme de cette méditation sur « ${spec.exactSubject} », la paix ne signifie pas l'absence de tempête, mais la stabilité intérieure face à l'incertitude. ${focus}`,
        p2: `### Trois repères quotidiens d'équilibre\nCommencer chaque journée en distinguant un engagement prioritaire, une limite saine à poser et un motif sincère de gratitude ancre la philosophie dans le réel.`,
        p3: `### Tenir la ligne sans raidissement\n- Accepter le réel sans résignation passive.\n- Agir avec justesse à sa mesure exacte.\n- Cultiver la bienveillance envers soi et envers autrui.`
      },
      {
        epigraph: `« Connais-toi toi-même avant de juger la cité tout entière. » — Socrate`,
        p1: `### Problématique\nSocrate rappelle qu'une existence non examinée cède vite aux préjugés collectifs. ${focus} Interroger ses propres certitudes demande davantage de courage que de réfuter celles du voisin.`,
        p2: `### Exemple concret\nAvant de trancher un désaccord vif au travail ou en famille, demandez sincèrement à votre interlocuteur : « Qu'est-ce qui te fait penser cela exactement ? » Cette question simple dissipe la moitié des malentendus.`,
        p3: `### Analyse\nLe doute constructif ne paralyse pas l'action ; il l'éclaire en écartant les opinions hâtives.`
      },
      {
        epigraph: `« C'est moi que je peins, avec mes contradictions ordinaires. » — Michel de Montaigne`,
        p1: `### Problématique\nMichel de Montaigne inaugure une sagesse incarnée qui refuse l'arrogance dogmatique. ${focus} Accueillir sa propre fragilité humaine évite de devenir dur envers les faiblesses d'autrui.`,
        p2: `### Exemple concret\nEn notant sans emphase les petits écarts entre vos principes du matin et vos humeurs du soir, vous découvrez vos vrais ressorts intérieurs sans vous condamner.`,
        p3: `### Analyse\nLa modération lucide protège l'esprit des passions excessives et rend la compagnie humaine plus douce.`
      },
      {
        epigraph: `« Penser ce que nous faisons demeure le premier rempart moral. » — Hannah Arendt`,
        p1: `### Problématique\nHannah Arendt souligne que la perte de pensée critique ouvre la voie aux conformismes aveugles. ${focus} Maintenir un jugement personnel vivant constitue un devoir éthique permanent.`,
        p2: `### Exemple concret\nLorsque tout un groupe adopte une conclusion séduisante mais injuste par simple paresse, prendre trente secondes pour poser une objection calme change souvent l'issue de la réunion.`,
        p3: `### Analyse\nLa conscience morale s'entretient chaque jour par l'attention portée aux conséquences réelles de nos gestes.`
      },
      {
        epigraph: `« La prudence pratique relie la règle générale au cas particulier. » — Aristote`,
        p1: `### Problématique\nAristote distingue la théorie abstraite de la phronesis, cette intelligence du moment opportun. ${focus} Savoir appliquer une règle juste dépend toujours des circonstances concrètes.`,
        p2: `### Exemple concret\nEntre la témérité irréfléchie et l'inaction craintive devant un choix difficile, la justesse consiste à mesurer les forces disponibles puis à poser le geste proportionné.`,
        p3: `### Analyse\nOn devient juste en accomplissant patiemment des actes justes, plutôt qu'en accumulant des définitions.`
      },
      {
        epigraph: `« Ne pas se moquer, ne pas s'indigner, mais comprendre. » — Baruch Spinoza`,
        p1: `### Problématique\nBaruch Spinoza montre que la colère et la crainte diminuent dès qu'on analyse leurs causes objectives. ${focus} La connaissance claire dissout peu à peu la servitude émotionnelle.`,
        p2: `### Exemple concret\nAu lieu d'entretenir une rancœur stérile après une parole blessante, identifiez les peurs ou contraintes qui ont motivé l'autre personne : votre calme intérieur revient aussitôt.`,
        p3: `### Analyse\nPasser de la réaction passive à la compréhension lucide augmente directement la liberté intérieure.`
      }
    ];
    const pMod = philoModules[(cNum - 1) % philoModules.length];
    paragraphs.push(pMod.p1, pMod.p2, pMod.p3);
    if (targetParagraphsCount >= 4) {
      paragraphs.push(`Question d'approfondissement (volet ${cNum}) : quel geste concret pouvez-vous accomplir dès aujourd'hui pour aligner vos idées et vos actes sur « ${cleanTitle} » ?`);
    }

    const philoScene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: [],
      location: `Méditation visuelle : ${cleanTitle}`,
      timeOfDay: 'Pénombre contemplative et faisceau de lumière dorée',
      atmosphere: 'Gravité sereine et profondeur métaphysique',
      actions: focus,
      emotions: 'Éveil philosophique et paix intérieure',
      imagePrompt: outlineItem.scenePrompt || `Ultra-realistic real-life 35mm photograph of a quiet stone library desk bathed in golden late-afternoon window light for ${cleanTitle}, crisp focus`,
      caption: `${cleanTitle}`
    };

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: cleanTitle,
      epigraph: pMod.epigraph,
      paragraphs,
      scenes: [philoScene]
    };
  }

  if (category === 'children_tale') {
    const isDogAndDonkey = /chien|âne/i.test(`${spec.exactSubject} ${cleanTitle}`);
    if (!isDogAndDonkey) {
      const built = buildTopicGroundedChapterContent({
        category: 'children_tale',
        exactSubject: spec.exactSubject,
        cleanTitle,
        focus,
        cNum,
        totalChapters,
        targetParagraphsCount,
        audienceLevel: spec.audienceLevel,
        characters,
        researchDossier,
      });
      return {
        id: `chap-${cNum}`,
        number: cNum,
        title: polishFrenchEditorialText(cleanTitle),
        epigraph: built.epigraph,
        paragraphs: built.paragraphs,
        scenes: [{ ...built.scene, imagePrompt: outlineItem.scenePrompt || built.scene.imagePrompt }],
      };
    }

    const char1 = characters[0]?.name || 'Barnabé le Chien';
    const char2 = characters[1]?.name || 'Gédéon l’Âne';
    const taleModules = [
      {
        epigraph: `« On a souvent besoin d'un plus petit que soi. » — Jean de La Fontaine`,
        p1: `Ce matin-là, au bout du grand pré ensoleillé, ${char1} trottinait avec vivacité, les oreilles dressées, tandis que ${char2} avançait d'un pas calme sous son bât de bois. ${focus}`,
        p2: `— Dis-moi, Gédéon, aboya gaiement ${char1} en sautant par-dessus une flaque claire, ne sens-tu pas cette brise qui annonce une belle journée sur la route ? ${char2} secoua doucement ses longues oreilles et répondit : « Courir vite amuse les yeux, jeune ami, mais savoir où poser ses sabots garantit d'arriver entier. »`,
        p3: `Chacun apportait déjà ce qui manquait à l'autre : l'œil vif du chien pour repérer les cailloux pointus et le pas patient de l'âne pour porter les provisions sans faiblir.`
      },
      {
        epigraph: `« Qui marche avec mesure franchit les plus hautes crêtes. »`,
        p1: `Sur le sentier pierreux des collines, le vent frais balayait les herbes hautes pour cette étape dédiée à ${cleanTitle}. ${focus}`,
        p2: `Devant une montée glissante où les petites pattes de ${char1} dérapaient sans prise, ${char2} s'arrêta aussitôt et se plaça contre le talus : « Marche juste derrière moi, Barnabé ! Mes sabots tracent deux marches solides dans l'argile. » En quelques instants, tous deux atteignirent le sommet ensemble.`,
        p3: `Sous le grand pin qui couronnait la côte, ils partagèrent une gourde d'eau fraîche en admirant la vallée dorée.`
      },
      {
        epigraph: `« Partager son peu le rend suffisant pour deux. »`,
        p1: `À l'heure chaude de midi, les deux compagnons firent halte près d'un muret de pierre sèche à l'ombre d'un vieux figuier. ${focus}`,
        p2: `${char2} sortit du bât deux galettes d'avoine et une poignée d'herbes parfumées, puis coupa la plus belle moitié pour son ami : « Tiens, Barnabé, tu as couru deux fois plus de distance que moi pour guetter les virages ! » Touché, ${char1} alla cueillir des mûres mûres au bord du buisson pour remercier son compagnon.`,
        p3: `Le repas modeste prit un goût de fête tant l'attention mutuelle rendait l'étape légère.`
      },
      {
        epigraph: `« Le courage grandit quand la vigilance veille sur l'amitié. »`,
        p1: `Quand le soleil descendit derrière les grands chênes, la forêt s'assombrit d'un coup pour l'épisode de ${cleanTitle}. ${focus}`,
        p2: `Deux silhouettes furtives surgirent près d'un fourré en lorgnant le sac de grain. Sans trembler, ${char1} bondit devant son ami avec un aboiement clair et grave qui résonna dans toute la clairière, pendant que ${char2} frappait fermement le sol de son sabot. Les rôdeurs détalèrent aussitôt entre les fougères.`,
        p3: `« Quelle équipe nous faisons ! » souffla ${char2} en effleurant affectueusement le museau de son brave gardien.`
      },
      {
        epigraph: `« La patience apaise même les rivières tumultueuses. »`,
        p1: `Au fond du vallon grondait un ruisseau gonflé par les pluies de la veille, rendant le passage délicat. ${focus}`,
        p2: `« L'eau est trop rapide pour moi », couina ${char1} devant les remous blancs. Sans hésiter, ${char2} lui fit signe de grimper entre les paniers du bât, puis entra lentement dans le courant en tâtant chaque pierre plate du bout du sabot avant d'avancer.`,
        p3: `Arrivés sur l'autre rive sans une éclaboussure de trop, ils se secouèrent gaiement sous les applaudissements d'un écureuil curieux.`
      },
      {
        epigraph: `« L'accueil le plus doux récompense la fidélité du chemin. »`,
        p1: `Les lanternes chaleureuses du village brillèrent enfin au détour du dernier virage pour ${cleanTitle}. ${focus}`,
        p2: `Sur la place pavée, les marchands et les enfants entourèrent aussitôt les deux voyageurs. « Soyez les bienvenus, braves compagnons ! » s'écria le vieux boulanger en admirant les sacs arrivés intacts, tandis que tous caressaient affectueusement ${char1} qui n'avait jamais quitté ${char2} d'une semelle.`,
        p3: `Une bonne botte de foin doré et une écuelle bien garnie les attendaient sous le préau accueillant de l'auberge.`
      },
      {
        epigraph: `« L'amitié vraie transforme deux forces différentes en un même élan. »`,
        p1: `Sous le ciel étoilé de la nuit paisible, ${char1} et ${char2} s'installèrent côte à côte dans la paille tiède pour contempler la lune ronde. ${focus}`,
        p2: `— Vois-tu, Barnabé, murmura ${char2} avec douceur, certains pensaient qu'un âne tranquille et un chien vif ne s'accorderaient jamais. Pourtant, sans ton courage ni ma patience, aucun de nous n'aurait réussi seul. ${char1} posa la tête contre son ami : « Demain encore, nous marcherons ensemble ! »`,
        p3: `Morale de l'histoire : accueillir la qualité de l'autre sans mépriser sa différence fait traverser toutes les routes.`
      }
    ];
    const tMod = taleModules[(cNum - 1) % taleModules.length];
    paragraphs.push(tMod.p1, tMod.p2, tMod.p3);
    if (targetParagraphsCount >= 4) {
      paragraphs.push(`Souvenir de cette étape (${cleanTitle}) : les deux compagnons inscrivent ce moment d'entraide dans leur longue route commune.`);
    }

    const taleScene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: [char1, char2],
      location: `Conte illustré : ${cleanTitle}`,
      timeOfDay: 'Lumière dorée de fin d\'après-midi',
      atmosphere: 'Chaleur, poésie et complicité animale',
      actions: focus,
      emotions: 'Amitié sincère et confiance',
      imagePrompt: outlineItem.scenePrompt || `Ultra-realistic candid real-life 35mm photograph of a golden dog and a grey donkey walking side by side on a sunlit rural dirt path, natural daylight`,
      caption: `${cleanTitle}`
    };

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: cleanTitle,
      epigraph: tMod.epigraph,
      paragraphs,
      scenes: [taleScene]
    };
  }

  if (category === 'fiction_novel') {
    const exactSubj = spec.exactSubject || 'la quête ancestrale';
    const isBrumeFantasy = /brume|artefact|sanctuaire|citadelle/i.test(`${exactSubj} ${cleanTitle}`);
    if (!isBrumeFantasy) {
      const built = buildTopicGroundedChapterContent({
        category: 'general_novel',
        exactSubject: exactSubj,
        cleanTitle,
        focus,
        cNum,
        totalChapters,
        targetParagraphsCount,
        audienceLevel: spec.audienceLevel,
        characters,
        researchDossier,
      });
      return {
        id: `chap-${cNum}`,
        number: cNum,
        title: polishFrenchEditorialText(cleanTitle),
        epigraph: built.epigraph,
        paragraphs: built.paragraphs,
        scenes: [{ ...built.scene, imagePrompt: outlineItem.scenePrompt || built.scene.imagePrompt }],
      };
    }
    if (cNum === 1) {
      paragraphs.push(
        `La brume d'octobre s'étirait sur les crêtes rocheuses lorsque la silhouette émergea de l'ombre des grands pins centenaires. Ce premier acte ouvrait le voile sur ${cleanTitle}, plongeant le lecteur au cœur même de l'univers de « ${exactSubj} ». Rien dans le calme trompeur de la vallée ne laissait présager la rupture soudaine qui allait bouleverser l'équilibre des royaumes connus.`
      );
      paragraphs.push(
        `Entre ses mains gantées de cuir usé, le reliquat d'artefact gravé émettait une pulsation lumineuse subtile, presque imperceptible, semblable au battement de cœur régulier d'un géant endormi sous la terre. Les anciens érudits avertissaient depuis des générations que réveiller les fragments du passé exigeait un tribut dont nulle âme ne pouvait mesurer le prix à l'avance.`
      );
      paragraphs.push(
        `Au bas du versant escarpé, les premiers feux du campement scintillaient à travers les feuillages sombres. Il fallait choisir sans trembler : rebrousser chemin et feindre l'ignorance, ou franchir le torrent rugissant et affronter l'inconnu qui s'ouvrait au-delà des falaises. Le silence de la nuit fut soudain déchiré par un bruissement vif dans les taillis environnants.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Une voix rauque s'éleva alors de l'obscurité, ni tout à fait hostile ni tout à fait rassurante : « Tu portes avec toi ce que mille souverains ont cherché en vain à travers les âges. Crois-tu vraiment pouvoir échapper à la garde de ceux qui traquent la lueur du sanctuaire oublié ? »`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `Le pas franchi ne permettait plus aucun retour en arrière. La quête venait de commencer pour de bon, scellée par le serment des étoiles silencieuses veillant sur la destinée du voyageur.`
        );
      }
    } else if (cNum === 2) {
      paragraphs.push(
        `Ce deuxième acte plonge au cœur des périls et des révélations inattendues : ${cleanTitle}. ${focus} Les passages souterrains creusés sous la vieille forteresse résonnaient de l'écho étouffé de leurs pas prudents, tandis que l'air se chargeait d'une odeur de cendre et d'ozone magique.`
      );
      paragraphs.push(
        `Chaque dalle usée racontait l'histoire tragique d'empires déchus, de serments brisés et d'alliances trahies dans le secret des cryptes. Les torches crépitantes projetaient des ombres dansantes sur les bas-reliefs gravés de runes séculaires, révélant des cartes stellaires oubliées de tous les astronomes modernes.`
      );
      paragraphs.push(
        `« Regarde cette inscription effacée, murmura le guide d'une voix basse en effleurant la pierre glacée. Elle prévient que le gardien ne dort jamais du même sommeil que les mortels et qu'aucun intrus ne traverse ces seuils sans éveiller le jugement des anciens. » Un grondement sourd, venu des tréfonds du gouffre, confirma tragiquement la véracité de l'avertissement.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `L'acier des lames étincela dans l'obscurité alors que la première silhouette masquée fondait sur eux depuis les corniches supérieures. Le combat fut bref, féroce et révélateur : leurs poursuivants ne cherchaient pas seulement à les anéantir, mais à s'emparer de l'artefact avant l'alignement des lunes jumelles.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `Le souffle court et les vêtements maculés par la poussière des ruines millénaires, ils franchirent in extremis la lourde herse de fer avant qu'elle ne retombe dans un fracas métallique assourdissant.`
        );
      }
    } else if (cNum === 3) {
      paragraphs.push(
        `Ce troisième acte précipite les héros dans la discorde et la trahison inattendue : ${cleanTitle}. ${focus} À l'abri précaire d'une gorge encaissée battue par les vents glacés, les masques tombèrent enfin au grand jour.`
      );
      paragraphs.push(
        `L'allié que le voyageur croyait indéfectible révéla ses véritables desseins : ce n'était point la protection du royaume qu'il convoitait, mais la puissance brute enclose dans le noyau de l'artefact. « Tu ne comprends rien à l'ordre du monde, cracha-t-il les yeux dévorés par une lueur fiévreuse. Sans domination sans partage, la concorde n'est qu'une fable pour enfants naïfs ! »`
      );
      paragraphs.push(
        `Le duel s'engagea dans le fracas de l'acier contre la roche nue. Chaque coup porté résonnait comme le deuil d'une confiance perdue à jamais. Blessé mais refusant de céder le reliquat sacré aux ténèbres de l'ambition, le protagoniste dut faire le choix déchirant de rompre les liens du serment pour préserver l'avenir des innocents.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Un éboulement providentiel provoqué par le choc magique sépara les deux belligérants, laissant le voyageur seul face à l'immensité hostile des Terres Interdites qui s'étendaient à perte de vue.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `Pansant ses plaies à la lueur blafarde du crépuscule, il comprit que le chemin le plus escarpé était désormais celui de la solitude vigilante.`
        );
      }
    } else if (cNum === 4) {
      paragraphs.push(
        `Ce quatrième acte marque l'entrée dans le sanctuaire des origines : ${cleanTitle}. ${focus} Franchissant les portes cyclopéennes taillées à même le roc noir d'une chaîne volcanique éteinte, le souffle du voyageur se suspendit devant la majesté du sanctuaire millénaire.`
      );
      paragraphs.push(
        `Au centre d'une vaste nef baignée d'une lueur azurée irréelle flottait l'autel de cristal d'où émanait la trame originelle du monde. C'était ici que reposait la clé permettant d'unir les fragments épars ou de consumer à jamais la réalité dans un brasier cosmique. Pour accéder à la tribune sacrée, il ne suffisait pas de posséder une force herculéenne, mais de triompher des visions trompeuses suscitées par ses propres remords.`
      );
      paragraphs.push(
        `L'esprit du Gardien ancestral se matérialisa dans un bruissement semblable au ressac d'une mer primordiale : « Tu as bravé les trahisons du monde mortel, jeune âme. Mais es-tu prêt à abandonner ta propre gloire pour devenir le simple veilleur d'une paix silencieuse ? »`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Sans hésiter, le voyageur déposa ses armes au pied de l'autel, n'offrant que la loyauté pure de son cœur en hommage à la mémoire de ceux qui étaient tombés pour lui ouvrir la voie.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `Les sceaux de cristal réagirent aussitôt par un carillon cristallin sublime, reconnaissant la légitimité du prétendant et dissipant les spectres du doute.`
        );
      }
    } else if (cNum === 5) {
      paragraphs.push(
        `Ce cinquième acte déchaîne l'orage paroxystique de la confrontation finale : ${cleanTitle}. ${focus} Mais les forces de l'ombre n'avaient pas renoncé à leur proie : l'armée des spectres et leur maître déchu assiégeaient déjà les remparts extérieurs de la haute citadelle.`
      );
      paragraphs.push(
        `Le choc des volontés fut titanesque. Sous un ciel déchiré par des éclairs d'indigo et de sang, les décharges d'énergie pure ébranlèrent les fondations mêmes de la montagne sacrée. Face à l'ennemi juré galvanisé par le désespoir, chaque seconde devint un combat acharné pour maintenir la barrière de protection qui préservait le royaume de la ruine totale.`
      );
      paragraphs.push(
        `Dans un élan de bravoure suprême, alliant la puissance de l'artefact harmonisé à la lucidité de son serment, le protagoniste canalisa l'onde régénératrice du sanctuaire, frappant au cœur même de la corruption et brisant le nexus maléfique en une onde de choc lumineuse aveuglante.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Le cri de défaite du félon se perdit dans le grondement du tonnerre alors que la forteresse ténébreuse s'effondrait sur elle-même, engloutie par l'abîme qu'elle avait elle-même creusé.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `Le silence retomba enfin sur le champ de ruines, laissant place à la rumeur apaisée du vent balayant les cendres du passé.`
        );
      }
    } else {
      paragraphs.push(
        `Le dénouement s'ouvre sur une aurore de paix et d'éternité retrouvée : ${cleanTitle}. ${focus} Au-dessus des crêtes autrefois menaçantes, la première clarté d'un jour nouveau dissipait enfin les brumes ancestrales qui avaient si longtemps obscurci les vallées humaines.`
      );
      paragraphs.push(
        `Les peuples des royaumes voisins, voyant s'élever la colonne de lumière pure depuis le sanctuaire, comprirent que le joug de la peur venait d'être anéanti. Les cloches des cités lointaines sonnèrent à toute volée pour célébrer le retour de l'équilibre et le triomphe de la vie sur le néant.`
      );
      paragraphs.push(
        `Le héros solitaire, refusant les couronnes et les honneurs éphémères de la foule, reprit la route des plateaux baignés par la brise matinale. La véritable victoire ne résidait pas dans les trophées conquis, mais dans la sérénité d'un monde où chaque enfant pouvait désormais grandir sans craindre l'obscurité de la nuit.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Et lorsque les ménestrels chantent aujourd'hui la ballade du Gardien des Brumes, ils rappellent que le courage véritable naît au moment exact où l'on choisit de protéger plus grand que soi-même.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `Le roman se referme sur cette certitude lumineuse gravée dans le roc des âges : tant qu'une âme pure veille sur la flamme, nulle ombre ne saurait éteindre l'espérance du monde.`
        );
      }
    }

    const novelScene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: ['Le Protagoniste'],
      location: `Scène romanesque : ${cleanTitle}`,
      timeOfDay: 'Crépuscule dramatique',
      atmosphere: 'Mystère, tension narrative et souffle épique',
      actions: focus,
      emotions: 'Intensité dramatique',
      imagePrompt: outlineItem.scenePrompt || `Ultra-realistic live-action 35mm DSLR photograph capturing ${cleanTitle}, real rugged forest and stone cliff atmosphere at dusk, authentic lighting, NOT 3D CGI`,
      caption: `${cleanTitle}`
    };

    const novelEpigraphs = [
      `« Il n'est point de nuit si noire qui ne trouve son aurore. »`,
      `« Chaque seuil franchi dans l'ombre exige un prix que nul ne connaît d'avance. »`,
      `« La vérité trahie pèse plus lourd que la lame d'un ennemi déclaré. »`,
      `« Les sanctuaires anciens n'ouvrent leurs portes qu'à ceux qui déposent leur orgueil. »`,
      `« Au cœur de la tempête, la loyauté demeure l'unique boussole intacte. »`,
      `« La victoire véritable consiste à préserver la lumière plutôt qu'à conquérir un trône. »`,
    ];

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: cleanTitle,
      epigraph: novelEpigraphs[(cNum - 1) % novelEpigraphs.length],
      paragraphs,
      scenes: [novelScene]
    };
  }

  const cleanSubject = spec.exactSubject;

  if (category === 'expose_presentation') {
    const built = buildTopicGroundedChapterContent({
      category: 'expose_presentation',
      exactSubject: cleanSubject,
      cleanTitle,
      focus,
      cNum,
      totalChapters,
      targetParagraphsCount,
      audienceLevel: spec.audienceLevel,
      characters,
      researchDossier,
    });

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: polishFrenchEditorialText(cleanTitle),
      epigraph: built.epigraph,
      paragraphs: built.paragraphs,
      scenes: [{ ...built.scene, imagePrompt: outlineItem.scenePrompt || built.scene.imagePrompt }],
    };
  }

  // Practical Business / Social Media Virality / General Topic
  const isSocialViral = spec.isSocialViral || /tiktok|virali|reels|shorts|créateur|hook/i.test(cleanSubject);

  if (isSocialViral) {
    // HIGH-VALUE PRACTICAL CONTENT FOR TIKTOK & SHORT-FORM VIDEO (ZERO JARGON / ZERO HYPE)
    if (cNum === 1) {
      paragraphs.push(
        `### Comment l'algorithme teste les premières secondes\nContrairement aux plateformes centrées uniquement sur le nombre d'abonnés, TikTok teste chaque nouvelle vidéo auprès d'un premier échantillon de spectateurs sur la page Pour Toi (FYP). Lorsque les utilisateurs regardent la vidéo jusqu'au bout et interagissent naturellement (enregistrement en favoris, commentaire constructif, partage), la diffusion s'élargit palier après palier pour soutenir une portée progressive et durable.`
      );
      paragraphs.push(
        `### Éviter le décrochage initial\nDès les premières secondes, l'utilisateur décide s'il reste ou s'il fait défiler l'écran. Une introduction vague du type « Bonjour à tous, aujourd'hui on se retrouve pour... » fait perdre la majorité des spectateurs avant même le cœur du sujet. Aller droit au but avec une question précise, une mise en situation réelle ou un constat chiffré respecte le temps du public et améliore nettement la rétention.`
      );
      paragraphs.push(
        `### Illustration en situation réelle\nAu lieu de dire « Dans cette vidéo je vais vous parler d'organisation », commencez par : « Voici comment j'ai réduit ma liste de tâches du matin à trois priorités claires en dix minutes. » Le spectateur sait tout de suite de quoi il s'agit et pourquoi rester.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Les enregistrements (saves) et les partages pèsent lourd dans les statistiques parce qu'ils montrent qu'un spectateur juge votre explication assez utile pour la conserver ou l'envoyer à un proche.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `### Ajustements immédiats sur vos prochains tournages\n- Remplacez les salutations d'introduction par votre idée principale dès la première phrase.\n- Vérifiez le taux de rétention à 3 secondes dans vos données Analytics pour repérer ce qui retient réellement votre audience.\n- Concevez chaque vidéo autour d'une seule promesse honnête tenue jusqu'à la fin.`
        );
      }
    } else if (cNum === 2) {
      paragraphs.push(
        `### Anatomie d'une accroche crédible\nUne accroche efficace n'est ni un piège ni une promesse excessive : c'est une phrase claire qui annonce immédiatement à qui s'adresse la vidéo, quel problème concret elle éclaire et quelle piste réaliste elle propose.`
      );
      paragraphs.push(
        `### Cinq formulations prêtes à adapter\nVoici cinq structures d'accroches claires à adapter selon votre domaine :\n- L'erreur fréquente : « Si vous débutez sur [sujet], évitez cette habitude qui ralentit vos progrès. »\n- Le contraste réaliste : « On conseille souvent [méthode A], alors que dans la pratique [méthode B] reste plus simple à tenir. »\n- L'objectif daté : « Comment j'ai structuré [projet concret] en [durée réaliste], étape par étape. »\n- L'exemple pris sur le vif : « Regardez ce détail sur [objet ou écran] : voici pourquoi ça bloque la lecture. »\n- La question directe : « Vous hésitez entre [option 1] et [option 2] ? Voici comment trancher en 30 secondes. »`
      );
      paragraphs.push(
        `### Cohérence entre l'ouverture et le propos\nDoublez toujours la phrase orale d'un court titre lisible en haut de l'écran. Veillez surtout à honorer la promesse de votre accroche dans les dix secondes suivantes : une accroche trompeuse déçoit le spectateur et nuit durablement à la confiance envers vos publications.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Conservez un carnet personnel de 30 accroches claires observées dans votre domaine et reformulez leur logique avec vos propres mots sans jamais copier mot pour mot.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `### Tests de validation avant mise en ligne\n- Rédigez trois variantes d'ouverture avant de choisir la plus directe et la plus fidèle au contenu.\n- Supprimez les superlatifs exagérés au profit d'un bénéfice concret et vérifiable.\n- Relisez vos textes à voix haute pour vérifier qu'ils sonnent naturellement.`
        );
      }
    } else if (cNum === 3) {
      paragraphs.push(
        `### Charpente rythmique d'une vidéo de 30 à 60 secondes\nUn format court entre 30 et 60 secondes gagne en clarté lorsqu'il suit quatre temps simples : de 0 à 3 secondes l'accroche, de 3 à 10 secondes la mise en contexte concrète, de 10 à 45 secondes le cœur de l'explication en trois points maximum, puis la conclusion directe entre 45 et 60 secondes.`
      );
      paragraphs.push(
        `### Ancrer le propos entre la troisième et la dixième seconde\nEntre la troisième et la dixième seconde, illustrez votre propos par un cas tangible : une capture d'écran, un carnet de notes ou une courte démonstration pratique. Le spectateur comprend immédiatement que la vidéo lui apporte des repères applicables.`
      );
      paragraphs.push(
        `### Modèle de script condensé en quarante-cinq secondes\nPour un tutoriel de 45 secondes : « Point 1 : préparez votre plan en trois lignes. Point 2 : filmez en lumière naturelle. Point 3 : relisez vos sous-titres avant de publier. » Chaque point tient en deux phrases courtes, sans digression ni phrase de remplissage.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Terminez par une chute claire qui reprend l'idée de départ de façon fluide : le spectateur repart avec un repère mémorisable qu'il peut facilement appliquer dès son prochain essai.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `### Discipline d'écriture et débit de parole\n- Limitez chaque vidéo à une idée principale et trois étapes courtes.\n- Supprimez les tics de langage (« en fait », « du coup ») lors de la relecture du texte.\n- Lisez votre script chronomètre en main : visez 120 à 140 mots pour une minute de parole posée.`
        );
      }
    } else if (cNum === 4) {
      paragraphs.push(
        `### Maintenir l'attention visuelle sur petit écran\nSur mobile, un plan immobile trop long fatigue vite le regard. Sans multiplier les effets tapageurs, appliquez un changement visuel régulier toutes les 2,5 secondes environ : alternez plan principal face caméra, léger recadrage sur l'idée clé et visuel d'illustration pertinent.`
      );
      paragraphs.push(
        `### Lisibilité silencieuse et équilibre sonore\nBeaucoup d'utilisateurs consultent TikTok dans les transports ou dans un lieu calme avec le son baissé. Intégrez un sous-titrage clair et relu sans faute d'orthographe au centre de la zone sûre, et veillez à ce que la voix parlée reste parfaitement audible au-dessus d'une musique de fond discrète.`
      );
      paragraphs.push(
        `### Balises visuelles en trois temps\nSi vous présentez une méthode en trois étapes, affichez un repère chiffré à l'écran à chaque nouvelle étape (« Étape 1 », « Étape 2 », « Étape 3 ») accompagné d'une coupe nette pour éviter les blancs inutiles.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `La sobriété visuelle sert votre propos : lorsque le spectateur comprend sans effort ce qu'il voit et lit, le taux de complétion augmente naturellement.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `### Réglages simples de prise de vue et de montage\n- Placez-vous face à une fenêtre ou une lumière douce plutôt qu'à contre-jour.\n- Rapprochez le micro pour éviter l'écho de la pièce et gardez la musique en retrait.\n- Coupez les hésitations et vérifiez l'orthographe de chaque ligne de sous-titrage avant l'export.`
        );
      }
    } else if (cNum === 5) {
      paragraphs.push(
        `### Pourquoi les injonctions multiples font fuir en fin de vidéo\nInutile de réciter une longue liste d'ordres en fin de vidéo (« likez, abonnez-vous, partagez, commentez »). Cet enchaînement automatique pousse souvent le spectateur à passer à la vidéo suivante avant la dernière seconde.`
      );
      paragraphs.push(
        `### Formuler une invitation sobre et utile\nChoisissez un seul appel à l'action en lien direct avec la vidéo : « Enregistrez cette liste pour votre prochain tournage » pour un guide pratique, ou « Dites-moi en commentaire quelle étape vous pose le plus de question » pour ouvrir un échange sincère.`
      );
      paragraphs.push(
        `### Transformer les commentaires en sujets concrets\nLorsqu'un abonné pose une question pertinente en commentaire, répondez-lui par écrit puis créez une courte vidéo explicative dédiée : vous montrez que vous écoutez votre public tout en traitant un besoin réel.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Un dialogue respectueux dans les commentaires prolonge la durée de vie d'une publication et vous indique exactement quels sujets approfondir ensuite.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `### Entretien de la conversation après publication\n- Répondez avec attention aux premières questions reçues après la publication.\n- Évitez les injonctions artificielles et restez transparent dans vos réponses.\n- Mesurez ce qui aide réellement votre audience plutôt que de courir après des chiffres vides.`
        );
      }
    } else {
      paragraphs.push(
        `### Produire par lots sans s'épuiser sur sept jours\nPublier régulièrement sur 7 jours demande une méthode réaliste plutôt qu'une course effrénée. Utilisez la production par lots (batching) : consacrez un créneau précis à noter cinq questions fréquentes de votre public, rédigez vos scripts d'un trait, puis filmez vos séquences en une seule session calme.`
      );
      paragraphs.push(
        `### Lire les courbes de rétention avec discernement\nSi le public décroche avant 3 secondes, améliorez la clarté de l'accroche et du premier plan. Si la baisse arrive vers 15 secondes, resserrez l'explication et ajoutez un exemple concret. Si la vidéo est vue jusqu'au bout mais peu partagée, demandez-vous quel conseil pratique y manquait.`
      );
      paragraphs.push(
        `### Journal de bord minimaliste de progression\nNotez dans un tableau personnel sobre : le sujet choisi, le type d'accroche utilisée, la rétention à 3 secondes et le nombre d'enregistrements. Après quelques semaines, vous verrez clairement quels formats aident le plus vos lecteurs.`
      );
      if (targetParagraphsCount >= 4) {
        paragraphs.push(
          `Aucune méthode ne garantit un succès immédiat du jour au lendemain : la progression repose sur la clarté du propos, l'écoute du public et une pratique régulière.`
        );
      }
      if (targetParagraphsCount >= 5) {
        paragraphs.push(
          `### Feuille de route hebdomadaire reproductible\n- Jours 1 et 2 : listez 5 problèmes concrets de votre audience et rédigez 5 scripts courts.\n- Jour 3 : tournez et montez vos vidéos avec un sous-titrage relu mot à mot.\n- Jours 4 à 7 : publiez à un rythme tenable, répondez aux commentaires et ajustez calmement la suite.`
        );
      }
    }

    const viralScene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: 1,
      charactersPresent: ['Créateur de contenu'],
      location: `Studio de création : ${cleanTitle}`,
      timeOfDay: 'Éclairage studio équilibré',
      atmosphere: 'Clarté, méthode et approche concrète',
      actions: focus,
      emotions: 'Concentration et pédagogie',
      imagePrompt: outlineItem.scenePrompt || `Clean modern content creator workspace with smartphone on tripod, soft daylight, video script notebook`,
      caption: `${cleanTitle}`
    };

    const viralEpigraphs = [
      `« Une bonne vidéo répond simplement à une vraie question, dès la première seconde. »`,
      `« La clarté de l'ouverture retient mieux le public que n'importe quel effet spécial. »`,
      `« Trois idées nettes valent toujours mieux qu'un discours confus de dix minutes. »`,
      `« Un montage sobre sert le propos au lieu de distraire le spectateur. »`,
      `« Écouter les questions de son public fournit les meilleurs sujets suivants. »`,
      `« La constance tranquille bâtit une audience fidèle bien plus sûrement que le hasard. »`
    ];

    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: polishFrenchEditorialText(cleanTitle),
      epigraph: polishFrenchEditorialText(viralEpigraphs[(cNum - 1) % viralEpigraphs.length]),
      paragraphs: paragraphs.map((p) => polishFrenchEditorialText(p)),
      scenes: [viralScene]
    };
  }


  if (category === 'physical_fitness') {
    const built = buildTopicGroundedChapterContent({
      category: 'practical',
      exactSubject: cleanSubject,
      cleanTitle,
      focus,
      cNum,
      totalChapters,
      targetParagraphsCount,
      audienceLevel: spec.audienceLevel,
      characters,
      researchDossier,
    });
    const fitnessBlocks = built.paragraphs.map((p, idx) =>
      idx === 0
        ? p.replace(/^###\s*Idée principale/i, `### Mécanique d’exécution — ${cleanTitle}`)
        : idx === 1
        ? p.replace(/^###\s*Exemple concret/i, '### Séance type, dosages et progression')
        : idx === 2
        ? p.replace(/^###\s*Actions pratiques/i, '### Sécurité articulaire & récupération')
        : p
    );
    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: polishFrenchEditorialText(cleanTitle),
      epigraph: built.epigraph,
      paragraphs: fitnessBlocks,
      scenes: [
        {
          ...built.scene,
          location: `Séance pratique — ${cleanTitle}`,
          atmosphere: 'Énergie maîtrisée, posture juste et lumière matinale naturelle',
          emotions: 'Maîtrise corporelle et régularité',
          imagePrompt:
            outlineItem.scenePrompt ||
            `Clean bright athletic training studio showing proper exercise form and kettlebells for ${cleanTitle}, natural morning daylight, editorial photography`,
        },
      ],
    };
  }

  if (category === 'training_course') {
    const built = buildTopicGroundedChapterContent({
      category: 'practical',
      exactSubject: cleanSubject,
      cleanTitle,
      focus,
      cNum,
      totalChapters,
      targetParagraphsCount,
      audienceLevel: spec.audienceLevel,
      characters,
      researchDossier,
    });
    const trainingBlocks = built.paragraphs.map((p, idx) =>
      idx === 0
        ? p.replace(/^###\s*Idée principale/i, `### Objectifs du module & méthode — ${cleanTitle}`)
        : idx === 1
        ? p.replace(/^###\s*Exemple concret/i, '### Démonstration guidée & atelier pratique')
        : idx === 2
        ? p.replace(/^###\s*Actions pratiques/i, '### Critères de réussite & auto-évaluation')
        : p
    );
    return {
      id: `chap-${cNum}`,
      number: cNum,
      title: polishFrenchEditorialText(cleanTitle),
      epigraph: built.epigraph,
      paragraphs: trainingBlocks,
      scenes: [
        {
          ...built.scene,
          location: `Atelier de formation — ${cleanTitle}`,
          atmosphere: 'Poste de travail ordonné, précision pédagogique et lumière naturelle',
          emotions: 'Concentration, maîtrise progressive et autonomie',
          imagePrompt:
            outlineItem.scenePrompt ||
            `Clean bright modern learning workspace desk with open workbook, hands-on tools and study notes illustrating ${cleanTitle}, natural window daylight, sharp 35mm photography`,
        },
      ],
    };
  }

  const isMotivation = isMotivationSubject(`${cleanSubject} ${cleanTitle}`);

  const built = buildTopicGroundedChapterContent({
    category: spec.isBusinessLaunch ? 'practical_business_launch' : isMotivation ? 'motivation' : 'practical',
    exactSubject: cleanSubject,
    cleanTitle,
    focus,
    cNum,
    totalChapters,
    targetParagraphsCount,
    audienceLevel: spec.audienceLevel,
    characters,
    researchDossier,
  });

  return {
    id: `chap-${cNum}`,
    number: cNum,
    title: polishFrenchEditorialText(cleanTitle),
    epigraph: built.epigraph,
    paragraphs: built.paragraphs,
    scenes: [{ ...built.scene, imagePrompt: outlineItem.scenePrompt || built.scene.imagePrompt }],
  };
}

function describeWritingStyleDirective(writingStyle: string): string {
  switch ((writingStyle || '').toLowerCase()) {
    case 'ami_conteur':
      return 'Comme un ami cultivé qui raconte de vive voix : direct, chaleureux, fluide, vivant, captivant et sans lourdeur ni pédanterie.';
    case 'creatif':
      return 'Créatif & Immersif : écriture expressive, images justes, scènes concrètes et rythme prenant.';
    case 'simple':
      return 'Simple & Fluide : phrases claires, vocabulaire accessible, zéro jargon obscur, explications limpides.';
    case 'professionnel':
      return 'Professionnel & Analytique : structuré, précis, factuel, orienté méthodes concrètes et prise de décision.';
    case 'poetique':
      return 'Poétique & Évocateur : prose soignée, cadences élégantes et sensibilité littéraire tout en restant intelligible.';
    case 'academique':
      return 'Académique & Rigoureux : démonstratif, méthodique, terminologie disciplinaire exacte et argumentation soutenue.';
    case 'journalistique':
      return 'Journalistique : percutant, documenté, angles concrets, faits vérifiés et transitions nettes.';
  default:
      return writingStyle || 'Naturel, clair, pédagogique et engageant.';
  }
}

interface GenreStructureConfig {
  isNarrative: boolean;
  rubricHint: string;
  jsonExampleParagraphs: string;
  batchExampleParagraphs: string;
  structureInstruction: (language: string, cleanTitle: string) => string;
}

function getSeniorExpertPersona(
  category: BookSpecification['bookCategory'],
  spec: BookSpecification
): string {
  const subjectBlob = `${spec.exactSubject || ''} ${spec.bookGoal || ''}`.toLowerCase();
  const isRemedy = /rem[èe]de|phytoth[ée]rapie|plante|tisane|d[ée]coction|cataplasme|herboristerie|naturopathie/i.test(subjectBlob);
  if (isRemedy) {
    return "Tu es un maître phytothérapeute et praticien de santé naturelle comptant cinquante années de pratique clinique, d'herboristerie et de transmission écrite.";
  }
  switch (category) {
    case 'academic_stem':
    case 'science_tech':
      return "Tu es un professeur agrégé et chercheur émérite fort de cinquante années d'enseignement scientifique supérieur et d'écriture de traités de référence.";
    case 'history_humanities':
      return "Tu es un historien titulaire et chercheur chevronné comptant cinquante années d'archives, de critique documentaire et de publication historique.";
    case 'essay_philosophy':
      return "Tu es un philosophe et essayiste reconnu fort de cinquante années de méditation critique, d'enseignement et de rédaction littéraire.";
    case 'religious_hadith':
    case 'spiritual_humanities':
      return "Tu es un savant rigoureux et enseignant chevronné des sciences des sources islamiques, fort de cinquante années de transmission fidèle et respectueuse.";
    case 'expose_presentation':
      return "Tu es un professeur de chaire supérieure et membre aguerri de jurys académiques comptant cinquante années d'expérience.";
    case 'children_tale':
      return "Tu es un conteur et écrivain jeunesse chevronné fort de cinquante années de métier, maître de l'oralité, du dialogue et de la poésie juste.";
    case 'fiction_novel':
      return "Tu es un romancier accompli comptant cinquante années de carrière littéraire, maître de la construction dramatique, du sous-texte et des dialogues incarnés.";
    case 'physical_fitness':
      return "Tu es un préparateur physique et spécialiste en kinésiologie appliquée comptant cinquante années d'expérience en entraînement musculaire, mobilité articulaire, endurance et récupération sportive.";
    case 'training_course':
      return "Tu es un formateur professionnel senior et ingénieur pédagogique comptant cinquante années d'expérience en transmission de compétences métier, conception d'ateliers pratiques et évaluation des acquis.";
    case 'practical_business':
      return "Tu es un dirigeant, conseiller de terrain et praticien comptant cinquante années d'expérience opérationnelle réelle dans les métiers abordés.";
    default:
      return "Tu es un auteur de référence et maître praticien comptant cinquante années d'expérience réelle et reconnue dans le domaine traité.";
  }
}

function buildGenreStructureConfig(
  category: BookSpecification['bookCategory'],
  spec: BookSpecification,
  cleanTitle: string
): GenreStructureConfig {
  const exactSubject = spec.exactSubject;

  if (category === 'children_tale') {
    return {
      isNarrative: true,
      rubricHint:
        'PROSE NARRATIVE ET DIALOGUES VIVANTS UNIQUEMENT (AUCUN sous-titre "### Idée principale", "### Explication", "### Exemple concret", "### Actions pratiques", "### Points clés", ni fiches techniques)',
      jsonExampleParagraphs: `    "Ouverture vivante de la scène au cœur du décor et de l'action...",
    "Dialogue naturel et imagé entre les personnages avec descriptions sensorielles...",
    "Péripétie ou rebondissement du conte qui fait grandir les héros...",
    "Clôture du chapitre sur une image parlante ou une sagesse incarnée dans l'histoire"`,
      batchExampleParagraphs: `        "Paragraphe d'ouverture narratif immersif...",
        "Dialogue vivant entre les protagonistes...",
        "Rebondissement et description sensorielle de la scène...",
        "Transition narrative ou morale tissée dans le récit"`,
      structureInstruction: (language) =>
        `narration fluide et dialogues vivants en ${language} sans AUCUN sous-titre de manuel ("### Idée principale", "### Actions pratiques", "### Exemple concret", "### Explication", "### Points clés")`,
    };
  }

  if (category === 'fiction_novel') {
    return {
      isNarrative: true,
      rubricHint:
        'SCÈNES ROMANESQUES ET DIALOGUES NATURELS UNIQUEMENT (AUCUN sous-titre "### Idée principale", "### Explication", "### Exemple concret", "### Actions pratiques", "### Points clés")',
      jsonExampleParagraphs: `    "Scène d'ouverture immersive ancrée dans le point de vue du protagoniste...",
    "Dialogue tendu ou révélateur faisant avancer l'intrigue...",
    "Développement dramatique, action ou atmosphère du lieu...",
    "Clôture de scène ouvrant sur la suite du mystère ou du conflit"`,
      batchExampleParagraphs: `        "Scène romanesque d'ouverture...",
        "Dialogue naturel révélant les tensions entre personnages...",
        "Montée dramatique et description sensorielle...",
        "Chute de chapitre captivante"`,
      structureInstruction: (language) =>
        `véritables scènes littéraires et dialogues en ${language} sans AUCUNE rubrique analytique ou business ("### Idée principale", "### Actions pratiques", "### Exemple concret", "### Points clés")`,
    };
  }

  if (category === 'expose_presentation') {
    return {
      isNarrative: false,
      rubricHint:
        '« ### Introduction & Problématique », « ### Développement & Argumentation », « ### Analyse & Références vérifiées », « ### Conclusion & Ouverture », « ### Fiche Questions-Réponses du jury »',
      jsonExampleParagraphs: `    "### Développement & Argumentation\\nDiscours oral complet et fluide prêt à réciter mot par mot sur ${exactSubject} avec **notions et repères exacts** en gras...",
    "### Analyse & Références vérifiées\\nFaits datés, œuvres exactes, auteurs réels et citations authentiques propres à cet axe...",
    "### Conclusion & Ouverture\\nSynthèse directe reliant cette démonstration à la problématique centrale...",
    "### Fiche Questions-Réponses du jury\\n- **Question du professeur :** Question académique pointue...\\n  **Réponse rédigée :** Réponse précise, rigoureuse et argumentée..."`,
      batchExampleParagraphs: `        "### Développement & Argumentation\\nDiscours oral complet...",
        "### Analyse & Références vérifiées\\nFaits datés et références exactes...",
        "### Conclusion & Ouverture\\nSynthèse orale directe...",
        "### Fiche Questions-Réponses du jury\\n- **Question du professeur :** ...\\n  **Réponse rédigée :** ..."`,
      structureInstruction: (language) =>
        `des rubriques cohérentes (« ### Développement & Argumentation », « ### Analyse & Références vérifiées », « ### Conclusion & Ouverture », « ### Fiche Questions-Réponses du jury ») rédigées en ${language}`,
    };
  }

  if (category === 'essay_philosophy') {
    return {
      isNarrative: false,
      rubricHint:
        '3 à 4 sous-titres "### ..." ORIGINAUX et SPÉCIFIQUES au thème philosophique de ce chapitre (jamais de libellés génériques répétés d’un chapitre à l’autre)',
      jsonExampleParagraphs: `    "### Tension conceptuelle propre à ce chapitre\\nProblématisation vivante et ancrée dans l'expérience humaine autour de ${cleanTitle}...",
    "### Confrontation dialectique des idées\\nExamen rigoureux des paradoxes et des penseurs éclairant ce volet...",
    "### Situation vécue et discernement\\nScène ou dilemme humain concret révélant l'enjeu éthique...",
    "### Ouverture réflexive\\nSynthèse nuancée sans slogan facile..."`,
      batchExampleParagraphs: `        "### Angle conceptuel propre à ce chapitre\\nProblématisation rigoureuse...",
        "### Examen critique des thèses\\nArgumentation approfondie...",
        "### Point d'appui concret et résonance\\nCas humain et perspective..."`,
      structureInstruction: (language) =>
        `3 à 4 sous-titres "###" originaux, évocateurs et propres au propos exact de ce chapitre (ne pas recopier des intitulés génériques comme « Problématique » ou « Perspectives » identiques partout) rédigés en ${language}`,
    };
  }

  if (category === 'history_humanities') {
    return {
      isNarrative: false,
      rubricHint:
        '3 à 4 sous-titres "### ..." HISTORIQUES datés ou thématiques UNIQUES à ce chapitre (aucun squelette identique d’un chapitre à l’autre)',
      jsonExampleParagraphs: `    "### Sous-titre daté ou thématique propre à cet épisode\\nMise en situation chronologique et forces sociales en présence autour de ${cleanTitle}...",
    "### Engrenage des faits et acteurs réels\\nDéroulement précis des événements documentés, dates et protagonistes vérifiés...",
    "### Bascule et conséquences durables\\nPortée politique, économique ou humaine de ce tournant..."`,
      batchExampleParagraphs: `        "### Sous-titre historique propre à ce chapitre\\nSituation d'époque datée...",
        "### Faits documentés et protagonistes\\nDéroulement historique vérifié...",
        "### Conséquences et héritage\\nPortée historique précise..."`,
      structureInstruction: (language) =>
        `3 à 4 sous-titres "###" historiques descriptifs, datés ou thématiques propres à ce chapitre précis (variés d’un chapitre à l’autre) rédigés en ${language}`,
    };
  }

  if (category === 'religious_hadith' || category === 'spiritual_humanities') {
    return {
      isNarrative: false,
      rubricHint:
        'Sous-titres thématiques propres au chapitre accompagnés de « ### Texte authentique », « ### Références » et d’une section dédiée à l’application concrète',
      jsonExampleParagraphs: `    "### Sous-titre thématique propre à ce chapitre\\nPrésentation claire de l'enjeu spirituel lié à ${exactSubject}...",
    "### Texte authentique\\nTexte arabe vérifié et traduction fidèle...",
    "### Références\\nRecueil canonique exact et rapporteur...",
    "### Portée morale et pratique quotidienne\\nMéditation spirituelle et application sincère au quotidien..."`,
      batchExampleParagraphs: `        "### Ancrage thématique du chapitre\\nPrésentation spirituelle...",
        "### Texte authentique\\nTexte sacré et traduction...",
        "### Références\\nSource canonique exacte...",
        "### Rayonnements dans la vie quotidienne\\nMise en pratique sincère..."`,
      structureInstruction: (language) =>
        `des sous-titres "###" adaptés à ce thème précis incluant « ### Texte authentique » et « ### Références » rédigés en ${language}`,
    };
  }

  if (category === 'academic_stem' || category === 'science_tech') {
    return {
      isNarrative: false,
      rubricHint:
        'Sous-titres thématiques adaptés aux concepts du chapitre + « ### Exercice résolu & Correction détaillée » + synthèse courte finale',
      jsonExampleParagraphs: `    "### Cadre physique ou chimique : [nom du concept traité]\\nDéfinition claire, cadre scientifique, limites de validité et fonctionnement de ${cleanTitle}...",
    "### Formalisme, lois et unités SI\\nDémonstration, relations mathématiques/chimiques en notation Unicode propre (indices ₀ ₁ ₂, exposants ² ⁻¹, grecs α Δ ω π), et grandeurs SI...",
    "### Phénomènes observés et erreurs expérimentales classiques\\nExemples concrets commentés et usages réels en ingénierie, laboratoire ou terrain...",
    "### Exercice résolu & Correction détaillée\\nÉnoncé complet suivi impérativement de :\\n- **Données :** ...\\n- **Formule utilisée :** ...\\n- **Méthode & Calculs intermédiaires :** ...\\n- **Résultat final :** valeur + unité SI\\n- **Vérification de cohérence :** contrôle d'homogénéité et d'ordre de grandeur...",
    "### Points de vigilance et formules maîtresses\\n- L'essentiel à retenir\\n- Piège de calcul à éviter"`,
      batchExampleParagraphs: `        "### Fondements de [concept du chapitre]\\nDéfinition claire et cadre de validité...",
        "### Équations, unités SI et applications\\nRelations, démonstration et exemples concrets...",
        "### Exercice résolu & Correction détaillée\\n- **Données :** ...\\n- **Formule utilisée :** ...\\n- **Méthode & Calculs intermédiaires :** ...\\n- **Résultat final :** ...\\n- **Vérification de cohérence :** ...",
        "### Synthèse et erreurs de méthode à éviter\\n- Points clés et vérifications"`,
      structureInstruction: (language) =>
        `des sous-titres "###" scientifiques spécifiques au contenu de ce chapitre tout en conservant « ### Exercice résolu & Correction détaillée » rédigés en ${language}`,
    };
  }

  if (category === 'physical_fitness') {
    return {
      isNarrative: false,
      rubricHint:
        '3 à 5 sous-titres "### ..." UNIQUES ET SPÉCIFIQUES à ce chapitre couvrant biomécanique d’exécution, programmation chiffrée (séries × répétitions, tempo, repos, RPE), variantes débutant/avancé et sécurité articulaire (JAMAIS de jargon business ni d’intitulés génériques)',
      jsonExampleParagraphs: `    "### Sous-titre biomécanique propre à ${cleanTitle}\\nAnalyse claire du geste ou de la filière énergétique liée à ${exactSubject} : groupes musculaires sollicités, alignement postural, respiration et **repères d'exécution** en gras...",
    "### Programmation terrain : séries, tempo et intensité\\nSéance ou protocole chiffré directement exécutable : échauffement ciblé, séries × répétitions (ou intervalles), tempo, temps de récupération et intensité RPE...",
    "### Progressions par niveau et erreurs techniques fréquentes\\nComment adapter la difficulté du débutant au pratiquant confirmé, avec les défauts de posture courants à corriger...",
    "### Prévention des blessures et récupération\\n- Signal d'alerte articulaire justifiant l'adaptation\\n- Repère concret de récupération, mobilité ou sommeil"`,
      batchExampleParagraphs: `        "### Biomécanique et exécution juste\\nAlignement postural, respiration et muscles ciblés...",
        "### Programmation chiffrée et variantes\\nSéries × répétitions, repos, RPE et progression par niveau...",
        "### Erreurs fréquentes et sécurité articulaire\\n- Défauts à corriger et signes d'alerte"`,
      structureInstruction: (language) =>
        `3 à 5 sous-titres "###" techniques et sportifs propres uniquement à ce chapitre (exécution motrice, programmation chiffrée, progressions par niveau et prévention articulaire) rédigés en ${language}`,
    };
  }

  if (category === 'training_course') {
    return {
      isNarrative: false,
      rubricHint:
        '3 à 5 sous-titres "### ..." UNIQUES ET SPÉCIFIQUES à ce module couvrant objectifs d’apprentissage, démonstration pas à pas, atelier pratique guidé avec repères de correction, erreurs fréquentes et auto-évaluation',
      jsonExampleParagraphs: `    "### Compétences visées et méthode clé de ${cleanTitle}\\nPrésentation claire des objectifs opérationnels du module, des prérequis utiles et des principes fondamentaux à maîtriser sur ${exactSubject}...",
    "### Démonstration pas à pas sur un cas réel\\nSéquence d'exécution détaillée étape par étape, outils ou paramètres utilisés, points de contrôle visuels et **repères techniques** en gras...",
    "### Atelier pratique guidé & pistes de correction\\nConsigne d'exercice concrète permettant au lecteur de pratiquer immédiatement, accompagnée des éléments attendus pour vérifier son travail...",
    "### Pièges fréquents et grille d'auto-évaluation\\n- Erreur de débutant à éviter et comment la corriger\\n- Critère vérifiable confirmant la maîtrise du module"`,
      batchExampleParagraphs: `        "### Objectifs et méthode du module\\nCompétences visées, prérequis et mécanisme clé...",
        "### Démonstration guidée pas à pas\\nÉtapes opérationnelles détaillées sur un cas réel...",
        "### Atelier pratique & auto-évaluation\\n- Consigne d'application, repères de correction et critères de validation"`,
      structureInstruction: (language) =>
        `3 à 5 sous-titres "###" pédagogiques propres uniquement à ce module (compétences visées, démonstration pas à pas, atelier pratique corrigé et auto-évaluation) rédigés en ${language}`,
    };
  }

  if (spec.isBusinessLaunch) {
    return {
      isNarrative: false,
      rubricHint:
        '3 à 5 sous-titres "### ..." UNIQUES ET SPÉCIFIQUES à ce chapitre (JAMAIS de titres numérotés répétitifs « 1. Le modèle en clair / 2. Structurer l\'offre / 3. Étude de cas chiffrée / 4. Plan d\'action » identiques d’un chapitre à l’autre)',
      jsonExampleParagraphs: `    "### Sous-titre spécifique à la mécanique économique de ce chapitre\\nAnalyse concrète de ${cleanTitle} : fonctionnement opérationnel, charge de travail hebdomadaire, points de rupture, SAV et coûts cachés (outils, frais bancaires, fiscalité, déplacements)...",
    "### Sous-titre spécifique à l'architecture de l'offre et aux objections\\nPromesse mesurable et bornée dans le temps, livrables tangibles, tarification d'entrée réaliste et réponses franches aux 3 objections courantes...",
    "### Cas pratique chiffré : [nom réaliste du scénario de ce chapitre]\\nExemple concret et arithmétiquement exact du terrain : volume d'approche, taux de réponse et de conversion, chiffre d'affaires, coûts détaillés, marge nette (CA - coûts) et revenu horaire net...",
    "### Arbitrages et feuille de route des premiers cycles\\n- Étapes prioritaires datées\\n- Seuils de rentabilité et indicateurs de vigilance"`,
      batchExampleParagraphs: `        "### Sous-titre propre à l'économie de ce chapitre\\nMécanisme, limites, temps investi, SAV et frais cachés...",
        "### Sous-titre propre à la proposition de valeur\\nPromesse datée, livrables nets, tarif et 3 objections...",
        "### Cas pratique chiffré sur ce volet\\nChiffres cohérents : prospects, conversion, CA, coûts, marge nette...",
        "### Feuille de route et seuils d'alerte\\n- Jalons concrets et indicateurs"`,
      structureInstruction: (language) =>
        `3 à 5 sous-titres "###" descriptifs, originaux et taillés sur mesure pour ce chapitre (interdiction absolue de recopier la même séquence de sous-titres d’un chapitre à l’autre) rédigés en ${language}`,
    };
  }

  // practical_business / general (including remedies, practical craft, law, health, etc.)
  return {
    isNarrative: false,
    rubricHint:
      '3 à 5 sous-titres "### ..." ORIGINAUX, PRÉCIS ET UNIQUES À CE CHAPITRE (INTERDICTION ABSOLUE d’écrire « ### Idée principale », « ### Explication », « ### Exemple concret » ou « ### Actions pratiques »)',
    jsonExampleParagraphs: `    "### Sous-titre descriptif n°1 propre au contenu exact de ce chapitre\\nProse d'expert de terrain sur ${cleanTitle}, mécanismes précis, principes actifs ou critères de jugement avec **notions essentielles** en gras...",
    "### Sous-titre descriptif n°2 propre à l'analyse fine ou aux pièges courants\\nNuances d'expérience, erreurs fréquentes observées après des décennies de pratique, dosages ou arbitrages concrets...",
    "### Sous-titre descriptif n°3 propre à un cas vécu ou une mise en œuvre précise\\nScène ou protocole pratique réel spécifique à ce chapitre, étape par étape...",
    "### Sous-titre descriptif n°4 : repères d'application et précautions\\n- Premier repère concret vérifiable\\n- Deuxième point de vigilance ou contre-indication"`,
    batchExampleParagraphs: `        "### Sous-titre unique adapté à ce volet\\nAnalyse de fond d'un maître du domaine...",
        "### Sous-titre unique sur la méthode ou la nuance clinique/technique\\nMécanisme et précautions précises...",
        "### Sous-titre unique illustrant un cas ou protocole concret\\nApplication détaillée étape par étape...",
        "### Repères pratiques et erreurs à éviter\\n- Point clé 1\\n- Point de vigilance 2"`,
    structureInstruction: (language) =>
      `3 à 5 sous-titres "###" originaux, précis et propres uniquement à ce chapitre (bannis formellement les intitulés génériques répétés comme « Idée principale », « Explication », « Exemple concret » ou « Actions pratiques ») rédigés en ${language}`,
  };
}

/**
 * Generates a full chapter with Gemini AI, grounded in specification and continuity,
 * followed by automated repetition inspection.
 */
export async function generateDomainChapterAI(
  ai: GoogleGenAI,
  spec: BookSpecification,
  outlineItem: PlannedChapterOutline,
  characters: CharacterSheet[],
  cNum: number,
  totalChapters: number,
  targetParagraphsCount: number,
  writingStyle: string,
  continuity: ContinuityContext,
  previousChaptersParagraphs: string[][] = [],
  researchDossier?: ResearchDossier,
  allOutline: PlannedChapterOutline[] = []
): Promise<Chapter> {
  const category = spec.bookCategory;
  const isStem = category === 'academic_stem';
  const isPhilosophy = category === 'essay_philosophy';
  const isTale = category === 'children_tale';
  const isHadith = category === 'religious_hadith';
  const isSpiritual = category === 'spiritual_humanities';
  const isHistory = category === 'history_humanities';
  const isNovel = category === 'fiction_novel';

  const language = (spec.language || 'Français').trim();
  const isFrench = /^fr/i.test(language);
  const polish = (txt: string): string =>
    isFrench
      ? polishFrenchEditorialText(txt)
      : normalizeMathAndChemistryNotation(txt || '').replace(/[ \t]{2,}/g, ' ').trim();

  const cleanTitle = sanitizeChapterTitle(outlineItem.title);
  const notionsCount = Array.isArray(outlineItem.notions) ? outlineItem.notions.length : 0;
  const focusDepthTerms = `${outlineItem.targetFocus || ''} ${outlineItem.summary || ''}`
    .split(/[,;:\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4).length;

  // Dynamic target calibrated freely to the subject's calibrated pages-per-chapter (no fixed 8-page rule)
  const baseTargetWords = Math.max(320, Math.min(9000, spec.targetWordsPerChapter || 1650));
  const topicComplexityMultiplier =
    spec.textDensity === 'courte'
      ? 1
      : 1 + Math.min(0.28, Math.max(0, notionsCount - 3) * 0.05 + Math.max(0, focusDepthTerms - 3) * 0.03);
  const minFloorWords =
    spec.textDensity === 'courte'
      ? 320
      : Math.max(480, Math.round(baseTargetWords * 0.78));
  const targetWords = Math.max(
    minFloorWords,
    Math.min(9000, Math.round(baseTargetWords * topicComplexityMultiplier))
  );
  const minWords = Math.round(targetWords * 0.88);
  const maxWords = Math.round(targetWords * 1.16);

  console.log(`[ALIAS Chapter AI] Writing Chapter ${cNum}/${totalChapters} (${category}, ${language}, target ~${targetWords}w) : "${cleanTitle}"...`);

  const categoryInstructions = (() => {
    if (isSpiritual) {
      const alreadyStudied = continuity?.studiedHadithRefs && continuity.studiedHadithRefs.length > 0
        ? `\nSOURCES DÉJÀ CITÉES (NE PAS RÉPÉTER) :\n- ${continuity.studiedHadithRefs.join('\n- ')}\n`
        : '';
      return `CONSIGNES STRICTES POUR CE LIVRE DE MOTIVATION ISLAMIQUE / SPIRITUALITÉ :
1. VA DROIT AU BUT : Traite EXCLUSIVEMENT le sujet demandé ("${spec.exactSubject}") dès la première phrase. INTERDICTION TOTALE de dériver vers le statut/droit des femmes ou des sujets hors-cadre si non demandés.
2. AUTHENTICITÉ ABSOLUE : Utilise uniquement les hadiths/versets fournis dans le bloc "faits vérifiés" (texte arabe + traduction + référence exacte). Ne jamais inventer de hadith.${alreadyStudied}
3. VALEUR PRATIQUE IMMÉDIATE : Relie chaque principe spirituel (Niyyah, Tawakkul, Sabr, Ihsan, régularité) à des actions concrètes, habitudes quotidiennes et remèdes contre la paresse/procrastination.
4. ZÉRO REMPLISSAGE ET ZÉRO JARGON MANAGÉRIAL ("KPI", "synergie opérationnelle", "B2B"). Ton fraternel, noble, vif et inspirant.`;
    }

    if (isHadith) {
      const alreadyStudied = continuity?.studiedHadithRefs && continuity.studiedHadithRefs.length > 0
        ? `\nHADITHS DÉJÀ CITÉS ET ÉTUDIÉS DANS LES CHAPITRES PRÉCÉDENTS (DÉFENSE FORMELLE DE LES RÉPÉTER) :\n- ${continuity.studiedHadithRefs.join('\n- ')}\n`
        : '';
      return `CONSIGNES STRICTES POUR CE LIVRE SACRÉ SUR LES HADITHS :
1. RIGUEUR ET AUTHENTICITÉ ABSOLUE : INTERDICTION FORMELLE d'inventer des hadiths, des numéros de recueils ou des compagnons imaginaires. Reste 100% fidèle au sujet "${spec.exactSubject}".
2. ÉLIMINATION TOTALE DES RÉPÉTITIONS : Ce chapitre ${cNum} doit apporter un hadith DISTINCT et EXCLUSIF.${alreadyStudied}
3. STRUCTURE DU HADITH : Présente le texte avec :
   - Le texte arabe authentique avec voyelles
   - La traduction française fidèle
   - La source canonique exacte (ex: Sahih al-Bukhari / Sahih Muslim, nom du Livre)
   - Le rapporteur authentique et le degré d'authenticité
   - L'explication claire, directe et spirituelle ainsi que les applications concrètes
4. ZÉRO VOCABULAIRE MANAGÉRIAL OU JARGON D'ENTREPRISE. Ton respectueux, savant et limpide.`;
    }

    if (isHistory) {
      return `CONSIGNES POUR CE CHAPITRE HISTORIQUE :
1. RIGUEUR HISTORIOGRAPHIQUE : Factualité stricte, dates réelles (1789, 1792, etc.), acteurs historiques réels.
2. VA DROIT AUX FAITS : Aucune phrase de remplissage. Chronologie précise et analyse incisive.
3. ZÉRO ANACRONISME ET ZÉRO JARGON MANAGÉRIAL.`;
    }

    if (isStem || category === 'science_tech') {
      return `CONSIGNES SCIENTIFIQUES ET PÉDAGOGIQUES STRICTES (NIVEAU : ${spec.audienceLevel}) :
1. RIGUEUR DES 8 ÉTAPES : pour chaque notion, fournis (1) définition claire, (2) fonctionnement, (3) développement approfondi, (4) exemples pertinents, (5) applications pratiques, (6) exercice adapté, (7) correction détaillée, et (8) essentiels à retenir.
2. FORMULES & NOTATION PROPRES : écris les formules directement avec des symboles Unicode lisibles (indices H₂O, v₀, N₀ ; exposants m·s⁻², t² ; lettres grecques α, β, Δ, λ, ω, π ; flèches →, ⇌ ; racine √) SANS laisser de commandes LaTeX brutes du type \\frac ou \\begin.
3. EXERCICE & CORRECTION COMPLÈTE OBLIGATOIRE : ne donne JAMAIS uniquement la réponse finale. Toute correction DOIT contenir : Données, Formule utilisée, Méthode & Calculs intermédiaires, Résultat final avec Unité SI, et Vérification de cohérence.
4. HONNÊTETÉ & ZÉRO FICTION : n'invente aucune constante ni étude imaginaire ; n'introduis aucun personnage fictif.`;
    }

    if (isPhilosophy) {
      return `CONSIGNES POUR CET ESSAI PHILOSOPHIQUE :
1. PROFONDEUR CONCEPTUELLE : Développe une véritable réflexion problématisée et dialectique sans platitude.
2. CITATIONS ET PENSEURS : Fais référence aux grands philosophes pertinents.
3. STYLE NOBLE ET DIRECT : Chaque paragraphe apporte un argument neuf.`;
    }

    if (isTale) {
      const dogName = characters[0]?.name || 'Barnabé le chien';
      const donkeyName = characters[1]?.name || 'Gédéon l’âne';
      return `CONSIGNES POUR CE CONTE / FABLE :
1. RESPECT DES PROTAGONISTES : Mets en scène précisément ${dogName} et ${donkeyName}.
2. DIALOGUES ET ÉMOTIONS : Écris de véritables dialogues vivants et une morale inspirante.`;
    }

    if (isNovel) {
      return `CONSIGNES POUR CE ROMAN DE FICTION :
1. INTRIGUE ORIGINALE : Récit immersif avec suspense, action immédiate et dialogues naturels.
2. ZÉRO JARGON CORPORATIF. Style romanesque cinématographique.`;
    }

    const isSocialViral = spec.isSocialViral || /tiktok|virali|accroche|reels|shorts|créateur|hook/i.test(spec.exactSubject + ' ' + cleanTitle);
    if (isSocialViral) {
      return `CONSIGNES STRATÉGIQUES POUR CE GUIDE PRATIQUE DE VIRALITÉ TIKTOK ET RÉSEAUX SOCIAUX :
1. RIGUEUR OPÉRATIONNELLE ET CONCRÈTE : Zéro généralité. Explique le fonctionnement concret.
2. FORMULES MOT-À-MOT ET TEMPLATES DE SCRIPTS : Donne des accroches prêtes à copier, découpages seconde par seconde et règles de montage.
3. EXEMPLES VARIÉS ET PLAN D'ACTION EXÉCUTABLE.`;
    }

    if (category === 'expose_presentation') {
      return `CONSIGNES IMPÉRATIVES POUR CET EXPOSÉ ACADÉMIQUE MOT POUR MOT (NIVEAU : ${spec.audienceLevel}) :
1. TEXTE ORAL COMPLET PRÊT À RÉCITER : rédige directement le discours académique exact que l'élève ou l'étudiant prononce à l'oral sur « ${spec.exactSubject} », dans un français clair, fluide, pédagogique et rigoureux.
2. ZÉRO MÉTA-COMMENTAIRE : interdiction absolue d'écrire des conseils de posture ou de mise en scène (« regardez la salle », « écrivez au tableau », « tenez votre stylo », « notez trois mots-clés sur votre fiche », « chronométrez ce volet »). Ne donne que le contenu académique de fond.
3. RIGUEUR HISTORIQUE, SCIENTIFIQUE ET LITTÉRAIRE : appuie chaque argument sur des faits vérifiés, des dates exactes, des œuvres précises, des auteurs réels et des citations authentiques sans rien inventer. Si le sujet comporte une nuance chronologique ou conceptuelle (ex. un mot forgé après la période étudiée), explique-le nettement dès l'introduction.
4. RUBRIQUES HARMONISÉES D'EXPOSÉ :
   - « ### Introduction & Problématique » (ou « ### Développement & Argumentation » selon la place du chapitre dans le dossier)
   - « ### Analyse & Références vérifiées » (faits datés, œuvres, auteurs et citations authentiques)
   - « ### Conclusion & Ouverture » (synthèse orale directe et transition ou ouverture)
   - « ### Fiche Questions-Réponses du jury » (questions pointues que pourrait poser un professeur, accompagnées de réponses rédigées, précises et argumentées : utilise le format "- **Question du professeur :** ...\\n  **Réponse rédigée :** ..." — vise 5 questions complètes sur l'ensemble du dossier et au moins 2 questions pointues dans ce volet).`;
    }

    if (spec.isBusinessLaunch) {
      return `POSTURE & RÈGLES OBLIGATOIRES (DIRIGEANT & PRATICIEN FORT DE 50 ANS DE TERRAIN) :
Tu es un chef d'entreprise et conseiller chevronné comptant cinquante années d'expérience opérationnelle. Tu écris pour des porteurs de projet lucides qui veulent démarrer avec un budget serré, sans illusions ni jargon de consultant. Bannis les promesses irréalistes (« zéro effort », « zéro contrainte », « garanti à 100 % »), les répétitions mécaniques et les tics d'écriture artificielle.

1. RÉALISME & LIMITES : distingue toujours « faible capital initial » de « zéro effort ou zéro contrainte ». Expose les limites réelles, le temps hebdomadaire requis, les imprévus, le service après-vente et les frais souvent sous-estimés (outils, commissions d'encaissement, déplacements, cotisations et taxes).
2. OFFRE NETTE & OBJECTIONS : définis une proposition de valeur précise avec un repère de délai réaliste, des livrables tangibles sans jargon, un prix d'entrée soutenable et des réponses franches aux 3 objections courantes des acheteurs.
3. CAS PRATIQUE CHIFFRÉ DU TERRAIN : présente un cas type réaliste ancré dans le métier (formulé naturellement comme « Prenons l'exemple concret d'un prestataire qui... » — n'emploie JAMAIS l'expression artificielle « simulation réaliste » ni de faux témoignage) avec une arithmétique rigoureuse : prospects sollicités, taux de réponse et de conversion, chiffre d'affaires, charges ventilées, marge nette (CA − coûts) et revenu horaire effectif.
4. MISE EN ŒUVRE & PILOTAGE : détaille des étapes concrètes datées (première semaine ou premier mois) et des indicateurs simples à surveiller, en variant le niveau de détail selon l'angle propre de ce chapitre.
5. SOUS-TITRES UNIQUES AU CHAPITRE : choisis 3 à 5 sous-titres « ### ... » descriptifs, parlants et spécifiques à « ${cleanTitle} » (JAMAIS de rubriques numérotées identiques recopiées d'un chapitre à l'autre). Utilise le champ "epigraph" pour poser d'emblée l'idée forte ou la leçon d'expérience du chapitre.`;
    }

    if (category === 'physical_fitness') {
      return `CONSIGNES STRICTES DE PRÉPARATEUR PHYSIQUE & KINÉSIOLOGUE (50 ANS DE TERRAIN) :
1. PRÉCISION BIOMÉCANIQUE & EXÉCUTION : explique les mouvements avec rigueur (placements articulaires, alignement du rachis, respiration, amplitude utile, tempo d'exécution et groupes musculaires sollicités).
2. PROGRAMMATION CONCRÈTE : donne des repères chiffrés réalistes et directement utilisables (séries × répétitions, durée d'effort/récupération, intensité RPE ou charge progressive, fréquence hebdomadaire, échauffement ciblé et retour au calme).
3. ADAPTATION PAR NIVEAU : propose systématiquement une variante accessible (débutant ou reprise) et une progression maîtrisée sans brûler les étapes.
4. SÉCURITÉ ARTICULAIRE & RÉCUPÉRATION : signale les erreurs techniques fréquentes, les signaux d'alerte imposant l'arrêt ou l'adaptation (douleur articulaire aiguë, surmenage) et la place du sommeil et de l'hydratation — sans jamais inventer d'étude clinique ni utiliser de jargon business.`;
    }

    if (category === 'training_course') {
      return `CONSIGNES STRICTES DE FORMATEUR & INGÉNIEUR PÉDAGOGIQUE (50 ANS DE TERRAIN) :
1. OBJECTIFS MESURABLES & PRÉREQUIS : ouvre le module en précisant ce que l'apprenant saura faire concrètement à la fin de ce chapitre, sans bavardage introductif.
2. DÉMONSTRATION PAS À PAS : décompose la méthode ou le savoir-faire en étapes exécutables dans l'ordre exact, avec les outils, réglages ou critères concrets observés sur le terrain.
3. ATELIER PRATIQUE & CORRECTION : intègre un exercice ou une mise en situation réalisable immédiatement, suivie des repères précis permettant à l'apprenant de corriger lui-même son travail.
4. ZÉRO REMPLISSAGE & AUTO-ÉVALUATION : signale les erreurs classiques des apprenants et termine par une liste claire de points de contrôle validant la montée en compétence.`;
    }

    return `CONSIGNES DE MAÎTRE PRATICIEN — DROIT AU VIF DU SUJET :
1. Entre immédiatement dans le cœur technique et vécu de « ${spec.exactSubject} » sans préambule scolaire ni platitudes introductives.
2. Chaque sous-section doit refléter la maturité de cinquante ans de métier : critères concrets de décision, écueils observés sur le terrain, nuances de dosage ou de contexte, exemples tangibles et gestes précis applicables dès aujourd'hui — sous des sous-titres « ### ... » uniques et descriptifs propres à ce chapitre.`;
  })();

  const verifiedFactsResult = buildChapterVerifiedFacts(
    spec,
    outlineItem,
    cNum,
    totalChapters,
    continuity,
    researchDossier
  );

  const previousSummaries = (continuity.chapterSummaries && continuity.chapterSummaries.length > 0)
    ? continuity.chapterSummaries.map((s) => `- Chapitre ${s.number} (« ${s.title} ») :\n  ${s.summary3Lines}`).join('\n\n')
    : (continuity.accumulatedSummary || 'Premier chapitre de l’ouvrage (aucun chapitre précédent).');

  const factsBlock = verifiedFactsResult.necessiteSourcesVerifiees
    ? `\n${verifiedFactsResult.formattedFactsBlock}\n`
    : '';

  const sensitiveDomain = detectSensitiveDomain(`${spec.exactSubject} ${cleanTitle}`);
  const sensitiveRule = sensitiveDomain
    ? `\n6. SUJET SENSIBLE (${sensitiveDomain}) : intègre naturellement des rappels de prudence, de bon sens et d'adaptation à la situation personnelle de chaque lecteur (sans promesse irréaliste ni conseil médical/financier absolu).`
    : '';

  const genreConfig = buildGenreStructureConfig(category, spec, cleanTitle);

  const objectiveLine =
    !genreConfig.isNarrative && outlineItem.objective
      ? `\nObjectif précis du chapitre : ${outlineItem.objective}`
      : '';
  const notionsLine =
    !genreConfig.isNarrative && outlineItem.notions && outlineItem.notions.length > 0
      ? `\nNotions à expliquer exclusivement ici : ${outlineItem.notions.join(' ; ')}`
      : '';
  const knowledgeLine =
    !genreConfig.isNarrative && spec.knowledgeGoals && spec.knowledgeGoals.length > 0
      ? `\nConnaissances visées pour le lecteur : ${spec.knowledgeGoals.join(' | ')}`
      : '';

  const styleDirective = describeWritingStyleDirective(writingStyle || spec.toneAndStyle);

  const countChapterWords = (pars: string[]): number =>
    pars.reduce((sum, p) => sum + (p.trim() ? p.trim().split(/\s+/).length : 0), 0);

  const buildMultiPartDirectives = (partsCount: number): Array<{ label: string; instruction: string; targetPartWords: number }> => {
    const notions = Array.isArray(outlineItem.notions) ? outlineItem.notions : [];
    const perPartWords = Math.round(targetWords / partsCount);

    if (spec.isBusinessLaunch) {
      if (partsCount === 2) {
        return [
          {
            label: 'Partie 1/2 (Mécanique métier & Architecture de l’offre)',
            targetPartWords: perPartWords,
            instruction: `Rédige la PREMIÈRE MOITIÉ du chapitre sous 2 sous-titres « ### ... » ORIGINAUX et DESCRIPTIFS propres à « ${cleanTitle} » (JAMAIS de titre générique numéroté). Développe en profondeur (4 à 6 paragraphes denses) : la réalité opérationnelle étape par étape, le temps hebdomadaire requis, les limites, le SAV, les frais cachés ventilés, puis la proposition de valeur bornée, les livrables concrets, la grille tarifaire et les réponses franches aux 3 objections courantes.`,
          },
          {
            label: 'Partie 2/2 (Cas pratique chiffré & Feuille de route)',
            targetPartWords: perPartWords,
            instruction: `Rédige la SECONDE MOITIÉ du chapitre sous 2 nouveaux sous-titres « ### ... » ORIGINAUX propres à « ${cleanTitle} » (4 à 6 paragraphes denses) : un cas pratique concret et réaliste du terrain avec arithmétique exacte mois par mois (prospection, conversion, CA, charges, marge nette = CA − coûts, temps investi et revenu horaire — sans jamais écrire le mot « simulation »), suivi d'une feuille de route datée J1–J30 et de repères de suivi mesurables. NE RÉPÈTE RIEN de la partie 1.`,
          },
        ];
      }
      if (partsCount === 3) {
        return [
          {
            label: 'Partie 1/3 (Réalité opérationnelle & Coûts cachés)',
            targetPartWords: perPartWords,
            instruction: `Rédige UNIQUEMENT la première section sous un sous-titre « ### ... » ORIGINAL et DESCRIPTIF spécifique à « ${cleanTitle} » (3 à 5 paragraphes denses : mécanisme opérationnel complet, distinction entre faible capital et temps réel investi, risques courants, gestion client/SAV, et ventilation honnête des coûts cachés — outils, commissions, déplacements, fiscalité). N'aborde pas encore l'offre ni les chiffres du cas terrain.`,
          },
          {
            label: 'Partie 2/3 (Architecture de l’offre & Objections)',
            targetPartWords: perPartWords,
            instruction: `Rédige UNIQUEMENT la deuxième section sous un sous-titre « ### ... » ORIGINAL et DESCRIPTIF spécifique à « ${cleanTitle} » (3 à 5 paragraphes denses : promesse de résultat mesurable et datée, livrables exacts expliqués simplement, tarification d'entrée soutenable, erreurs de positionnement à éviter, et réponses argumentées mot pour mot aux 3 objections clients majeures). NE RÉPÈTE PAS la partie 1.`,
          },
          {
            label: 'Partie 3/3 (Cas pratique du terrain & Mise en œuvre)',
            targetPartWords: targetWords - perPartWords * 2,
            instruction: `Rédige UNIQUEMENT la dernière moitié sous 2 sous-titres « ### ... » ORIGINAUX et DESCRIPTIFS spécifiques à « ${cleanTitle} » (4 à 6 paragraphes denses) : d'abord un cas concret d'activité vérifiable du premier prospect jusqu'à la marge nette = CA − coûts et au taux horaire réel (avec scénario prudent vs médian, sans jamais employer le mot « simulation »), puis un plan de mise en œuvre détaillé sur 7 jours et 30 jours avec seuils de pilotage. NE RÉPÈTE RIEN des parties 1 et 2.`,
          },
        ];
      }
      return [
        {
          label: 'Partie 1/4 (Réalité métier & Frais cachés)',
          targetPartWords: perPartWords,
          instruction: `Rédige UNIQUEMENT le premier volet sous un sous-titre « ### ... » ORIGINAL propre à « ${cleanTitle} » (mécanisme complet, chaîne de valeur, prérequis matériels minimaux, charge hebdomadaire réelle, limites, SAV et ventilation chiffrée des frais cachés).`,
        },
        {
          label: 'Partie 2/4 (Offre & Objections clients)',
          targetPartWords: perPartWords,
          instruction: `Rédige UNIQUEMENT le deuxième volet sous un sous-titre « ### ... » ORIGINAL propre à « ${cleanTitle} » (promesse datée, livrables précis, tarification d'entrée et paliers, réponses concrètes aux 3 objections clients majeures).`,
        },
        {
          label: 'Partie 3/4 (Cas concret chiffré)',
          targetPartWords: perPartWords,
          instruction: `Rédige UNIQUEMENT le troisième volet sous un sous-titre « ### ... » ORIGINAL propre à « ${cleanTitle} » (cas pratique concret sur 90 jours du premier contact à la marge nette réelle, scénario prudent vs médian, coûts ventilés et taux horaire, sans jamais employer le mot « simulation »).`,
        },
        {
          label: 'Partie 4/4 (Pilotage & Erreurs de terrain)',
          targetPartWords: targetWords - perPartWords * 3,
          instruction: `Rédige UNIQUEMENT le quatrième volet sous un sous-titre « ### ... » ORIGINAL propre à « ${cleanTitle} » (feuille de route J1–J7, consolidation J8–J30, indicateurs de suivi, seuils d'alerte et erreurs classiques observées sur le terrain).`,
        },
      ];
    }

    if (genreConfig.isNarrative) {
      if (partsCount === 2) {
        return [
          {
            label: 'Acte I du chapitre',
            targetPartWords: perPartWords,
            instruction: `Rédige la PREMIÈRE MOITIÉ narrative du chapitre (4 à 5 longs paragraphes immersifs) : ancrage sensoriel immédiat du décor, action en cours, tension initiale et dialogues développés. Sans conclure le chapitre.`,
          },
          {
            label: 'Acte II du chapitre',
            targetPartWords: targetWords - perPartWords,
            instruction: `Poursuis directement la SECONDE MOITIÉ narrative du chapitre (4 à 5 longs paragraphes) : rebondissement central, dialogues expressifs, résolution ou bascule dramatique de fin de chapitre. Enchaîne avec le récit déjà écrit SANS rien résumer ni répéter.`,
          },
        ];
      }
      return Array.from({ length: partsCount }, (_, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === partsCount - 1;
        return {
          label: `Séquence ${idx + 1}/${partsCount}`,
          targetPartWords: isLast ? targetWords - perPartWords * (partsCount - 1) : perPartWords,
          instruction: isFirst
            ? `Rédige l'OUVERTURE narrative du chapitre (3 à 5 paragraphes denses et vivants) : plonge immédiatement dans la scène, les gestes, les sensations et les premiers dialogues. Laisse l'intrigue ouverte pour la suite.`
            : isLast
            ? `Rédige le DÉNOUEMENT de ce chapitre (3 à 5 paragraphes denses) : climax émotionnel ou dramatique, échanges décisifs et chute fluide ouvrant sur le chapitre suivant. Zéro redite avec le début du chapitre.`
            : `Développe la MONTÉE DRAMATIQUE centrale (${idx + 1}/${partsCount}) en 3 à 5 paragraphes denses : nouvelles péripéties, confrontation, révélations et dialogues vivants en continuité stricte avec ce qui précède.`,
        };
      });
    }

    if (isStem || category === 'science_tech') {
      const nSlice1 = notions.slice(0, Math.ceil(notions.length / 2)).join(' ; ') || outlineItem.targetFocus;
      const nSlice2 = notions.slice(Math.ceil(notions.length / 2)).join(' ; ') || outlineItem.targetFocus;
      return partsCount <= 2
        ? [
            {
              label: 'Volet 1/2 (Fondements & Démonstrations)',
              targetPartWords: perPartWords,
              instruction: `Rédige UNIQUEMENT « ### Définitions & Fonctionnement » et « ### Développement & Formules » très complets sur : ${nSlice1}. Définitions rigoureuses, limites de validité, démonstrations complètes en notation Unicode propre et unités SI.`,
            },
            {
              label: 'Volet 2/2 (Applications, Exercices & Synthèse)',
              targetPartWords: targetWords - perPartWords,
              instruction: `Rédige UNIQUEMENT « ### Exemples & Applications pratiques », « ### Exercice résolu & Correction détaillée » (2 exercices progressifs avec Données / Formule / Calculs intermédiaires / Résultat SI / Vérification) et « ### À retenir » sur : ${nSlice2}.`,
            },
          ]
        : [
            {
              label: 'Volet 1/3 (Fondements & Théorie)',
              targetPartWords: perPartWords,
              instruction: `Rédige UNIQUEMENT « ### Définitions & Fonctionnement » et « ### Développement & Formules » approfondis sur : ${nSlice1}. Explique chaque loi, grandeur physique/chimique, unité SI et démonstration sans sauter d'étape.`,
            },
            {
              label: 'Volet 2/3 (Exemples & Cas limites)',
              targetPartWords: perPartWords,
              instruction: `Rédige UNIQUEMENT « ### Exemples & Applications pratiques » très complets sur : ${nSlice2}. Présente plusieurs exemples numériques détaillés, cas limites expérimentaux et erreurs classiques à éviter.`,
            },
            {
              label: 'Volet 3/3 (Exercices progressifs & Synthèse)',
              targetPartWords: targetWords - perPartWords * 2,
              instruction: `Rédige UNIQUEMENT « ### Exercice résolu & Correction détaillée » (2 ou 3 exercices de difficulté croissante avec Données / Formule utilisée / Méthode & Calculs intermédiaires / Résultat final + Unité SI / Vérification de cohérence) puis « ### À retenir ».`,
            },
          ];
    }

    if (category === 'expose_presentation') {
      if (partsCount <= 2) {
        return [
          {
            label: 'Volet 1/2 (Cadrage & Développement)',
            targetPartWords: perPartWords,
            instruction: `Rédige l'ouverture orale complète « ### ${cNum === 1 ? 'Introduction & Problématique' : 'Développement & Argumentation'} » et « ### Analyse & Références vérifiées » prêtes à réciter mot pour mot : contextualisation historique/scientifique rigoureuse, nuance terminologique si nécessaire, axes argumentés, faits datés, œuvres exactes et auteurs réels sans aucun méta-commentaire.`,
          },
          {
            label: 'Volet 2/2 (Conclusion & Jury Q&R)',
            targetPartWords: targetWords - perPartWords,
            instruction: `Rédige « ### Conclusion & Ouverture » (synthèse orale directe) suivie de « ### Fiche Questions-Réponses du jury » contenant 5 questions académiques pointues avec réponses complètes, argumentées et rigoureuses. NE RÉPÈTE PAS la partie 1.`,
          },
        ];
      }
      return [
        {
          label: 'Volet 1/3 (Cadrage & Développement I)',
          targetPartWords: perPartWords,
          instruction: `Rédige l'ouverture orale complète « ### ${cNum === 1 ? 'Introduction & Problématique' : 'Développement & Argumentation'} » prête à réciter mot pour mot : contextualisation historique/scientifique rigoureuse, nuance terminologique si nécessaire, problématique et premier axe argumenté.`,
        },
        {
          label: 'Volet 2/3 (Analyse & Références vérifiées)',
          targetPartWords: perPartWords,
          instruction: `Rédige la suite du discours oral sous « ### Analyse & Références vérifiées » : seconds axes argumentés, faits datés, œuvres exactes, auteurs réels et citations authentiques sans aucun méta-commentaire de mise en scène.`,
        },
        {
          label: 'Volet 3/3 (Conclusion & Jury Q&R)',
          targetPartWords: targetWords - perPartWords * 2,
          instruction: `Rédige « ### Conclusion & Ouverture » (synthèse orale directe) suivie de « ### Fiche Questions-Réponses du jury » contenant 5 questions académiques pointues avec réponses complètes, argumentées et rigoureuses.`,
        },
      ];
    }

    const partSplit = Math.max(1, Math.ceil(notions.length / partsCount));
    return Array.from({ length: partsCount }, (_, idx) => {
      const partNotions = notions.slice(idx * partSplit, (idx + 1) * partSplit);
      const notionsStr = partNotions.length > 0 ? partNotions.join(' ; ') : outlineItem.targetFocus;
      const isFirst = idx === 0;
      const isLast = idx === partsCount - 1;
      const targetPartW = isLast ? targetWords - perPartWords * (partsCount - 1) : perPartWords;

      if (isFirst) {
        return {
          label: `Volet 1/${partsCount} (Fondements & Mécanismes)`,
          targetPartWords: targetPartW,
          instruction: `Rédige la PREMIÈRE PARTIE approfondie de ce chapitre centrée sur : ${notionsStr}. Utilise des sous-titres "###" explicites et uniques (ex: mécanismes fondamentaux, définitions précises, contexte réel, critères clés). Couvre chaque notion avec explications détaillées, exemples concrets et applications.`,
        };
      }
      if (isLast) {
        return {
          label: `Volet ${partsCount}/${partsCount} (Applications avancées & Synthèse)`,
          targetPartWords: targetPartW,
          instruction: `Rédige la DERNIÈRE PARTIE approfondie de ce chapitre centrée sur : ${notionsStr}. Couvre les cas avancés, erreurs fréquentes à éviter, mise en œuvre étape par étape et points essentiels à retenir en puces "- " (en utilisant des sous-titres "###" distincts des volets précédents). NE RÉPÈTE RIEN des volets déjà rédigés.`,
        };
      }
      return {
        label: `Volet ${idx + 1}/${partsCount} (Analyse & Cas pratiques)`,
        targetPartWords: targetPartW,
        instruction: `Rédige la PARTIE INTERMÉDIAIRE ${idx + 1}/${partsCount} approfondie de ce chapitre centrée EXCLUSIVEMENT sur : ${notionsStr}. Développe les mécanismes avancés, études/situations concrètes, nuances et objections pratiques sous des sous-titres "###" nouveaux et spécifiques à cet angle.`,
      };
    });
  };

  let lastChapterError: GeminiErrorDetails | undefined;
  let timedOut = false;

  const isSinglePass = targetWords <= 1150;
  const supportsFiveParts =
    !spec.isBusinessLaunch &&
    !isStem &&
    category !== 'science_tech' &&
    category !== 'expose_presentation';
  const plannedPartsCount = isSinglePass
    ? 1
    : targetWords <= 3250
    ? 2
    : targetWords <= 5000
    ? 3
    : supportsFiveParts && targetWords > 6500
    ? 5
    : 4;
  const totalBudgetTimeoutMs = isSinglePass ? 95000 : plannedPartsCount * 55000 + 35000;

  const aiTimeout = new Promise<null>((res) =>
    setTimeout(() => {
      timedOut = true;
      res(null);
    }, totalBudgetTimeoutMs)
  );

  const singlePartSchema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      epigraph: { type: Type.STRING },
      paragraphs: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      scene: {
        type: Type.OBJECT,
        properties: {
          paragraphIndex: { type: Type.INTEGER },
          location: { type: Type.STRING },
          atmosphere: { type: Type.STRING },
          actions: { type: Type.STRING },
          imagePrompt: { type: Type.STRING },
          caption: { type: Type.STRING },
        },
      },
    },
    required: ['paragraphs'],
  };

  const callSinglePart = async (
    partPrompt: string,
    partTag: string
  ): Promise<{ paragraphs: string[]; epigraph?: string; scene?: any } | null> => {
    for (let jsonAttempt = 0; jsonAttempt < 2; jsonAttempt++) {
      if (timedOut) return null;
      const res = await callGeminiWithResilience(ai, {
        contents: [{ role: 'user', parts: [{ text: partPrompt }] }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: singlePartSchema,
        },
        timeoutMs: 30000,
        totalBudgetMs: 36000,
        maxRetriesPerModel: 1,
        contextTag: partTag,
        preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
      });
      lastChapterError = res.lastError;
      if (!res.text) return null;
      try {
        const parsed = safeParseLlmJson<any>(res.text);
        if (Array.isArray(parsed?.paragraphs) && parsed.paragraphs.length >= 1) {
          const cleanPars: string[] = parsed.paragraphs
            .filter((p: any) => typeof p === 'string' && p.trim().length > 20)
            .map((p: string) => {
              const sanitized = genreConfig.isNarrative ? stripOffGenreNarrativeHeadings(p) : p;
              return polish(deduplicateSentences(sanitized));
            })
            .filter((p: string) => p.trim().length > 15);
          if (cleanPars.length >= 1) {
            return {
              paragraphs: cleanPars,
              epigraph: parsed.epigraph ? polish(String(parsed.epigraph)) : undefined,
              scene: parsed.scene,
            };
          }
        }
      } catch (parseErr: any) {
        if (jsonAttempt === 1) {
          console.info(`[${partTag}] Recovered after malformed JSON response (${parseErr?.message || 'parse error'}).`);
        }
      }
    }
    return null;
  };

  const aiGen = (async () => {
    let accumulatedParagraphs: string[] = [];
    let chosenEpigraph: string | undefined;
    let chosenScene: any;

    const expertPersona = getSeniorExpertPersona(category, spec);

    const antiRepMemoryBlock = buildAntiRepetitionPromptBlock(continuity);
    const interChapterLinkFull = buildInterChapterContinuityBlock({
      cNum,
      totalChapters,
      outlineItem,
      continuity,
      previousChaptersParagraphs,
      allOutline,
      isNarrative: genreConfig.isNarrative,
      includeOpening: true,
      includeClosing: true,
    });

    if (isSinglePass) {
      const singlePrompt = `${expertPersona} Tu rédiges le chapitre ${cNum}/${totalChapters} d'un ouvrage de référence complet, original, ${genreConfig.isNarrative ? 'littéraire et captivant' : 'incarné et d’une autorité éditoriale publiable'} sur « ${spec.exactSubject} » (genre : ${category}, public cible : ${spec.audienceLevel}).

PARAMÈTRES EXIGÉS POUR L'OUVRAGE (RESPECT STRICT) :
- LANGUE OBLIGATOIRE : ${language}. Rédige L'INTÉGRALITÉ du chapitre (titre, épigraphe${genreConfig.isNarrative ? '' : ', sous-titres "###"'}, texte${genreConfig.isNarrative ? ', dialogues' : ', exemples et listes'}) en ${language} naturel et irréprochable. (Seuls les champs de "scene" destinés à l'illustration peuvent inclure des repères visuels clairs.)
- STYLE D'ÉCRITURE EXIGÉ : ${styleDirective}
- CONSIGNES PARTICULIÈRES : ${spec.specialInstructions}

TITRE VALIDÉ DU CHAPITRE (INTERDICTION DE LE MODIFIER) : ${cleanTitle}${objectiveLine}${notionsLine}
Angle exclusif de ce chapitre : ${verifiedFactsResult.uniqueAngle}${knowledgeLine}

RÉSUMÉ DES CHAPITRES PRÉCÉDENTS — ne répète aucune idée, exemple, statistique, formulation ni sous-titre déjà vus :
${previousSummaries}
${interChapterLinkFull}${antiRepMemoryBlock}
${factsBlock}
EXIGENCES D'ÉDITION DE RÉFÉRENCE :
1. FIDÉLITÉ STRICTE AU SUJET : traite EXCLUSIVEMENT « ${spec.exactSubject} ». N'introduis jamais un thème étranger, ne remplace jamais le sujet et conserve strictement le titre « ${cleanTitle} ».
2. MAÎTRISE DE PRATICIEN & PROFONDEUR : ${genreConfig.isNarrative ? 'fais avancer le récit avec de véritables scènes vivantes, des dialogues expressifs, des descriptions sensorielles et une progression émotionnelle authentique' : 'écris avec le discernement d’un expert comptant cinquante années d’expérience : explique les mécanismes sous-jacents, tranche les arbitrages délicats, nomme les erreurs fréquentes et les précautions ou contre-indications concrètes, et appuie chaque point par des exemples tangibles et vérifiables. Chaque paragraphe doit apporter une substance nouvelle.'}
3. HONNÊTETÉ & VOIX HUMAINE : n'invente JAMAIS de fausses statistiques, fausses études cliniques, citations apocryphes ni faux témoignages. Lorsqu'un résultat varie selon le contexte (terrain, âge, fiscalité, tolérance), nuance-le naturellement comme un maître chevronné devant ses lecteurs — sans jamais écrire d'avertissement robotique ni mentionner d'IA, d'algorithme ou de simulation.
4. PROSE NATURELLE & ZÉRO CLICHÉ IA : écris dans un ${language} fluide, varié et incarné, sans aucune formule creuse (« Dans un monde en constante évolution », « Force est de constater », « Il est crucial/essentiel de noter », « Plongeons dans », « En somme », « véritable catalyseur »), sans jargon pseudo-scientifique et sans méta-commentaire.
5. LONGUEUR & ARCHITECTURE ORGANIQUE : ne répète jamais « ${cleanTitle} » en sous-titre interne. Utilise ${genreConfig.structureInstruction(language, cleanTitle)}. Vise environ ${minWords} à ${maxWords} mots denses et substantiels sur ${Math.max(4, targetParagraphsCount)} à ${Math.max(targetParagraphsCount + 2, 6)} paragraphes/sections${genreConfig.isNarrative ? ' (ZÉRO puce technique, ZÉRO "Idée principale", ZÉRO "Actions pratiques", ZÉRO "Notions")' : ', avec une alternance équilibrée de paragraphes narratifs d’analyse, de **termes clés** en gras et de puces "- " uniquement lorsque la clarté l’exige (pas de listes mécaniques uniformes à chaque paragraphe)'}.${sensitiveRule}

${categoryInstructions}

GÉNÈRE UNIQUEMENT UN OBJET JSON STRICT AVEC CETTE STRUCTURE :
{
  "title": "${cleanTitle}",
  "epigraph": "Citation authentique vérifiée ou repère éditorial propre à ce chapitre en ${language} (sans citation inventée)",
  "paragraphs": [
${genreConfig.jsonExampleParagraphs}
  ],
  "scene": {
    "paragraphIndex": 1,
    "location": "Lieu ou contexte réaliste directement illustré dans le chapitre (sans visage humain si thème religieux)",
    "atmosphere": "Atmosphère réaliste et professionnelle",
    "actions": "Description fidèle au passage exact du chapitre (zéro scène décorative hors-sujet)",
    "imagePrompt": "Exhaustive ultra-realistic English 35mm DSLR photograph (40-90 words) depicting EVERY physical person, posture, object, ingredient, animal, garment, tool and setting mentioned in paragraphIndex — nothing omitted, natural real-world lighting, NOT a drawing, NOT 3D CGI, zero text",
    "caption": "Légende précise liée directement au passage en ${language}"
  }
}`;
      const resSingle = await callSinglePart(singlePrompt, `ALIAS AI Ch.${cNum}`);
      if (!resSingle || resSingle.paragraphs.length < 2) return null;
      accumulatedParagraphs = resSingle.paragraphs;
      chosenEpigraph = resSingle.epigraph;
      chosenScene = resSingle.scene;

      // Verify single-pass depth & expand missing notions/depth immediately if shallow
      const singlePassWords = countChapterWords(accumulatedParagraphs);
      if (!timedOut && singlePassWords < Math.round(targetWords * 0.78)) {
        const missingWords = Math.max(420, Math.min(950, targetWords - singlePassWords));
        const coveredHeadings = accumulatedParagraphs
          .map((p) => p.split('\n')[0].replace(/^###\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 10)
          .join(' | ');
        const missingNotions = (outlineItem.notions || [])
          .filter((n) => {
            const stem = n.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).find((w) => w.length >= 4);
            return stem ? !accumulatedParagraphs.join(' ').toLowerCase().includes(stem.slice(0, 5)) : false;
          })
          .slice(0, 4);
        const expandPrompt = `Tu approfondis le chapitre ${cNum} (« ${cleanTitle} ») de l'ouvrage sur « ${spec.exactSubject} » (${category}, ${language}) pour garantir un niveau professionnel sans survol superficiel.
Sous-titres déjà rédigés (NE PAS RÉPÉTER) : ${coveredHeadings || cleanTitle}.${missingNotions.length > 0 ? `\nNotions indispensables à développer impérativement ici : ${missingNotions.join(' ; ')}.` : ''}

Rédige environ **${Math.round(missingWords * 0.9)} à ${Math.round(missingWords * 1.15)} mots** supplémentaires en **3 à 5 paragraphes denses** apportant uniquement de la matière inédite et concrète (${genreConfig.isNarrative ? 'scène développée, tension dramatique et dialogues vivants sans rubrique technique' : 'mécanismes détaillés, cas pratiques chiffrés ou scénarios de terrain, erreurs fréquentes à corriger et protocoles pas à pas sous des sous-titres "###" originaux'}).
Style : ${styleDirective}. Langue : ${language}. Zéro cliché IA, zéro redite.

JSON STRICT :
{
  "paragraphs": [
    "${genreConfig.isNarrative ? 'Développement narratif inédit et immersif...' : '### Approfondissement pratique et mécanismes clés\\nAnalyse détaillée, exemple concret et critères vérifiables...'}"
  ]
}`;
        const resExpand = await callSinglePart(expandPrompt, `ALIAS AI Ch.${cNum} DepthBoost`);
        if (resExpand && resExpand.paragraphs.length > 0) {
          accumulatedParagraphs.push(...resExpand.paragraphs);
        }
      }
    } else {
      const partDirectives = buildMultiPartDirectives(plannedPartsCount);
      for (let pIdx = 0; pIdx < partDirectives.length; pIdx++) {
        if (timedOut) break;
        const part = partDirectives[pIdx];
        const partMinW = Math.round(part.targetPartWords * 0.88);
        const partMaxW = Math.round(part.targetPartWords * 1.18);
        const writtenDigest =
          accumulatedParagraphs.length > 0
            ? accumulatedParagraphs
                .map((p, idx) => {
                  const firstLine = p.split('\n')[0].replace(/\*\*/g, '').slice(0, 120);
                  const bodyPeek = p.replace(/^###[^\n]*\n?/, '').replace(/\*\*/g, '').slice(0, 110);
                  return `- Bloc ${idx + 1} (${firstLine}) : ${bodyPeek}...`;
                })
                .join('\n')
            : 'Aucun bloc encore rédigé dans ce chapitre.';

        const interChapterPartLink = buildInterChapterContinuityBlock({
          cNum,
          totalChapters,
          outlineItem,
          continuity,
          previousChaptersParagraphs,
          allOutline,
          isNarrative: genreConfig.isNarrative,
          includeOpening: pIdx === 0,
          includeClosing: pIdx === partDirectives.length - 1,
        });

        const partPrompt = `${expertPersona} Tu rédiges un ouvrage de référence de niveau éditorial irréprochable, destiné à une publication professionnelle, où chaque page doit offrir la densité, la nuance et la maîtrise d'un auteur comptant cinquante années de métier.
Tu rédiges actuellement **${part.label}** du chapitre ${cNum}/${totalChapters} sur « ${spec.exactSubject} » (genre : ${category}, public : ${spec.audienceLevel}).

PARAMÈTRES EXIGÉS PAR L'AUTEUR :
- LANGUE OBLIGATOIRE : ${language}.
- STYLE D'ÉCRITURE EXIGÉ : ${styleDirective}
- CONSIGNES PARTICULIÈRES : ${spec.specialInstructions}

TITRE VALIDÉ DU CHAPITRE : ${cleanTitle}${objectiveLine}${notionsLine}
Angle exclusif de ce chapitre : ${verifiedFactsResult.uniqueAngle}${knowledgeLine}

CHAPITRES PRÉCÉDENTS DU LIVRE :
${previousSummaries}
${interChapterPartLink}${antiRepMemoryBlock}
BLOCS DÉJÀ RÉDIGÉS DANS CE MÊME CHAPITRE ${cNum} (INTERDICTION ABSOLUE DE RÉPÉTER CES IDÉES, CHIFFRES, EXEMPLES OU SOUS-TITRES) :
${writtenDigest}

${pIdx === 0 ? factsBlock : ''}
MISSION PRÉCISE POUR CE VOLET (${part.label}) :
${part.instruction}

EXIGENCES IMPÉRATIVES DE QUALITÉ ET DE VOLUME :
1. DENSITÉ D'EXPERT SANS REMPLISSAGE : écris environ **${partMinW} à ${partMaxW} mots** répartis sur **4 à 7 paragraphes riches et structurés**${genreConfig.isNarrative ? ' (prose immersive et dialogues naturels UNIQUEMENT, ZÉRO sous-titre technique)' : ' (analyse de fond, mécanismes précis, contre-exemples, seuils ou dosages réels, **notions clés** en gras et puces "- " utilisées avec mesure et sous-titres "###" propres à ce chapitre)'}.
2. ZÉRO CLICHÉ IA, ZÉRO RÉPÉTITION ET ZÉRO TRACE SYSTÈME : chaque phrase apporte une précision neuve liée à « ${cleanTitle} ». N'invente ni fausse étude ni faux témoignage, n'emploie aucune formule artificielle (« Force est de constater », « Il est crucial de », « Dans un monde en constante évolution », « simulation réaliste ») et ne mentionne jamais d'IA.
3. LANGUE IRRÉPROCHABLE en ${language}.${sensitiveRule}

${categoryInstructions}

GÉNÈRE UNIQUEMENT UN OBJET JSON STRICT :
{${pIdx === 0 ? `
  "epigraph": "Phrase d'accroche ou repère éditorial propre à ce chapitre en ${language}",` : ''}
  "paragraphs": [
    "${genreConfig.isNarrative ? 'Paragraphe narratif dense et immersif...' : '### Sous-titre précis propre à ce volet\\nExplication approfondie, mécanisme et exemple concret...'}"
  ]${pIdx === 0 ? `,
  "scene": {
    "paragraphIndex": 1,
    "location": "Lieu ou contexte réaliste directement illustré dans le chapitre",
    "atmosphere": "Atmosphère réaliste et professionnelle",
    "actions": "Description fidèle au passage exact du chapitre",
    "imagePrompt": "Exhaustive ultra-realistic English 35mm DSLR photograph (40-90 words) depicting EVERY physical person, posture, object, ingredient, animal, garment, tool and setting mentioned in paragraphIndex — nothing omitted, natural real-world lighting, NOT a drawing, NOT 3D CGI, zero text",
    "caption": "Légende précise en ${language}"
  }` : ''}
}`;

        const resPart = await callSinglePart(partPrompt, `ALIAS AI Ch.${cNum} ${part.label}`);
        if (resPart && resPart.paragraphs.length > 0) {
          accumulatedParagraphs.push(...resPart.paragraphs);
          if (pIdx === 0) {
            if (resPart.epigraph) chosenEpigraph = resPart.epigraph;
            if (resPart.scene) chosenScene = resPart.scene;
          }
        }
      }

      // Supplementary expansion pass if total words still significantly short of targetWords (> 260 words deficit)
      const wordsAfterParts = countChapterWords(accumulatedParagraphs);
      if (!timedOut && accumulatedParagraphs.length >= 2 && wordsAfterParts < Math.round(targetWords * 0.78)) {
        const missingWords = Math.max(450, Math.min(1000, targetWords - wordsAfterParts));
        const coveredHeadings = accumulatedParagraphs
          .map((p) => p.split('\n')[0].replace(/^###\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 12)
          .join(' | ');
        const supplementPrompt = `Tu complètes le chapitre ${cNum} (« ${cleanTitle} ») de l'ouvrage sur « ${spec.exactSubject} » (${category}, ${language}) afin que chaque page imprimée soit bien remplie avec un apport éditorial substantiel.
Éléments déjà couverts dans ce chapitre (NE PAS RÉPÉTER) : ${coveredHeadings}.

Rédige environ **${Math.round(missingWords * 0.9)} à ${Math.round(missingWords * 1.15)} mots** supplémentaires répartis en **3 à 5 paragraphes** apportant UNIQUEMENT des compléments inédits à forte valeur sur « ${cleanTitle} » (${genreConfig.isNarrative ? 'nouvelle scène développée, dialogues et tension sans aucune rubrique technique' : 'cas pratiques additionnels, erreurs critiques à éviter, critères de vérification ou nuances de terrain sous des sous-titres "###" inédits'}).
Style : ${styleDirective}. Langue : ${language}. Zéro répétition, zéro remplissage creux.

JSON STRICT UNIQUEMENT :
{
  "paragraphs": [
    "${genreConfig.isNarrative ? 'Suite immersive inédite du chapitre...' : '### Approfondissement & Cas de terrain complémentaires\\nExplication concrète et directement actionnable...'}"
  ]
}`;
        const resSup = await callSinglePart(supplementPrompt, `ALIAS AI Ch.${cNum} Extension`);
        if (resSup && resSup.paragraphs.length > 0) {
          accumulatedParagraphs.push(...resSup.paragraphs);
        }
      }

      if (accumulatedParagraphs.length < 2) return null;
    }

    // Inspect for repetitions and run targeted AI anti-repetition rewrite first before deterministic sentence cleanup
    const isStructuredRefrainOk = category === 'religious_hadith' || category === 'academic_stem';
    const repAudit = auditParagraphRepetitions(accumulatedParagraphs, previousChaptersParagraphs, isStructuredRefrainOk);
    let finalParagraphs = accumulatedParagraphs;

    if (repAudit.hasSevereRepetition) {
      console.warn(
        `[ALIAS Repetition Audit] Flagged ${repAudit.duplicateCount} overlap(s) in Ch.${cNum}. Running AI anti-repetition rewrite + deduplication.`
      );
      let candidateParagraphs = accumulatedParagraphs;
      if (!timedOut) {
        candidateParagraphs = await rewriteFlaggedParagraphsAntiRepetitionAI(
          ai,
          spec,
          cleanTitle,
          accumulatedParagraphs,
          repAudit.flaggedParagraphIndices,
          previousChaptersParagraphs,
          language,
          genreConfig.isNarrative,
          continuity.usedSubheadings || []
        );
      }
      finalParagraphs = candidateParagraphs.map((p) => {
        const cleaned = genreConfig.isNarrative ? stripOffGenreNarrativeHeadings(p) : p;
        return polish(deduplicateSentences(cleaned));
      });
    }

    const idFact = verifiedFactsResult.factsList.find((f) => f.startsWith('Hadith ID : '));
    const refFact = verifiedFactsResult.factsList.find((f) => f.startsWith('Recueil canonique de référence : '));
    if (idFact) {
      const hId = idFact.replace('Hadith ID : ', '').trim();
      if (!continuity.studiedHadithIds) continuity.studiedHadithIds = [];
      if (!continuity.studiedHadithIds.includes(hId)) continuity.studiedHadithIds.push(hId);
    }
    if (refFact) {
      const hRef = refFact.replace('Recueil canonique de référence : ', '').trim();
      if (!continuity.studiedHadithRefs) continuity.studiedHadithRefs = [];
      if (!continuity.studiedHadithRefs.includes(hRef)) continuity.studiedHadithRefs.push(hRef);
    }

    if (!continuity.chapterSummaries) {
      continuity.chapterSummaries = [];
    }
    const arcSummary = buildCompactArcSummary(finalParagraphs);
    const existingSumIdx = continuity.chapterSummaries.findIndex((s) => s.number === cNum);
    const sumEntry: ChapterSummaryItem = {
      number: cNum,
      title: cleanTitle,
      summary3Lines: arcSummary,
    };
    if (existingSumIdx >= 0) {
      continuity.chapterSummaries[existingSumIdx] = sumEntry;
    } else {
      continuity.chapterSummaries.push(sumEntry);
    }

    const chapterCleanTitle = polish(cleanTitle);
    const cleanedEpigraph = chosenEpigraph ? polish(chosenEpigraph) : undefined;
    const rawParaIdx = Number(chosenScene?.paragraphIndex);
    const safeParaIdx =
      Number.isFinite(rawParaIdx) && rawParaIdx >= 0 && rawParaIdx < finalParagraphs.length
        ? rawParaIdx
        : Math.min(1, Math.max(0, finalParagraphs.length - 1));

    const scene: VisualScene = {
      id: `scene-c${cNum}-1`,
      sceneNumber: cNum,
      paragraphIndex: safeParaIdx,
      charactersPresent: characters.map((c) => c.name),
      location: chosenScene?.location || `Illustration du Chapitre ${cNum}`,
      timeOfDay: 'Lumière naturelle réaliste',
      atmosphere: chosenScene?.atmosphere || (isHadith ? 'Sérénité et respect sacré' : 'Réalisme éditorial et clarté'),
      actions: chosenScene?.actions || outlineItem.targetFocus,
      emotions: isTale ? 'Complicité' : isHadith ? 'Recueillement' : 'Sérieux éditorial',
      imagePrompt:
        (typeof chosenScene?.imagePrompt === 'string' && chosenScene.imagePrompt.trim().length >= 18
          ? chosenScene.imagePrompt.trim()
          : '') ||
        outlineItem.scenePrompt ||
        `${chosenScene?.actions || outlineItem.targetFocus}, ${chosenScene?.location || chapterCleanTitle}`,
      caption: chosenScene?.caption || chapterCleanTitle
    };

    const builtChapter: Chapter = {
      id: `chap-${cNum}`,
      number: cNum,
      title: chapterCleanTitle,
      objective: genreConfig.isNarrative ? undefined : outlineItem.objective,
      notions: genreConfig.isNarrative ? undefined : outlineItem.notions,
      epigraph: cleanedEpigraph,
      paragraphs: finalParagraphs,
      scenes: [scene]
    };
    recordChapterIntoContinuity(continuity, builtChapter);

    console.log(`[ALIAS Chapter AI] Completed Ch.${cNum}: ${finalParagraphs.length} blocks, ~${countChapterWords(finalParagraphs)} words.`);

    return builtChapter;
  })();

  const chapterObj = await Promise.race([aiGen, aiTimeout]);
  if (chapterObj) {
    return chapterObj;
  }

  const reason = lastChapterError?.reason || (timedOut ? 'timeout' : 'ai_error');
  const isFatalAuth = reason === 'auth_error' || reason === 'missing_key';
  if (!isFatalAuth) {
    console.warn(
      `[ALIAS Chapter AI] Falling back cleanly to procedural domain chapter for Ch.${cNum} after ${reason} (${lastChapterError?.message || 'timeout'}).`
    );
    const fallbackChapter = generateProceduralDomainChapter(
      spec,
      outlineItem,
      characters,
      cNum,
      totalChapters,
      Math.max(targetParagraphsCount, 5),
      continuity,
      researchDossier
    );
    return fallbackChapter;
  }

  const errMsg = lastChapterError?.message || 'Clé API Gemini manquante ou refusée côté serveur.';
  const err = new Error(errMsg) as Error & { statusCode?: number; reason?: string };
  err.statusCode = 403;
  err.reason = reason;
  throw err;
}

/**
 * Surgically expands an existing shallow chapter with fresh concrete depth,
 * missing notions, case examples, and practical mechanisms without erasing existing prose.
 */
export async function expandChapterDepthIfNeededAI(
  ai: GoogleGenAI | null,
  spec: BookSpecification,
  chapter: Chapter,
  outlineItem: { objective?: string; notions?: string[]; targetFocus?: string } | undefined,
  minExpectedWords: number,
  continuity?: ContinuityContext
): Promise<Chapter> {
  if (!ai) return chapter;
  const currentParagraphs = Array.isArray(chapter.paragraphs) ? [...chapter.paragraphs] : [];
  const countWords = (pars: string[]) =>
    pars.reduce((sum, p) => sum + (p.trim() ? p.trim().split(/\s+/).length : 0), 0);
  const currentWords = countWords(currentParagraphs);
  if (currentWords >= minExpectedWords) return chapter;

  const language = (spec.language || 'Français').trim();
  const isFrench = /^fr/i.test(language);
  const polish = (txt: string): string =>
    isFrench
      ? polishFrenchEditorialText(txt)
      : normalizeMathAndChemistryNotation(txt || '').replace(/[ \t]{2,}/g, ' ').trim();
  const cleanTitle = sanitizeChapterTitle(chapter.title);
  const genreConfig = buildGenreStructureConfig(spec.bookCategory, spec, cleanTitle);
  const missingWords = Math.max(380, Math.min(1100, minExpectedWords - currentWords + 120));

  const coveredHeadings = currentParagraphs
    .map((p) => p.split('\n')[0].replace(/^###\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 12)
    .join(' | ');
  const combinedBodyLower = currentParagraphs.join(' ').toLowerCase();
  const missingNotions = (outlineItem?.notions || chapter.notions || [])
    .filter((n) => {
      const stem = n.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).find((w) => w.length >= 4);
      return stem ? !combinedBodyLower.includes(stem.slice(0, 5)) : false;
    })
    .slice(0, 5);
  const antiRepBlock = continuity ? buildAntiRepetitionPromptBlock(continuity) : '';

  const prompt = `Tu approfondis en profondeur le chapitre ${chapter.number} (« ${cleanTitle} ») de l'ouvrage sur « ${spec.exactSubject} » (${spec.bookCategory}, ${language}) afin d'éliminer tout survol et d'offrir une réelle valeur éditoriale vendable.
Contenu déjà présent (NE JAMAIS RÉPÉTER NI REFORMULER) : ${coveredHeadings || currentParagraphs.slice(0, 2).map((p) => p.slice(0, 100)).join(' | ')}.${missingNotions.length > 0 ? `\nNotions à couvrir impérativement dans cet ajout : ${missingNotions.join(' ; ')}.` : ''}${antiRepBlock ? `\n${antiRepBlock}` : ''}

Rédige environ **${Math.round(missingWords * 0.9)} à ${Math.round(missingWords * 1.15)} mots** supplémentaires répartis en **3 à 5 paragraphes denses** apportant uniquement des compléments substantiels et inédits (${genreConfig.isNarrative ? 'scène narrative développée, tension et dialogues expressifs sans rubrique technique' : 'mécanismes avancés, exemple concret détaillé, erreurs critiques à corriger et mise en œuvre vérifiable sous des sous-titres "###" originaux'}).
Langue : ${language}. Zéro cliché IA, zéro méta-commentaire.

JSON STRICT UNIQUEMENT :
{
  "paragraphs": [
    "${genreConfig.isNarrative ? 'Suite immersive inédite...' : '### Approfondissement technique et mise en pratique\\nAnalyse détaillée, mécanisme concret et cas vérifiable...'}"
  ]
}`;

  const res = await callGeminiWithResilience(ai, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: { responseMimeType: 'application/json' },
    timeoutMs: 22000,
    totalBudgetMs: 24000,
    maxRetriesPerModel: 1,
    contextTag: `Depth Repair Ch.${chapter.number}`,
    preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  });

  if (!res.text) return chapter;
  try {
    const parsed = safeParseLlmJson<any>(res.text);
    const added: string[] = Array.isArray(parsed?.paragraphs)
      ? parsed.paragraphs
          .filter((p: any) => typeof p === 'string' && p.trim().length > 25)
          .map((p: string) => {
            const sanitized = genreConfig.isNarrative ? stripOffGenreNarrativeHeadings(p) : p;
            return polish(deduplicateSentences(sanitized));
          })
          .filter((p: string) => p.trim().length > 20)
      : [];
    if (added.length === 0) return chapter;
    return {
      ...chapter,
      paragraphs: [...currentParagraphs, ...added],
    };
  } catch {
    return chapter;
  }
}

/**
 * Generates up to 2 short chapters in one request ONLY when calibrated <= 620 words/chapter.
 * Medium & deep chapters (> 620 words/chapter) run individually with depth verification.
 */
export async function generateChapterBatchAI(
  ai: GoogleGenAI,
  spec: BookSpecification,
  batchItems: PlannedChapterOutline[],
  characters: CharacterSheet[],
  totalChapters: number,
  targetParagraphsCount: number,
  writingStyle: string,
  continuity: ContinuityContext,
  previousChaptersParagraphs: string[][] = [],
  researchDossier?: ResearchDossier,
  allOutline: PlannedChapterOutline[] = []
): Promise<Chapter[]> {
  if (!batchItems || batchItems.length === 0) return [];
  if (batchItems.length === 1 || batchItems.length > 2 || (spec.targetWordsPerChapter || 1200) > 620) {
    const out: Chapter[] = [];
    const runningPrev = [...previousChaptersParagraphs];
    for (const item of batchItems) {
      const single = await generateDomainChapterAI(
        ai,
        spec,
        item,
        characters,
        item.number,
        totalChapters,
        targetParagraphsCount,
        writingStyle,
        continuity,
        runningPrev,
        researchDossier,
        allOutline
      );
      out.push(single);
      runningPrev.push(single.paragraphs || []);
    }
    return out;
  }

  const category = spec.bookCategory;
  const language = (spec.language || 'Français').trim();
  const isFrench = /^fr/i.test(language);
  const polish = (txt: string): string =>
    isFrench
      ? polishFrenchEditorialText(txt)
      : normalizeMathAndChemistryNotation(txt || '').replace(/[ \t]{2,}/g, ' ').trim();
  const isHadith = category === 'religious_hadith';
  const isTale = category === 'children_tale';

  const targetWords = Math.max(400, Math.min(1050, spec.targetWordsPerChapter || 650));
  const minWords = Math.round(targetWords * 0.85);
  const maxWords = Math.round(targetWords * 1.15);
  const styleDirective = describeWritingStyleDirective(writingStyle || spec.toneAndStyle);

  const previousSummaries =
    continuity.chapterSummaries && continuity.chapterSummaries.length > 0
      ? continuity.chapterSummaries
          .map((s) => `- Chapitre ${s.number} (« ${s.title} ») :\n  ${s.summary3Lines}`)
          .join('\n\n')
      : continuity.accumulatedSummary || 'Début de l’ouvrage.';

  const batchGenreConfig = buildGenreStructureConfig(category, spec, sanitizeChapterTitle(batchItems[0].title));

  const batchSpecsBlock = batchItems
    .map((item) => {
      const cleanTitle = sanitizeChapterTitle(item.title);
      const facts = buildChapterVerifiedFacts(
        spec,
        item,
        item.number,
        totalChapters,
        continuity,
        researchDossier
      );
      return [
        `--- CHAPITRE ${item.number}/${totalChapters} ---`,
        `Titre verrouillé : ${cleanTitle}`,
        !batchGenreConfig.isNarrative && item.objective ? `Objectif : ${item.objective}` : '',
        !batchGenreConfig.isNarrative && item.notions && item.notions.length > 0
          ? `Notions exclusives : ${item.notions.join(' ; ')}`
          : '',
        item.bridgeFromPrevious ? `Enchaînement depuis le chapitre précédent : ${item.bridgeFromPrevious}` : '',
        item.transitionToNext ? `Ouverture vers le chapitre suivant : ${item.transitionToNext}` : '',
        `Angle : ${facts.uniqueAngle}`,
        facts.necessiteSourcesVerifiees ? facts.formattedFactsBlock : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');

  const batchExpertPersona = getSeniorExpertPersona(category, spec);
  const batchBusinessRule = spec.isBusinessLaunch
    ? `\n5. POSTURE DE DIRIGEANT CINQUANTENAIRE : tu écris pour des lecteurs lucides démarrant avec un budget maîtrisé. Zéro promesse irréaliste (« zéro effort », « zéro contrainte », « garanti à 100 % »), zéro mot « simulation », zéro répétition. Pour chaque chapitre, invente 3 à 4 sous-titres « ### ... » ORIGINAUX et SPÉCIFIQUES à ce chapitre couvrant : la mécanique réelle (limites, SAV, temps requis, frais cachés), la structuration de l'offre et 3 objections clients, un cas pratique du terrain arithmétiquement exact (marge nette = CA − coûts), et la mise en œuvre datée avec seuils de pilotage. Champ "epigraph" : leçon d'expérience forte propre au chapitre.`
    : '';

  const batchAntiRepMemory = buildAntiRepetitionPromptBlock(continuity);
  const firstInBatch = batchItems[0];
  const lastInBatch = batchItems[batchItems.length - 1];
  const batchContinuityBridge = buildInterChapterContinuityBlock({
    cNum: firstInBatch.number,
    totalChapters,
    outlineItem: firstInBatch,
    continuity,
    previousChaptersParagraphs,
    allOutline,
    isNarrative: batchGenreConfig.isNarrative,
    includeOpening: true,
    includeClosing: false,
  });
  const afterBatchOutline =
    lastInBatch.number < totalChapters
      ? allOutline.find((o) => o.number === lastInBatch.number + 1)
      : undefined;
  const batchClosingBridge =
    lastInBatch.number < totalChapters
      ? `\n- RELAIS ENTRE CHAPITRES DU LOT & SORTIE : Le chapitre ${batchItems[1].number} (« ${sanitizeChapterTitle(batchItems[1].title)} ») DOIT enchaîner directement sur la conclusion ou scène finale du chapitre ${batchItems[0].number} sans redite ni coupure. Termine ensuite le chapitre ${lastInBatch.number} sur une ouverture naturelle vers le chapitre ${lastInBatch.number + 1}${afterBatchOutline?.title ? ` (« ${afterBatchOutline.title} »)` : ''} sans formule scolaire.\n`
      : `\n- RELAIS INTERNE DU LOT : Le chapitre ${batchItems[1].number} (« ${sanitizeChapterTitle(batchItems[1].title)} ») DOIT enchaîner directement sur la fin du chapitre ${batchItems[0].number} dans une progression fluide et cohérente.\n`;

  const prompt = `${batchExpertPersona} Rédige en UN SEUL JSON les ${batchItems.length} chapitres suivants d'un ouvrage de référence publiable sur « ${spec.exactSubject} » (genre : ${category}, public : ${spec.audienceLevel}).

PARAMÈTRES OBLIGATOIRES :
- LANGUE OBLIGATOIRE : ${language} (intégralité des titres, épigraphes${batchGenreConfig.isNarrative ? '' : ', sous-titres "###"'}, textes${batchGenreConfig.isNarrative ? ' et dialogues' : ' et listes'}).
- STYLE D'ÉCRITURE : ${styleDirective}
- CONSIGNES : ${spec.specialInstructions}
- CONTINUITÉ (ne rien répéter des chapitres précédents ni entre les chapitres de ce lot, y compris les sous-titres) :
${previousSummaries}
${batchContinuityBridge}${batchClosingBridge}${batchAntiRepMemory}

CHAPITRES À RÉDIGER DANS CE LOT :
${batchSpecsBlock}

RÈGLES DE RÉDACTION D'EXPERT :
1. FIDÉLITÉ STRICTE : reste 100 % centré sur « ${spec.exactSubject} » et conserve exactement chaque titre verrouillé.
2. ZÉRO DOUBLON NI CLICHÉ : ${batchGenreConfig.isNarrative ? 'chaque chapitre fait avancer le récit avec de nouvelles scènes, dialogues vivants et rebondissements.' : 'chaque chapitre apporte des mécanismes, nuances de praticien, exemples concrets et sous-titres "###" distincts, sans aucune formule IA creuse ni mention de système de génération.'}
3. HONNÊTETÉ FACTUELLE : n'invente jamais de fausses études, fausses statistiques ni sources fictives.
4. DENSITÉ : environ ${minWords} à ${maxWords} mots par chapitre répartis sur ${Math.max(4, targetParagraphsCount)} ${batchGenreConfig.isNarrative ? `paragraphes narratifs et dialogues (${batchGenreConfig.rubricHint})` : `sections à sous-titres variés (${batchGenreConfig.rubricHint}) avec **termes clés** en gras et puces "- "`}.${batchBusinessRule}

GÉNÈRE UNIQUEMENT UN OBJET JSON STRICT AU FORMAT SUIVANT :
{
  "chapters": [
    {
      "number": ${batchItems[0].number},
      "title": "${sanitizeChapterTitle(batchItems[0].title)}",
      "epigraph": "Phrase d'accroche percutante ou repère éditorial en ${language}",
      "paragraphs": [
${batchGenreConfig.batchExampleParagraphs}
      ],
      "scene": {
        "paragraphIndex": 1,
        "location": "Lieu ou contexte visuel réaliste en lien direct avec le chapitre",
        "atmosphere": "Atmosphère réaliste et authentique",
        "actions": "Description réaliste fidèle au passage",
        "imagePrompt": "Exhaustive ultra-realistic English 35mm DSLR photograph (40-90 words) depicting EVERY physical person, posture, object, ingredient, animal, garment, tool and setting mentioned in paragraphIndex — nothing omitted, natural real-world lighting, NOT a drawing, NOT 3D CGI, zero text",
        "caption": "Légende en ${language}"
      }
    }
  ]
}`;

  const batchResponseSchema = {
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
            scene: {
              type: Type.OBJECT,
              properties: {
                paragraphIndex: { type: Type.INTEGER },
                location: { type: Type.STRING },
                atmosphere: { type: Type.STRING },
                actions: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
                caption: { type: Type.STRING },
              },
            },
          },
          required: ['title', 'paragraphs'],
        },
      },
    },
    required: ['chapters'],
  };

  const res = await callGeminiWithResilience(ai, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: batchResponseSchema,
    },
    timeoutMs: 30000,
    totalBudgetMs: 34000,
    maxRetriesPerModel: 1,
    contextTag: `Chapter Batch ${batchItems[0].number}-${batchItems[batchItems.length - 1].number}`,
    preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  });

  if (res.text) {
    try {
      const parsed = safeParseLlmJson<any>(res.text);
      const rawList = Array.isArray(parsed?.chapters) ? parsed.chapters : [];

      if (rawList.length === batchItems.length) {
        const outChapters: Chapter[] = [];
        const localPrev = [...previousChaptersParagraphs];

        for (let idx = 0; idx < batchItems.length; idx++) {
          const item = batchItems[idx];
          const rawCh = rawList[idx] || {};
          const cleanTitle = polish(sanitizeChapterTitle(item.title));
          const rawParagraphs: string[] = Array.isArray(rawCh.paragraphs)
            ? rawCh.paragraphs
                .filter((p: any) => typeof p === 'string' && p.trim().length > 20)
                .map((p: string) => {
                  const sanitized = batchGenreConfig.isNarrative ? stripOffGenreNarrativeHeadings(p) : p;
                  return polish(deduplicateSentences(sanitized));
                })
                .filter((p: string) => p.trim().length > 15)
            : [];

          if (rawParagraphs.length < 2) {
            throw new Error(`Batch chapter ${item.number} too thin, fallback to single`);
          }

          const isBatchStructured = category === 'religious_hadith' || category === 'academic_stem';
          const repAudit = auditParagraphRepetitions(rawParagraphs, localPrev, isBatchStructured);
          let finalParagraphs = rawParagraphs;
          if (repAudit.hasSevereRepetition) {
            const rewritten = await rewriteFlaggedParagraphsAntiRepetitionAI(
              ai,
              spec,
              cleanTitle,
              rawParagraphs,
              repAudit.flaggedParagraphIndices,
              localPrev,
              language,
              batchGenreConfig.isNarrative,
              continuity.usedSubheadings || []
            );
            finalParagraphs = rewritten.map((p) => {
              const cleaned = batchGenreConfig.isNarrative ? stripOffGenreNarrativeHeadings(p) : p;
              return polish(deduplicateSentences(cleaned));
            });
          }

          localPrev.push(finalParagraphs);

          if (!continuity.chapterSummaries) continuity.chapterSummaries = [];
          const arcSum = buildCompactArcSummary(finalParagraphs);
          const existBatchSum = continuity.chapterSummaries.findIndex((s) => s.number === item.number);
          const batchSumItem: ChapterSummaryItem = {
            number: item.number,
            title: cleanTitle,
            summary3Lines: arcSum,
          };
          if (existBatchSum >= 0) {
            continuity.chapterSummaries[existBatchSum] = batchSumItem;
          } else {
            continuity.chapterSummaries.push(batchSumItem);
          }

          const rawParaIdx = Number(rawCh.scene?.paragraphIndex);
          const safeParaIdx =
            Number.isFinite(rawParaIdx) && rawParaIdx >= 0 && rawParaIdx < finalParagraphs.length
              ? rawParaIdx
              : Math.min(1, Math.max(0, finalParagraphs.length - 1));

          let builtBatchChapter: Chapter = {
            id: `chap-${item.number}`,
            number: item.number,
            title: cleanTitle,
            objective: batchGenreConfig.isNarrative ? undefined : item.objective,
            notions: batchGenreConfig.isNarrative ? undefined : item.notions,
            epigraph: rawCh.epigraph ? polish(String(rawCh.epigraph)) : undefined,
            paragraphs: finalParagraphs,
            scenes: [
              {
                id: `scene-c${item.number}-1`,
                sceneNumber: item.number,
                paragraphIndex: safeParaIdx,
                charactersPresent: characters.map((c) => c.name),
                location: rawCh.scene?.location || `Illustration du Chapitre ${item.number}`,
                timeOfDay: 'Lumière naturelle réaliste',
                atmosphere:
                  rawCh.scene?.atmosphere ||
                  (isHadith ? 'Sérénité et respect sacré' : 'Réalisme éditorial et clarté'),
                actions: rawCh.scene?.actions || item.targetFocus,
                emotions: isTale ? 'Complicité' : isHadith ? 'Recueillement' : 'Sérieux éditorial',
                imagePrompt:
                  (typeof rawCh.scene?.imagePrompt === 'string' && rawCh.scene.imagePrompt.trim().length >= 18
                    ? rawCh.scene.imagePrompt.trim()
                    : '') ||
                  item.scenePrompt ||
                  `${rawCh.scene?.actions || item.targetFocus}, ${rawCh.scene?.location || cleanTitle}`,
                caption: rawCh.scene?.caption || cleanTitle,
              },
            ],
          };
          builtBatchChapter = await expandChapterDepthIfNeededAI(
            ai,
            spec,
            builtBatchChapter,
            item,
            Math.round(targetWords * 0.72),
            continuity
          );
          recordChapterIntoContinuity(continuity, builtBatchChapter);
          outChapters.push(builtBatchChapter);
        }
        return outChapters;
      }
    } catch (batchErr: any) {
      console.info('[ALIAS Chapter Batch] Batch JSON fallback to individual calls:', batchErr?.message || '');
    }
  } else if (res.lastError && (res.lastError.reason === 'auth_error' || res.lastError.reason === 'missing_key')) {
    const err = new Error(res.lastError.message) as Error & { statusCode?: number; reason?: string };
    err.statusCode = 403;
    err.reason = res.lastError.reason;
    throw err;
  } else if (res.lastError) {
    console.warn(`[ALIAS Chapter Batch] Batch failed (${res.lastError.reason}), recovering sequentially/procedurally...`);
  }

  // Sequential fallback only if batch JSON was malformed
  const fallbackList: Chapter[] = [];
  const runningPrev = [...previousChaptersParagraphs];
  for (const item of batchItems) {
    const ch = await generateDomainChapterAI(
      ai,
      spec,
      item,
      characters,
      item.number,
      totalChapters,
      targetParagraphsCount,
      writingStyle,
      continuity,
      runningPrev,
      researchDossier,
      allOutline
    );
    fallbackList.push(ch);
    runningPrev.push(ch.paragraphs || []);
  }
  return fallbackList;
}

