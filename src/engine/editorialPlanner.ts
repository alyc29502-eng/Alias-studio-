import { GoogleGenAI } from '@google/genai';
import { BookSpecification, Chapter, CharacterSheet, GlossaryEntry, ResearchDossier } from '../types/book';
import { CANONICAL_HADITHS_WOMEN, CANONICAL_HADITHS_MOTIVATION } from './hadithCorpus';
import { callGeminiWithResilience, GeminiErrorDetails, safeParseLlmJson } from './geminiResilience';
import { polishFrenchEditorialText } from './frenchEditorialGuard';
import { buildTopicGroundedOutline, deriveThemeCharacters, isMotivationSubject } from './topicProceduralComposer';

export interface PlannedChapterOutline {
  number: number;
  title: string;
  objective?: string;
  notions?: string[];
  summary: string;
  targetFocus: string;
  bridgeFromPrevious?: string;
  transitionToNext?: string;
  scenePrompt?: string;
}

export interface EditorialPlanResult {
  title: string;
  subtitle: string;
  description: string;
  generalIntroduction?: string;
  generalConclusion?: string;
  glossary?: GlossaryEntry[];
  bibliography?: string[];
  coverPrompt: string;
  characters: CharacterSheet[];
  chaptersOutline: PlannedChapterOutline[];
}

export function buildFrontAndBackMatterFallback(
  spec: BookSpecification,
  title: string,
  description: string,
  chapters: Array<{ number: number; title: string; notions?: string[]; paragraphs?: string[] }>,
  researchDossier?: ResearchDossier
): {
  generalIntroduction: string;
  generalConclusion: string;
  glossary?: GlossaryEntry[];
  bibliography?: string[];
} {
  const cat = spec.bookCategory;
  const isNarrative = cat === 'children_tale' || cat === 'fiction_novel';
  const subject = spec.exactSubject || title;
  const firstCh = chapters[0]?.title || subject;
  const lastCh = chapters[chapters.length - 1]?.title || subject;

  const generalIntroduction = isNarrative
    ? `${description ? `${description}\n\n` : ''}Dès les premières pages consacrées à « ${firstCh} », le lecteur entre de plain-pied dans l’univers, les tensions et l’atmosphère singulière de « ${title} ».`
    : `${description ? `${description}\n\n` : ''}Fruit d’une longue pratique de terrain, cet ouvrage dédié à « ${subject} » s’adresse à ${spec.targetAudience || 'tout lecteur exigeant'}. De l’exploration initiale de « ${firstCh} » jusqu’aux synthèses avancées de « ${lastCh} », chaque étape privilégie la compréhension fine des mécanismes réels, les arbitrages d’expérience et les applications immédiatement vérifiables.`;

  const generalConclusion = isNarrative
    ? `Au terme de ce parcours mené jusqu’à « ${lastCh} », les fils de « ${title} » se rejoignent et laissent au lecteur la portée complète du récit.`
    : `Parvenu au terme de cet ouvrage sur « ${subject} », le lecteur dispose désormais d’une vision cohérente allant des fondements de « ${firstCh} » aux nuances opérationnelles de « ${lastCh} ». L’efficacité durable repose moins sur l’accumulation de recettes que sur l’observation attentive des résultats et l’ajustement méthodique à chaque contexte réel.`;

  let glossary: GlossaryEntry[] | undefined;
  const isRemedyDomain = /rem[èe]de|phytoth[ée]rapie|plante|tisane|d[ée]coction|cataplasme|herboristerie/i.test(`${subject} ${title}`);
  const needsGlossary =
    isRemedyDomain ||
    cat === 'physical_fitness' ||
    cat === 'training_course' ||
    cat === 'academic_stem' ||
    cat === 'science_tech' ||
    cat === 'essay_philosophy' ||
    cat === 'religious_hadith' ||
    cat === 'spiritual_humanities' ||
    cat === 'practical_business' ||
    cat === 'expose_presentation';

  if (needsGlossary && chapters.length > 0) {
    const entries: GlossaryEntry[] = [];
    const seenTerms = new Set<string>();
    const cleanSubjectShort = subject.split(':')[0].trim();
    for (const ch of chapters) {
      for (const notion of ch.notions || []) {
        const cleanTerm = notion.replace(/\s*\([^)]*\)$/, '').trim();
        const key = cleanTerm.toLowerCase();
        if (cleanTerm.length >= 3 && cleanTerm.length <= 52 && !seenTerms.has(key)) {
          seenTerms.add(key);
          const chContext = (ch as any).objective || (ch as any).targetFocus || ch.title;
          entries.push({
            term: cleanTerm,
            definition: `Concept et repère pratique essentiel de ${cleanSubjectShort}, mobilisé pour maîtriser « ${ch.title} » (${String(chContext).slice(0, 110).replace(/\.+$/, '')}).`,
          });
        }
        if (entries.length >= 10) break;
      }
      if (entries.length >= 10) break;
    }
    if (entries.length >= 2) {
      glossary = entries;
    }
  }

  const rawSources = new Set<string>();
  for (const s of researchDossier?.sourcesConsulted || []) {
    const clean = (s || '').trim();
    if (clean && !/généré|interne|alias/i.test(clean)) {
      rawSources.add(clean);
    }
  }
  if (cat === 'religious_hadith' || cat === 'spiritual_humanities') {
    const fullText = chapters.flatMap((c) => c.paragraphs || []).join(' ');
    if (/bukhari|boukhari/i.test(fullText)) rawSources.add('Sahih al-Bukhari (Recueil canonique authentique)');
    if (/muslim/i.test(fullText)) rawSources.add('Sahih Muslim (Recueil canonique authentique)');
    if (/tirmidhi/i.test(fullText)) rawSources.add('Jami at-Tirmidhi');
    if (/abu dawud/i.test(fullText)) rawSources.add('Sunan Abi Dawud');
  }
  const bibliography = rawSources.size > 0 ? Array.from(rawSources).slice(0, 10) : undefined;

  return {
    generalIntroduction: polishFrenchEditorialText(generalIntroduction),
    generalConclusion: polishFrenchEditorialText(generalConclusion),
    glossary,
    bibliography,
  };
}

/**
 * Sanitizes chapter titles to ensure the prefix "Chapitre X : " is NEVER duplicated.
 * ALIAS page layout and reader automatically format display titles.
 */
export function sanitizeChapterTitle(rawTitle: string): string {
  if (!rawTitle) return 'Chapitre sans titre';
  return rawTitle.replace(/^Chapitre\s*\d+\s*[:—\-]\s*/i, '').trim();
}

/**
 * Procedural Fallback Generator that strictly adheres to the subject domain.
 * Never inserts novel characters into scientific, philosophical or religious works!
 */
