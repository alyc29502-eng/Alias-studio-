import { buildBookSpecification } from '../src/engine/bookSpecification';
import { buildProceduralDomainPlan } from '../src/engine/editorialPlanner';
import { generateProceduralDomainChapter } from '../src/engine/chapterGenerator';
import { auditBookQuality } from '../src/engine/qualityAuditor';
import { Book } from '../src/types/book';

async function runTests() {
  console.log('===============================================================');
  console.log('   ALIAS ENGINE — 4 MANDATORY MISSION VERIFICATION TESTS       ');
  console.log('===============================================================\n');

  const testCases = [
    {
      id: 'TEST_A',
      name: 'Test A : Les hadiths concernant les femmes',
      title: 'Les hadiths concernant les femmes',
      idea: 'Recueil commenté et sourcé des hadiths du Prophète relatifs aux femmes',
      bookType: 'religieux',
      expectedCategory: 'religious_hadith'
    },
    {
      id: 'TEST_B',
      name: 'Test B : La Révolution française',
      title: 'La Révolution française',
      idea: 'Chronologie détaillée des événements majeurs de 1789 et portée républicaine',
      bookType: 'histoire',
      expectedCategory: 'history_humanities'
    },
    {
      id: 'TEST_C',
      name: 'Test C : Les bases de la chimie organique',
      title: 'Les bases de la chimie organique',
      idea: 'Manuel didactique : orbitales moléculaires, stéréochimie et mécanismes réactionnels',
      bookType: 'scolaire',
      expectedCategory: 'academic_stem'
    },
    {
      id: 'TEST_D',
      name: 'Test D : Un roman fantastique original',
      title: 'Les Gardiens de la Cité Stellaire',
      idea: 'Un roman fantastique original avec une quête haletante et des artefacts ancestraux',
      bookType: 'roman',
      expectedCategory: 'fiction_novel'
    }
  ];

  const results: any[] = [];

  for (const tc of testCases) {
    console.log(`---------------------------------------------------------------`);
    console.log(`RUNNING: ${tc.name}`);
    console.log(`---------------------------------------------------------------`);

    // 1. Build Specification
    const spec = buildBookSpecification({
      title: tc.title,
      subjectOrIdea: tc.idea,
      bookType: tc.bookType,
      targetChapters: 3,
      targetPages: 12
    });

    console.log(`[Spec] Detected Category: ${spec.bookCategory} (Expected: ${tc.expectedCategory})`);
    if (spec.bookCategory !== tc.expectedCategory) {
      throw new Error(`Category mismatch for ${tc.name}: got ${spec.bookCategory}, expected ${tc.expectedCategory}`);
    }

    // 2. Generate Editorial Plan
    const plan = buildProceduralDomainPlan(spec, tc.title, '3d_cinematic');
    console.log(`[Plan] Title: "${plan.title}"`);
    console.log(`[Plan] Subtitle: "${plan.subtitle}"`);
    console.log(`[Plan] Chapters count: ${plan.chaptersOutline.length}`);
    plan.chaptersOutline.forEach((ch, idx) => {
      console.log(`  - Ch.${idx + 1}: "${ch.title}"`);
      // Verify no duplicate "Chapitre X :"
      if (/^Chapitre\s*\d+\s*:\s*Chapitre/i.test(ch.title)) {
        throw new Error(`Duplicate Chapitre prefix detected in plan title: ${ch.title}`);
      }
    });

    // 3. Generate Chapters
    const chapters: any[] = [];
    for (const outline of plan.chaptersOutline) {
      const chapter = generateProceduralDomainChapter(
        spec,
        outline,
        plan.characters,
        outline.number,
        plan.chaptersOutline.length,
        4
      );

      // Verify no duplicate "Chapitre X :"
      if (/^Chapitre\s*\d+\s*:\s*Chapitre/i.test(chapter.title)) {
        throw new Error(`Duplicate Chapitre prefix in chapter title: ${chapter.title}`);
      }

      chapters.push(chapter);
    }

    // 4. Assemble Book
    const book: Book = {
      id: `test-${tc.id.toLowerCase()}`,
      title: plan.title,
      subtitle: plan.subtitle,
      description: plan.description,
      type: tc.bookType as any,
      language: 'Français',
      targetAudience: spec.targetAudience,
      writingStyle: 'professionnel',
      visualStyle: '3d_cinematic',
      layoutTemplate: 'livre_pro',
      enableImages: false,
      enableVoice: false,
      targetChapters: spec.targetChapters,
      targetPages: spec.targetPages,
      textDensity: 'moyenne',
      wordsPerPage: 250,
      coverPrompt: plan.coverPrompt,
      characters: plan.characters,
      chapters,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isUserCreation: true,
      lastReadPage: 0,
      readingProgress: 0,
      rating: 5.0,
      bookmarks: [],
      specification: spec
    };

    // 5. Audit Book Quality
    const audit = auditBookQuality(book);
    book.qualityAudit = audit;

    console.log(`[Audit Score]: ${audit.score}/100 (Threshold: 90) -> Approved: ${audit.isApproved}`);
    console.log(`[Passed Checks]: ${audit.passedChecks.length}`);
    audit.passedChecks.forEach((c) => console.log(`   ✓ ${c}`));
    if (audit.unresolvedIssues.length > 0) {
      console.log(`[Unresolved Issues]:`);
      audit.unresolvedIssues.forEach((i) => console.log(`   ✗ ${i}`));
    }

    // Check specific invariants
    const fullText = chapters.flatMap((c) => c.paragraphs).join('\n\n');

    // Corporate boilerplate check
    const hasCorpJargon = /mécanismes opérationnels|contraintes du terrain|signaux faibles|initiatives réussies et échecs formateurs/i.test(
      fullText
    );
    console.log(`[Check] Inappropriate corporate boilerplate present? ${hasCorpJargon ? 'YES (FAIL)' : 'NO (PASS)'}`);
    if (hasCorpJargon && tc.expectedCategory !== 'practical_business') {
      throw new Error(`Corporate boilerplate detected in non-business test ${tc.name}!`);
    }

    // Test A specific checks
    if (tc.id === 'TEST_A') {
      const hasArabic = /[\u0600-\u06FF]/.test(fullText);
      const hasBukhari = /Bukhari/i.test(fullText);
      const hasMuslim = /Muslim/i.test(fullText);
      const hasSahih = /Sahih/i.test(fullText);
      console.log(`[Test A Checks] Arabic: ${hasArabic}, Bukhari: ${hasBukhari}, Muslim: ${hasMuslim}, Sahih: ${hasSahih}`);
      if (!hasArabic || !hasBukhari || !hasMuslim || !hasSahih) {
        throw new Error(`Test A failed authentic Hadith corpus verification!`);
      }
    }

    // Test B specific checks
    if (tc.id === 'TEST_B') {
      const hasBastille = /Bastille/i.test(fullText);
      const has1789 = /1789/.test(fullText);
      const hasJeuDePaume = /Jeu de Paume/i.test(fullText);
      const hasDroitsHomme = /Droits de l'Homme/i.test(fullText);
      console.log(`[Test B Checks] Bastille: ${hasBastille}, 1789: ${has1789}, Jeu de Paume: ${hasJeuDePaume}, Droits de l'Homme: ${hasDroitsHomme}`);
      if (!hasBastille || !has1789 || !hasJeuDePaume || !hasDroitsHomme) {
        throw new Error(`Test B failed French Revolution historical verification!`);
      }
    }

    // Test C specific checks
    if (tc.id === 'TEST_C') {
      const hasHybrid = /sp³|hybridation/i.test(fullText);
      const hasChiral = /chiral|stéréochimie/i.test(fullText);
      const hasSN = /SN1|SN2|Zaitsev/i.test(fullText);
      console.log(`[Test C Checks] Hybrid: ${hasHybrid}, Chiral: ${hasChiral}, Mechanisms: ${hasSN}`);
      if (!hasHybrid || !hasChiral || !hasSN) {
        throw new Error(`Test C failed chemistry concepts verification!`);
      }
    }

    // Excerpt sample for report
    const excerpt = chapters[0].paragraphs[0].slice(0, 200) + '...';

    results.push({
      testId: tc.id,
      name: tc.name,
      category: spec.bookCategory,
      title: plan.title,
      subtitle: plan.subtitle,
      score: audit.score,
      isApproved: audit.isApproved,
      firstChapterTitle: chapters[0].title,
      excerpt
    });

    console.log(`RESULT: ${tc.id} PASSED WITH SCORE ${audit.score}/100\n`);
  }

  console.log('===============================================================');
  console.log('                ALL 4 TESTS COMPLETED SUCCESSFULLY             ');
  console.log('===============================================================');
  console.table(results);
}

runTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
