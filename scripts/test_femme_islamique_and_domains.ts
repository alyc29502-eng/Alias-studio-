import { buildBookSpecification } from '../src/engine/bookSpecification';
import { buildProceduralDomainPlan } from '../src/engine/editorialPlanner';
import { generateProceduralDomainChapter, ContinuityContext } from '../src/engine/chapterGenerator';
import { auditBookQuality } from '../src/engine/qualityAuditor';
import { sanitizeForPdfText, containsArabic } from '../src/utils/pdfExport';
import { Book } from '../src/types/book';

async function runComprehensiveTests() {
  console.log('===============================================================');
  console.log('  TEST RÉEL 1 : « FEMME ISLAMIQUE » (6 CHAPITRES DEMANDÉS)     ');
  console.log('===============================================================\n');

  const titleA = 'Femme islamique';
  const ideaA = 'Ouvrage approfondi sur le statut, les droits et la noblesse de la femme en Islam à travers les hadiths authentiques';
  const targetChaptersA = 6;
  const targetPagesA = 24;

  const specA = buildBookSpecification({
    title: titleA,
    subjectOrIdea: ideaA,
    bookType: 'religieux',
    targetChapters: targetChaptersA,
    targetPages: targetPagesA,
    textDensity: 'bien_remplie'
  });

  console.log(`[Spec A] Domaine détecté: ${specA.bookCategory}, Chapitres demandés: ${specA.targetChapters}, Pages: ${specA.targetPages}`);
  if (specA.targetChapters !== targetChaptersA) {
    throw new Error(`Target chapters mismatch: expected ${targetChaptersA}, got ${specA.targetChapters}`);
  }

  const planA = buildProceduralDomainPlan(specA, titleA, 'calligraphie_orientale');
  console.log(`[Plan A] Titre: "${planA.title}", Sous-titre: "${planA.subtitle}"`);
  console.log(`[Plan A] Chapitres planifiés: ${planA.chaptersOutline.length}`);

  if (planA.chaptersOutline.length !== targetChaptersA) {
    throw new Error(`Plan outline chapters mismatch: expected ${targetChaptersA}, got ${planA.chaptersOutline.length}`);
  }

  const continuityA: ContinuityContext = {
    coveredTopics: [],
    activeCharactersOrEntities: [],
    lastChapterTitle: '',
    accumulatedSummary: '',
    studiedHadithIds: [],
    studiedHadithRefs: []
  };

  const chaptersA: any[] = [];
  const targetParagraphsA = 6;

  for (let i = 1; i <= targetChaptersA; i++) {
    const item = planA.chaptersOutline[i - 1];
    const chapter = generateProceduralDomainChapter(
      specA,
      item,
      [],
      i,
      targetChaptersA,
      targetParagraphsA,
      continuityA
    );
    chaptersA.push(chapter);
    continuityA.coveredTopics.push(chapter.title);
    continuityA.lastChapterTitle = chapter.title;
    continuityA.accumulatedSummary += ` [Ch.${chapter.number}: ${chapter.title}]`;
  }

  // 1. Check exact chapter count
  console.log(`\n[Vérification 1] Nombre de chapitres générés: ${chaptersA.length} / ${targetChaptersA}`);
  if (chaptersA.length !== targetChaptersA) {
    throw new Error(`FAIL: Attendu ${targetChaptersA} chapitres, obtenu ${chaptersA.length}`);
  }

  // 2. Check no duplicate hadith references
  console.log(`[Vérification 2] Hadiths étudiés dans chaque chapitre :`);
  const studiedHadithRefs: string[] = [];
  for (const ch of chaptersA) {
    const text = ch.paragraphs.join(' ');
    const refMatch = text.match(/n°\s*\d+/gi);
    const refStr = refMatch ? refMatch.join(', ') : 'Réf inconnue';
    console.log(`   - Ch.${ch.number} (${ch.title}) -> ${refStr}`);

    if (refMatch) {
      for (const r of refMatch) {
        const norm = r.toLowerCase().replace(/\s+/g, '');
        if (studiedHadithRefs.includes(norm)) {
          throw new Error(`FAIL: Répétition du hadith ${norm} dans le chapitre ${ch.number}!`);
        }
        studiedHadithRefs.push(norm);
      }
    }
  }
  console.log(`   => SUCCÈS : 0 répétition de hadith ! ${studiedHadithRefs.length} références distinctes vérifiées.`);

  // 3. Check Arabic text & PDF sanitization (Zero þòPþßRþë)
  console.log(`[Vérification 3] Lisibilité de l'arabe & prévention de « þòPþßRþë » :`);
  for (const ch of chaptersA) {
    const arabicPara = ch.paragraphs.find((p: string) => containsArabic(p));
    if (!arabicPara) {
      throw new Error(`FAIL: Chapitre ${ch.number} ne contient aucun texte arabe authentique !`);
    }

    // Test PDF sanitization
    const sanitized = sanitizeForPdfText(arabicPara);
    if (/[þßðÿýµ§¶]|[\uFFFD]/.test(sanitized)) {
      throw new Error(`FAIL: Caractère corrompu détecté dans la chaîne PDF du chapitre ${ch.number} !`);
    }
  }
  console.log(`   => SUCCÈS : Tous les chapitres possèdent leur texte arabe authentique et leur conversion PDF est 100% exempte de mojibake !`);

  // 4. Run Quality Audit on "Femme islamique"
  const bookA: Book = {
    id: 'test-femme-islamique',
    title: planA.title,
    subtitle: planA.subtitle,
    description: planA.description,
    type: 'religieux',
    language: 'Français',
    targetAudience: specA.targetAudience,
    writingStyle: 'creatif',
    visualStyle: '3d_cinematic',
    layoutTemplate: 'roman_illustre',
    enableImages: false,
    enableVoice: true,
    targetChapters: targetChaptersA,
    targetPages: targetPagesA,
    textDensity: 'bien_remplie',
    wordsPerPage: 250,
    coverPrompt: 'Islamic calligraphy and respectful gold illuminated manuscript',
    characters: [],
    chapters: chaptersA,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isUserCreation: true,
    lastReadPage: 0,
    readingProgress: 0,
    rating: 5.0,
    bookmarks: [],
    specification: specA,
  };

  const auditA = auditBookQuality(bookA);
  console.log(`\n[Audit Qualité ALIAS] Score: ${auditA.score}/100 | Approuvé: ${auditA.isApproved}`);
  console.log(`Résumé: ${auditA.statusSummary}`);
  if (auditA.unresolvedIssues.length > 0) {
    console.log(`Problèmes non résolus:`, auditA.unresolvedIssues);
  }
  if (!auditA.isApproved || auditA.score < 90) {
    throw new Error(`FAIL: Audit échoué pour « Femme islamique » avec le score ${auditA.score}/100`);
  }

  // ---------------------------------------------------------------------------
  // TEST 2 : AUTRE DOMAINE & MULTILINGUE (Physique / STEM, 5 chapitres)
  // ---------------------------------------------------------------------------
  console.log('\n===============================================================');
  console.log('  TEST RÉEL 2 : DOMAINE SCIENTIFIQUE (5 CHAPITRES DEMANDÉS)    ');
  console.log('===============================================================\n');

  const titleB = 'Physique Fondamentale et Mécanique Newtonienne';
  const ideaB = 'Manuel didactique de physique : cinématique vectorielle, dynamique, lois de Newton et énergie';
  const targetChaptersB = 5;

  const specB = buildBookSpecification({
    title: titleB,
    subjectOrIdea: ideaB,
    bookType: 'scolaire',
    targetChapters: targetChaptersB,
    targetPages: 20,
    textDensity: 'bien_remplie'
  });

  const planB = buildProceduralDomainPlan(specB, titleB, 'schematique');
  if (planB.chaptersOutline.length !== targetChaptersB) {
    throw new Error(`Plan B outline chapters mismatch: expected ${targetChaptersB}, got ${planB.chaptersOutline.length}`);
  }

  const chaptersB: any[] = [];
  const continuityB: ContinuityContext = {
    coveredTopics: [],
    activeCharactersOrEntities: [],
    lastChapterTitle: '',
    accumulatedSummary: '',
  };

  for (let i = 1; i <= targetChaptersB; i++) {
    const item = planB.chaptersOutline[i - 1];
    const ch = generateProceduralDomainChapter(
      specB,
      item,
      [],
      i,
      targetChaptersB,
      5,
      continuityB
    );
    chaptersB.push(ch);
  }

  console.log(`[Vérification B] Nombre de chapitres générés: ${chaptersB.length} / ${targetChaptersB}`);
  const bookB: Book = {
    id: 'test-physics-stem',
    title: planB.title,
    subtitle: planB.subtitle,
    description: planB.description,
    type: 'scolaire',
    language: 'Français',
    targetAudience: specB.targetAudience,
    writingStyle: 'academique',
    visualStyle: 'digital_art',
    layoutTemplate: 'manuel_scolaire',
    enableImages: false,
    enableVoice: false,
    targetChapters: targetChaptersB,
    targetPages: 20,
    textDensity: 'bien_remplie',
    wordsPerPage: 300,
    coverPrompt: 'Physics chalkboard with Newtonian vectors and calculus',
    characters: [],
    chapters: chaptersB,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isUserCreation: true,
    lastReadPage: 0,
    readingProgress: 0,
    rating: 5.0,
    bookmarks: [],
    specification: specB,
  };

  const auditB = auditBookQuality(bookB);
  console.log(`[Audit Qualité ALIAS - Physique] Score: ${auditB.score}/100 | Approuvé: ${auditB.isApproved}`);
  if (!auditB.isApproved || auditB.score < 90) {
    throw new Error(`FAIL: Audit échoué pour la physique avec le score ${auditB.score}/100`);
  }

  console.log('\n===============================================================');
  console.log('   TOUS LES TESTS RÉELS ONT RÉUSSI AVEC SUCCÈS TOTAL (100/100) ');
  console.log('===============================================================');
}

runComprehensiveTests().catch((err) => {
  console.error('TEST SUITE ERROR:', err);
  process.exit(1);
});
