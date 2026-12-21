import { GoogleGenAI } from '@google/genai';
import { createProfessionalBook } from '../src/engine/bookEngine';
import { auditBookQuality } from '../src/engine/qualityAuditor';
import { buildBookSpecification } from '../src/engine/bookSpecification';

async function runTestSuite() {
  const apiKey = process.env.GEMINI_API_KEY || '';
  const ai = new GoogleGenAI({ apiKey });

  const testCases = [
    {
      id: 1,
      name: 'Physique en 12ème année, sciences mathématiques',
      title: 'Physique 12ème Année — Sciences Mathématiques',
      idea: 'La physique en 12ème année, sciences mathématiques. Manuel de cours avec principes, formules, démonstrations et exercices types.',
      bookType: 'scolaire' as const,
      expectedCategory: 'academic_stem',
    },
    {
      id: 2,
      name: 'Apprendre la chimie organique',
      title: 'Apprendre la chimie organique',
      idea: 'Manuel complet pour apprendre la chimie organique avec représentations moléculaires, liaisons covalentes, orbitales, mécanismes réactionnels.',
      bookType: 'scolaire' as const,
      expectedCategory: 'academic_stem',
    },
    {
      id: 3,
      name: 'La souffrance des âmes',
      title: 'La souffrance des âmes',
      idea: 'Méditation et essai philosophique profond sur le sens de la souffrance humaine, l’épreuve, la compassion et la transcendance.',
      bookType: 'philosophie' as const,
      expectedCategory: 'essay_philosophy',
    },
    {
      id: 4,
      name: 'Le chien et l’âne',
      title: 'Le chien et l’âne',
      idea: 'Un conte allégorique féerique et moral mettant en scène un chien loyal et un âne philosophe bravant les dangers ensemble.',
      bookType: 'conte' as const,
      expectedCategory: 'children_tale',
    },
    {
      id: 5,
      name: 'Sujet Inhabituel : Archéologie sous-marine des épaves de la Baltique',
      title: 'Archéologie sous-marine des épaves de la Baltique',
      idea: 'Exploration technique et historique des navires préservés dans les eaux saumâtres de la mer Baltique, techniques de photogrammétrie 3D et conservation in situ.',
      bookType: 'professionnel' as const,
      expectedCategory: 'practical_business',
    },
  ];

  console.log('===============================================================');
  console.log('      EXÉCUTION DES 5 TESTS ÉDITORIAUX OBLIGATOIRES ALIAS      ');
  console.log('===============================================================\n');

  const results: any[] = [];

  for (const tc of testCases) {
    console.log(`\n---------------------------------------------------------------`);
    console.log(`LANCEMENT DU TEST ${tc.id} : "${tc.name}"`);
    console.log(`---------------------------------------------------------------`);

    const spec = buildBookSpecification({
      title: tc.title,
      subjectOrIdea: tc.idea,
      bookType: tc.bookType,
      targetChapters: 3,
      targetPages: 12,
      textDensity: 'moyenne',
    });

    console.log(`> Spécification : Catégorie = ${spec.bookCategory} (Attendu: ${tc.expectedCategory})`);
    console.log(`> Objectif : ${spec.bookGoal.slice(0, 100)}...`);

    const startTime = Date.now();
    const book = await createProfessionalBook(ai, {
      title: tc.title,
      idea: tc.idea,
      bookType: tc.bookType,
      chaptersCount: 3,
      targetPages: 12,
      textDensity: 'moyenne',
      writingStyle: 'creatif',
      visualStyle: '3d_cinematic',
      enableImages: false,
    });
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    const audit = auditBookQuality(book);

    console.log(`> Résultat : Titre généré : "${book.title}"`);
    console.log(`> Chapitres : ${book.chapters.length} chapitres`);
    book.chapters.forEach((ch, idx) => {
      console.log(`   * Ch.${ch.number} : ${ch.title} (${ch.paragraphs.length} §, ~${ch.paragraphs.reduce((a, p) => a + p.split(' ').length, 0)} mots)`);
      console.log(`     Extrait : "${ch.paragraphs[0]?.slice(0, 110)}..."`);
    });

    console.log(`> Contrôle de répétitions : ${audit.duplicatePhrasesDetected} doublons / patterns bannis`);
    console.log(`> Score Qualité Multi-Critères : ${audit.score} / 100 (Seuil d'acceptation : 90/100)`);
    console.log(`> Détail des notes :`);
    console.log(`   - Respect du sujet (25 pts) : ${audit.scores.subjectRelevance}/25`);
    console.log(`   - Exactitude / Non-fiction (20 pts) : ${audit.scores.accuracyAndFactuality}/20`);
    console.log(`   - Profondeur & Utilité (15 pts) : ${audit.scores.depthAndUtility}/15`);
    console.log(`   - Anti-Répétition & Originalité (15 pts) : ${audit.scores.originalityAndAntiRepetition}/15`);
    console.log(`   - Cohérence & Structure (10 pts) : ${audit.scores.coherenceAndStructure}/10`);
    console.log(`   - Qualité de la langue (10 pts) : ${audit.scores.languageQuality}/10`);
    console.log(`   - Mise en page (5 pts) : ${audit.scores.layoutAndPageCompliance}/5`);
    console.log(`> Statut éditorial : ${audit.isApproved ? 'VALIDÉ ET CERTIFIÉ CONFORME' : 'REFUSÉ'}`);
    console.log(`> Durée : ${duration}s`);

    results.push({
      id: tc.id,
      name: tc.name,
      category: spec.bookCategory,
      title: book.title,
      chaptersCount: book.chapters.length,
      sampleParagraph: book.chapters[0]?.paragraphs[0] || '',
      duplicates: audit.duplicatePhrasesDetected,
      score: audit.score,
      scores: audit.scores,
      isApproved: audit.isApproved,
      duration,
    });
  }

  console.log('\n===============================================================');
  console.log('                     RÉCAPITULATIF GLOBAL                      ');
  console.log('===============================================================');
  results.forEach((r) => {
    console.log(`Test ${r.id} [${r.name}] : Score ${r.score}/100 — ${r.isApproved ? 'SUCCÈS >= 90' : 'ÉCHEC < 90'} (Répétitions: ${r.duplicates})`);
  });
  console.log('===============================================================\n');
}

runTestSuite().catch((err) => {
  console.error('Erreur durant la suite de tests :', err);
  process.exit(1);
});
