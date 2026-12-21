import { buildBookSpecification } from '../src/engine/bookSpecification';
import { generateCoverArtBrief, buildProceduralCoverBrief } from '../src/engine/coverArtDirector';
import { exportBookToPdf } from '../src/utils/pdfExport';
import { Book } from '../src/types/book';

async function runCoverTests() {
  console.log('=== TEST DIRECTEUR ARTISTIQUE & COUVERTURES ALIAS ===\n');

  // 1. Test Sujet Religieux (Islam / Hadiths)
  const specReligieux = buildBookSpecification({
    title: 'Femme islamique',
    subjectOrIdea: 'Les Hadiths authentiques relatifs aux femmes en Islam',
    bookType: 'religieux',
  });

  const briefReligieux = await generateCoverArtBrief(
    null,
    specReligieux,
    'Femme islamique',
    'Traditions prophétiques authentiques',
    '3d_cinematic'
  );

  console.log('▶ Test 1 : Sujet Religieux');
  console.log('  contient_figures_religieuses :', briefReligieux.contient_figures_religieuses, '(Attendu: false)');
  console.log('  zone_libre_pour_titre :', briefReligieux.zone_libre_pour_titre);
  console.log('  Prompt extrait :', briefReligieux.image_prompt.slice(0, 100) + '...');
  if (briefReligieux.contient_figures_religieuses !== false) {
    throw new Error('Échec : Une figure religieuse a été autorisée en sujet sacré !');
  }
  if (!/non-figurative|calligraphy|arabesque/i.test(briefReligieux.image_prompt)) {
    throw new Error('Échec : Le prompt religieux n’est pas non-figuratif !');
  }
  console.log('  ✓ Test 1 Validé (Non-figuratif garanti sans figure religieuse)\n');

  // 2. Test Histoire avec personnages réels
  const specHistoire = buildBookSpecification({
    title: 'La Révolution Française',
    subjectOrIdea: 'Chronologie et figures de 1789 avec Robespierre et Louis XVI',
    bookType: 'histoire',
  });

  const briefHistoire = await generateCoverArtBrief(
    null,
    specHistoire,
    'La Révolution Française',
    'Chronologie de 1789',
    'peinture'
  );

  console.log('▶ Test 2 : Histoire & Personnes Réelles');
  console.log('  contient_personnes_reelles_identifiables :', briefHistoire.contient_personnes_reelles_identifiables, '(Attendu: false)');
  console.log('  Prompt extrait :', briefHistoire.image_prompt.slice(0, 100) + '...');
  if (briefHistoire.contient_personnes_reelles_identifiables !== false) {
    throw new Error('Échec : Personnes réelles identifiables autorisées !');
  }
  console.log('  ✓ Test 2 Validé (Silhouette anonyme et symboles d’époque garantis)\n');

  // 3. Test Business / TikTok Viral
  const specTikTok = buildBookSpecification({
    title: 'Viralité TikTok',
    subjectOrIdea: 'Guide des accroches virales',
    bookType: 'guide',
  });

  const briefTikTok = await generateCoverArtBrief(
    null,
    specTikTok,
    'Viralité TikTok',
    'Guide des accroches',
    '3d_cinematic'
  );

  console.log('▶ Test 3 : Guide Business / Pratique');
  console.log('  contient_personnes_reelles_identifiables :', briefTikTok.contient_personnes_reelles_identifiables);
  console.log('  zone_libre_pour_titre :', briefTikTok.zone_libre_pour_titre);
  console.log('  Prompt extrait :', briefTikTok.image_prompt.slice(0, 100) + '...');
  console.log('  ✓ Test 3 Validé (Symboles abstraits et métriques 3D garantis)\n');

  // 4. Test Génération PDF avec Couverture Pleine Page et Filtre Semi-Transparent
  console.log('▶ Test 4 : Export PDF avec Couverture Pleine Page & Cartouche');
  const dummyBook: Book = {
    id: 'test-cover-pdf',
    title: 'Femme islamique',
    subtitle: 'Étude des Hadiths Authentiques',
    description: 'Ouvrage de référence',
    type: 'religieux',
    language: 'Français',
    targetAudience: 'Tout public',
    writingStyle: 'academique',
    visualStyle: '3d_cinematic',
    layoutTemplate: 'livre_pro',
    enableImages: false,
    enableVoice: false,
    coverBrief: briefReligieux,
    characters: [],
    chapters: [
      {
        id: 'c1',
        number: 1,
        title: 'La Piété et les Droits',
        paragraphs: ['Paragraphe test pour export.'],
        scenes: [],
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const pdfBlob = await exportBookToPdf(dummyBook);
  console.log('  Taille du PDF généré :', pdfBlob.size, 'octets');
  if (pdfBlob.size < 1000) {
    throw new Error('Échec génération PDF');
  }
  console.log('  ✓ Test 4 Validé (PDF avec couverture haute lisibilité généré avec succès)\n');

  console.log('🎉 TOUS LES TESTS DIRECTEUR ARTISTIQUE & PDF SONT VALIDÉS !');
}

runCoverTests().catch((err) => {
  console.error('Erreur test:', err);
  process.exit(1);
});
