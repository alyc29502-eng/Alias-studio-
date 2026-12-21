import { buildBookSpecification } from '../src/engine/bookSpecification';
import { buildProceduralDomainPlan } from '../src/engine/editorialPlanner';
import { generateProceduralDomainChapter, ContinuityContext } from '../src/engine/chapterGenerator';
import { auditBookQuality } from '../src/engine/qualityAuditor';
import { sanitizeForPdfText, containsArabic } from '../src/utils/pdfExport';
import { Book, WritingStyle } from '../src/types/book';
import { auditCompleteBookRelecture } from '../src/engine/editorialAuditEngine';

async function main() {
  console.log('================================================================');
  console.log('   ALIAS ENGINE - EXÉCUTION RÉELLE DES TESTS SUR LES 5 DOMAINES');
  console.log('================================================================\n');

  const testSuites = [
    {
      id: 'TEST_1_TIKTOK_VIRALITY',
      name: '1. Guide Pratique de la Viralité TikTok & Accroches',
      title: 'Viralité TikTok : L\'Ingénierie des Accroches et Scripts 30-60s',
      subjectOrIdea: 'Méthodes opérationnelles pour créer des accroches percutantes, architectures de scripts 30-60s à haute rétention, règles de montage à 2,5s et plan d action en 7 jours',
      bookType: 'guide',
      expectedCategory: 'practical_business',
      targetChapters: 6,
      targetPages: 24,
      targetParagraphs: 5,
      writingStyle: 'digital_art' as WritingStyle,
      validateContent: (book: Book) => {
        const text = JSON.stringify(book.chapters);
        const hasHookFormulas = /formule\s+1|accroche|open loop|fomo|swipe file/i.test(text);
        const hasRetentionScript = /30\s*et\s*60\s*secondes|0\s*[àa]\s*3\s*secondes|boucle infinie/i.test(text);
        const hasEditing = /reset visuel|2,5\s*secondes|sous-titrage|décibel/i.test(text);
        const hasActionPlan = /7\s*jours|batching|tableau de bord/i.test(text);
        return {
          pass: hasHookFormulas && hasRetentionScript && hasEditing && hasActionPlan,
          details: `Hooks: ${hasHookFormulas}, Script: ${hasRetentionScript}, Montage: ${hasEditing}, Plan 7j: ${hasActionPlan}`
        };
      }
    },
    {
      id: 'TEST_2_HADITHS_FEMMES',
      name: '2. Hadiths Concernant les Femmes en Islam',
      title: 'Femme islamique : Les Hadiths Authentiques',
      subjectOrIdea: 'Étude théologique, juridique et spirituelle des hadiths prophétiques majeurs relatifs aux droits, au statut et à la noblesse de la femme en Islam',
      bookType: 'religieux',
      expectedCategory: 'religious_hadith',
      targetChapters: 6,
      targetPages: 24,
      targetParagraphs: 6,
      writingStyle: 'academique' as WritingStyle,
      validateContent: (book: Book) => {
        const text = JSON.stringify(book.chapters);
        const hasArabic = /[\u0600-\u06FF]/.test(text);
        const hasBukhari = /bukhari|muslim|tirmidhi/i.test(text);
        const hasAuthenticity = /sahih|rapporté par/i.test(text);
        return {
          pass: hasArabic && hasBukhari && hasAuthenticity,
          details: `Arabe présent: ${hasArabic}, Recueils canoniques: ${hasBukhari}, Authenticité: ${hasAuthenticity}`
        };
      }
    },
    {
      id: 'TEST_3_HISTOIRE_REVOLUTION',
      name: '3. Révolution Française (Histoire & Humanités)',
      title: 'La Révolution Française : De 1789 à la République',
      subjectOrIdea: 'Chronique historiographique rigoureuse des événements capitaux de 1789, des États généraux à la proclamation républicaine et aux débats révolutionnaires',
      bookType: 'histoire',
      expectedCategory: 'history_humanities',
      targetChapters: 6,
      targetPages: 24,
      targetParagraphs: 5,
      writingStyle: 'academique' as WritingStyle,
      validateContent: (book: Book) => {
        const text = JSON.stringify(book.chapters);
        const hasEvents = /1789|bastille|états généraux|jeu de paume|nuit du 4 août/i.test(text);
        const hasFigures = /louis xvi|robespierre|danton|mirabeau/i.test(text);
        return {
          pass: hasEvents && hasFigures,
          details: `Événements 1789: ${hasEvents}, Personnages clés: ${hasFigures}`
        };
      }
    },
    {
      id: 'TEST_4_CHIMIE_ORGANIQUE',
      name: '4. Cours de Chimie Organique (STEM)',
      title: 'Chimie Organique : Structure, Mécanismes et Synthèse',
      subjectOrIdea: 'Cours complet universitaire : orbitales moléculaires, liaisons covalentes sp3, stéréochimie, mécanismes réactionnels SN1 SN2 et applications résolues',
      bookType: 'scolaire',
      expectedCategory: 'academic_stem',
      targetChapters: 6,
      targetPages: 24,
      targetParagraphs: 5,
      writingStyle: 'manuel_scolaire' as WritingStyle,
      validateContent: (book: Book) => {
        const text = JSON.stringify(book.chapters);
        const hasMechanisms = /sn1|sn2|sp3|liaison\s+covalente|stéréochimie|carbocation/i.test(text);
        const hasUnits = /kJ|mol|carbone|électrophile/i.test(text);
        return {
          pass: hasMechanisms && hasUnits,
          details: `Mécanismes réactionnels: ${hasMechanisms}, Unités/Notations: ${hasUnits}`
        };
      }
    },
    {
      id: 'TEST_5_ROMAN_FANTASTIQUE',
      name: '5. Roman Fantastique Original',
      title: 'Le Gardien des Brumes Éternelles',
      subjectOrIdea: 'Récit fantastique épique : quête des fragments de l artefact oublié, citadelle de l ombre et confrontation au sanctuaire millénaire',
      bookType: 'roman',
      expectedCategory: 'fiction_novel',
      targetChapters: 4,
      targetPages: 16,
      targetParagraphs: 5,
      writingStyle: 'litteraire' as WritingStyle,
      validateContent: (book: Book) => {
        const text = JSON.stringify(book.chapters);
        const hasFantasyAtmosphere = /brume|artefact|sanctuaire|citadelle|quête/i.test(text);
        const noManagerialSlop = !/mécanismes opérationnels|signaux faibles|livrable/i.test(text);
        return {
          pass: hasFantasyAtmosphere && noManagerialSlop,
          details: `Atmosphère fantastique: ${hasFantasyAtmosphere}, Zéro jargon managérial: ${noManagerialSlop}`
        };
      }
    }
  ];

  let overallSuccess = true;

  for (const suite of testSuites) {
    console.log(`\n----------------------------------------------------------------`);
    console.log(`▶ DÉBUT DE LA VÉRIFICATION : ${suite.name}`);
    console.log(`----------------------------------------------------------------`);

    // 1. Spécification
    const spec = buildBookSpecification({
      title: suite.title,
      subjectOrIdea: suite.subjectOrIdea,
      bookType: suite.bookType,
      targetChapters: suite.targetChapters,
      targetPages: suite.targetPages,
      textDensity: 'bien_remplie'
    });

    console.log(`  [Cahier des charges] Catégorie : "${spec.bookCategory}" (Attendu: "${suite.expectedCategory}")`);
    if (spec.bookCategory !== suite.expectedCategory) {
      console.error(`  ❌ Mauvaise détection de catégorie : ${spec.bookCategory} vs ${suite.expectedCategory}`);
      overallSuccess = false;
      continue;
    }

    // 2. Plan éditorial
    const plan = buildProceduralDomainPlan(spec, suite.title, '3d_cinematic');
    console.log(`  [Planification] ${plan.chaptersOutline.length} chapitres planifiés (Cible: ${suite.targetChapters})`);
    if (plan.chaptersOutline.length !== suite.targetChapters) {
      console.error(`  ❌ Écart sur le nombre de chapitres planifiés : ${plan.chaptersOutline.length}`);
      overallSuccess = false;
      continue;
    }

    // 3. Génération des chapitres avec gestion de continuité
    const continuity: ContinuityContext = {
      coveredTopics: [],
      activeCharactersOrEntities: [],
      lastChapterTitle: '',
      accumulatedSummary: '',
      studiedHadithIds: [],
      studiedHadithRefs: []
    };

    const chapters: any[] = [];
    for (let cNum = 1; cNum <= suite.targetChapters; cNum++) {
      const outline = plan.chaptersOutline[cNum - 1];
      const ch = generateProceduralDomainChapter(
        spec,
        outline,
        [],
        cNum,
        suite.targetChapters,
        suite.targetParagraphs,
        continuity
      );
      chapters.push(ch);
      continuity.coveredTopics.push(ch.title);
      continuity.lastChapterTitle = ch.title;
      continuity.accumulatedSummary += ` Ch.${cNum}: ${ch.title}.`;
    }

    const dummyBook: Book = {
      id: `test-book-${suite.id.toLowerCase()}`,
      title: suite.title,
      description: suite.subjectOrIdea,
      type: suite.bookType as any,
      language: 'Français',
      targetAudience: spec.targetAudience,
      writingStyle: suite.writingStyle,
      visualStyle: '3d_cinematic',
      layoutTemplate: 'guide_pratique',
      enableImages: true,
      enableVoice: false,
      targetChapters: suite.targetChapters,
      targetPages: suite.targetPages,
      characters: [],
      chapters: chapters,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      specification: spec
    };

    // 4. Audit Qualité & Anti-répétition
    const audit = auditBookQuality(dummyBook);
    const relecture = await auditCompleteBookRelecture(null, dummyBook);
    console.log(`  [Audit Qualité] Score: ${audit.score}/100 | Approuvé: ${audit.isApproved}`);
    console.log(`  [Relecture 4-Points] Problèmes: ${relecture.problemsFound.length} | Valide: ${relecture.isPristine}`);
    console.log(`  [Anti-répétition] Phrases répétées: ${audit.duplicatePhrasesDetected} | Valide: ${audit.repetitionCheckPassed}`);

    // 5. Test de conformité spécifique au domaine
    const contentCheck = suite.validateContent(dummyBook);
    console.log(`  [Conformité Domaine] ${contentCheck.pass ? 'VALIDE ✓' : 'ÉCHEC ❌'} (${contentCheck.details})`);

    // 6. Test d'absence de mojibake & corruption de caractères (þòPþßRþë)
    let mojibakeDetected = false;
    for (const ch of chapters) {
      for (const p of ch.paragraphs) {
        if (/þ[òóôõöPßRë]|\uFFFD|\u0000/.test(p)) {
          mojibakeDetected = true;
          console.error(`  ❌ Mojibake détecté dans ch.${ch.number} : ${p.slice(0, 100)}`);
        }
        // Test PDF sanitization function
        const sanitized = sanitizeForPdfText(p);
        if (/þ[òóôõöPßRë]|\uFFFD|\u0000/.test(sanitized)) {
          mojibakeDetected = true;
          console.error(`  ❌ Mojibake dans sanitized PDF text : ${sanitized.slice(0, 100)}`);
        }
      }
    }
    console.log(`  [Intégrité Caractères] Mojibake (þòPþßRþë) : ${mojibakeDetected ? 'DÉTECTÉ ❌' : 'ZÉRO DÉFAUT ✓'}`);

    const suiteSuccess =
      audit.score >= 90 &&
      audit.isApproved &&
      contentCheck.pass &&
      !mojibakeDetected &&
      chapters.length === suite.targetChapters;

    if (suiteSuccess) {
      console.log(`  ✅ DOMAINE VALIDÉ AVEC SUCCÈS : ${suite.id}`);
    } else {
      console.error(`  ❌ ÉCHEC DU DOMAINE : ${suite.id}`);
      overallSuccess = false;
    }
  }

  console.log('\n================================================================');
  if (overallSuccess) {
    console.log('   🎉 RÉSULTAT FINAL : LES 5 DOMAINES EXIGÉS SONT 100 % VALIDÉS !');
  } else {
    console.error('   ❌ AU MOINS UN DOMAINE A ÉCHOUÉ LES VÉRIFICATIONS TECHNIQUES.');
  }
  console.log('================================================================\n');

  if (!overallSuccess) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