export function buildProceduralDomainPlan(
  spec: BookSpecification,
  title: string,
  visualStyle: string
): EditorialPlanResult {
  const cleanSubject = (spec.exactSubject || title || 'Ouvrage de référence').trim();
  const numChapters = spec.targetChapters;
  const category = spec.bookCategory;

  let computedTitle = (title || '').trim() || cleanSubject;
  let subtitle = '';
  let description = '';
  let characters: CharacterSheet[] = [];
  const chaptersOutline: PlannedChapterOutline[] = [];

  if (category === 'spiritual_humanities') {
    computedTitle = title?.trim() ? title.trim() : cleanSubject;
    subtitle = 'Force intérieure, discipline active et élévation spirituelle selon les sources authentiques';
    description = `Guide pratique et spirituel dédié à ${computedTitle}. Chaque chapitre va droit à l'essentiel : ancrer l'intention pure (Niyyah), transformer la confiance en Allah (Tawakkul) en action disciplinée, vaincre la procrastination et persévérer face aux épreuves.`;
    characters = [];

    for (let i = 1; i <= numChapters; i++) {
      const hadithItem = CANONICAL_HADITHS_MOTIVATION[(i - 1) % CANONICAL_HADITHS_MOTIVATION.length];
      const cycle = Math.floor((i - 1) / CANONICAL_HADITHS_MOTIVATION.length) + 1;
      const cycleSuffix = cycle > 1 ? ` (Application Avancée ${cycle})` : '';
      const cleanChTitle = `${hadithItem.topicTitle}${cycleSuffix}`;

      chaptersOutline.push({
        number: i,
        title: cleanChTitle,
        summary: `Levier direct de motivation islamique : ${hadithItem.topicTitle} (${hadithItem.hadithNumber}). Passer de la théorie à la discipline quotidienne.`,
        targetFocus: hadithItem.topicTitle,
        scenePrompt: `Ultra-realistic real-life DSLR photograph of an open antique handwritten parchment manuscript resting on a carved dark walnut wooden lectern beside a sunlit stone archway, warm dawn rays, brass oil lantern, zero human faces, crisp 35mm photography.`
      });
    }
  } else if (category === 'religious_hadith') {
    // Religious / Hadith Books — respect whether the prompt is about women or another Islamic topic
    const isWomenTopic = /femme|femmes|m[èe]re|[ée]pouse|fille|mariage|soeur/i.test(cleanSubject);
    const corpus = isWomenTopic ? CANONICAL_HADITHS_WOMEN : CANONICAL_HADITHS_MOTIVATION;

    computedTitle = title?.trim() ? title.trim() : (cleanSubject || 'Enseignements Prophétiques Authentiques');
    subtitle = isWomenTopic
      ? 'Étude canonique des recueils de Bukhari et Muslim : textes arabes, traductions fidèles et enseignements prophétiques'
      : `Sources authentiques, textes arabes et enseignements pratiques sur ${computedTitle}`;
    description = isWomenTopic
      ? `Ouvrage de référence consacré aux traditions prophétiques authentiques relatives au statut, aux droits et à la dignité de la femme en Islam. Fondé sur les recueils majeurs de Sahih al-Bukhari, Sahih Muslim et des Sunan.`
      : `Ouvrage fidèle aux sources canoniques (Sahih al-Bukhari, Sahih Muslim) consacré directement à ${computedTitle}, alliant textes arabes, traductions précises et mise en pratique concrète.`;
    characters = []; // Zero fictional characters in sacred hadith study

    for (let i = 1; i <= numChapters; i++) {
      const hadithItem = corpus[(i - 1) % corpus.length];
      const cycle = Math.floor((i - 1) / corpus.length) + 1;
      const cycleSuffix = cycle > 1 ? ` (Approfondissement ${cycle})` : '';
      const cleanChTitle = `${hadithItem.topicTitle}${cycleSuffix}`;

      chaptersOutline.push({
        number: i,
        title: cleanChTitle,
        summary: `Étude du Hadith authentique : ${hadithItem.sourceCollection} (${hadithItem.hadithNumber}). Rapporté par ${hadithItem.narrator}. Analyse du texte arabe, traduction et enseignements pratiques.`,
        targetFocus: hadithItem.topicTitle,
        scenePrompt: `Ultra-realistic real-life DSLR photograph of antique bound parchment manuscripts on dark oak library shelves, brass astrolabe and warm morning window light filtering through carved wooden latticework, zero human figures, sharp 35mm focus.`
      });
    }
  } else if (category === 'history_humanities') {
    // History / Historical Humanities
    const isFrenchRev = /r[ée]volution\s+fran[çc]aise|1789|bastille/i.test(cleanSubject);
    if (isFrenchRev) {
      computedTitle = title || 'La Révolution Française (1789-1799)';
      subtitle = 'De la chute de l\'Ancien Régime à la naissance de l\'ordre républicain';
      description = `Fresque historique rigoureuse retraçant la décennie fondatrice de 1789 à 1799. Analyse des causes économiques et sociales, des journées révolutionnaires décisives, des débats parlementaires et des mutations politiques durables.`;

      const revSteps = [
        { title: 'La Crise de l\'Ancien Régime et les États Généraux de Mai 1789', focus: 'Déficit financier de la monarchie, crise frumentaire, cahiers de doléances, blocage du vote par ordre et Serment du Jeu de Paume du 20 juin 1789.' },
        { title: 'L\'Embrasement Populaire : Prise de la Bastille et Grande Peur', focus: '14 juillet 1789 à Paris, soulèvement paysan dans les campagnes contre les terriers seigneuriaux, création de la Garde nationale par La Fayette.' },
        { title: 'L\'Abolition des Privilèges et la Déclaration des Droits de l\'Homme', focus: 'Nuit historique du 4 août 1789, proclamation de l\'égalité civile et juridique, rédaction des 17 articles de la Déclaration du 26 août 1789.' },
        { title: 'La Fin de la Monarchie et la Naissance de la Première République', focus: 'La fuite à Varennes en juin 1791, la prise des Tuileries le 10 août 1792, la bataille de Valmy et l\'abolition solennelle de la royauté le 21 septembre 1792.' },
        { title: 'La Convention Nationale, la Terreur et les Débats Révolutionnaires', focus: 'Procès et exécution de Louis XVI en 1793, confrontation Girondins/Montagnards, gouvernement révolutionnaire de Robespierre et loi des suspects.' },
        { title: 'La Réaction Thermidorienne, le Directoire et l\'Héritage Universel', focus: 'Chute de Robespierre le 9 thermidor an II, installation du Directoire en 1795, stabilisation bourgeoise et universalité des principes républicains.' }
      ];

      for (let i = 1; i <= numChapters; i++) {
        const step = revSteps[(i - 1) % revSteps.length];
        const cycle = Math.floor((i - 1) / revSteps.length) + 1;
        const cycleSuffix = cycle > 1 ? ` (Perspective Historique ${cycle})` : '';
        chaptersOutline.push({
          number: i,
          title: `${step.title}${cycleSuffix}`,
          summary: `Chronologie et analyse : ${step.focus}. Données factuelles, citations d'époque et mise en perspective historiographique.`,
          targetFocus: step.focus,
          scenePrompt: `Ultra-realistic documentary photograph of a real 18th-century stone Parisian courtyard at dusk, authentic period oak desk with rolled parchment, red wax seal and candle lantern, natural shadows, 35mm DSLR photography.`
        });
      }
    } else {
      computedTitle = title || cleanSubject;
      subtitle = 'Récit historique, faits documentés et perspectives critiques';
      description = `Ouvrage historique rigoureux retraçant la genèse, les développements et les répercussions de ${cleanSubject}.`;
      chaptersOutline.push(
        ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'history_humanities', numChapters, visualStyle)
      );
    }
    characters = [];
  } else if (category === 'academic_stem') {
    // Scientific / Physics / Chemistry / Math
    const isPhysics = /physique|m[ée]canique|[ée]lectro|optique|12[èe]me/i.test(cleanSubject);
    const isChemistry = /chimie|mol[ée]cule|organique/i.test(cleanSubject);

    if (isPhysics) {
      computedTitle = title || 'Précis de Physique — Terminale Sciences Mathématiques';
      subtitle = 'Cours complet, principes fondamentaux, lois mathématiques et exercices types résolus';
      description = `Ouvrage didactique de référence dédié à la physique pour le programme de 12ème année (Sciences Mathématiques). Conçu pour allier rigueur démonstrative, modélisation mathématique et préparation aux examens supérieurs.`;
      
      const stemModules = [
        { title: 'Cinématique du point matériel et repérage vectoriel', focus: 'Vecteurs position, vitesse instantanée et accélération. Mouvements rectilignes uniformes et variés, tir parabolique dans un champ de pesanteur uniforme.' },
        { title: 'Lois fondamentales de Newton et dynamique des systèmes', focus: 'Application du principe fondamental de la dynamique (F = m·a), référentiels galiléens, quantité de mouvement et théorèmes énergétiques.' },
        { title: 'Systèmes oscillants mécaniques et résonance', focus: 'Oscillateur harmonique simple, pendule élastique et pesant, équations différentielles du second ordre et amortissement.' },
        { title: 'Électromagnétisme, induction et circuits RLC oscillants', focus: 'Loi de Faraday, auto-induction, équation de décharge du condensateur dans une bobine, résonance d’intensité et bilan énergétique.' },
        { title: 'Ondes mécaniques progressives et optique ondulatoire', focus: 'Propagation unidimensionnelle, interférences lumineuses, fentes d’Young, diffraction et calcul de longueurs d’onde.' },
        { title: 'Physique nucléaire et décroissance radioactive', focus: 'Structure du noyau, défaut de masse, énergie de liaison (E = Δm·c²), lois de conservation de Soddy et demi-vie radioactive.' },
        { title: 'Dualité onde-corpuscule et introduction à la physique quantique', focus: 'Rayonnement du corps noir, effet photoélectrique d’Einstein (E = h·ν), niveaux d’énergie atomiques et transitions de Bohr.' }
      ];

      for (let i = 1; i <= numChapters; i++) {
        const mod = stemModules[(i - 1) % stemModules.length];
        const cycle = Math.floor((i - 1) / stemModules.length) + 1;
        const cycleSuffix = cycle > 1 ? ` (Approfondissement & Exercices d'Examen ${cycle})` : '';
        chaptersOutline.push({
          number: i,
          title: `${mod.title}${cycleSuffix}`,
          summary: `Étude rigoureuse : ${mod.focus}. Comprend le cours théorique, les formules maîtresses, deux exemples types et des exercices corrigés.`,
          targetFocus: mod.focus,
          scenePrompt: `Ultra-realistic DSLR photograph of a real university physics laboratory bench for ${mod.title}: brass optical instruments, glass prisms, copper coils, oscilloscope screen and vernier caliper in crisp natural daylight, sharp 35mm focus.`
        });
      }
    } else if (isChemistry) {
      computedTitle = title || 'Chimie Organique : Les Fondements et Mécanismes';
      subtitle = 'Architecture moléculaire, groupes fonctionnels et synthèse raisonnée';
      description = `Manuel pédagogique progressif consacré à la chimie organique : de la géométrie des orbitales aux mécanismes de substitutions et d'éliminations.`;

      const chemModules = [
        { title: 'Hybridation du carbone et liaisons chimiques covalentes', focus: 'Orbitales sp3, sp2, sp, géométrie spatiale, représentations de Cram et Newman, polarisation des liaisons.' },
        { title: 'Alcanes, alcènes et stéréochimie fondamentale', focus: 'Nomenclature IUPAC, isomérie géométrique Z/E, chiralité, énantiomères et descripteurs R/S.' },
        { title: 'Fonctions halogénées et réactions de substitution nucléophile', focus: 'Mécanismes SN1 et SN2, profil énergétique, cinétique, inversion de Walden et rôle des solvants.' },
        { title: 'Réactions d’élimination et régiosélectivité de Zaitsev', focus: 'Compétition substitution/élimination, mécanismes E1 et E2, facteurs stériques et électroniques.' },
        { title: 'Alcools, aldéhydes et cétones : Réactivité du carbonyle', focus: 'Addition nucléophile sur le groupement C=O, oxydo-réductions et synthèses d’acides carboxyliques.' },
        { title: 'Rétrosynthèse et méthodologie de conception moléculaire', focus: 'Stratégie de découpage logique, groupes protecteurs et optimisation du rendement réactionnel.' }
      ];

      for (let i = 1; i <= numChapters; i++) {
        const mod = chemModules[(i - 1) % chemModules.length];
        const cycle = Math.floor((i - 1) / chemModules.length) + 1;
        const cycleSuffix = cycle > 1 ? ` (Perfectionnement ${cycle})` : '';
        chaptersOutline.push({
          number: i,
          title: `${mod.title}${cycleSuffix}`,
          summary: `Contenu : ${mod.focus}. Démonstrations de mécanismes avec flèches courbes et exemples résolus.`,
          targetFocus: mod.focus,
          scenePrompt: `Ultra-realistic DSLR photograph inside a real organic chemistry laboratory for ${mod.title}: clear glass round-bottom flasks, condenser tubing, amber reagent bottles and wooden ball-and-stick model on dark slate bench, crisp natural daylight.`
        });
      }
    } else {
      // General Science & Tech
      computedTitle = title || cleanSubject;
      subtitle = 'Principes, démonstrations et méthodes d’application';
      description = `Manuel rigoureux traitant directement de ${cleanSubject}.`;
      chaptersOutline.push(
        ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'academic_stem', numChapters, visualStyle)
      );
    }
    characters = [];
  } else if (category === 'essay_philosophy') {
    // Philosophy / Reflective / Analytical Essay (100% topic-grounded per theme)
    computedTitle = title || cleanSubject;
    subtitle = `Analyse critique et réflexion approfondie autour de ${cleanSubject}`;
    description = `Essai structuré examinant les enjeux, tensions concrètes et perspectives humaines de « ${cleanSubject} ».`;
    chaptersOutline.push(
      ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'essay_philosophy', numChapters, visualStyle)
    );
    characters = [];
  } else if (category === 'children_tale') {
    // Fable / Tale (e.g. Le chien et l'âne)
    computedTitle = title || cleanSubject;
    subtitle = 'Conte moral et initiatique pour petits et grands';
    description = `Une fable captivante et poétique mettant en scène l'amitié sincère, les épreuves de la route et la sagesse partagée.`;

    const isDogAndDonkey = /chien|âne/i.test(cleanSubject);
    if (isDogAndDonkey) {
      characters = [
        {
          id: 'char-1',
          name: 'Barnabé le Chien',
          role: 'Compagnon fidèle, vif et loyal',
          age: '6 ans canins',
          appearance: 'Pelage roux doré et museau marqué par l’expérience, regard intelligent et oreilles attentives',
          clothing: 'Collier de cuir rouge orné d’une clochette d’argent',
          distinctiveFeatures: 'Queue en panache toujours expressive et truffe curieuse',
          colorPalette: ['#b45309', '#f59e0b', '#78350f']
        },
        {
          id: 'char-2',
          name: 'Gédéon l’Âne',
          role: 'Bête de somme patiente, réfléchie et philosophe',
          age: '10 ans',
          appearance: 'Robe grise aux reflets cendrés, grands yeux doux couleur noisette, longues oreilles expressives',
          clothing: 'Bât de bois ciré et licol de corde tressée souple',
          distinctiveFeatures: 'Croix de Saint-André sombre et marquée sur son échine',
          colorPalette: ['#64748b', '#475569', '#334155']
        }
      ];

      const taleSteps = [
        { title: 'La Rencontre au Bout du Pré', focus: 'Dans la cour de ferme baignée de soleil matinal, Barnabé et Gédéon partagent leurs rêves d’horizons nouveaux.' },
        { title: 'Le Grand Départ sur le Chemin des Crêtes', focus: 'Chargés pour le marché lointain, ils s’élancent. Premières confidences et découverte des fardeaux respectifs.' },
        { title: 'L’Heure Chaude et la Famine de Midi', focus: 'Au milieu de la lande aride, la faim se fait sentir. Dialogue savoureux sur le partage du pain et de l’herbe tendre.' },
        { title: 'L’Ombre du Loup dans la Forêt Sombre', focus: 'Le crépuscule tombe et un danger réel menace. Barnabé et Gédéon s’unissent pour faire face avec ruse et bravoure.' },
        { title: 'Le Gué Dangereux de la Rivière Enflée', focus: 'La traversée de l’eau tumultueuse met à l’épreuve la patience de Gédéon et le dévouement sans faille de Barnabé.' },
        { title: 'L’Arrivée Triomphale au Village Éclairé', focus: 'Accueil chaleureux par les villageois, reconnaissance mutuelle des mérites de chacun et festin partagé.' },
        { title: 'La Morale Éternelle sous le Ciel Étoilé', focus: 'Conclusion poétique : la véritable force naît de l’amitié sincère et du respect des différences de chacun.' }
      ];

      for (let i = 1; i <= numChapters; i++) {
        const step = taleSteps[(i - 1) % taleSteps.length];
        const cycle = Math.floor((i - 1) / taleSteps.length) + 1;
        const cycleSuffix = cycle > 1 ? ` (Épisode ${cycle})` : '';
        chaptersOutline.push({
          number: i,
          title: `${step.title}${cycleSuffix}`,
          summary: `Aventure : ${step.focus}. Dialogues vivants entre Barnabé et Gédéon.`,
          targetFocus: step.focus,
          scenePrompt: `Ultra-realistic candid real-life 35mm photograph of a golden-brown dog with a red leather collar walking beside a gentle grey donkey wearing a wooden pack saddle on a sunlit rural dirt path, ${step.focus}, natural morning light, crisp photography.`
        });
      }
    } else {
      characters = deriveThemeCharacters(cleanSubject, computedTitle, 'children_tale');
      chaptersOutline.push(
        ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'children_tale', numChapters, visualStyle)
      );
    }
  } else if (category === 'fiction_novel') {
    // Fiction / Novel
    computedTitle = title || cleanSubject;
    subtitle = 'Roman de fiction original';
    description = `Récit romanesque original explorant « ${cleanSubject} », avec des personnages crédibles, des révélations et une tension dramatique soutenue.`;

    const isBrumeFantasy = /gardien\s+des\s+brumes|citadelle\s+de\s+l['’ ]?ombre|fragments?\s+de\s+l['’ ]?artefact|\bsanctuaire\s+mill[ée]naire\b/i.test(`${cleanSubject} ${computedTitle}`);
    characters = isBrumeFantasy
      ? [
          {
            id: 'char-nov-1',
            name: 'Le Protagoniste',
            role: 'Personnage principal',
            age: '30 ans',
            appearance: 'Regard déterminé, allure éveillée',
            clothing: 'Vêtements de voyage pratiques',
            distinctiveFeatures: 'Un médaillon gravé d\'un sceau ancien',
            colorPalette: ['#1e293b', '#3b82f6', '#f59e0b']
          }
        ]
      : deriveThemeCharacters(cleanSubject, computedTitle, 'fiction_novel');

    if (isBrumeFantasy) {
      const novelSteps = [
        { title: 'L\'Éveil du Mystère et l\'Appel de l\'Inconnu', focus: 'Découverte d\'un indice perturbant qui brise le quotidien ordinaire et engage la quête.' },
        { title: 'Les Chemins Obscurs et la Première Confrontation', focus: 'Pénétration en territoire inconnu, alliances inattendues et danger imminent.' },
        { title: 'Le Sanctuaire des Secrets et la Grande Révélation', focus: 'Compréhension des véritables enjeux, trahison apparente et épreuve de volonté.' },
        { title: 'L\'Ultime Bataille et l\'Aube d\'un Ordre Nouveau', focus: 'Dénouement haletant, résolution dramatique et transformation irréversible des protagonistes.' }
      ];

      for (let i = 1; i <= numChapters; i++) {
        const step = novelSteps[(i - 1) % novelSteps.length];
        const cycle = Math.floor((i - 1) / novelSteps.length) + 1;
        const cycleSuffix = cycle > 1 ? ` (Acte ${cycle})` : '';
        chaptersOutline.push({
          number: i,
          title: `${step.title}${cycleSuffix}`,
          summary: `Intrigue narrative : ${step.focus}. Scènes immersives et dialogues expressifs.`,
          targetFocus: step.focus,
          scenePrompt: `Ultra-realistic cinematic 35mm live-action photograph capturing ${step.title} in ${cleanSubject}, real physical environment, authentic natural textures and dramatic natural light, NOT 3D CGI, NOT a drawing.`
        });
      }
    } else {
      chaptersOutline.push(
        ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'fiction_novel', numChapters, visualStyle)
      );
    }
  } else if (category === 'physical_fitness') {
    const topicBase = (title || cleanSubject || 'Entretien physique et condition corporelle').trim();
    computedTitle = title?.trim() ? title.trim() : topicBase;
    subtitle = `Programme méthodique d’entraînement, biomécanique du geste, surcharge progressive et récupération durable`;
    description = `Ouvrage pratique complet dédié à « ${topicBase} » : évaluation de départ, mobilisation articulaire, exercices expliqués étape par étape (séries, répétitions, tempo, repos), adaptations selon le niveau et prévention des blessures.`;
    characters = [];
    chaptersOutline.push(
      ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'practical_business', numChapters, visualStyle)
    );
  } else if (category === 'training_course') {
    const topicBase = (title || cleanSubject || 'Formation pratique complète').trim();
    computedTitle = title?.trim() ? title.trim() : topicBase;
    subtitle = `Parcours modulaire progressif : méthodes applicables, ateliers pratiques et validation des acquis`;
    description = `Manuel de formation complet dédié à « ${topicBase} » : objectifs pédagogiques par module, démonstrations étape par étape, exercices guidés avec repères de correction et grille d’évaluation finale.`;
    characters = [];
    chaptersOutline.push(
      ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'practical_business', numChapters, visualStyle)
    );
  } else if (category === 'expose_presentation') {
    computedTitle = title?.trim() ? title.trim() : `Exposé complet : ${cleanSubject}`;
    subtitle = `Présentation orale structurée, analyse factuelle et grandes Questions-Réponses du jury sur ${cleanSubject}`;
    description = `Dossier d’exposé complet et prêt à défendre à l’oral sur « ${cleanSubject} » : problématique claire, axes argumentés, exemples concrets vérifiés et séance complète de bonnes questions accompagnées de réponses directes et satisfaisantes.`;
    characters = [];
    chaptersOutline.push(
      ...buildTopicGroundedOutline(cleanSubject, computedTitle, 'expose_presentation', numChapters, visualStyle)
    );
  } else {
    // Practical Business / General Topic
    const isSocialViral = /tiktok|viralit[ée]|r[ée]seaux\s+sociaux|youtube|instagram|reels|shorts|content\s+creator|cr[ée]ateur\s+de\s+contenu|accroche/i.test(cleanSubject);

    if (isSocialViral) {
      computedTitle = title || 'Créer des Vidéos TikTok Performantes : Accroches et Rétention';
      subtitle = 'Méthode pratique : capter l’attention dès les 3 premières secondes, structurer ses scripts et passer à l’action';
      description = `Manuel pratique et réaliste pour comprendre le fonctionnement de TikTok, rédiger des accroches claires et honnêtes, structurer des vidéos qui retiennent l’attention et transformer des vues occasionnelles en audience fidèle.`;

      const viralSteps = [
        {
          title: 'Fonctionnement de TikTok et Attention du Spectateur (0 à 3 secondes)',
          focus: 'Logique de diffusion sur la page Pour Toi (FYP), taux de complétion, durée de visionnage et critères concrets qui encouragent le partage.'
        },
        {
          title: 'Concevoir des Accroches Claires : 5 Structures Efficaces',
          focus: 'Formules concrètes mot à mot : question ciblée, constat chiffré, idée reçue nuancée, amorce visuelle et mise en garde utile, avec exemples réels.'
        },
        {
          title: 'Structurer un Script de 30 à 60 Secondes sans Temps Mort',
          focus: 'Découpage clair : secondes 0-3 (l’accroche), 3-12 (la mise en contexte concrète), 12-45 (trois idées utiles bien expliquées) et 45-60 (la conclusion).'
        },
        {
          title: 'Rythme Visuel, Montage Lisible et Qualité Audio',
          focus: 'Variations de plans régulières, sous-titres lisibles au centre, coupes nettes, éclairage propre et équilibre entre voix claire et musique discrète.'
        },
        {
          title: 'Des Appels à l’Action Naturels qui Stimulent les Échanges',
          focus: 'Encourager les enregistrements et les commentaires utiles avec sincérité, sans insistance excessive ni promesse trompeuse.'
        },
        {
          title: 'Plan d’Action Réaliste sur 7 Jours et Suivi des Statistiques',
          focus: 'Organisation de tournage par lots, liste de vérification avant publication, lecture lucide des données Analytics et ajustements progressifs.'
        }
      ];

      for (let i = 1; i <= numChapters; i++) {
        const step = viralSteps[(i - 1) % viralSteps.length];
        const cycle = Math.floor((i - 1) / viralSteps.length) + 1;
        const cycleSuffix = cycle > 1 ? ` (Approfondissement ${cycle})` : '';
        chaptersOutline.push({
          number: i,
          title: `${step.title}${cycleSuffix}`,
          summary: `Guide pratique : ${step.focus}. Exemples concrets et étapes applicables immédiatement.`,
          targetFocus: step.focus,
          scenePrompt: `Ultra-realistic real-life DSLR photograph of a clean modern creator workspace with smartphone mounted on tripod, soft daylight key light, camera lens and wooden desk, natural indoor lighting.`
        });
      }
    } else {
      const topicBase = (title || cleanSubject || 'Ce sujet').trim();
      const isMotivation = isMotivationSubject(cleanSubject);
      computedTitle = title || cleanSubject;
      subtitle = spec.isBusinessLaunch
        ? 'Méthode pragmatique à budget minimal : offre structurée, cas chiffrés et plan d’action sans illusions'
        : isMotivation
        ? 'Principes directs, discipline mentale et plan d’action quotidien'
        : `Guide direct et concret : maîtriser ${topicBase}`;
      description = spec.isBusinessLaunch
        ? `Guide pratique et chiffré consacré à ${topicBase}. Chaque chapitre détaille le mécanisme réel, les limites et frais cachés, la structuration de l’offre avec réponses aux objections, une étude de cas chiffrée et un plan d’action mesurable.`
        : isMotivation
        ? `Ouvrage direct et sans détour sur ${topicBase} : briser l’inertie mentale, installer des habitudes solides et passer à l’action dès aujourd’hui.`
        : `Guide clair et directement applicable sur ${topicBase}, conçu pour aller droit à l'essentiel avec des méthodes concrètes et des étapes vérifiables.`;

      chaptersOutline.push(
        ...buildTopicGroundedOutline(cleanSubject, topicBase, 'practical_business', numChapters, visualStyle)
      );
    }
  }

  const enrichedOutline = deduplicateAndEnrichOutline(
    chaptersOutline.map((ch) => ({
      ...ch,
      title: polishFrenchEditorialText(ch.title),
      objective: ch.objective ? polishFrenchEditorialText(ch.objective) : undefined,
      notions: Array.isArray(ch.notions) ? ch.notions.map((n) => polishFrenchEditorialText(n)).filter(Boolean) : undefined,
      summary: polishFrenchEditorialText(ch.summary),
      targetFocus: polishFrenchEditorialText(ch.targetFocus),
    })),
    cleanSubject,
    spec.bookCategory
  );

  const cleanTitleFinal = polishFrenchEditorialText(computedTitle);
  const cleanSubtitleFinal = polishFrenchEditorialText(subtitle);
  const cleanDescriptionFinal = polishFrenchEditorialText(description);
  const frontBack = buildFrontAndBackMatterFallback(
    spec,
    cleanTitleFinal,
    cleanDescriptionFinal,
    enrichedOutline
  );

  return {
    title: cleanTitleFinal,
    subtitle: cleanSubtitleFinal,
    description: cleanDescriptionFinal,
    generalIntroduction: frontBack.generalIntroduction,
    generalConclusion: frontBack.generalConclusion,
    glossary: frontBack.glossary,
    bibliography: frontBack.bibliography,
    coverPrompt: `Ultra-realistic real-life 35mm DSLR photograph directly representing "${cleanTitleFinal} : ${cleanSubtitleFinal}", authentic real-world textures, natural lighting, sharp focus, NOT a drawing, NOT 3D CGI, zero text.`,
    characters,
    chaptersOutline: enrichedOutline,
  };
}

