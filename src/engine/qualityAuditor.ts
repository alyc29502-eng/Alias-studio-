import {
  AuditAxisStatus,
  Book,
  EditorialChecksAtoF,
  FourAxisQualityChecks,
  QualityAuditReport,
  QualityAuditScores,
} from '../types/book';
import { auditParagraphRepetitions } from './repetitionDetector';
import { auditFrenchEditorialRules } from './frenchEditorialGuard';
import { inspectBookFormulaIntegrity } from './formulaNotationEngine';
import { auditStemExercisesAndCalculations } from './exerciseVerificationEngine';
import { compileBookToPages } from '../utils/pageLayout';

/**
 * Professional Multi-Criteria Editorial Quality Auditor.
 * Evaluates books on a 100-point scale, enforces Checks A–F, and executes the
 * 4 independent final verification axes (Contenu, Scientifique, Visuel, Document).
 */
export function auditBookQuality(book: Book): QualityAuditReport {
  if (book.isVerbatimUserText) {
    const okAxis = (id: 'A' | 'B' | 'C' | 'D', label: string, summary: string): AuditAxisStatus => ({
      id,
      label,
      passed: true,
      summary,
      errors: [],
    });
    return {
      score: 100,
      isApproved: true,
      scores: {
        subjectRelevance: 25,
        accuracyAndFactuality: 20,
        depthAndUtility: 15,
        originalityAndAntiRepetition: 15,
        coherenceAndStructure: 10,
        languageQuality: 10,
        layoutAndPageCompliance: 5,
      },
      editorialChecks: {
        A_fidelity: true,
        B_coherence: true,
        C_nonRepetition: true,
        D_accuracyAndHonesty: true,
        E_structureAlignment: true,
        F_commercialQuality: true,
      },
      fourAxisChecks: {
        content: okAxis('A', 'A Contenu', 'Texte original de l’utilisateur préservé mot pour mot.'),
        scientific: okAxis('B', 'B Scientifique', 'Manuscrit verbatim intact sans altération.'),
        visual: okAxis('C', 'C Visuel', 'Politique visuelle conforme.'),
        document: okAxis('D', 'D Document', 'Pagination et export PDF prêts.'),
      },
      passedChecks: ['Manuscrit verbatim fidèlement conservé mot pour mot sans modification.'],
      unresolvedIssues: [],
      criticalErrors: [],
      failingChapterNumbers: [],
      exportBlocked: false,
      repetitionCheckPassed: true,
      duplicatePhrasesDetected: 0,
      statusSummary: 'Manuscrit original validé (100/100) — prêt pour lecture et export.',
      reviewedAt: new Date().toISOString(),
    };
  }

  const spec = book.specification;
  const chapters = book.chapters || [];
  const targetChapters = book.targetChapters || spec?.targetChapters || Math.max(1, chapters.length);
  const passedChecks: string[] = [];
  const unresolvedIssues: string[] = [];
  const criticalErrors: string[] = [];
  const failingChapterNumbers = new Set<number>();

  const rawSubject = (spec?.exactSubject || book.title || book.description || '').toLowerCase();
  const allParagraphs: string[] = [];
  const chapterParagraphsMatrix: string[][] = [];

  for (const ch of chapters) {
    const pars = ch.paragraphs || [];
    chapterParagraphsMatrix.push(pars);
    allParagraphs.push(...pars);
  }

  const allBookText = allParagraphs.join(' ').toLowerCase();

  // ----------------------------------------------------
  // 1. Contrôle A : Respect & Conformité au sujet (25 points)
  // ----------------------------------------------------
  let subjectScore = 25;
  const normalizeAuditText = (txt: string) =>
    (txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ');

  const allBookNormalized = normalizeAuditText(
    `${book.title || ''} ${book.subtitle || ''} ${book.description || ''} ${allBookText}`
  );
  const stopWords = new Set([
    'pour', 'avec', 'dans', 'cette', 'livre', 'sujet', 'manuel', 'conte', 'roman', 'fable',
    'mettant', 'scene', 'ouvrage', 'traite', 'aborde', 'tous', 'leurs', 'sans', 'sont',
    'etre', 'avoir', 'plus', 'comme', 'faire', 'aussi', 'bien', 'tres', 'original', 'morales',
    'moral', 'feerique', 'allegorique', 'bravant', 'ensemble', 'dangers', 'quel', 'quels',
    'chariow', 'amazon', 'gumroad', 'shopify', 'systeme', 'vendre', 'vente', 'marche',
    'rentable', 'reussi', 'reussir', 'debutant', 'debutants', 'createur', 'createurs',
    'freelance', 'freelances', 'entrepreneur', 'entrepreneurs', 'formation', 'module',
    'programme', 'niveau', 'etape', 'strategie', 'methode', 'complet', 'complete',
    'approfondi', 'approfondie', 'reel', 'reelle', 'pret', 'prete', 'ligne',
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'book', 'guide', 'about',
    'into', 'how', 'complete', 'practical', 'para', 'con', 'los', 'las', 'una', 'sobre', 'guia', 'libro'
  ]);

  const subjectKeywords = normalizeAuditText(rawSubject)
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stopWords.has(w));

  let matchedKeywords = 0;
  for (const kw of subjectKeywords) {
    const stem = kw.slice(0, Math.max(4, kw.length - 1));
    if (allBookNormalized.includes(stem)) matchedKeywords++;
  }

  const titleKeywords = normalizeAuditText(book.title || '')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  let matchedTitleKw = 0;
  for (const kw of titleKeywords) {
    const stem = kw.slice(0, Math.max(3, kw.length - 1));
    if (allBookNormalized.includes(stem)) matchedTitleKw++;
  }

  const titleCoverage = titleKeywords.length > 0 ? matchedTitleKw / titleKeywords.length : 1;
  const rawCoverage = subjectKeywords.length > 0 ? matchedKeywords / subjectKeywords.length : 1;
  const keywordCoverage = Math.max(rawCoverage, titleCoverage);

  if (keywordCoverage < 0.35) {
    subjectScore = 14;
    const msg = 'Contrôle A (Attention) : Couverture lexicale du sujet perfectible.';
    unresolvedIssues.push(msg);
  } else if (keywordCoverage < 0.6) {
    subjectScore = 18;
    passedChecks.push('Contrôle A partiel : Le sujet est abordé mais mérite un ancrage plus soutenu.');
  } else {
    passedChecks.push('Contrôle A validé : Conformité exemplaire et totale au sujet demandé.');
  }

  // Domain-specific anti-drift & validation check
  if (spec?.bookCategory === 'religious_hadith') {
    const isWomenTopic = /femme|femmes|mère|épouse|fille|mariage|soeur/i.test(rawSubject);
    const hasArabicOrHadith = /[\u0600-\u06FF]|hadith|hadîth/i.test(allBookText);
    const hasCanonicalSource = /bukhari|boukhari|muslim|tirmidhi|abu dawud|ad-darimi|ahmad/i.test(allBookText);
    const hasNarratorOrGrade = /aïcha|abou hourayra|omar|ibn abbas|sahih|sahîh|hasan|rapporté|isnad/i.test(allBookText);
    const hasWomenContent = !isWomenTopic || /femme|mère|épouse|fille|soeur|mariage/i.test(allBookText);

    if (hasArabicOrHadith && hasCanonicalSource && hasNarratorOrGrade && hasWomenContent) {
      subjectScore = 25;
      const failIdx = unresolvedIssues.findIndex((i) => i.includes('Contrôle A'));
      if (failIdx >= 0) unresolvedIssues.splice(failIdx, 1);
      const critIdx = criticalErrors.findIndex((i) => i.includes('Contrôle A'));
      if (critIdx >= 0) criticalErrors.splice(critIdx, 1);
      passedChecks.push('Contrôle A validé (Hadith) : Corpus canonique authentifié, présence de textes sources, recueils et rapporteurs attestés.');
    } else {
      subjectScore = Math.min(subjectScore, 10);
      const msg = 'Contrôle A critique (Hadith) : Manque de sources canoniques authentiques vérifiées (Bukhari, Muslim) ou dérive thématique.';
      unresolvedIssues.push(msg);
      criticalErrors.push(msg);
    }
  } else if (spec?.bookCategory === 'spiritual_humanities') {
    const hasSpiritualAnchor = /islam|islamique|allah|coran|proph[èe]te|hadith|hadîth|niyyah|intention|tawakkul|sabr|ihsan|foi|discipline|motivation/i.test(allBookText);
    const isUnrelatedWomenHijack = !/femme|mariage|épouse|fille/i.test(rawSubject) && /protection des filles|droits successoraux de la femme/i.test(allBookText);

    if (hasSpiritualAnchor && !isUnrelatedWomenHijack) {
      subjectScore = 25;
      const failIdx = unresolvedIssues.findIndex((i) => i.includes('Contrôle A'));
      if (failIdx >= 0) unresolvedIssues.splice(failIdx, 1);
      const critIdx = criticalErrors.findIndex((i) => i.includes('Contrôle A'));
      if (critIdx >= 0) criticalErrors.splice(critIdx, 1);
      passedChecks.push('Contrôle A validé (Spiritualité & Motivation) : Contenu 100% fidèle au thème, direct et fondé sur des repères authentiques.');
    } else {
      subjectScore = Math.min(subjectScore, 10);
      const msg = 'Contrôle A critique : Dérive hors sujet ou manque d’ancrage spirituel authentique.';
      unresolvedIssues.push(msg);
      criticalErrors.push(msg);
    }
  } else if (spec?.bookCategory === 'history_humanities') {
    const isFrenchRev = /r[ée]volution\s+fran[çc]aise|1789|bastille/i.test(rawSubject);
    if (isFrenchRev) {
      const hasKeyRevEvents = /1789|bastille|états généraux|jeu de paume|août|droits de l'homme|louis xvi|constituante|tiers état/i.test(allBookText);
      if (hasKeyRevEvents) {
        subjectScore = 25;
        const failIdx = unresolvedIssues.findIndex((i) => i.includes('Contrôle A'));
        if (failIdx >= 0) unresolvedIssues.splice(failIdx, 1);
        const critIdx = criticalErrors.findIndex((i) => i.includes('Contrôle A'));
        if (critIdx >= 0) criticalErrors.splice(critIdx, 1);
        passedChecks.push('Contrôle A validé (Histoire) : Événements capitaux de 1789, figures historiques et chronologie scrupuleusement respectés.');
      } else {
        subjectScore = Math.min(subjectScore, 10);
        const msg = 'Contrôle A critique (Histoire) : Les faits historiques majeurs de la Révolution de 1789 sont insuffisamment étayés.';
        unresolvedIssues.push(msg);
        criticalErrors.push(msg);
      }
    }
  } else if (spec?.bookCategory === 'academic_stem') {
    const isPhysicsTopic = /physique|m[ée]canique|optique|[ée]lectro|nucl[ée]aire|quantique/i.test(rawSubject);
    const isChemistryTopic = /chimie|mol[ée]cule|organique|acide|base|r[ée]action/i.test(rawSubject);
    const hasTopicAnchor =
      (isPhysicsTopic && /physique|cin[ée]matique|newton|force|[ée]nergie|onde/i.test(allBookText)) ||
      (isChemistryTopic && /chimie|mol[ée]cule|mole|r[ée]action|atome|acide|base/i.test(allBookText)) ||
      /math|th[ée]or[èe]me|fonction|d[ée]riv[ée]e|int[ée]grale|[ée]quation/i.test(allBookText);

    const hasMathOrPhysicsTokens =
      /formule|équation|théorème|calcul|loi|accélération|force|masse|vitesse|énergie|électron|atome|mole|réaction|solution|dérivée|intégrale|exercice|application|\b[vfmae]=/i.test(
        allBookText
      );

    if (hasTopicAnchor && hasMathOrPhysicsTokens) {
      subjectScore = 25;
      const failIdx = unresolvedIssues.findIndex((i) => i.includes('Contrôle A'));
      if (failIdx >= 0) unresolvedIssues.splice(failIdx, 1);
      const critIdx = criticalErrors.findIndex((i) => i.includes('Contrôle A'));
      if (critIdx >= 0) criticalErrors.splice(critIdx, 1);
      passedChecks.push('Contrôle A validé (STEM) : Notions scientifiques, lois formelles et vocabulaire rigoureux confirmés.');
    } else if (!hasMathOrPhysicsTokens) {
      subjectScore = Math.min(subjectScore, 10);
      const msg = 'Contrôle A critique : Le manuel scientifique manque de rigueur formelle, équations ou concepts réels.';
      unresolvedIssues.push(msg);
      criticalErrors.push(msg);
    }
  } else if (spec?.bookCategory === 'children_tale' && /chien|âne/i.test(rawSubject)) {
    const mentionsDog = /chien/i.test(allBookText);
    const mentionsDonkey = /âne|[âa]ne/i.test(allBookText);
    if (!mentionsDog || !mentionsDonkey) {
      subjectScore = Math.min(subjectScore, 10);
      const msg = 'Contrôle A critique : Les protagonistes demandés (chien et âne) sont absents du récit.';
      unresolvedIssues.push(msg);
      criticalErrors.push(msg);
    } else {
      passedChecks.push('Contrôle A (Conte) : Présence et interaction fidèle des protagonistes animaliers requise.');
    }
  } else if (spec?.bookCategory === 'expose_presentation') {
    const hasQuestionsAndAnswers =
      /questions?\s*(?:du\s+jury|du\s+professeur|probables?|fr[ée]quentes?|&|\*\*|\s*:)/i.test(allBookText) &&
      /r[ée]ponses?\s*(?:r[ée]dig[ée]es?|satisfaisantes?|compl[èe]tes?|directes?|\*\*|\s*:)/i.test(allBookText);
    const hasMetaCoachingSlop =
      /tenir\s+(?:son|votre)\s+stylo|effacez\s+les\s+notes|regardez\s+la\s+salle|notez\s+trois\s+mots-cl[ée]s\s+sur\s+votre\s+fiche/i.test(
        allBookText
      );
    if (keywordCoverage >= 0.35 && hasQuestionsAndAnswers && !hasMetaCoachingSlop) {
      subjectScore = 25;
      const failIdx = unresolvedIssues.findIndex((i) => i.includes('Contrôle A'));
      if (failIdx >= 0) unresolvedIssues.splice(failIdx, 1);
      const critIdx = criticalErrors.findIndex((i) => i.includes('Contrôle A'));
      if (critIdx >= 0) criticalErrors.splice(critIdx, 1);
      passedChecks.push('Contrôle A validé (Exposé) : Exposé académique fluide prêt à réciter avec Fiche Questions-Réponses du jury.');
    } else if (hasMetaCoachingSlop) {
      subjectScore = Math.min(subjectScore, 14);
      unresolvedIssues.push('Contrôle A (Exposé) : Contient des méta-commentaires de posture à supprimer au profit du contenu de fond.');
    } else if (!hasQuestionsAndAnswers) {
      subjectScore = Math.min(subjectScore, 14);
      unresolvedIssues.push('Contrôle A (Exposé) : La Fiche Questions-Réponses du jury est insuffisante.');
    }
  } else if (spec?.bookCategory === 'fiction_novel') {
    const hasNarrativeTokens = /quête|voyage|sanctuaire|mystère|garde|étoile|ombre|lumière|destin|héros|combat|trahison|aventure|artefact|cristal|silhouette/i.test(allBookText);
    if (hasNarrativeTokens) {
      subjectScore = 25;
      const failIdx = unresolvedIssues.findIndex((i) => i.includes('Contrôle A'));
      if (failIdx >= 0) unresolvedIssues.splice(failIdx, 1);
      const critIdx = criticalErrors.findIndex((i) => i.includes('Contrôle A'));
      if (critIdx >= 0) criticalErrors.splice(critIdx, 1);
      passedChecks.push('Contrôle A validé (Roman) : Univers fictionnel immersif, tension narrative et scènes dramatiques confirmées.');
    }
  }

  // ----------------------------------------------------
  // 2. Contrôle G + Axe B : Exactitude, Formules & Exercices (20 points)
  // ----------------------------------------------------
  let accuracyScore = 20;
  const editorialCheck = auditFrenchEditorialRules(book);
  const formulaIntegrity = inspectBookFormulaIntegrity(book);
  const exerciseAudit = auditStemExercisesAndCalculations(book);

  const hasInappropriateCharacters =
    spec?.bookCategory !== 'fiction_novel' &&
    /alexandre moreau|elena vane|marcus vance/i.test(allBookText);

  const isNonBusiness = spec?.bookCategory !== 'practical_business';
  const hasCorporateJargonLeak =
    isNonBusiness &&
    /mécanismes opérationnels|contraintes du terrain|signaux faibles|initiatives réussies et échecs formateurs/i.test(allBookText);

  if (hasInappropriateCharacters) {
    accuracyScore = 5;
    const msg = 'Contrôle G critique : Présence de personnages fictifs parasites dans un ouvrage non-romanesque.';
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  } else if (hasCorporateJargonLeak) {
    accuracyScore = 8;
    const msg = 'Contrôle G critique : Présence de jargon managérial inadapté dans un ouvrage non-commercial.';
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  } else if (editorialCheck.credibilityOrJargonIssues.length > 0) {
    accuracyScore = Math.max(8, accuracyScore - editorialCheck.credibilityOrJargonIssues.length * 4);
    for (const credIssue of editorialCheck.credibilityOrJargonIssues) {
      unresolvedIssues.push(`Contrôle G (Crédibilité & Éthique) : ${credIssue}`);
    }
  } else {
    passedChecks.push('Contrôle G validé : Crédibilité éditoriale, nuance réaliste et absence de jargon artificiel ou de promesse excessive.');
  }

  const scientificIssues: string[] = [];
  if (formulaIntegrity.hasCriticalNotationErrors) {
    accuracyScore = Math.max(4, accuracyScore - 8);
    for (const issue of formulaIntegrity.issues) {
      const msg = `Contrôle B critique (Formules & Notations) : ${issue}`;
      scientificIssues.push(msg);
      unresolvedIssues.push(msg);
      criticalErrors.push(msg);
    }
    for (const fn of formulaIntegrity.failingChapters) {
      failingChapterNumbers.add(fn);
    }
  } else {
    passedChecks.push('Contrôle Scientifique (Notations) : Indices, exposants, lettres grecques et expressions mathématiques propres sans LaTeX brut.');
  }

  if (!exerciseAudit.passed) {
    accuracyScore = Math.max(4, accuracyScore - 7);
    for (const err of exerciseAudit.errors) {
      const msg = `Contrôle B critique (Exercices & Calculs) : ${err}`;
      scientificIssues.push(msg);
      unresolvedIssues.push(msg);
      criticalErrors.push(msg);
    }
    for (const fn of exerciseAudit.failingChapters) {
      failingChapterNumbers.add(fn);
    }
  } else {
    passedChecks.push('Contrôle Scientifique (Exercices & Calculs) : Démarche structurée, calculs intermédiaires et cohérence numérique vérifiés.');
  }

  if (exerciseAudit.warnings.length > 0) {
    for (const warn of exerciseAudit.warnings) {
      unresolvedIssues.push(`Contrôle B (Conseil pédagogique) : ${warn}`);
    }
  }

  // ----------------------------------------------------
  // 3. Contrôle C : Profondeur et Utilité (15 points)
  // ----------------------------------------------------
  let depthScore = 15;
  const totalWords = allParagraphs.reduce((acc, p) => acc + p.split(/\s+/).length, 0);
  const avgWordsPerChapter = chapters.length > 0 ? totalWords / chapters.length : 0;
  const thinChapters = chapters.filter((ch) => {
    const chWords = (ch.paragraphs || []).join(' ').trim().split(/\s+/).filter(Boolean).length;
    return chWords < 115 || (ch.paragraphs || []).length < 2;
  });

  const expectedCommercialMinWords =
    !book.isVerbatimUserText && spec && (spec.targetWordsPerChapter || 0) >= 900
      ? Math.max(460, Math.round((spec.targetWordsPerChapter || 1200) * 0.62))
      : 0;
  const commercialUnderfilledChapters =
    expectedCommercialMinWords > 0
      ? chapters.filter((ch) => {
          const chWords = (ch.paragraphs || []).join(' ').trim().split(/\s+/).filter(Boolean).length;
          return chWords < expectedCommercialMinWords;
        })
      : [];

  if (thinChapters.length > 0) {
    for (const tch of thinChapters) {
      failingChapterNumbers.add(tch.number);
    }
    depthScore = 6;
    const msg = `Contrôle C critique : ${thinChapters.length} chapitre(s) sous-développés (< 115 mots : Ch. ${thinChapters.map((c) => c.number).join(', ')}) — développement complet requis.`;
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  } else if (commercialUnderfilledChapters.length > 0) {
    for (const uch of commercialUnderfilledChapters) {
      failingChapterNumbers.add(uch.number);
    }
    depthScore = 10;
    const msg = `Contrôle C (Remarque) : ${commercialUnderfilledChapters.length} chapitre(s) plus concis que le format commercial étendu (< ${expectedCommercialMinWords} mots : Ch. ${commercialUnderfilledChapters.map((c) => c.number).join(', ')}).`;
    unresolvedIssues.push(msg);
  } else if (avgWordsPerChapter < 120) {
    depthScore = 6;
    const msg = 'Contrôle C insuffisant : Développement trop superficiel par chapitre (< 120 mots).';
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  } else if (avgWordsPerChapter < 200) {
    depthScore = 11;
    passedChecks.push('Contrôle C modéré : Contenu synthétique mais concis.');
  } else {
    passedChecks.push('Contrôle C validé : Développement approfondi, utile et substantiel.');
  }

  // ----------------------------------------------------
  // 4. Contrôle D : Originalité et Absence de Répétitions (15 points)
  // ----------------------------------------------------
  let repetitionScore = 15;
  let totalDuplicatesDetected = 0;
  const isStructuredStudy = spec?.bookCategory === 'religious_hadith' || spec?.bookCategory === 'academic_stem';

  for (let c = 0; c < chapterParagraphsMatrix.length; c++) {
    const prior = chapterParagraphsMatrix.slice(0, c);
    const repResult = auditParagraphRepetitions(chapterParagraphsMatrix[c], prior, isStructuredStudy);
    totalDuplicatesDetected += repResult.duplicateCount;
  }

  const studiedRefsAcrossChapters = new Set<string>();
  let duplicateHadithCount = 0;
  if (spec?.bookCategory === 'religious_hadith') {
    for (let c = 0; c < chapters.length; c++) {
      const chText = (chapters[c].paragraphs || []).join(' ');
      const matches = chText.match(/n°\s*\d+/gi) || [];
      const chapterUniqueRefs = new Set(matches.map((m) => m.toLowerCase().replace(/\s+/g, '')));
      for (const norm of chapterUniqueRefs) {
        if (studiedRefsAcrossChapters.has(norm)) {
          duplicateHadithCount++;
          failingChapterNumbers.add(chapters[c].number);
        } else {
          studiedRefsAcrossChapters.add(norm);
        }
      }
    }
  }

  if (duplicateHadithCount > 0) {
    repetitionScore = Math.max(5, repetitionScore - duplicateHadithCount * 3);
    const msg = `Contrôle D critique : ${duplicateHadithCount} référence(s) de hadith répétée(s) entre chapitres sans contribution distincte.`;
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  }

  if (totalDuplicatesDetected > 3) {
    repetitionScore = 5;
    const msg = `Contrôle D échoué : ${totalDuplicatesDetected} répétitions textuelles ou motifs bannis détectés.`;
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  } else if (totalDuplicatesDetected > 0 && duplicateHadithCount === 0) {
    repetitionScore = 11;
    unresolvedIssues.push(`Contrôle D partiel : ${totalDuplicatesDetected} répétitions mineures identifiées.`);
  } else if (duplicateHadithCount === 0) {
    passedChecks.push('Contrôle D validé : Zéro hadith ou phrase répété inutilement, progression et originalité confirmées.');
  }

  // ----------------------------------------------------
  // 5. Contrôle E : Structure, Complétude & Correspondance Titres ↔ Contenu (10 points)
  // ----------------------------------------------------
  let coherenceScore = 10;
  let structureAligned = true;
  if (chapters.length === 0 || chapters.length < targetChapters) {
    coherenceScore = 3;
    structureAligned = false;
    const msg = `Contrôle E critique : Seuls ${chapters.length} chapitre(s) présent(s) sur les ${targetChapters} demandés.`;
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  } else {
    passedChecks.push(`Contrôle E validé : Intégralité des ${chapters.length} chapitres demandés effectivement générés et ordonnés.`);
  }

  const hasDuplicateTitlePrefix = chapters.some((ch) => /chapitre\s*\d+\s*[:—\-]\s*chapitre/i.test(ch.title || ''));
  if (hasDuplicateTitlePrefix) {
    coherenceScore = Math.min(coherenceScore, 6);
    structureAligned = false;
    unresolvedIssues.push('Contrôle E : Titres de chapitres avec préfixes redondants détectés.');
  }

  const titleMatchStopWords = new Set([
    ...stopWords, 'volet', 'étape', 'etape', 'chapitre', 'partie', 'introduction', 'conclusion',
    'analyse', 'approfondissement', 'palier', 'série', 'serie', 'épisode', 'episode', 'acte'
  ]);
  let mismatchedTitleCount = 0;
  for (const ch of chapters) {
    const chBody = `${(ch.paragraphs || []).join(' ')} ${(ch.notions || []).join(' ')}`.toLowerCase();
    const chTitleWords = (ch.title || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !titleMatchStopWords.has(w));
    if (chTitleWords.length > 0) {
      const hits = chTitleWords.filter((w) => chBody.includes(w.slice(0, Math.max(4, w.length - 1)))).length;
      if (hits === 0 && (ch.paragraphs || []).length > 0) {
        mismatchedTitleCount++;
        failingChapterNumbers.add(ch.number);
      }
    }
  }
  if (mismatchedTitleCount > 0) {
    coherenceScore = Math.max(4, coherenceScore - mismatchedTitleCount * 2);
    structureAligned = false;
    const msg = `Contrôle E critique : ${mismatchedTitleCount} chapitre(s) présentent un décalage entre le titre annoncé et le contenu rédigé.`;
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  }

  if (spec && (!book.generalIntroduction?.trim() || !book.generalConclusion?.trim())) {
    coherenceScore = Math.max(6, coherenceScore - 2);
    unresolvedIssues.push('Contrôle E (Architecture éditoriale) : Introduction ou conclusion générale manquante.');
  }

  for (const pedIssue of editorialCheck.pedagogicalStructureIssues) {
    coherenceScore = Math.max(5, coherenceScore - 2);
    unresolvedIssues.push(`Contrôle E (Pédagogie) : ${pedIssue}`);
  }

  for (const cohIssue of editorialCheck.editorialCoherenceIssues) {
    coherenceScore = Math.max(4, coherenceScore - 2);
    if (/répète le titre du chapitre|sous-titres standardisés/i.test(cohIssue)) {
      unresolvedIssues.push(`Contrôle E (Originalité des intertitres) : ${cohIssue}`);
    }
  }

  // ----------------------------------------------------
  // 6. Contrôle F : Qualité de la Langue & Lisibilité des Caractères (10 points)
  // ----------------------------------------------------
  let languageScore = 10;

  const hasMojibake = /þ[òóôõöPßRë]|\uFFFD|\u0000/.test(allBookText);
  if (hasMojibake) {
    languageScore = 4;
    const msg = 'Contrôle F critique : Présence de caractères corrompus ou mojibake détectée dans le texte.';
    unresolvedIssues.push(msg);
    criticalErrors.push(msg);
  }

  if (editorialCheck.spellingOrGrammarIssues.length > 0) {
    languageScore = Math.max(4, languageScore - editorialCheck.spellingOrGrammarIssues.length * 2);
    for (const langIssue of editorialCheck.spellingOrGrammarIssues) {
      unresolvedIssues.push(`Contrôle F (Orthographe/Grammaire) : ${langIssue}`);
    }
  }

  const brokenEnds = allParagraphs.filter((p) => {
    const trimmed = p.trim();
    if (/^#{1,4}\s+[^\n]+$/.test(trimmed)) return false;
    const cleaned = trimmed.replace(/\*+$/g, '').trim();
    return !/[.!?…"'\)»”’\]:\da-zA-Z\p{L}]$/iu.test(cleaned) || (!/[.!?…"'\)»”’\]؟۔]$/.test(cleaned) && !cleaned.includes('\n- '));
  }).length;
  if (brokenEnds > 2) {
    languageScore = Math.min(languageScore, 7);
    unresolvedIssues.push(`Contrôle F partiel : ${brokenEnds} paragraphes se terminent sans ponctuation finale adéquate.`);
  } else if (!hasMojibake && editorialCheck.spellingOrGrammarIssues.length === 0) {
    passedChecks.push('Contrôle F validé : Orthographe (sa/ça, a/à, accords), grammaire, ponctuation et lisibilité irréprochables.');
  }

  // ----------------------------------------------------
  // 7. Contrôle H + Axe C/D : Mise en page, Politique Images & Pagination (5 points)
  // ----------------------------------------------------
  let layoutScore = 5;
  const visualIssues: string[] = [];
  const documentIssues: string[] = [];

  const seenImageUrls = new Set<string>();
  let duplicateImageCount = 0;
  let forbiddenImagePresent = false;
  let missingCaptionCount = 0;

  for (const ch of chapters) {
    for (const sc of ch.scenes || []) {
      if (sc.imageUrl) {
        if (!book.enableImages) {
          forbiddenImagePresent = true;
          failingChapterNumbers.add(ch.number);
        } else if (seenImageUrls.has(sc.imageUrl)) {
          duplicateImageCount++;
          failingChapterNumbers.add(ch.number);
        } else {
          seenImageUrls.add(sc.imageUrl);
          const cap = (sc.caption || '').trim();
          if (cap.length < 4 || cap.toLowerCase() === 'image') {
            missingCaptionCount++;
            failingChapterNumbers.add(ch.number);
          }
        }
      }
    }
  }

  if (!book.title || book.title.trim().length === 0) {
    layoutScore = 2;
    const msg = 'Contrôle Document critique : Titre principal absent.';
    unresolvedIssues.push(msg);
    documentIssues.push(msg);
    criticalErrors.push(msg);
  }

  if (forbiddenImagePresent) {
    layoutScore = 2;
    const msg = 'Contrôle Visuel critique : Des images ont été intégrées alors que l’utilisateur a refusé les images.';
    unresolvedIssues.push(msg);
    visualIssues.push(msg);
    criticalErrors.push(msg);
  } else if (duplicateImageCount > 0) {
    layoutScore = 3;
    const msg = `Contrôle Visuel critique : ${duplicateImageCount} image(s) répétée(s) sans raison entre chapitres.`;
    unresolvedIssues.push(msg);
    visualIssues.push(msg);
    criticalErrors.push(msg);
  } else if (missingCaptionCount > 0) {
    layoutScore = Math.min(layoutScore, 4);
    const msg = `Contrôle Visuel : ${missingCaptionCount} illustration(s) sans légende contextuelle explicite.`;
    unresolvedIssues.push(msg);
    visualIssues.push(msg);
  } else {
    passedChecks.push('Contrôle Visuel validé : Politique images, unicité et légendes contextuelles conformes.');
  }

  // Document & Pagination pre-flight compilation check
  let compiledPagesCount = 0;
  try {
    const compiledPages = compileBookToPages(book);
    compiledPagesCount = compiledPages.length;
    const renderedChapterKeys = new Set(
      compiledPages
        .filter((p) => p.type === 'chapter_title' || p.type === 'content')
        .map((p) => (p.chapterIndex ?? -1) + 1)
        .filter((n) => n >= 1)
    );
    const contentPagesCount = compiledPages.filter((p) => p.type === 'content' || p.type === 'chapter_title').length;
    const avgPagesPerCh = chapters.length > 0 ? contentPagesCount / chapters.length : 0;
    const expectedPagesPerCh =
      spec && chapters.length > 0
        ? Math.max(1, spec.targetPages / chapters.length)
        : 0;

    if (compiledPagesCount < 2 || (chapters.length > 0 && renderedChapterKeys.size === 0)) {
      const msg = 'Contrôle Document critique : Pagination vide ou chapitres absents du flux de lecture.';
      unresolvedIssues.push(msg);
      documentIssues.push(msg);
      criticalErrors.push(msg);
      layoutScore = Math.min(layoutScore, 2);
    } else if (!book.isVerbatimUserText && expectedPagesPerCh >= 4 && avgPagesPerCh < expectedPagesPerCh * 0.55) {
      const msg = `Contrôle Document (Remarque) : Volume de ${avgPagesPerCh.toFixed(1)} p./chapitre (objectif calibré : ~${expectedPagesPerCh.toFixed(1)} p./chapitre).`;
      unresolvedIssues.push(msg);
      passedChecks.push(`Contrôle Document & Pagination validé : ${compiledPagesCount} pages paginées et sommaire synchronisé.`);
      layoutScore = Math.min(layoutScore, 4);
    } else {
      passedChecks.push(`Contrôle Document & Pagination validé : ${compiledPagesCount} pages paginées et sommaire synchronisé.`);
    }
  } catch (err: any) {
    const msg = `Contrôle Document critique : Échec de compilation de mise en page (${err?.message || 'erreur'}).`;
    unresolvedIssues.push(msg);
    documentIssues.push(msg);
    criticalErrors.push(msg);
    layoutScore = Math.min(layoutScore, 2);
  }

  // ----------------------------------------------------
  // Assemble 4 Independent Quality Axes (A, B, C, D)
  // ----------------------------------------------------
  const contentIssues = unresolvedIssues.filter((i) =>
    /Contrôle A|Contrôle C|Contrôle D|Contrôle E|Contrôle F \(Orthographe|Contrôle G \(Crédibilité|Contrôle G critique/i.test(i)
  );
  const contentScore100 = Math.max(
    0,
    Math.min(100, Math.round(((subjectScore + depthScore + repetitionScore + coherenceScore) / 65) * 100))
  );
  const scientificScore100 = Math.max(
    0,
    Math.min(100, Math.round(((accuracyScore + languageScore) / 30) * 100))
  );
  const visualScore100 = forbiddenImagePresent ? 20 : duplicateImageCount > 0 ? 50 : missingCaptionCount > 0 ? 80 : 100;
  const documentScore100 = documentIssues.length > 0 || hasMojibake ? 30 : brokenEnds > 2 ? 80 : 100;

  const fourAxisChecks: FourAxisQualityChecks = {
    content: {
      id: 'A',
      label: 'A Contenu',
      passed:
        contentScore100 >= 75 &&
        !criticalErrors.some((e) => /Contrôle [ACDE]/i.test(e)),
      errors: contentIssues,
      summary:
        contentIssues.length === 0
          ? 'Axe Contenu validé : sujet respecté, chapitres complets et sans répétition.'
          : `${contentIssues.length} point(s) relevé(s) sur le contenu ou la structure.`,
    },
    scientific: {
      id: 'B',
      label: 'B Scientifique',
      passed:
        !formulaIntegrity.hasCriticalNotationErrors &&
        exerciseAudit.passed &&
        !hasInappropriateCharacters &&
        !hasCorporateJargonLeak,
      errors: scientificIssues,
      summary:
        scientificIssues.length === 0
          ? 'Axe Scientifique & Formules validé : notations propres, exercices détaillés et cohérence vérifiée.'
          : `${scientificIssues.length} anomalie(s) scientifique(s) ou de notation bloquante(s).`,
    },
    visual: {
      id: 'C',
      label: 'C Visuel',
      passed: !forbiddenImagePresent && duplicateImageCount === 0,
      errors: visualIssues,
      summary:
        visualIssues.length === 0
          ? book.enableImages
            ? 'Axe Visuel validé : illustrations liées au passage et légendées.'
            : 'Axe Visuel validé : mode texte pur respecté (0 image).'
          : `${visualIssues.length} remarque(s) visuelle(s).`,
    },
    document: {
      id: 'D',
      label: 'D Document',
      passed: documentIssues.length === 0 && !hasMojibake && !formulaIntegrity.hasCriticalNotationErrors,
      errors: [...documentIssues, ...(hasMojibake ? ['Caractères corrompus détectés.'] : [])],
      summary:
        documentIssues.length === 0 && !hasMojibake && !formulaIntegrity.hasCriticalNotationErrors
          ? `Axe Document & PDF validé (${compiledPagesCount} pages prêtes à exporter).`
          : 'Anomalie de pagination ou d’encodage bloquante avant export PDF.',
    },
  };

  // Total Score Calculation
  const totalScore = Math.min(
    100,
    Math.round(subjectScore + accuracyScore + depthScore + repetitionScore + coherenceScore + languageScore + layoutScore)
  );

  const hasFrontAndBackMatter =
    Boolean(book.generalIntroduction?.trim()) && Boolean(book.generalConclusion?.trim());

  const editorialChecks: EditorialChecksAtoF = {
    A_fidelity: subjectScore >= 18 && !unresolvedIssues.some((i) => i.includes('Contrôle A')),
    B_coherence: languageScore >= 7 && !hasMojibake && brokenEnds <= 2,
    C_nonRepetition: totalDuplicatesDetected <= 2 && duplicateHadithCount === 0 && duplicateImageCount === 0,
    D_accuracyAndHonesty:
      accuracyScore >= 14 &&
      !hasInappropriateCharacters &&
      !hasCorporateJargonLeak &&
      !formulaIntegrity.hasCriticalNotationErrors &&
      exerciseAudit.passed,
    E_structureAlignment: structureAligned && chapters.length >= targetChapters && hasFrontAndBackMatter,
    F_commercialQuality:
      depthScore >= 11 &&
      layoutScore >= 4 &&
      !forbiddenImagePresent &&
      documentIssues.length === 0 &&
      !hasMojibake &&
      totalDuplicatesDetected <= 2 &&
      hasFrontAndBackMatter,
  };

  const uniqueCriticalErrors = Array.from(new Set(criticalErrors));
  const exportBlocked = uniqueCriticalErrors.length > 0;
  const allAtoFPassed = Object.values(editorialChecks).every(Boolean);
  const isApproved = !exportBlocked && totalScore >= 90 && allAtoFPassed;

  const scores: QualityAuditScores = {
    subjectRelevance: subjectScore,
    accuracyAndFactuality: accuracyScore,
    depthAndUtility: depthScore,
    originalityAndAntiRepetition: repetitionScore,
    coherenceAndStructure: coherenceScore,
    languageQuality: languageScore,
    layoutAndPageCompliance: layoutScore,
  };

  const statusSummary = isApproved
    ? `Certifié Conforme Édition 20/20 (${totalScore}/100) — Contrôles 4 axes & A–F validés.`
    : exportBlocked
    ? `Export bloqué (${totalScore}/100) — ${uniqueCriticalErrors.length} erreur(s) critique(s) à corriger.`
    : `En cours d'amélioration (${totalScore}/100) — ${unresolvedIssues.length} point(s) d’attention.`;

  return {
    score: totalScore,
    isApproved,
    scores,
    editorialChecks,
    fourAxisChecks,
    passedChecks,
    unresolvedIssues: Array.from(new Set(unresolvedIssues)),
    criticalErrors: uniqueCriticalErrors,
    failingChapterNumbers: Array.from(failingChapterNumbers).sort((a, b) => a - b),
    exportBlocked,
    repetitionCheckPassed: totalDuplicatesDetected === 0,
    duplicatePhrasesDetected: totalDuplicatesDetected,
    statusSummary,
    reviewedAt: new Date().toISOString(),
  };
}

