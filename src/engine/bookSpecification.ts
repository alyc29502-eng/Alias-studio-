import { BookType, TextDensity, BookSpecification, BookCategory } from '../types/book';

const VALID_BOOK_TYPES = new Set<BookType>([
  'roman',
  'guide',
  'scolaire',
  'professionnel',
  'religieux',
  'jeunesse',
  'conte',
  'philosophie',
  'motivation',
  'expose',
  'remede',
  'entretien_physique',
  'formation',
  'autre',
]);

/**
 * Builds the internal specification (Cahier des charges interne)
 * before any editorial planning or text generation.
 * Guarantees zero off-topic drift, strict audience leveling and genre distinction.
 */
export function detectBusinessLaunchSubject(prompt: string, bookType?: BookType | string): boolean {
  const s = (prompt || '').toLowerCase();
  const nonBusinessExclusion =
    bookType === 'roman' ||
    bookType === 'scolaire' ||
    bookType === 'religieux' ||
    bookType === 'expose' ||
    bookType === 'conte' ||
    bookType === 'philosophie' ||
    bookType === 'remede' ||
    /\b(?:recette|cuisine|potager|jardinage|hadith|coran|physique|chimie|math[ée]matique|r[ée]volution\s+fran[çc]aise|conte|fable|rem[èe]des?|phytoth[ée]rapie|plantes?\s+m[ée]dicinales?|tisanes?|herboristerie)\b/i.test(
      s
    );
  if (nonBusinessExclusion) return false;

  const hasBusinessCue =
    /\b(?:activit[ée]s?\s+rentables?|budget\s+minimal|faible\s+capital|petit\s+budget|sans\s+capital|lancer\s+(?:un|une|son|sa)\s+(?:activit[ée]|business|entreprise|projet|commerce|boutique|service|agence|offre)|business|entrepreneuriat|entrepreneur|auto-?entrepreneur|micro-?entreprise|freelance|prestation\s+de\s+service|mon[ée]tis|e-?commerce|boutique\s+en\s+ligne|affiliation|prospection|trouver\s+des\s+clients?|chiffre\s+d['’]affaires|marge\s+nette|structurer\s+(?:une|son|l['’])\s*offre|vendre|vente|tarif\s+d['’]entr[ée]e|livrables?|client[èe]le|side\s+hustle|revenu\s+compl[ée]mentaire)\b/i.test(
      s
    );

  if ((bookType === 'entretien_physique' || bookType === 'formation') && !hasBusinessCue) {
    return false;
  }

  if (hasBusinessCue) return true;
  if (bookType === 'professionnel') {
    const purePersonalBudget = /\b(?:budget\s+(?:du|de)\s+(?:foyer|m[ée]nage)|d[ée]couvert\s+bancaire|[ée]pargne\s+personnelle)\b/i.test(s);
    return !purePersonalBudget;
  }
  return false;
}

export function isPhysicalFitnessPrompt(text: string): boolean {
  const s = (text || '').toLowerCase();
  return /\b(?:entretien\s+physique|remise\s+en\s+forme|musculation|cardio|cardio-?training|fitness|pr[ée]paration\s+physique|condition\s+physique|forme\s+physique|activit[ée]\s+physique|exercice\s+physique|mobilit[ée](?:\s+(?:articulaire|physique|corporelle))?|[ée]tirements?|souplesse|gainage|abdos|abdominaux|callisth[ée]nie|street\s+workout|crossfit|cross-?training|hiit|endurance|hypertrophie|prise\s+de\s+masse|perte\s+de\s+poids\s+sportive|tonification|renforcement\s+musculaire|entra[îi]nement\s+(?:sportif|physique|musculaire|fonctionnel)|pompes|tractions|squats?|course\s+[àa]\s+pied|marathon|jogging|r[ée]cup[ée]ration\s+(?:musculaire|sportive)|posture\s+(?:et\s+)?mobilit[ée]|gymnastique|pilates|yoga\s+dynamique|natation|salle\s+de\s+sport|sport\s+[àa]\s+(?:la\s+maison|domicile)|[ée]chauffement\s+(?:articulaire|musculaire))\b/i.test(
    s
  );
}

export function isTrainingFormationPrompt(text: string): boolean {
  const s = (text || '').toLowerCase();
  return /\b(?:formations?(?:\s+(?:compl[èe]te|pratique|certifiante|professionnelle|acc[ée]l[ée]r[ée]e|de\s+a\s+[àa]\s+z))?|parcours\s+de\s+formation|programme\s+de\s+formation|modules?\s+de\s+formation|manuel\s+de\s+formation|atelier(?:s)?\s+(?:pratique|de\s+formation)|bootcamp|e-?learning|cours\s+pratique\s+complet|mont[ée]e\s+en\s+comp[ée]tences?|apprendre\s+le\s+m[ée]tier|formation\s+au\s+m[ée]tier|devenir\s+(?:monteur|d[ée]veloppeur|graphiste|photographe|comptable|formateur|freelance|community\s+manager|r[ée]dacteur|designer|technicien|consultant|artisan|vendeur\s+chariow))\b/i.test(
    s
  );
}

/**
 * Automatically orients a book subject/title toward the most accurate BookType.
 * Respects explicit user lock unless requestedType is generic ('autre') or default ('roman' without fiction cues).
 */