/**
 * Ensures every planned chapter defines an explicit objective and distinct notions,
 * checking that two chapters do not overlap unnecessarily before locking chapter titles.
 */
export function deduplicateAndEnrichOutline(
  rawOutline: PlannedChapterOutline[],
  subject: string,
  bookCategory?: BookSpecification['bookCategory']
): PlannedChapterOutline[] {
  const seenTitles = new Set<string>();
  const seenNotionKeys = new Set<string>();
  const isNarrativeGenre = bookCategory === 'children_tale' || bookCategory === 'fiction_novel';

  const enriched = rawOutline.map((ch, idx) => {
    const chNum = ch.number || idx + 1;
    let title = sanitizeChapterTitle(ch.title || `Volet ${chNum}`);
    const normTitle = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (seenTitles.has(normTitle)) {
      title = `${title} — Approfondissement ${chNum}`;
    }
    seenTitles.add(title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim());

    if (isNarrativeGenre) {
      return {
        ...ch,
        number: chNum,
        title,
        objective: undefined,
        notions: undefined,
      };
    }

    const objective =
      (ch.objective && ch.objective.trim()) ||
      `Permettre au lecteur de maîtriser « ${title} » dans le cadre exact de « ${subject} ».`;

    let notions: string[] = Array.isArray(ch.notions)
      ? ch.notions.map((n) => n.trim()).filter(Boolean)
      : [];

    if (notions.length < 4) {
      const candidatePool = [ch.targetFocus || '', ch.summary || '', title]
        .join(' ; ')
        .split(/[,;:.\n]+|\s+et\s+|\s+—\s+/i)
        .map((s) => s.trim())
        .filter((s) => s.length >= 6 && !/^chapitre\s+\d+$/i.test(s));
      const uniqueCandidates = Array.from(new Set([...notions, ...candidatePool]));
      notions = uniqueCandidates.slice(0, 6);
      if (notions.length === 0) notions = [title];
    }

    const dedupedNotions: string[] = [];
    for (const n of notions) {
      const key = n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (!seenNotionKeys.has(key)) {
        seenNotionKeys.add(key);
        dedupedNotions.push(n);
      } else {
        const refined = `${n} (${title.split(':')[0].trim()})`;
        dedupedNotions.push(refined);
      }
    }

    return {
      ...ch,
      number: chNum,
      title,
      objective,
      notions: dedupedNotions,
    };
  });

  return enriched.map((ch, idx) => {
    const prev = idx > 0 ? enriched[idx - 1] : undefined;
    const next = idx < enriched.length - 1 ? enriched[idx + 1] : undefined;
    const cleanBridgeFrom =
      ch.bridgeFromPrevious?.trim() ||
      (prev
        ? isNarrativeGenre
          ? `Prolonge directement les conséquences et la situation laissées ouvertes à la fin de « ${prev.title} ».`
          : `S’appuie sur les acquis établis dans « ${prev.title} » pour franchir le palier suivant.`
        : undefined);
    const cleanTransitionTo =
      ch.transitionToNext?.trim() ||
      (next
        ? isNarrativeGenre
          ? `Installe la tension ou la question décisive qui ouvre directement sur « ${next.title} ».`
          : `Ouvre naturellement la problématique opérationnelle qui sera résolue dans « ${next.title} ».`
        : undefined);

    return {
      ...ch,
      bridgeFromPrevious: cleanBridgeFrom,
      transitionToNext: cleanTransitionTo,
    };
  });
}

/**
 * Intelligent Editorial Planner with Gemini AI, grounded in domain specification
 */
export async function planBookEditorial(
  ai: GoogleGenAI | null,
  spec: BookSpecification,
  title: string,
  visualStyle: string,
  writingStyle: string
): Promise<EditorialPlanResult> {
  if (!ai) {
    return buildProceduralDomainPlan(spec, title, visualStyle);
  }
  const cleanSubject = (spec.exactSubject || title || 'Sujet du livre').trim();
  const numChapters = spec.targetChapters;
  const language = (spec.language || 'Français').trim();
  const isFrench = /^fr/i.test(language);
  const polish = (txt: string): string =>
    isFrench ? polishFrenchEditorialText(txt) : (txt || '').replace(/[ \t]{2,}/g, ' ').trim();

  console.log(`[Editorial Planner] Planning ${numChapters} chapters (${language}) for category: "${spec.bookCategory}"...`);

  const categoryGuidance = (() => {
    switch (spec.bookCategory) {
      case 'spiritual_humanities':
        return `RÈGLE ABSOLUE POUR CET OUVRAGE DE MOTIVATION & SPIRITUALITÉ ISLAMIQUE :
- Sujet exact demandé : "${cleanSubject}". VA DROIT AU BUT sur ce sujet.
- INTERDICTION TOTALE de dériver vers le mariage ou le statut de la femme si le sujet ne le demande pas.
- Chaque chapitre doit traiter d'un levier concret de motivation islamique (ex: Intention pure Niyyah, Confiance active Tawakkul, Force du croyant et refus de l'impuissance, Constance quotidienne, Endurance Sabr, Excellence Ihsan) avec une application directe dans la vie du lecteur.
- AUCUN jargon managérial ("KPI", "synergie opérationnelle").
- Le champ 'characters' du JSON DOIT ÊTRE UN TABLEAU VIDE : []`;
      case 'religious_hadith':
        return `RÈGLE ABSOLUE POUR CE LIVRE SUR LES HADITHS :
- Sujet exact demandé : "${cleanSubject}". RESTE 100% FIDÈLE À CE SUJET sans dériver vers un autre thème.
- EXIGENCE DE RIGUEUR ET DE RESPECT DU SACRÉ : chaque chapitre doit porter sur un thème précis, authentique et directement lié au sujet demandé.
- INTERDICTION ABSOLUE d'inventer des hadiths, des compagnons imaginaires ou des références inexistantes.
- AUCUN jargon d'entreprise ou managérial.
- Le champ 'characters' du JSON DOIT ÊTRE UN TABLEAU VIDE : []`;
      case 'history_humanities':
        return `RÈGLE ABSOLUE POUR CET OUVRAGE D'HISTOIRE :
- Le sujet est historique et documenté (sujet : "${cleanSubject}").
- Chronologie rigoureuse, acteurs réels et analyse contextuelle sans anachronisme.
- S'il s'agit de la Révolution française : aborder les États généraux, la Bastille, la Nuit du 4 août, la Déclaration des droits, la chute du roi, la Convention, etc.
- ZÉRO jargon managérial ou corporatif moderne.
- 'characters' : [] ou figures historiques réelles documentées.`;
      case 'academic_stem':
        return `RÈGLE ABSOLUE POUR CE MANUEL SCIENTIFIQUE / SCOLAIRE :
- Le sujet est scientifique et académique (niveau : ${spec.audienceLevel}).
- PLAN DIDACTIQUE ET PROGRESSIF : chaque chapitre doit traiter d'un thème précis de cours (définitions, principes physiques/chimiques, formules avec notations SI, lois, exercices types résolus).
- INTERDICTION FORMELLE d'introduire des personnages de roman ou dialogues d'aventure.
- Le champ 'characters' du JSON DOIT ÊTRE UN TABLEAU VIDE : []`;
      case 'essay_philosophy':
        return `RÈGLE ABSOLUE POUR CET ESSAI PHILOSOPHIQUE :
- Le sujet est conceptuel et réflexif (sujet : "${cleanSubject}").
- PLAN DIALECTIQUE ET PROFOND : progression philosophique rigoureuse (phénoménologie de l'épreuve, métaphysique, éthique, dialogue avec Kierkegaard, Nietzsche, Lévinas, Weil).
- AUCUN personnage de fiction détective ou d'action.
- Le champ 'characters' du JSON DOIT ÊTRE UN TABLEAU VIDE : []`;
      case 'children_tale':
        return `RÈGLE ABSOLUE POUR CE CONTE / FABLE :
- Respecter scrupuleusement les protagonistes demandés dans le sujet (ex: le chien et l'âne).
- Péripéties d'un vrai conte avec dialogues savoureux et morale profonde.
- Dans 'characters', définir UNIQUEMENT les protagonistes demandés.`;
      case 'fiction_novel':
        return `RÈGLE ABSOLUE POUR CE ROMAN DE FICTION :
- Construire une véritable intrigue romanesque avec mystère, enjeux dramatiques, péripéties et résolution.
- Créer des personnages originaux adaptés au genre demandé.`;
      case 'practical_business':
        return spec.isBusinessLaunch
          ? `RÈGLE IMPÉRATIVE POUR CET OUVRAGE DE STRATÉGIE & ENTREPRENEURIAT :
- Tu es un dirigeant et praticien comptant 50 ans d'expérience sur le terrain. Tu écris pour des porteurs de projet lucides qui veulent des repères vrais sans slogans marketing.
- Chaque chapitre doit couvrir un levier, une mécanique économique, une étape de positionnement ou un risque opérationnel distinct et chiffrable (jamais deux chapitres redondants).
- Bannis toute promesse irréaliste (« zéro effort », « zéro contrainte », « gains automatiques ») dès les titres et résumés.
- Donne à chaque chapitre un angle original et des notions propres afin que la rédaction adopte des sous-titres variés et adaptés à ce thème précis (pas de plan mécanique identique d'un chapitre à l'autre).`
          : `RÈGLE POUR CET OUVRAGE PRATIQUE DE RÉFÉRENCE :
- Plan progressif d'un maître praticien : fondamentaux de métier, diagnostic, méthodes avancées, erreurs observées sur le terrain, cas concrets et synthèse opérationnelle.`;
      case 'physical_fitness':
        return `RÈGLE IMPÉRATIVE POUR CET OUVRAGE D’ENTRETIEN PHYSIQUE & SPORT :
- Tu es un préparateur physique et kinésiologue comptant 50 ans d'expérience de terrain sur « ${cleanSubject} ».
- PROGRESSION PHYSIOLOGIQUE COHÉRENTE : organise les chapitres de l'évaluation initiale et mobilité articulaire vers les blocs de force, d'endurance/cardio, de surcharge progressive chiffrée, puis récupération, sommeil, nutrition de soutien et prévention des blessures.
- Chaque chapitre apporte des séances, exercices ou protocoles concrets (séries × répétitions, tempo, temps de repos, intensité RPE, régressions débutant et variantes avancées) sans jamais promettre de transformation magique.
- Le champ 'characters' du JSON DOIT ÊTRE UN TABLEAU VIDE : []`;
      case 'training_course':
        return `RÈGLE IMPÉRATIVE POUR CET OUVRAGE DE FORMATION PAR MODULES :
- Tu es un formateur professionnel et ingénieur pédagogique fort de 50 ans de pratique sur « ${cleanSubject} ».
- PROGRESSION PÉDAGOGIQUE EN MODULES : structure les ${numChapters} chapitres comme un véritable cursus progressif (cadrage et prérequis, bases techniques, maîtrise des outils/processus, ateliers pratiques guidés, cas réels et évaluation finale des acquis).
- Chaque module doit contenir des objectifs d'apprentissage mesurables, une démonstration concrète pas à pas, un atelier ou exercice d'application corrigé et les critères permettant à l'apprenant de valider sa compétence.
- Le champ 'characters' du JSON DOIT ÊTRE UN TABLEAU VIDE : []`;
      case 'expose_presentation':
        return `RÈGLE ABSOLUE POUR CET EXPOSÉ ACADÉMIQUE COMPLET (PRÊT À RÉCITER MOT POUR MOT) :
- Sujet exact demandé : « ${cleanSubject} » (niveau : ${spec.audienceLevel}).
- STRUCTURE DU DOSSIER : organise les ${numChapters} chapitres selon une vraie progression rhétorique académique :
  * Chapitre 1 : Introduction complète (accroche historique, littéraire ou scientifique, définition précise des termes, contextualisation chronologique et nuance conceptuelle éventuelle dès le départ, puis problématique explicite).
  * Chapitres intermédiaires : Développement en 2 ou 3 axes thématiques argumentés avec sous-parties rigoureuses, dates exactes, auteurs, œuvres ou faits vérifiés et citations authentiques.
  * Avant-dernier chapitre (ou avant la Fiche Q&R) : Conclusion complète (synthèse de la démonstration, réponse directe à la problématique et ouverture pertinente).
  * Dernier chapitre (ou section finale) : Fiche Questions-Réponses du jury contenant 5 questions pointues du professeur avec réponses entièrement rédigées, précises et argumentées.
- ZÉRO REMPLISSAGE MÉCANIQUE : interdiction stricte d'insérer des mots isolés du titre hors de leur syntaxe normale (ex. « rôle », « français », « 1918 » collés artificiellement après deux points).
- ZÉRO MÉTA-COMMENTAIRE : ne jamais écrire de consignes sur « regarder la salle », « tenir son stylo », « écrire au tableau » ou « chronométrer ». Rédige uniquement le fond académique et le texte oral réel.
- Aucun personnage imaginaire : 'characters' DOIT ÊTRE UN TABLEAU VIDE : []`;
      default:
        return `RÈGLE : Découper le sujet "${cleanSubject}" en exactement ${numChapters} chapitres ordonnés, strictement dédiés à ce thème sans dispersion.`;
    }
  })();

  const directRule = `\n- FRANC-PARLER ET RÉPONSE STRICTE (TOUT SUJET LÉGAL) : traite « ${cleanSubject} » honnêtement, franchement et sans tourner autour du pot. Aucune morale, aucun préambule d'excuse, aucune formule évasive.`;

  const knowledgeGoalsBlock =
    spec.knowledgeGoals && spec.knowledgeGoals.length > 0
      ? `\n- Connaissances que le lecteur doit acquérir :\n  * ${spec.knowledgeGoals.join('\n  * ')}`
      : '';

  const isNarrativePlan = spec.bookCategory === 'children_tale' || spec.bookCategory === 'fiction_novel';

  const expectedAvgPagesPerCh = Math.max(1, Number((spec.targetPages / Math.max(1, numChapters)).toFixed(1)));
  const targetNotionsPerChapter = (spec.targetWordsPerChapter || 1000) >= 1800 ? '5 à 7' : '3 à 4';

  const prompt = `Tu es un auteur de référence et directeur éditorial comptant cinquante années d'expérience dans le domaine traité. Ta mission est de concevoir l'architecture complète d'un ouvrage publiable, original, ${isNarrativePlan ? 'littéraire et profondément humain' : 'faisant autorité par la précision technique, les arbitrages de terrain et la qualité rédactionnelle'}.

CAHIER DES CHARGES DE L'OUVRAGE :
- LANGUE OBLIGATOIRE DU LIVRE : ${language}. Rédige IMPÉRATIVEMENT le titre, le sous-titre, la description, tous les titres de chapitres${isNarrativePlan ? '' : ', les objectifs, les notions'}, les résumés et "targetFocus" en ${language} naturel et fluide (seuls "coverPrompt" et "scenePrompt" restent en anglais descriptif pour le générateur d'images).
- Sujet principal exact demandé : "${cleanSubject}" (FIDÉLITÉ ABSOLUE : ne jamais remplacer ce sujet par un autre, même partiellement, ni introduire de thème étranger)
- Catégorie éditoriale : ${spec.bookCategory}
- Public cible & niveau : ${spec.audienceLevel}
- Objectif du livre : ${spec.bookGoal}${knowledgeGoalsBlock}
- Ton & Style : ${spec.toneAndStyle}
- Nombre exact de chapitres demandé : ${numChapters} (limite maximale absolue : 50 chapitres — ne pas remplir inutilement)
- Volume éditorial calibré au sujet : ~${spec.targetWordsPerChapter || 1650} mots par chapitre (~${expectedAvgPagesPerCh} pages par chapitre, sans aucune limite fixe à 8 pages — la profondeur suit librement la richesse du sujet)
- Consignes spécifiques : ${spec.specialInstructions}${directRule}

RÈGLES OBLIGATOIRES DE PLANIFICATION AVANT RÉDACTION :
1. FIDÉLITÉ AU SUJET : chaque chapitre doit contribuer directement à « ${cleanSubject} ». Interdiction absolue de dériver vers un sujet étranger ou d'inventer des données.
2. ZÉRO DOUBLON ENTRE CHAPITRES : vérifie que deux chapitres ne traitent jamais inutilement du même contenu${isNarrativePlan ? ' ni des mêmes scènes' : ' ni des mêmes notions'}. Chaque chapitre possède un angle éditorial singulier et un vocabulaire spécifique.
3. PROGRESSION LOGIQUE & CHAÎNAGE ORGANIQUE ENTRE CHAPITRES : ${isNarrativePlan ? 'construis une progression dramatique continue et organique (situation initiale, péripéties liées par cause à effet, montée de tension, point de bascule, résolution)' : 'organise les chapitres comme une chaîne de raisonnement et de maîtrise progressive du socle indispensable vers la maîtrise fine, les cas limites de terrain, les erreurs critiques et la synthèse'}. CHAQUE chapitre N (pour N > 1) DOIT découler directement de ce qui s’est conclu ou déplacé à la fin du chapitre N-1 (« bridgeFromPrevious ») et ouvrir naturellement la question, la tension ou l’étape suivante (« transitionToNext ») menant au chapitre N+1 — jamais une suite d’articles isolés.
4. ${isNarrativePlan ? 'NARRATION PURE : s’agissant d’un récit (conte ou roman), N’INCLUS PAS de fiches techniques ni de rubriques analytiques (« Idée principale », « Actions pratiques », « Notions ») — décris uniquement les scènes, péripéties, dialogues et enjeux dramatiques dans "summary" et "targetFocus".' : `OBJECTIF & NOTIONS EXPLICITES : définis pour CHAQUE chapitre son objectif précis ("objective") et ${targetNotionsPerChapter} notions techniques ou pratiques distinctes et substantielles ("notions") afin de nourrir un chapitre complet (~${expectedAvgPagesPerCh} pages) sans aucun remplissage.`}
5. EXCELLENCE LINGUISTIQUE & ZERO TRACE SYSTÈME : langue ${language} naturelle, soignée et humaine, zéro cliché IA ni mention de logiciel ou d'IA.

${categoryGuidance}

CONSIGNE CRUCIALE SUR LES TITRES :
- Donne pour chaque chapitre son titre réel en ${language} SANS préfixe "Chapitre X :" / "Chapter X:" (Exemple : "${isNarrativePlan ? 'L’Aube sur les Collines de Brume' : 'L’Intention Pure : Moteur de Toute Réussite'}", et NON "Chapitre 1 : ...").
- Les titres validés ne doivent plus être modifiés ensuite.

GÉNÈRE UNIQUEMENT UN JSON STRICT AU FORMAT SUIVANT (SANS AUCUN TEXTE AUTOUR) :
{
  "title": "${title || cleanSubject}",
  "subtitle": "Sous-titre éditorial clair en ${language}, direct et 100% fidèle au sujet",
  "description": "Présentation éditoriale de l'ouvrage en ${language} (4-6 phrases incarnées allant droit à l'essentiel)",
  "generalIntroduction": "Avant-propos d'un auteur chevronné en ${language} : contexte vécu du domaine, enjeux concrets pour le lecteur, fil conducteur et parti pris de méthode (280-380 mots)",
  "generalConclusion": "Synthèse finale substantielle en ${language} reliant les enseignements clés, les arbitrages de terrain et la mise en œuvre durable (250-350 mots)",${isNarrativePlan ? '' : `
  "glossary": [
    { "term": "Terme spécialisé réel du domaine (6 à 10 entrées)", "definition": "Définition rigoureuse, autonome et précise d'un manuel de référence en ${language} (jamais 'Notion étudiée au chapitre X')" }
  ],
  "bibliography": [],`}
  "coverPrompt": "Ultra-realistic English 35mm DSLR photographic scene (30-50 words) showing ALL concrete real-world physical objects, people/actions if appropriate, setting and natural lighting tied to the subject. NEVER drawing, painting, illustration or 3D CGI. Never write 'book', 'cover', 'text'.",
  "characters": [],
  "chaptersOutline": [
    {
      "number": 1,
      "title": "Titre explicite et spécifique du chapitre",${isNarrativePlan ? '' : `
      "objective": "Objectif pédagogique précis de ce chapitre",
      "notions": ["Notion 1", "Notion 2", "Notion 3", "Notion 4", "Notion 5"],`}
      "summary": "${isNarrativePlan ? 'Résumé détaillé des scènes successives, atmosphères et dialogues propres à ce chapitre' : 'Résumé approfondi des notions, mécanismes, démonstrations, cas chiffrés ou applications propres à ce chapitre'}",
      "targetFocus": "${isNarrativePlan ? 'Arc narratif complet et tensions de ce chapitre' : 'Axes et sous-thèmes clés à traiter en profondeur dans ce chapitre'}",
      "bridgeFromPrevious": "Pour le chapitre 1 : point de départ concret ; pour N > 1 : lien causal ou narratif exact reprenant la situation/acquis laissé à la fin du chapitre N-1 (en ${language})",
      "transitionToNext": "Question ouverte, bascule ou étape préparée à la fin de ce chapitre qui appelle directement le chapitre N+1 (vide ou clôture globale pour le dernier chapitre, en ${language})",
      "scenePrompt": "Ultra-realistic English 35mm DSLR photograph (35-65 words) capturing EVERY concrete physical object, person, posture, action and environment from this chapter in real life, natural lighting, NOT a drawing, NOT 3D CGI, zero text."
    }
  ]
}
NOTE IMPORTANTE SUR "bibliography" : laisse [] si aucune source bibliographique réelle précise n'a été consultée; n'invente JAMAIS d'auteurs, d'années ni de titres fictifs.`;

  let lastPlanError: GeminiErrorDetails | undefined;
  let timedOut = false;

  const aiTimeout = new Promise<null>((res) =>
    setTimeout(() => {
      timedOut = true;
      res(null);
    }, 22000)
  );
  const aiGen = (async () => {
    const res = await callGeminiWithResilience(ai, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        responseMimeType: 'application/json',
      },
      timeoutMs: 14000,
      totalBudgetMs: 20000,
      maxRetriesPerModel: 1,
      contextTag: 'Editorial Planner',
      preferredModels: ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
    });

    lastPlanError = res.lastError;

    if (res.text) {
      try {
        const parsed = safeParseLlmJson<any>(res.text);
        if (Array.isArray(parsed.chaptersOutline) && parsed.chaptersOutline.length >= 1) {
          // Clean characters for non-fiction
          if (
            spec.bookCategory === 'academic_stem' ||
            spec.bookCategory === 'essay_philosophy' ||
            spec.bookCategory === 'religious_hadith' ||
            spec.bookCategory === 'spiritual_humanities' ||
            spec.bookCategory === 'history_humanities' ||
            spec.bookCategory === 'expose_presentation'
          ) {
            parsed.characters = [];
          }

          // Sanitize chapter titles, cover title, subtitle, front/back matter and summaries
          parsed.title = polish(parsed.title || title || cleanSubject);
          parsed.subtitle = polish(parsed.subtitle || '');
          parsed.description = polish(parsed.description || '');
          const normalizedOutline = parsed.chaptersOutline.map((ch: any, idx: number) => ({
            ...ch,
            number: idx + 1,
            title: polish(sanitizeChapterTitle(ch.title || `Volet ${idx + 1}`)),
            objective: !isNarrativePlan && ch.objective ? polish(String(ch.objective)) : undefined,
            notions:
              !isNarrativePlan && Array.isArray(ch.notions)
                ? ch.notions.map((n: any) => polish(String(n))).filter(Boolean)
                : undefined,
            summary: polish(ch.summary || ''),
            targetFocus: polish(ch.targetFocus || ''),
            bridgeFromPrevious: ch.bridgeFromPrevious ? polish(String(ch.bridgeFromPrevious)) : undefined,
            transitionToNext: ch.transitionToNext ? polish(String(ch.transitionToNext)) : undefined,
          }));

          parsed.chaptersOutline = deduplicateAndEnrichOutline(normalizedOutline, cleanSubject, spec.bookCategory);
          const fallbackMatter = buildFrontAndBackMatterFallback(
            spec,
            parsed.title,
            parsed.description,
            parsed.chaptersOutline
          );
          parsed.generalIntroduction = parsed.generalIntroduction
            ? polish(String(parsed.generalIntroduction))
            : fallbackMatter.generalIntroduction;
          parsed.generalConclusion = parsed.generalConclusion
            ? polish(String(parsed.generalConclusion))
            : fallbackMatter.generalConclusion;
          parsed.glossary =
            !isNarrativePlan && Array.isArray(parsed.glossary) && parsed.glossary.length > 0
              ? parsed.glossary
                  .filter((g: any) => g && g.term && g.definition)
                  .map((g: any) => ({ term: polish(String(g.term)), definition: polish(String(g.definition)) }))
              : fallbackMatter.glossary;
          parsed.bibliography =
            !isNarrativePlan && Array.isArray(parsed.bibliography) && parsed.bibliography.length > 0
              ? parsed.bibliography.map((b: any) => polish(String(b))).filter(Boolean)
              : undefined;
          return parsed;
        }
      } catch (parseErr: any) {
        console.warn('[ALIAS Editorial Planner] Invalid JSON structure from Gemini:', parseErr?.message || parseErr);
      }
    }
    return null;
  })();

  const result = await Promise.race([aiGen, aiTimeout]);
  if (result && Array.isArray(result.chaptersOutline) && result.chaptersOutline.length > 0) {
    // Ensure bounded up to numChapters without ever injecting fake mad-lib chapters
    if (result.chaptersOutline.length > numChapters) {
      result.chaptersOutline = result.chaptersOutline.slice(0, numChapters);
    } else if (result.chaptersOutline.length < numChapters) {
      for (let i = result.chaptersOutline.length; i < numChapters; i++) {
        const prev = result.chaptersOutline[i - 1];
        result.chaptersOutline.push({
          number: i + 1,
          title: isFrench
            ? isNarrativePlan
              ? `Suite du récit — Épisode ${i + 1}`
              : `Approfondissement — Partie ${i + 1}`
            : `${cleanSubject} — Part ${i + 1}`,
          objective: isNarrativePlan
            ? undefined
            : isFrench
            ? `Approfondir les applications de « ${cleanSubject} » au-delà de « ${prev?.title || cleanSubject} ».`
            : `Deepen practical coverage of "${cleanSubject}" in part ${i + 1}.`,
          notions: isNarrativePlan ? undefined : [cleanSubject],
          summary: prev?.summary || cleanSubject,
          targetFocus: cleanSubject,
          scenePrompt: prev?.scenePrompt || `Ultra-realistic 35mm DSLR photograph directly showing real-world physical subjects of ${cleanSubject}, natural lighting, NOT a drawing, NOT 3D CGI`,
        });
      }
      result.chaptersOutline = deduplicateAndEnrichOutline(
        result.chaptersOutline,
        cleanSubject,
        spec.bookCategory
      );
    }
    return result;
  }

  const reason = lastPlanError?.reason || (timedOut ? 'timeout' : 'ai_error');
  const isFatalAuth = reason === 'auth_error' || reason === 'missing_key';
  if (!isFatalAuth) {
    console.warn(
      `[ALIAS Editorial Planner] Falling back cleanly to procedural domain plan after ${reason} (${lastPlanError?.message || 'timeout'}).`
    );
    return buildProceduralDomainPlan(spec, title, visualStyle);
  }

  const errMsg = lastPlanError?.message || 'Clé API Gemini manquante ou refusée côté serveur.';
  const err = new Error(errMsg) as Error & { statusCode?: number; reason?: string };
  err.statusCode = 403;
  err.reason = reason;
  throw err;
}