export function orientBookTypeFromSubject(params: {
  title?: string;
  idea?: string;
  requestedType?: BookType | string;
  lockCategory?: boolean;
}): { bookType: BookType; reason: string; autoOriented: boolean } {
  const rawReq = String(params.requestedType || 'autre').trim() as BookType;
  const safeRequested: BookType = VALID_BOOK_TYPES.has(rawReq) ? rawReq : 'autre';
  const textRaw = `${params.title || ''} ${params.idea || ''}`.trim().toLowerCase();
  const cleanPrompt = textRaw.replace(
    /\b(?:sans|ne\s+pas|pas|aucun[e]?|ni|[ée]viter|jamais)\b[^.,;!?]{0,45}/gi,
    ' '
  );

  if (params.lockCategory && safeRequested !== 'autre') {
    return {
      bookType: safeRequested,
      reason: 'Catégorie choisie manuellement.',
      autoOriented: false,
    };
  }

  const hasExplicitFictionCue =
    /\b(?:romans?|thriller|polars?|fiction|aventure|fantastique|science-?fiction|fantasy|roman\s+policier|roman\s+d['’]amour|saga|h[ée]ros|h[ée]ro[ïi]ne|intrigue|meurtre|enqu[êe]te\s+polici[èe]re|trilogie|nouvelle\s+litt[ée]raire)\b/i.test(
      cleanPrompt
    );

  // If user didn't pick 'autre' and already picked a domain AND isn't a mis-defaulted 'roman', check overrides cautiously
  const allowReorient =
    !params.lockCategory || safeRequested === 'autre' || (safeRequested === 'roman' && !hasExplicitFictionCue);

  if (!allowReorient || cleanPrompt.length < 3) {
    return {
      bookType: safeRequested,
      reason: 'Catégorie conservée.',
      autoOriented: false,
    };
  }

  let detected: BookType | null = null;
  let reason = '';

  if (
    /\bexpos[ée]s?\s+(?:d(?:['’\s]un|e)\s+cours|en\s+classe|scolaire|oral|universitaire)\b|\bexpos[ée]s?\b[^.]{0,60}\ben\s+classe\b|\bsoutenance\s+de\s+cours\b|\bpr[ée]sentation\s+orale\s+en\s+classe\b/i.test(
      cleanPrompt
    )
  ) {
    detected = 'expose';
    reason = 'Sujet identifié comme un exposé académique ou scolaire prêt à présenter.';
  } else if (
    /\bcontes?\b|\bfables?\b|chien\s+et\s+(l['’])?âne|il\s+[ée]tait\s+une\s+fois|conte\s+merveilleux/i.test(cleanPrompt)
  ) {
    detected = 'conte';
    reason = 'Sujet narratif identifié comme un conte ou une fable.';
  } else if (
    /\bhistoire\s+pour\s+enfants?\b|\balbum\s+jeunesse\b|\bjeunesse\b|\b(?:4|5|6|7|8|9|10|11|12)\s*ans\b/i.test(
      cleanPrompt
    ) &&
    !/\bphysique|chimie|math/i.test(cleanPrompt)
  ) {
    detected = 'jeunesse';
    reason = 'Ouvrage destiné à un jeune public.';
  } else if (isPhysicalFitnessPrompt(cleanPrompt) && !hasExplicitFictionCue) {
    detected = 'entretien_physique';
    reason = 'Sujet centré sur l’entraînement, la condition physique, la mobilité ou le sport.';
  } else if (
    isTrainingFormationPrompt(cleanPrompt) &&
    !hasExplicitFictionCue &&
    !/\b(?:12[èe]me|terminale|\bbac\b|\bbaccalaur[ée]at\b|lyc[ée]e)\b/i.test(cleanPrompt)
  ) {
    detected = 'formation';
    reason = 'Sujet structuré en parcours de formation par modules, exercices pratiques et montée en compétences.';
  } else if (
    /\brem[èe]des?\b|\bphytoth[ée]rapie\b|\bplantes?\s+m[ée]dicinales?\b|\btisanes?\b|\binfusions?\b|\bhuiles?\s+essentielles?\b|\bsoins?\s+naturels?\b|\bherboristerie\b|\bnaturopathie\b|\bcataplasme\b|\bd[ée]coction\b|\bpharmacop[ée]e\b/i.test(
      cleanPrompt
    )
  ) {
    detected = 'remede';
    reason = 'Sujet orienté vers les remèdes naturels, les plantes médicinales et les soins.';
  } else if (
    /\bphysique\b|math[ée]matique|\bchimie\b|alg[èe]bre|g[ée]om[ée]trie|m[ée]canique|thermodynamique|[ée]lectromagn[ée]tisme|optique|12[èe]me|terminale|\bbac\b|\bbaccalaur[ée]at\b|lyc[ée]e|sciences?\s+math|programme\s+scolaire|exercice\s+corrig[ée]/i.test(
      cleanPrompt.replace(
        /\b(?:entretien|pr[ée]paration|condition|forme|activit[ée]|exercice|[ée]ducation|sant[ée]|capacit[ée]s?)\s+physiques?\b/gi,
        ' '
      )
    )
  ) {
    detected = 'scolaire';
    reason = 'Sujet académique, scientifique ou scolaire demandant formules et exercices.';
  } else if (
    /\bhadith|\bhadîth|femmes?\s+en\s+islam|\bsunnah?\b|\bbukhari\b|\bboukhari\b|\bmuslim\b|\btirmidhi\b|\bfiqh\b|\bcoran|\bpri[èe]re\b|\bspiritualit[ée]\b|\bth[ée]ologie\b/i.test(
      cleanPrompt
    ) &&
    !/motivation|procrastination|discipline/i.test(cleanPrompt)
  ) {
    detected = 'religieux';
    reason = 'Sujet religieux et spirituel exigeant des sources canoniques authentiques.';
  } else if (
    /souffrance|\bâmes?\b|philosoph|m[ée]taphysiq|existential|conscience|sens\s+de\s+la\s+vie|\b[ée]thique\b|kierkegaard|nietzsche|schopenhauer|sartre|sto[ïi]cisme/i.test(
      cleanPrompt
    )
  ) {
    detected = 'philosophie';
    reason = 'Sujet réflexif orienté vers l’essai philosophique.';
  } else if (
    /motivation|mindset|discipline|r[ée]ussite|confiance\s+en\s+soi|estime\s+de\s+soi|r[ée]silience|procrastination|d[ée]passement\s+de\s+soi|habitudes?|passage\s+[àa]\s+l['’ ]?action/i.test(
      cleanPrompt
    )
  ) {
    detected = 'motivation';
    reason = 'Sujet centré sur la discipline, l’état d’esprit et le passage à l’action.';
  } else if (detectBusinessLaunchSubject(cleanPrompt, safeRequested) || /\bmarketing|finance|entreprise|management|strat[ée]gie|droit|fiscalit[ée]|pme\b/i.test(cleanPrompt)) {
    detected = 'professionnel';
    reason = 'Sujet professionnel, business, finance ou gestion d’activité.';
  } else if (
    /\bguide\b|\btutoriel\b|\bcomment\s+|apprendre\s+[àa]\b|manuel\s+pratique|tiktok|viralit[ée]|recette|cuisine|potager|jardinage/i.test(
      cleanPrompt
    )
  ) {
    detected = 'guide';
    reason = 'Sujet méthodologique et pratique orienté vers l’application concrète.';
  } else if (hasExplicitFictionCue) {
    detected = 'roman';
    reason = 'Sujet narratif de fiction identifié comme roman.';
  } else if (
    /\bhistoire\b|r[ée]volution\s+fran[çc]aise|\b1789\b|\bbastille\b|moyen\s+[âa]ge|guerre\s+mondiale|biographie/i.test(
      cleanPrompt
    )
  ) {
    detected = 'autre';
    reason = 'Sujet historique ou documentaire classé en Savoirs & Histoire.';
  }

  if (detected && detected !== safeRequested) {
    return {
      bookType: detected,
      reason,
      autoOriented: true,
    };
  }

  return {
    bookType: detected || safeRequested,
    reason: reason || 'Catégorie adaptée au sujet demandé.',
    autoOriented: false,
  };
}

export function buildBookSpecification(params: {
  title: string;
  subjectOrIdea: string;
  bookType?: BookType | string;
  lockCategory?: boolean;
  language?: string;
  targetAudience?: string;
  targetChapters?: number;
  targetPages?: number;
  textDensity?: TextDensity;
  customWordsPerPage?: number;
  writingStyle?: string;
}): BookSpecification {
  const rawTitle = (params.title || '').trim();
  const rawIdea = (params.subjectOrIdea || '').trim();
  const fullTextPromptRaw = `${rawTitle} ${rawIdea}`.trim().toLowerCase();
  const fullTextPrompt = fullTextPromptRaw.replace(
    /\b(?:sans|ne\s+pas|pas|aucun[e]?|ni|[ée]viter|jamais)\b[^.,;!?]{0,45}/gi,
    ' '
  );

  // Automatic category orientation unless explicitly locked by the author on a non-generic choice
  const oriented = orientBookTypeFromSubject({
    title: rawTitle,
    idea: rawIdea,
    requestedType: params.bookType,
    lockCategory: params.lockCategory,
  });
  const effectiveBookType = oriented.bookType;

  const chapters = Math.max(1, Math.min(50, Number(params.targetChapters) || 3));
  const density: TextDensity = params.textDensity || 'moyenne';
  const language = (params.language || 'Français').trim() || 'Français';
  const wordsPerPage =
    density === 'courte'
      ? 200
      : density === 'bien_remplie'
      ? 330
      : density === 'personnalisee'
      ? Math.max(120, Math.min(800, Number(params.customWordsPerPage) || 280))
      : 275;

  const isBriefDensity = density === 'courte';
  // No artificial 8-page ceiling or forced 8-page minimum per chapter:
  // targetPages is respected directly, and pagesPerChapter adapts naturally to subject & chapter count.
  const defaultTotalPages = Math.min(200, Math.max(1, chapters * (isBriefDensity ? 4 : 6)));
  const pages = Math.max(1, Math.min(200, Number(params.targetPages) || defaultTotalPages));
  const pagesPerChapter = Math.max(1, pages / chapters);

  // Subtle subject breadth boost when prompt carries rich multi-part concepts
  const topicComplexityTerms = rawIdea
    .split(/[,;:\n]+|\band\b|\bet\b/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4).length;
  const complexityBonusWords =
    !isBriefDensity && topicComplexityTerms >= 4
      ? Math.min(450, (topicComplexityTerms - 3) * 90)
      : 0;

  const rawWordsPerChapter = Math.round(pagesPerChapter * wordsPerPage + complexityBonusWords);
  const targetWordsPerChapter = Math.max(
    isBriefDensity ? 320 : 480,
    Math.min(9000, rawWordsPerChapter)
  );

  // 1. Precise Category & Domain Detection
  let category: BookCategory = 'general';
  let audienceLevel = params.targetAudience || 'Tous publics';
  let bookGoal = '';
  let toneAndStyle = '';
  let specialInstructions = '';

  // Classroom Course Presentation / Exposé d'un cours en classe
  const isExposeCourse =
    effectiveBookType === 'expose' ||
    /\bexpos[ée]s?\s+(?:d(?:['’\s]un|e)\s+cours|en\s+classe|scolaire|oral|universitaire)\b|\bexpos[ée]s?\b[^.]{0,60}\ben\s+classe\b|\bsoutenance\s+de\s+cours\b|\bpr[ée]sentation\s+orale\s+en\s+classe\b/i.test(
      fullTextPrompt
    );

  // Children / Tales / Fables
  const isFableTale =
    effectiveBookType === 'conte' ||
    effectiveBookType === ('fable' as any) ||
    effectiveBookType === 'jeunesse' ||
    /\bcontes?\b|\bfables?\b|chien\s+et\s+(l['’])?âne|[âa]ne\s+et.*chien|\banimaux\b|conte\s+merveilleux|histoire\s+pour\s+enfants?|il\s+[ée]tait\s+une\s+fois/i.test(
      fullTextPrompt
    );

  // Academic STEM (Physique, Maths, Chimie, Sciences formelles)
  const promptWithoutFitnessPhysics = fullTextPrompt.replace(
    /\b(?:entretien|pr[ée]paration|condition|forme|activit[ée]|exercice|[ée]ducation|sant[ée]|capacit[ée]s?)\s+physiques?\b/gi,
    ' '
  );
  const isStemMathPhysics =
    effectiveBookType === 'scolaire' ||
    (effectiveBookType !== 'entretien_physique' &&
      /\bphysique\b|math[ée]matique|\bchimie\b|alg[èe]bre|g[ée]om[ée]trie|m[ée]canique|thermodynamique|[ée]lectromagn[ée]tisme|optique|12[èe]me|terminale|\bbac\b|\bbaccalaur[ée]at\b|lyc[ée]e|sciences?\s+math/i.test(
        promptWithoutFitnessPhysics
      ));

  // Chemistry specific
  const isOrganicChemistry = /chimie\s+organique|r[ée]action\s+organique|mol[ée]cule|hydrocarbure|synth[èe]se\s+chimique|liaison\s+covalente/i.test(
    fullTextPrompt
  );

  // Physical Fitness / Training / Conditioning (Entretien physique)
  const isPhysicalFitness =
    effectiveBookType === 'entretien_physique' ||
    (!isExposeCourse &&
      !isFableTale &&
      !isStemMathPhysics &&
      isPhysicalFitnessPrompt(fullTextPrompt));

  // Philosophical / Existential Essay
  const isPhilosophyEssay =
    !isFableTale &&
    (effectiveBookType === 'philosophie' ||
      effectiveBookType === ('essai' as any) ||
      /souffrance|\bâmes?\b|philosoph|m[ée]taphysiq|existential|conscience|douleur\s+humaine|sens\s+de\s+la\s+vie|\b[ée]thique\b|kierkegaard|nietzsche|schopenhauer|sartre|sto[ïi]cisme/i.test(
        fullTextPrompt
      ));

  const isLegalOrFiscalPrompt =
    /\bdroit(?=$|[\s.,;:!?'"»)\-])|\bfiscalit[ée](?=$|[\s.,;:!?'"»)\-])|\bjuridique\b|\bimp[ôo]ts?\b|\bpme\b|\bprud['’]?hommes?\b|\blicenciement\b|\bcontrat\b|\blitige\b|\bfiscal\b|\bloi\b|\btva\b|\burssaf\b/i.test(
      fullTextPrompt
    );

  // Motivation / Mindset / Personal Development
  const isMotivationTopic =
    !isFableTale &&
    !isLegalOrFiscalPrompt &&
    !isPhysicalFitness &&
    (effectiveBookType === 'motivation' ||
      effectiveBookType === ('developpement' as any) ||
      /motivation|mindset|discipline|r[ée]ussite|confiance\s+en\s+soi|\bconfiance\b|\bestime\s+de\s+soi\b|r[ée]silience|procrastination|d[ée]passement\s+de\s+soi|\bhabitudes?\b|passage\s+[àa]\s+l['’ ]?action/i.test(
        fullTextPrompt
      ));

  const isIslamicTheme =
    /\bislam(?:ique)?\b|\bmusulman(?:e|s|es)?\b|\ballah\b|\bcoran\b|\bproph[èe]te\b|\bsunnah?\b|\btawakkul\b|\bsabr\b|\bikhlas\b|\bihsan\b|\bfoi\b|\bspirituel(?:le)?\b/i.test(
      fullTextPrompt
    );

  // Religious / Hadith / Islamic Studies
  const isReligiousHadith =
    !isMotivationTopic &&
    (effectiveBookType === 'religieux' ||
      /\bhadith|\bhadîth|femmes?\s+en\s+islam|femme\s+islamique|\bsunnah?\b|\bbukhari\b|\bboukhari\b|\bmuslim\b|\btirmidhi\b|\bfiqh\b|hadiths?\s+concernant/i.test(
        fullTextPrompt
      ));

  const isWomenHadithTopic = /\bfemmes?\b|\bm[èe]res?\b|\b[ée]pouses?\b|\bfilles?\b|\bmariage\b|\bs[oœ]urs?\b/i.test(fullTextPrompt);

  // History / Historical Humanities
  const isHistory =
    !isFableTale &&
    (effectiveBookType === ('histoire' as any) ||
      /\bhistoire\b|r[ée]volution\s+fran[çc]aise|\bsi[èe]cles?\b|\b1789\b|\bbastille\b|\bempires?\b|\bmonarchie\b|napol[ée]on|antiquit[ée](?=$|[\s.,;:!?'"»)\-])|moyen\s+[âa]ge|guerre\s+mondiale/i.test(
        fullTextPrompt
      ));

  // Natural Remedies / Phytotherapy / Practical Health Care
  const isRemedyHealth =
    effectiveBookType === 'remede' ||
    (!isExposeCourse &&
      !isFableTale &&
      !isStemMathPhysics &&
      !isPhysicalFitness &&
      !isReligiousHadith &&
      !isHistory &&
      /\brem[èe]des?\b|\bphytoth[ée]rapie\b|\bplantes?\s+m[ée]dicinales?\b|\btisanes?\b|\binfusions?\b|\bhuiles?\s+essentielles?\b|\bsoins?\s+naturels?\b|\bherboristerie\b|\bnaturopathie\b|\bcataplasme\b|\bd[ée]coction\b|\bpharmacop[ée]e\b/i.test(
        fullTextPrompt
      ));

  // Training Course / Formation par modules & ateliers pratiques
  const isTrainingFormation =
    effectiveBookType === 'formation' ||
    (!isExposeCourse &&
      !isFableTale &&
      !isStemMathPhysics &&
      !isPhysicalFitness &&
      !isReligiousHadith &&
      !isRemedyHealth &&
      isTrainingFormationPrompt(fullTextPrompt));

  const isBusinessLaunchDetected =
    !isExposeCourse &&
    !isFableTale &&
    !isStemMathPhysics &&
    !isOrganicChemistry &&
    !isPhysicalFitness &&
    !isTrainingFormation &&
    !isPhilosophyEssay &&
    !isReligiousHadith &&
    !isHistory &&
    !isRemedyHealth &&
    !(isMotivationTopic && isIslamicTheme) &&
    detectBusinessLaunchSubject(fullTextPrompt, effectiveBookType);

  // Practical Business / Guide / Legal / Health
  const isGuidePractical =
    !isRemedyHealth &&
    !isPhysicalFitness &&
    !isTrainingFormation &&
    (effectiveBookType === 'guide' ||
      effectiveBookType === 'professionnel' ||
      isLegalOrFiscalPrompt ||
      isBusinessLaunchDetected ||
      /\bguide\b|\btutoriel\b|\bcomment\s+|apprendre\s+[àa]\b|manuel\s+pratique|\bbusiness\b|\bfinance\b|\bmarketing\b|\bstrat[ée]gie\b|d[ée]veloppement\s+personnel|productivit[ée](?=$|[\s.,;:!?'"»)\-])|\bsant[ée](?=$|[\s.,;:!?'"»)\-])/i.test(
        fullTextPrompt
      ));

  // Fiction / Novel
  const isNovel =
    effectiveBookType === 'roman' ||
    /\bromans?\b|\bthriller\b|\bpolars?\b|\bfiction\b|\baventure\b|\bfantastique\b|science-fiction/i.test(fullTextPrompt);

  const subjectLabel = rawTitle || rawIdea || 'Sujet du livre';
  let resolvedBookType: BookType = effectiveBookType;

  if (isExposeCourse) {
    category = 'expose_presentation';
    resolvedBookType = 'expose';
    audienceLevel = params.targetAudience || 'Élèves, étudiants et intervenants préparant un exposé académique de haut niveau';
    bookGoal = `Rédiger un dossier d’exposé académique complet et directement exploitable à l’oral sur « ${subjectLabel} » : accroche et problématique claires, axes thématiques argumentés avec références vérifiées, conclusion synthétique et Fiche Questions-Réponses du jury.`;
    toneAndStyle = 'Académique, fluide, rigoureux, pédagogiquement clair et prêt à réciter mot à mot sans remplissage ni méta-commentaires.';
    specialInstructions = `EXIGENCE EXPOSÉ ACADÉMIQUE : Rédiger un discours continu et naturel sur « ${subjectLabel} », appuyé sur des faits, dates, auteurs et œuvres réels, avec précision terminologique dès l’introduction (distinction nette des précurseurs si un terme naît plus tard), zéro remplissage mécanique, zéro conseil de posture/stylo/tableau, et 5 questions pointues du jury accompagnées de réponses rédigées.`;
  } else if (isMotivationTopic && isIslamicTheme) {
    category = 'spiritual_humanities';
    resolvedBookType = effectiveBookType === 'religieux' ? 'religieux' : 'motivation';
    audienceLevel = params.targetAudience || 'Musulmans et lecteurs cherchant force intérieure, discipline et alignement spirituel';
    bookGoal = `Aller droit au but sur "${subjectLabel}" : transmettre les leviers authentiques de motivation islamique (intention pure Niyyah, confiance active Tawakkul, endurance Sabr, excellence Ihsan, discipline quotidienne et sortie de l'immobilisme).`;
    toneAndStyle = 'Direct, inspirant, rigoureux, fraternel et profondément enraciné dans les sources authentiques.';
    specialInstructions = `EXIGENCE ABSOLUE : Traiter EXCLUSIVEMENT le sujet "${subjectLabel}". NE JAMAIS dériver vers le droit matrimonial ou le statut de la femme si ce n'est pas demandé. Chaque chapitre doit répondre directement au besoin de motivation, de passage à l'action et d'élévation intérieure avec des versets/hadiths authentiques sur l'effort, la patience et le Tawakkul, suivis d'applications pratiques immédiates.`;
  } else if (isReligiousHadith) {
    category = 'religious_hadith';
    resolvedBookType = 'religieux';
    audienceLevel = params.targetAudience || 'Lecteurs et chercheurs s\'intéressant aux sources scripturaires authentiques de l\'Islam';
    if (isWomenHadithTopic) {
      bookGoal =
        'Présenter et analyser avec une rigueur philologique, théologique et jurisprudentielle scrupuleuse les traditions prophétiques authentiques relatives au statut, aux droits et à la dignité de la femme en Islam.';
    } else {
      bookGoal = `Aller droit au but sur "${subjectLabel}" en s'appuyant exclusivement sur les sources scripturaires et traditions prophétiques authentiques liées directement à ce thème.`;
    }
    toneAndStyle = 'Respectueux, clair, précis, spirituel et sourcé.';
    specialInstructions =
      `EXIGENCE ABSOLUE : Rester 100% fidèle au sujet exact "${subjectLabel}". INTERDICTION FORMELLE d'inventer des hadiths ou des références imaginaires. Chaque citation prophétique comporte son texte arabe authentique, sa traduction française fidèle, sa référence précise et son enseignement concret. INTERDICTION TOTALE d'utiliser du vocabulaire managérial ou du jargon d'entreprise.`;
  } else if (isHistory) {
    category = 'history_humanities';
    resolvedBookType = effectiveBookType === 'autre' ? 'autre' : effectiveBookType;
    audienceLevel = params.targetAudience || 'Passionnés d\'histoire, étudiants et public avide de rigueur historique';
    bookGoal =
      'Retracer fidèlement les événements, les dynamiques politiques, sociales et économiques ainsi que les figures marquantes selon une chronologie rigoureuse et des faits avérés.';
    toneAndStyle =
      'Historique, captivant, documenté, analytique et rigoureux.';
    specialInstructions =
      'Respecter scrupuleusement la réalité historique (dates, acteurs, événements phares). Aucun anachronisme ni jargon managérial. Aller droit aux faits.';
  } else if (isFableTale) {
    category = 'children_tale';
    resolvedBookType = effectiveBookType === 'jeunesse' ? 'jeunesse' : 'conte';
    audienceLevel = params.targetAudience || 'Jeune public, familles et amateurs de contes allégoriques';
    bookGoal =
      'Raconter un conte traditionnel ou fable morale captivante avec poésie, rebondissements, dialogues vivants entre les protagonistes demandés et une leçon de sagesse universelle.';
    toneAndStyle =
      'Poétique, chaleureux, évocateur, rythmé et accessible.';
    specialInstructions =
      'Respecter impérativement les protagonistes demandés (ex: le chien et l’âne). Ne pas remplacer les animaux par des humains fictifs sortis de nulle part. Développer une véritable intrigue cohérente du début à la conclusion morale.';
  } else if (isStemMathPhysics || isOrganicChemistry) {
    category = 'academic_stem';
    resolvedBookType = 'scolaire';
    if (/12[èe]me|terminale|sciences?\s+math/i.test(fullTextPrompt)) {
      audienceLevel = 'Lycéens en 12ème année (Terminale Sciences Mathématiques) - Haut niveau de rigueur académique';
    } else if (isOrganicChemistry) {
      audienceLevel = 'Étudiants et apprenants en sciences chimiques (Universitaire / Secondaire supérieur)';
    } else {
      audienceLevel = params.targetAudience || 'Élèves et étudiants en formation scientifique';
    }

    bookGoal =
      'Transmettre des notions scientifiques précises, rigoureuses et complètes avec définitions formelles, théorèmes, lois fondamentales, formules mathématiques en notation standard, exemples détaillés et exercices corrigés pas à pas.';
    toneAndStyle =
      'Pédagogique, académique, précis, démonstratif et rigoureux. Style de manuel d’excellence.';
    specialInstructions =
      'INTERDICTION ABSOLUE de transformer ce manuel scientifique en roman ou récit de fiction. N’inventez AUCUN personnage imaginaire (aucun détective ou mentor fictif). Chaque chapitre doit aborder une notion de physique ou chimie réelle avec ses formules exactes et ses applications pratiques.';
  } else if (isPhysicalFitness) {
    category = 'physical_fitness';
    resolvedBookType = 'entretien_physique';
    audienceLevel =
      params.targetAudience ||
      'Pratiquants débutants à confirmés cherchant force fonctionnelle, endurance, mobilité articulaire et longévité physique';
    bookGoal = `Transmettre un programme structuré et biomécaniquement rigoureux d’entretien physique sur « ${subjectLabel} » : évaluation initiale, échauffement articulaire, exécution technique détaillée (séries, répétitions, tempo, repos, RPE), surcharge progressive par niveau, récupération et prévention des blessures.`;
    toneAndStyle =
      'Précis, méthodique, encourageant et lucide — posture d’un préparateur physique et kinésiologue fort de cinquante années de terrain.';
    specialInstructions =
      'EXIGENCE PRÉPARATEUR PHYSIQUE SENIOR : détailler la biomécanique exacte des mouvements (alignement articulaire, respiration, amplitude), chiffrer des séances progressives réalistes (séries × répétitions, temps sous tension, repos, intensité RPE), proposer systématiquement des régressions et progressions selon le niveau, éviter toute promesse miracle de transformation instantanée et intégrer naturellement les signaux de prudence articulaire ou médicale.';
  } else if (isTrainingFormation) {
    category = 'training_course';
    resolvedBookType = 'formation';
    audienceLevel =
      params.targetAudience ||
      'Apprenants, praticiens et acheteurs de formation numérique souhaitant maîtriser une compétence concrète de A à Z';
    bookGoal = `Construire un parcours de formation opérationnel et certifiant sur « ${subjectLabel} » : objectifs pédagogiques mesurables par module, prérequis clairs, démonstrations pas à pas, ateliers pratiques guidés avec corrigés, erreurs de terrain à éviter et grille d’auto-évaluation finale.`;
    toneAndStyle =
      'Pédagogique, structuré, exigeant et orienté transfert de compétences — posture d’un formateur senior et ingénieur pédagogique de métier.';
    specialInstructions =
      'EXIGENCE FORMATION PROFESSIONNELLE & PÉDAGOGIQUE : chaque chapitre fonctionne comme un vrai module de formation (objectifs mesurables dès l’ouverture, explication claire des mécanismes, démonstration pas à pas sur un cas réel, exercice ou atelier pratique avec critères de réussite et auto-évaluation). Zéro remplissage théorique creux ni promesse miracle ; tout doit permettre à l’apprenant de savoir exécuter concrètement à la fin du module.';
  } else if (isPhilosophyEssay) {
    category = 'essay_philosophy';
    resolvedBookType = 'philosophie';
    audienceLevel = params.targetAudience || 'Lecteurs cultivés, penseurs, passionnés de philosophie et sciences humaines';
    bookGoal =
      'Explorer en profondeur les dimensions existentielles, psychologiques et éthiques du sujet, avec problématisation, dialectique rigoureuse, analyses conceptuelles et perspectives éclairées sans superficialité.';
    toneAndStyle =
      'Réflexif, profond, soigné, philosophique, analytique et sensible.';
    specialInstructions =
      'Éviter les platitudes et le remplissage creux. Structurer la réflexion de manière progressive et directe.';
  } else if (isRemedyHealth) {
    category = 'general';
    resolvedBookType = 'remede';
    audienceLevel = params.targetAudience || 'Lecteurs exigeants recherchant des remèdes naturels fiables, des dosages rigoureux et des repères cliniques sûrs';
    bookGoal = `Transmettre le savoir d’un maître herboriste et praticien fort de cinquante années de terrain sur « ${subjectLabel} » : botanique exacte, choix de la partie active, préparation galénique, fenêtre posologique, interactions médicamenteuses et contre-indications.`;
    toneAndStyle = 'Autorité calme d’un praticien cinquantenaire : précis, nuancé, concret, sans promesse miracle ni dogmatisme.';
    specialInstructions =
      `EXIGENCE MAÎTRE PRATICIEN (PHYTOTHÉRAPIE & SOINS NATURELS) : nommer les plantes avec leur nom latin usuel entre parenthèses quand pertinent, préciser la partie employée (racine, sommité fleurie, feuille, écorce), justifier le mode d'extraction (infusion vs décoction vs macération vs cataplasme) selon la fragilité des actifs, donner des repères de dosage et de durée de cure réalistes, et intégrer naturellement les contre-indications (grossesse, allaitement, jeunes enfants, traitements anticoagulants ou hépatiques) et signes exigeant un avis médical — avec le discernement d'un clinicien chevronné, sans formules robotiques ni études inventées.`;
  } else if (isGuidePractical || isMotivationTopic) {
    category = 'practical_business';
    resolvedBookType = isBusinessLaunchDetected || effectiveBookType === 'professionnel'
      ? 'professionnel'
      : isMotivationTopic
      ? 'motivation'
      : 'guide';
    const isSocialViral = /tiktok|viralit[ée]|r[ée]seaux\s+sociaux|youtube|instagram|reels|shorts|content\s+creator|cr[ée]ateur\s+de\s+contenu|accroche/i.test(fullTextPrompt);

    if (isSocialViral && !isBusinessLaunchDetected) {
      audienceLevel = params.targetAudience || 'Créateurs de contenu, vidéastes, community managers et entrepreneurs';
      bookGoal =
        'Délivrer une méthode opérationnelle de viralité sur TikTok et formats vidéo courts : psychologie de l\'attention (0-3s), structures d\'accroches éprouvées, architectures de scripts à haute rétention, choix audio et plan d\'action en 7 jours.';
      toneAndStyle = 'Opérationnel, incisif, concret, chiffré et orienté passage à l\'action.';
      specialInstructions =
        'EXIGENCE FORMELLE : Zéro discours généraliste ou abstrait sur "l\'avenir du numérique". Présenter des formules d\'accroches mot à mot (hooks), des décompositions de scripts seconde par seconde, des règles de montage (rythme de 2,5s) et des exemples concrets prêts à l\'emploi.';
    } else if (isBusinessLaunchDetected) {
      audienceLevel = params.targetAudience || 'Porteurs de projet et praticiens voulant bâtir une activité saine et rentable avec un budget maîtrisé';
      bookGoal = `Rédiger avec le regard d’un dirigeant comptant cinquante années d’expérience terrain un ouvrage exigeant et directement exploitable sur « ${subjectLabel} » : économie réelle et coûts cachés, structuration d’offre, arbitrages commerciaux, cas pratiques chiffrés cohérents et conduite opérationnelle.`;
      toneAndStyle = 'Pragmatique, lucide, incarné, chiffré et rigoureux — voix de mentor senior sans slogans marketing.';
      specialInstructions =
        'EXIGENCE MAÎTRE PRATICIEN (ENTREPRENEURIAT & GESTION) : utiliser des sous-titres variés et propres à chaque chapitre (jamais deux chapitres calqués sur les mêmes titres de rubriques), distinguer clairement faible capital initial et charge réelle en temps/SAV/trésorerie, exposer les frais cachés (outils, commissions, fiscalité, impayés), formuler des offres concrètes avec réponses loyales aux objections clients, et chiffrer des scénarios arithmétiquement exacts (marge nette = CA − coûts) sans jargon creux ni promesse facile.';
    } else if (isMotivationTopic) {
      audienceLevel = params.targetAudience || 'Lecteurs exigeants cherchant discipline durable, discernement et constance d’exécution';
      bookGoal = `Aller droit à l'essentiel sur "${subjectLabel}" avec la maturité d’un mentor aguerri : lucidité psychologique, habitudes tenables dans la durée, leviers d'exécution et arbitrages concrets face aux baisses de régime.`;
      toneAndStyle = 'Sobre, incisif, lucide, incarné et profondément pratique.';
      specialInstructions = 'Zéro slogan creux de développement personnel. Varier les sous-titres selon l’angle de chaque chapitre ; chaque chapitre analyse un mécanisme réel, un piège d’expérience et des ajustements applicables dès le lendemain.';
    } else {
      audienceLevel = params.targetAudience || 'Professionnels, praticiens et lecteurs exigeants';
      bookGoal = `Transmettre sur « ${subjectLabel} » la maîtrise de cinquante années de pratique : mécanismes fondamentaux, critères de jugement, pièges de terrain et méthodes éprouvées.`;
      toneAndStyle = 'Posé, rigoureux, concret, nuancé et immédiatement exploitable.';
      specialInstructions =
        'Entrer dans le vif du sujet dès la première phrase avec la densité d’un ouvrage de référence écrit par un maître du domaine, en variant les sous-titres de chaque chapitre selon son contenu réel.';
    }
  } else if (isNovel) {
    category = 'fiction_novel';
    resolvedBookType = 'roman';
    audienceLevel = params.targetAudience || 'Lecteurs de fiction et passionnés de littérature narrative';
    bookGoal =
      'Développer une arche dramatique riche, originale, avec des personnages crédibles, des enjeux captivants et des scènes vécues avec intensité.';
    toneAndStyle = 'Littéraire, immersif, cinématographique et riche en dialogues.';
    specialInstructions =
      'Créer des personnages sur mesure adaptés au sujet demandé. Zéro phrases types recyclées, zéro répétitions artificielles.';
  } else {
    category = 'general';
    resolvedBookType = effectiveBookType || 'autre';
    audienceLevel = params.targetAudience || 'Grand public curieux';
    bookGoal = `Répondre honnêtement, strictement et directement sur "${subjectLabel}" sans tourner autour du pot ni remplir par des généralités.`;
    toneAndStyle = 'Franc, strict, instructif, fluide et captivant.';
    specialInstructions = `Respect scrupuleux et traitement direct, complet et honnête du sujet légal "${subjectLabel}" dès la première ligne.`;
  }

  const exactSubject =
    rawTitle && rawIdea && rawTitle.toLowerCase() !== rawIdea.toLowerCase()
      ? `${rawTitle} : ${rawIdea}`
      : rawTitle || rawIdea || 'Sujet du livre';
  const isSocialViralDetected = /tiktok|viralit[ée]|r[ée]seaux\s+sociaux|youtube|instagram|reels|shorts|content\s+creator|cr[ée]ateur\s+de\s+contenu|accroche/i.test(fullTextPrompt);
  const necessiteSourcesVerifiees =
    category === 'religious_hadith' ||
    category === 'spiritual_humanities' ||
    category === 'history_humanities' ||
    category === 'academic_stem' ||
    category === 'expose_presentation';

  const knowledgeGoals = deriveKnowledgeGoals(category, exactSubject, audienceLevel, isSocialViralDetected, isBusinessLaunchDetected);
  const editorialQualityRule =
    ' EXIGENCE DE MAÎTRISE : rester scrupuleusement centré sur « ' +
    exactSubject +
    ' », ne jamais inventer de statistiques, fausses études cliniques, citations ou témoignages fictifs, exprimer les limites ou précautions avec la nuance naturelle d’un expert chevronné (jamais sous forme de mise en garde robotique), et privilégier la profondeur de terrain sans aucun remplissage artificiel.';

  return {
    exactSubject,
    bookCategory: category,
    resolvedBookType,
    targetAudience: params.targetAudience || audienceLevel,
    audienceLevel,
    bookGoal,
    knowledgeGoals,
    toneAndStyle: params.writingStyle ? `${params.writingStyle} — ${toneAndStyle}` : toneAndStyle,
    language,
    targetChapters: chapters,
    targetPages: pages,
    minChapterPages: Math.max(1, Math.round(pagesPerChapter)),
    textDensity: density,
    targetWordsPerChapter,
    specialInstructions: `${specialInstructions}${editorialQualityRule}`,
    isSocialViral: isSocialViralDetected,
    isBusinessLaunch: isBusinessLaunchDetected,
    necessiteSourcesVerifiees
  };
}

function deriveKnowledgeGoals(
  category: BookCategory,
  subject: string,
  audienceLevel: string,
  isSocialViral: boolean,
  isBusinessLaunch = false
): string[] {
  switch (category) {
    case 'academic_stem':
      return [
        `Comprendre avec rigueur les lois fondamentales et définitions formelles de « ${subject} » (${audienceLevel}).`,
        `Maîtriser les équations exactes, unités SI et hypothèses de validité propres à « ${subject} ».`,
        `Savoir résoudre des exercices types étape par étape et éviter les erreurs de signe ou de méthode.`,
      ];
    case 'physical_fitness':
      return [
        `Maîtriser la biomécanique juste, la respiration et le contrôle postural propres à « ${subject} ».`,
        `Appliquer des cycles progressifs calibrés (séries, répétitions, tempo, repos, intensité RPE) adaptés au niveau.`,
        `Prévenir les surcharges articulaires grâce à l’échauffement ciblé, la récupération et les variantes sécurisées.`,
      ];
    case 'training_course':
      return [
        `Acquérir les fondements, outils et réflexes métier essentiels de « ${subject} » selon une progression modulaire claire.`,
        `Exécuter pas à pas des ateliers pratiques et cas d’application réels avec des critères de validation vérifiables.`,
        `Évaluer sa progression, corriger les erreurs courantes de débutant et livrer un résultat complet en autonomie.`,
      ];
    case 'history_humanities':
      return [
        `Situer fidèlement la chronologie, les causes et les tournants documentés de « ${subject} ».`,
        `Distinguer les acteurs réels, les institutions et les textes historiques vérifiés sans anachronisme.`,
        `Mesurer l’héritage politique, social et intellectuel réel de « ${subject} ».`,
      ];
    case 'religious_hadith':
    case 'spiritual_humanities':
      return [
        `Connaître les sources scripturaires et traditions authentiques directement liées à « ${subject} ».`,
        `Comprendre l’explication fidèle des textes avec leur référence exacte, sans citation inventée.`,
        `Appliquer concrètement ces principes spirituels et moraux dans la conduite quotidienne.`,
      ];
    case 'expose_presentation':
      return [
        `Maîtriser le cadrage historique, conceptuel et terminologique exact de « ${subject} ».`,
        `Développer une argumentation orale structurée en axes appuyée sur des faits et œuvres vérifiés.`,
        `Répondre avec précision et aisance aux questions exigeantes d’un jury ou d’un professeur.`,
      ];
    case 'essay_philosophy':
      return [
        `Problématiser clairement les enjeux éthiques et conceptuels soulevés par « ${subject} ».`,
        `Confronter des analyses rigoureuses et des exemples concrets sans platitude ni slogan creux.`,
        `Dégager des repères pratiques permettant au lecteur d’exercer son jugement personnel.`,
      ];
    case 'children_tale':
      return [
        `Suivre une intrigue cohérente et poétique fidèle aux protagonistes de « ${subject} ».`,
        `Découvrir des valeurs d’entraide, de patience ou de discernement à travers des dialogues vivants.`,
      ];
    case 'fiction_novel':
      return [
        `Vivre une progression dramatique cohérente et originale ancrée dans l’univers de « ${subject} ».`,
        `Suivre l’évolution crédible des personnages, des enjeux et de la résolution finale.`,
      ];
    case 'practical_business':
    default:
      if (isBusinessLaunch) {
        return [
          `Évaluer lucidement le modèle économique, les limites, le temps requis, le SAV et les frais cachés liés à « ${subject} ».`,
          `Structurer une offre commerciale nette (promesse mesurable, livrables sans jargon, tarif d'entrée, 3 objections clients).`,
          `Piloter la rentabilité avec une simulation chiffrée cohérente (marge nette = CA - coûts) et un plan d'action suivi par KPIs.`,
        ];
      }
      if (isSocialViral) {
        return [
          `Comprendre les mécanismes concrets de rétention et de diffusion liés à « ${subject} ».`,
          `Savoir structurer des accroches honnêtes, des scripts clairs et un rythme visuel lisible.`,
          `Mettre en œuvre une méthode hebdomadaire réaliste et mesurable sans promesse illusoire.`,
        ];
      }
      return [
        `Acquérir les notions clés et la méthode directe pour maîtriser « ${subject} » (${audienceLevel}).`,
        `Savoir appliquer des étapes pratiques vérifiables sur des cas concrets sans jargon superflu.`,
        `Identifier les erreurs courantes à éviter et les limites objectives des approches présentées.`,
      ];
  }
}
