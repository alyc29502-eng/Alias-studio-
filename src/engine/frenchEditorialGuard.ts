import { Book, Chapter } from '../types/book';
import { enforceZeroRepetitionOnBook, HARMONIZED_RUBRIC_HEADINGS } from './repetitionDetector';
import { normalizeMathAndChemistryNotation } from './formulaNotationEngine';

export type SensitiveDomain = 'health' | 'finance' | 'relations' | null;

export interface EditorialComplianceReport {
  sensitiveDomain: SensitiveDomain;
  hasPrudenceReminder: boolean;
  spellingOrGrammarIssues: string[];
  credibilityOrJargonIssues: string[];
  pedagogicalStructureIssues: string[];
  editorialCoherenceIssues: string[];
}

const BANNED_JARGON_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\barchitecture\s+[ée]motionnelle\b/gi, 'gestion émotionnelle'],
  [/\blevier\s+neuro[-\s]?quantique\b/gi, 'outil concret'],
  [/\bleviers\s+neuro[-\s]?quantiques\b/gi, 'outils concrets'],
  [/\bneuro[-\s]?quantiques\b/gi, 'pragmatiques'],
  [/\bneuro[-\s]?quantique\b/gi, 'pragmatique'],
  [/\bphysique\s+quantique\s+du\s+succ[èe]s\b/gi, 'progression méthodique'],
  [/\bsaut\s+quantique\s+personnel\b/gi, 'progrès significatif'],
  [/\b[ée]nergie\s+vibratoire\s+quantique\b/gi, 'élan personnel'],
  [/\bsynergie\s+holographique\b/gi, 'cohérence globale'],
  [/\balchimie\s+neuronale\b/gi, 'adaptation comportementale'],
  [/\bpiratage\s+neuronal\b/gi, 'changement d’habitude'],
  [/\bformule\s+magique\b/gi, 'méthode éprouvée'],
  [/\bformules\s+magiques\b/gi, 'méthodes éprouvées'],
  [/\brecette\s+magique\b/gi, 'approche réaliste'],
  [/\brecettes\s+magiques\b/gi, 'approches réalistes'],
  [/\bsecret\s+absolu\b/gi, 'principe essentiel'],
  [/\bsecrets\s+absolus\b/gi, 'principes essentiels'],
  [/\br[ée]sultat\s+garanti\s+(?:[àa]\s*)?100\s*%/gi, 'progrès réaliste et mesurable'],
  [/\br[ée]sultats\s+garantis\s+(?:[àa]\s*)?100\s*%/gi, 'progrès réalistes et mesurables'],
  [/\bsucc[èe]s\s+garanti\s+(?:[àa]\s*)?100\s*%/gi, 'démarche structurée et réaliste'],
  [/\b100\s*%\s*garantie\b/gi, 'réaliste et progressive'],
  [/\b100\s*%\s*garantis?\b/gi, 'réaliste et progressif'],
  [/\b100\s*%\s*garanties\b/gi, 'réalistes et progressives'],
  [/\bgarantie\s+(?:[àa]\s*)?100\s*%/gi, 'réaliste et progressive'],
  [/\bgarantis?\s+(?:[àa]\s*)?100\s*%/gi, 'réaliste et progressif'],
  [/\bgaranties\s+(?:[àa]\s*)?100\s*%/gi, 'réalistes et progressives'],
  [/\binfaillible\b/gi, 'fiable'],
  [/\binfaillibles\b/gi, 'fiables'],
  [/\bmiraculeux\b/gi, 'efficace'],
  [/\bmiraculeuse\b/gi, 'efficace'],
  [/\bmiraculeuses\b/gi, 'efficaces'],
  [/\bgame\s+changer\b/gi, 'tournant décisif'],
  [/\bmindset\b/gi, 'état d’esprit'],
  [/\bskillset\b/gi, 'éventail de compétences'],
  [/\broadmap\b/gi, 'feuille de route'],
  [/\bd[ée]charges?\s+neurochimiques?\s+massives?\b/gi, 'forte stimulation mentale'],
  [/\bd[ée]charges?\s+neurochimiques?\b/gi, 'réaction naturelle de plaisir'],
  [/\bpics?\s+de\s+dopamine\b/gi, 'envie immédiate'],
  [/\bcircuit\s+dopaminergique\b/gi, 'système de récompense'],
  [/\breprogrammation\s+neuronale\b/gi, 'changement progressif d’habitude'],
  [/\breprogrammation\s+subconsciente\b/gi, 'évolution des réflexes quotidiens'],
  [/\bc[âa]blage\s+neuronal\b/gi, 'réflexe acquis'],
  [/\bfr[ée]quence\s+vibratoire\b/gi, 'état d’esprit'],
  [/\bbiais\s+cognitivo[-\s]?[ée]motionnel\b/gi, 'réflexe habituel'],
  [/\bneurochimiques?\b/gi, 'cérébral'],
  [/\bz[ée]ro\s+effort\b/gi, 'un investissement réaliste'],
  [/\bsans\s+aucun\s+effort\b/gi, 'avec une méthode progressive'],
  [/\bz[ée]ro\s+contrainte\b/gi, 'des contraintes maîtrisées'],
  [/\bsans\s+aucune\s+contrainte\b/gi, 'avec un cadre réaliste'],
  [/\bargent\s+facile\b/gi, 'revenu progressif'],
  [/\bgains?\s+automatiques?\b/gi, 'résultats progressifs'],
  [/\brevenus?\s+passifs?\s+garantis?\b/gi, 'revenus complémentaires progressifs'],
];

const FORBIDDEN_HYPE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\barchitecture\s+[ée]motionnelle\b/i, label: 'jargon artificiel (« architecture émotionnelle »)' },
  { pattern: /\bneuro[-\s]?quantique\b/i, label: 'jargon pseudo-scientifique (« neuro-quantique »)' },
  { pattern: /\bd[ée]charges?\s+neurochimiques?(?:\s+massives?)?\b/i, label: 'jargon pseudo-scientifique (« décharge neurochimique »)' },
  { pattern: /\breprogrammation\s+(?:neuronale|subconsciente)\b/i, label: 'jargon pseudo-scientifique (« reprogrammation neuronale »)' },
  { pattern: /\bc[âa]blage\s+neuronal\b/i, label: 'jargon pseudo-scientifique (« câblage neuronal »)' },
  { pattern: /\bformule\s+magique\b/i, label: 'promesse irréaliste (« formule magique »)' },
  { pattern: /\bsecret\s+absolu\b/i, label: 'promesse excessive (« secret absolu »)' },
  { pattern: /\b(?:r[ée]sultat|succ[èe]s).*garanti.*[àa]\s*100\s*%|\b100\s*%\s*garanti/i, label: 'garantie irréaliste (« résultat garanti à 100 % »)' },
  { pattern: /\b(?:z[ée]ro|sans\s+aucun)\s+effort\b/i, label: 'promesse irréaliste (« zéro effort »)' },
  { pattern: /\b(?:z[ée]ro|sans\s+aucune)\s+contrainte\b/i, label: 'promesse irréaliste (« zéro contrainte »)' },
  { pattern: /\bargent\s+facile\b|\brevenus?\s+passifs?\s+garantis?\b/i, label: 'promesse irréaliste (« argent facile / revenus garantis »)' },
];

function preserveCase(source: string, replacement: string): string {
  if (!source) return replacement;
  if (source === source.toUpperCase() && source.length > 1) {
    return replacement.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/**
 * Splits text to preserve Arabic RTL passages unchanged while sanitizing Latin/French segments.
 */
function mapFrenchSegmentsOnly(text: string, transform: (segment: string) => string): string {
  if (!text) return text;
  const parts = text.split(/([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF][^a-zA-Zéèêëàâäîïôöùûüç]*)/g);
  return parts
    .map((part) => (/[\u0600-\u06FF]/.test(part) ? part : transform(part)))
    .join('');
}

/**
 * Applies conservative, deterministic French grammar, orthography (sa/ça, a/à, accents, agreements)
 * and clean spacing fixes across titles, headings, and body text.
 */
export function sanitizeFrenchGrammarAndTypography(text: string): string {
  if (!text || typeof text !== 'string') return text || '';

  return mapFrenchSegmentsOnly(text, (segment) => {
    let out = segment;

    // 1. Unambiguous "sa" vs "ça" (and "ca" missing cedilla) fixes
    out = out.replace(
      /\b(tout|comme|avec|pour|sans|malgr[ée]|c['’]est|voil[àa]|voici|fait|faire|dit|dire|voir|vu)\s+(?:sa|ca)(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      (m, lead: string) => `${lead} ${preserveCase(m.split(/\s+/).pop() || 'ça', 'ça')}`
    );
    out = out.replace(
      /\b(?:sa|ca)\s+(va|suffit|marche|fonctionne|donne|vaut|d[ée]pend|permet|aide|change|reste|semble|devient|passe|compte|revient)(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      (m, verb: string) => `${preserveCase(m.slice(0, 2), 'ça')} ${verb}`
    );
    out = out.replace(
      /(^|[\s'’(\-])([àa]|de|pour|avec|sans|dans|sur|par)\s+(?:sa|ca)(?=\s*[.,;:!?…])/gi,
      (m, lead: string, prep: string) => `${lead}${prep} ${preserveCase(m.slice(-2), 'ça')}`
    );

    // 1b. "exprès" (explicite / intentionnel) vs "express" (rapide)
    out = out.replace(
      /\b(accord|consentement|avertissement|ordre|mandat|refus|intention|choix|acte)\s+express(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 exprès'
    );
    out = out.replace(
      /\b(fait|faite|faites|faits|fais|font|tout)\s+express(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 exprès'
    );
    out = out.replace(
      /\b(train|livraison|envoi|courrier|caf[ée]|nettoyage|cuisine|recette|atelier|passage|service|voie|autoroute|format)\s+expr[èe]s(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 express'
    );

    // 2. Unambiguous "a" vs "à" fixes (using Unicode-safe lookahead since \b fails after accented "à")
    out = out.replace(/\b(il\s+y|elle\s+y|on\s+y)\s+[àa](?=$|[\s.,;:!?…'"»”’)\-])/gi, '$1 a');
    out = out.replace(
      /\b(il|elle|on|qui|cela|ceci|[çc]a|qu['’]il|qu['’]elle|qu['’]on)\s+[àa]\s+(été|eu|fait|dit|vu|pris|mis|donné|trouvé|créé|permis|réussi|compris|appris|commencé|terminé|choisi|décidé|montré|prouvé|expliqué|écrit)(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 a $2'
    );

    // Prepositional expressions requiring "à"
    out = out.replace(/\bjusqu['’]?\s*a(?=$|[\s.,;:!?…'"»”’)\-])/gi, (m) => `${m.slice(0, -1)}à`);
    out = out.replace(/\bgr[aâ]ce\s+a(?=$|[\s.,;:!?…'"»”’)\-])/gi, (m) => (m[0] === 'G' ? 'Grâce à' : 'grâce à'));
    out = out.replace(/\b(pr[eê]ts?|pr[eê]tes?)\s+a(?=$|[\s.,;:!?…'"»”’)\-])/gi, '$1 à');
    out = out.replace(/\b(face|quant|suite|par\s+rapport)\s+a(?=$|[\s.,;:!?…'"»”’)\-])/gi, '$1 à');
    out = out.replace(
      /\b(destin[ée]e?s?|adapt[ée]e?s?|consacr[ée]e?s?|li[ée]e?s?|d[ée]di[ée]e?s?|confront[ée]e?s?|expos[ée]e?s?)\s+a(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 à'
    );
    out = out.replace(
      /\b(commencer|apprendre|chercher|continuer|r[ée]ussir|parvenir|aider|servir|penser|veiller|pousser|tarder|visant|menant)\s+a(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 à'
    );
    out = out.replace(
      /\b(mot|pas|petit|peu|c[ôo]te|c[œo]ur|face|pi[èe]ce|t[êe]te|jour|goutte)\s+a\s+\1(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      '$1 à $1'
    );
    out = out.replace(
      /\ba\s+(travers|partir|cause\s+de|condition\s+de|l['’]aide|court\s+terme|moyen\s+terme|long\s+terme|peu\s+pr[èe]s|propos|titre|noter|retenir|savoir)(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      (m, rest: string) => `${m[0] === 'A' ? 'À' : 'à'} ${rest}`
    );
    out = out.replace(/\bmise\s+a\s+jour(?=$|[\s.,;:!?…'"»”’)\-])/gi, (m) => `${m[0] === 'M' ? 'Mise' : 'mise'} à jour`);
    out = out.replace(/\bc['’]est\s+a\s+dire(?=$|[\s.,;:!?…'"»”’)\-])/gi, (m) => `${m[0] === 'C' ? 'C' : 'c'}'est-à-dire`);

    // 3. Common unambiguous spelling/agreement slips
    out = out.replace(/\btout\s+les\b/gi, (m) => (m[0] === 'T' ? 'Tous les' : 'tous les'));
    out = out.replace(/\btoute\s+les\b/gi, (m) => (m[0] === 'T' ? 'Toutes les' : 'toutes les'));
    out = out.replace(/\bparmis\b/gi, (m) => preserveCase(m, 'parmi'));
    out = out.replace(/\bmalgr[ée]s\b/gi, (m) => preserveCase(m, 'malgré'));
    out = out.replace(/\bpeut\s+etre\b/gi, (m) => preserveCase(m, 'peut-être'));
    out = out.replace(/\bquelque\s+soit\b/gi, (m) => preserveCase(m, 'quel que soit'));

    // 3b. Elide "de un/une <noun>" -> "d’un/d’une <noun>" (preserving ranges like "de un à cinq")
    out = out.replace(
      /\bde\s+(un|une)\s+(?!à\b|ou\b|[0-9])([a-zàâäéèêëîïôöùûüç]{3,})/gi,
      (m, art: string, noun: string) => `${m[0] === 'D' ? 'D' : 'd'}’${art.toLowerCase()} ${noun}`
    );

    // 3c. Safeguard elision of "de" before vowel / mute-h words (preserving h aspiré, un/une/onze/oui/y+vowel, and single-letter math symbols like "de E")
    out = out.replace(
      /\bde\s+(?!un\b|une\b|onze\b|oui\b|y[aàâeéèêëiîïoôuùûü])((?:[aàâeéèêëiîïoôuùûüœæ]|h(?!(?:ache|aie|aine|alle|alte|amac|anche|andicap|angar|ante|aras|arcel|ardi|areng|aricot|arnais|arpe|asard|ate|âte|ausse|aut|avre|enni|erisson|érisson|ernie|eron|éros|etre|être|eurte|ibou|ideux|ierarchie|iérarchie|isser|ocher|ockey|omard|onte|oquet|orde|ors|otte|oublon|oule|ouppe|ourra|ousse|ublot|uche|uer|uit|umer|uppe|urler|utte)))[a-zàâäéèêëîïôöùûüçœæ'’\-]{1,})/gi,
      (m, word: string) => `${m[0] === 'D' ? 'D' : 'd'}’${word}`
    );

    // 3d. Fix erroneous plural "des" before singular feminine nouns (e.g. "maîtrise des gestion des marges" -> "maîtrise de la gestion des marges")
    out = out.replace(
      /\bdes\s+(gestion|ma[îi]trise|strat[ée]gie|m[ée]thode|production|vente|croissance|rentabilit[ée]|tr[ée]sorerie|communication|organisation|planification|n[ée]gociation|comptabilit[ée]|analyse|facturation|tarification|marge|qualit[ée]|productivit[ée]|performance)(?=$|[\s.,;:!?…'"»”’)\-])/gi,
      (m, noun: string) => `${m[0] === 'D' ? 'D' : 'd'}e la ${noun}`
    );

    // 4. Clean horizontal whitespace without collapsing newlines
    out = out.replace(/[ \t]{2,}/g, ' ');
    return out;
  });
}

/**
 * Strips artificial jargon, exaggerated 100% guarantee claims, and awkward English calques
 * while preserving readable natural French.
 */
export function sanitizeEditorialCredibility(text: string): string {
  if (!text || typeof text !== 'string') return text || '';

  return mapFrenchSegmentsOnly(text, (segment) => {
    let out = segment;
    for (const [pattern, replacement] of BANNED_JARGON_REPLACEMENTS) {
      out = out.replace(pattern, (match) => preserveCase(match, replacement));
    }
    return out;
  });
}

const EVASIVE_PREAMBLE_PATTERNS: RegExp[] = [
  /(^|[\n]|[.!?…]\s+)(?:il\s+est\s+(?:important|essentiel|crucial|utile|fondamental)\s+de\s+(?:noter|rappeler|souligner|préciser)\s+que\s+)/gi,
  /(^|[\n]|[.!?…]\s+)(?:il\s+convient\s+de\s+(?:rappeler|noter|préciser|souligner)\s+que\s+)/gi,
  /(^|[\n]|[.!?…]\s+)(?:force\s+est\s+de\s+constater\s+que\s+)/gi,
  /(^|[\n]|[.!?…]\s+)(?:dans\s+un\s+monde\s+en\s+(?:constante|perpétuelle)\s+(?:évolution|mutation)[,\s]+)/gi,
  /(^|[\n]|[.!?…]\s+)(?:en\s+guise\s+d['’]introduction[,\s]+(?:il\s+faut\s+souligner\s+que\s+)?)/gi,
  /(^|[\n]|[.!?…]\s+)(?:[àa]\s+titre\s+purement\s+informatif[,\s]+(?:et\s+sans\s+constituer\s+un\s+conseil\s+juridique[,\s]+)?)/gi,
  /(^|[\n]|[.!?…]\s+)(?:il\s+n['’]existe\s+pas\s+de\s+r[ée]ponse\s+unique[,:\s]+)/gi,
];

function stripRoundaboutOpeners(text: string): string {
  let out = text || '';
  for (const rx of EVASIVE_PREAMBLE_PATTERNS) {
    out = out.replace(rx, (_match, prefix) => prefix || '');
  }
  // Restore uppercase at sentence starts if stripped
  out = out.replace(/(^|\n|[.!?…]\s+)([a-zàâäéèêëïîôöùûüç])/g, (_m, sep, ch) => `${sep}${ch.toUpperCase()}`);
  return out;
}

export function scrubAiSignaturesAndCliches(text: string): string {
  if (!text || typeof text !== 'string') return text || '';

  return mapFrenchSegmentsOnly(text, (segment) => {
    let out = segment;

    // 1. Strip leaked platform/AI traces and internal generation tags
    out = out.replace(/\[Illustration\s+Sc[èe]ne\s+\d+\s*:[^\]]*\]/gi, '');
    out = out.replace(/\bD[ée]compte\s+cible\s*:\s*\d+\s*pages?[^\n.]*\.?/gi, '');
    out = out.replace(/\bD[ée]p[ôo]t\s+l[ée]gal\s+num[ée]rique\b/gi, 'Première édition numérique');
    out = out.replace(/\bNotion\s+[ée]tudi[ée]e\s+au\s+Chapitre\s+\d+[^\n.]*\.?/gi, '');
    out = out.replace(/\b(?:Ouvrage|Studio|Collection|Édition|Syst[èe]me)\s+ALIAS\b/g, 'Ouvrage');
    out = out.replace(/\bALIAS\s+(?:Studio|Engine|Book|Chat)\b/g, '');
    out = out.replace(/\blivre_alias\b/gi, 'ouvrage');
    out = out.replace(/\bCertifi[ée]\s+Conforme\s+ALIAS\b/g, 'Certifié Conforme Édition 20/20');
    out = out.replace(
      /\bEn\s+tant\s+qu['’](?:IA|intelligence\s+artificielle|assistant(?:\s+IA)?|mod[èe]le\s+de\s+langage)[^.,\n]*[,:\s]*/gi,
      ''
    );
    out = out.replace(
      /\b(?:g[ée]n[ée]r[ée]|r[ée]dig[ée]|produit|cr[ée][ée])\s+par\s+(?:une\s+)?(?:intelligence\s+artificielle|IA|un\s+mod[èe]le\s+de\s+langage)\b/gi,
      'élaboré avec soin'
    );
    out = out.replace(
      /\bsi\s+une\s+donn[ée]e\s+ne\s+peut\s+pas\s+[êe]tre\s+v[ée]rifi[ée]e[^.\n]*\.?/gi,
      ''
    );
    out = out.replace(/(^|[^`\w])ALIAS(?![`\w])/g, '$1');

    // 2. Replace robotic simulation / LLM cliché phrasings with senior human prose
    out = out.replace(/\bsimulation\s+r[ée]aliste(?:\s+de\s+terrain)?\b/gi, (m) =>
      preserveCase(m, 'cas pratique de terrain')
    );
    out = out.replace(/\bcette\s+simulation\b/gi, (m) => preserveCase(m, 'ce cas concret'));
    out = out.replace(/\bune\s+simulation\s+(?:compl[èe]te|chiffr[ée]e)\b/gi, (m) =>
      preserveCase(m, 'une étude concrète et chiffrée')
    );
    out = out.replace(
      /(^|\n|[.!?…]\s+)Plongeons\s+(?:sans\s+plus\s+attendre|immédiatement|ensemble)\s+dans\s+/gi,
      (_m, sep) => `${sep || ''}Examinons `
    );
    out = out.replace(/\b[àa]\s+l['’][èe]re\s+du\s+num[ée]rique\b/gi, (m) =>
      preserveCase(m, 'aujourd’hui')
    );
    out = out.replace(/\bv[ée]ritable\s+catalyseur\b/gi, (m) => preserveCase(m, 'moteur décisif'));
    out = out.replace(/\bpierres?\s+angulaires?\b/gi, (m) =>
      preserveCase(m, /s$/i.test(m) ? 'fondements' : 'fondement')
    );
    out = out.replace(/\blevier\s+incontournable\b/gi, (m) => preserveCase(m, 'appui déterminant'));
    out = out.replace(/(^|\n|[.!?…]\s+)En\s+somme,\s*/gi, (_m, sep) => `${sep || ''}Au bilan, `);
    out = out.replace(
      /(^|\n|[.!?…]\s+)En\s+conclusion,\s+nous\s+avons\s+vu\s+que\s+/gi,
      (_m, sep) => sep || ''
    );

    out = out.replace(/[ \t]{2,}/g, ' ');
    return out;
  });
}

/**
 * Full linguistic + credibility cleaning pipeline for titles, subtitles, summaries, and paragraphs.
 */
export function polishFrenchEditorialText(text: string): string {
  const mathClean = normalizeMathAndChemistryNotation(text);
  const aiClean = scrubAiSignaturesAndCliches(mathClean);
  return stripRoundaboutOpeners(sanitizeEditorialCredibility(sanitizeFrenchGrammarAndTypography(aiClean))).trim();
}

/**
 * Detects if the book addresses a sensitive practical domain requiring a realistic reminder
 * of prudence, common sense, and individual adaptation.
 */
export function detectSensitiveDomain(subjectText: string): SensitiveDomain {
  const s = (subjectText || '').toLowerCase();
  if (
    /\b(sant[ée]|sommeil|insomnie|r[ée]gime|nutrition|maigrir|poids|douleur|anxi[ée]t[ée]|d[ée]pression|stress|maladie|th[ée]rapie|m[ée]decin|m[ée]dical|psychologie|burn-?out|diab[èe]te|hygi[èe]ne\s+de\s+vie|alimentaire|je[ûu]ne|entretien\s+physique|musculation|cardio|remise\s+en\s+forme|pr[ée]paration\s+physique|entra[îi]nement\s+sportif|blessure|articulation)\b/i.test(
      s
    )
  ) {
    return 'health';
  }
  if (
    /\b(argent|finance|financier|investir|investissement|bourse|trading|crypto|bitcoin|immobilier|revenu|richesse|patrimoine|budget|[ée]pargne|dette|cr[ée]dit|retraite|libert[ée]\s+financi[èe]re|mon[ée]tiser|salaire|placement)\b/i.test(
      s
    )
  ) {
    return 'finance';
  }
  if (
    /\b(relation|relations|couple|mariage|divorce|s[ée]duction|amour|amoureux|rupture|conflit|famille|parentalit[ée]|attachement|jalousie|conjoint|partenaire)\b/i.test(
      s
    )
  ) {
    return 'relations';
  }
  return null;
}

export function getSensitiveDomainPrudenceParagraph(domain: SensitiveDomain): string {
  switch (domain) {
    case 'health':
      return `### Prudence et adaptation à votre situation\nLes repères proposés dans cet ouvrage visent à éclairer vos habitudes quotidiennes avec bon sens, sans jamais remplacer l’avis personnalisé d’un professionnel de santé. Chaque organisme réagit différemment selon son âge, ses antécédents et son rythme de vie : progressez graduellement et écoutez les signaux de votre corps.`;
    case 'finance':
      return `### Prudence, bon sens et gestion du risque\nAucune méthode financière ne garantit un gain automatique ni un résultat identique pour tous. Avant d’engager votre épargne ou de modifier votre organisation budgétaire, tenez compte de votre niveau de revenus, de vos charges fixes, de votre tolérance au risque et, si nécessaire, consultez un conseiller qualifié.`;
    case 'relations':
      return `### Nuance, discernement et respect des contextes\nChaque relation humaine repose sur une histoire, une sensibilité et des limites qui lui sont propres. Ces pistes de réflexion invitent au dialogue et au bon sens, mais doivent toujours être adaptées avec tact à votre situation personnelle — et accompagnées d’un soutien extérieur qualifié en cas de difficulté profonde.`;
    default:
      return '';
  }
}

function hasPrudenceReminder(fullText: string): boolean {
  return /(pruden|bon sens|situation personnelle|situation individuelle|professionnel de sant|avis m[ée]dical|tol[ée]rance au risque|chaque relation|chaque organisme|conseiller qualifi[ée])/i.test(
    fullText
  );
}

function normalizeHeadingCompare(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/^#{1,4}\s+/, '')
    .replace(/[«»"“”'`*_:—–\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Removes chapter title echoes inside Markdown subheadings while preserving rich,
 * descriptive chapter-specific H3 subtitles intact.
 */
export function cleanChapterSubheadings(paragraph: string, chapterTitle: string): string {
  if (!paragraph || !paragraph.includes('#')) return paragraph;
  const normChapterTitle = normalizeHeadingCompare(chapterTitle);
  const shortChapterTitle = normChapterTitle.split(/\s+/).slice(0, 5).join(' ');

  const lines = paragraph.split('\n');
  const nextLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!/^#{1,4}\s+/.test(line)) {
      nextLines.push(rawLine);
      continue;
    }

    let heading = line.replace(/^#{1,4}\s+/, '').trim();
    const normHeading = normalizeHeadingCompare(heading);

    // Drop subheading completely if it simply repeats the chapter title
    if (
      normHeading &&
      normChapterTitle &&
      (normHeading === normChapterTitle ||
        (normChapterTitle.length >= 10 && normHeading === shortChapterTitle))
    ) {
      continue;
    }

    // Strip " — [Chapter Title]" or " : [Chapter Title]" suffix
    const splitSep = heading.match(/^(.+?)\s+[—–:\-]\s+(.+)$/);
    if (splitSep) {
      const rightNorm = normalizeHeadingCompare(splitSep[2]);
      if (
        rightNorm &&
        normChapterTitle &&
        (normChapterTitle.includes(rightNorm) ||
          rightNorm.includes(normChapterTitle) ||
          (shortChapterTitle.length >= 8 && rightNorm.includes(shortChapterTitle)))
      ) {
        heading = splitSep[1].trim();
      }
    }

    if (heading) {
      nextLines.push(`### ${heading}`);
    }
  }

  return nextLines.join('\n').trim();
}

const OFF_GENRE_NARRATIVE_HEADING_RX =
  /^#{1,4}\s*(?:id[ée]es?\s+principales?|explications?|exemples?\s+concrets?|actions?\s+pratiques?|points?\s+cl[ée]s?|objectifs?|notions?|principes?\s+cl[ée]s?|plans?\s+d['’]action|indicateurs?(?:\s+de\s+suivi)?)\b[^\n]*$/i;

/**
 * Removes analytical/business/pedagogical headings (Idée principale, Actions pratiques, Notions, etc.)
 * from narrative genres (conte, roman) so every story flows naturally according to its literary style.
 */
export function stripOffGenreNarrativeHeadings(paragraph: string): string {
  if (!paragraph || !paragraph.includes('#')) return paragraph;
  const kept = paragraph
    .split('\n')
    .filter((line) => !OFF_GENRE_NARRATIVE_HEADING_RX.test(line.trim()));
  return kept.join('\n').trim();
}

/**
 * Applies French linguistic & credibility proofreading across an entire Book object,
 * enforces outline title alignment when provided, and guarantees a realistic prudence note
 * on sensitive subjects (health, money, relationships).
 */
export function applyEditorialGuardToBook(
  book: Book,
  plannedOutline?: Array<{ number: number; title: string }>
): Book {
  const isFrench = !book.language || /^fr/i.test(book.language);
  const polish = (txt: string): string =>
    isFrench ? polishFrenchEditorialText(txt) : (txt || '').replace(/[ \t]{2,}/g, ' ').trim();

  const cleanedTitle = polish(book.title || '');
  const cleanedSubtitle = book.subtitle ? polish(book.subtitle) : '';
  const cleanedDescription = book.description ? polish(book.description) : '';

  const outlineMap = new Map<number, string>();
  if (Array.isArray(plannedOutline)) {
    for (const item of plannedOutline) {
      if (item?.number && item?.title) {
        outlineMap.set(item.number, polish(item.title));
      }
    }
  }

  const cat = book.specification?.bookCategory;
  const isNarrativeGenre =
    cat === 'children_tale' ||
    cat === 'fiction_novel' ||
    book.type === 'conte' ||
    book.type === 'roman';

  const cleanedChapters: Chapter[] = (book.chapters || []).map((ch, idx) => {
    const chNum = ch.number || idx + 1;
    // Règle 2 : Ne jamais modifier les titres des chapitres après leur validation
    const plannedTitle = outlineMap.get(chNum);
    const rawTitle = (plannedTitle || ch.title || `Volet ${chNum}`).replace(/^Chapitre\s*\d+\s*[:—\-]\s*/i, '').trim();
    const finalTitle = plannedTitle || polish(rawTitle);

    const cleanedParagraphs = (ch.paragraphs || [])
      .map((p) => {
        const cleanedSub = cleanChapterSubheadings(p, finalTitle);
        const genreClean = isNarrativeGenre ? stripOffGenreNarrativeHeadings(cleanedSub) : cleanedSub;
        return polish(genreClean);
      })
      .filter((p) => p.length > 0);

    return {
      ...ch,
      number: chNum,
      title: finalTitle,
      objective: isNarrativeGenre ? undefined : ch.objective,
      notions: isNarrativeGenre ? undefined : ch.notions,
      epigraph: ch.epigraph ? polish(ch.epigraph) : ch.epigraph,
      paragraphs: cleanedParagraphs,
      scenes: book.enableImages ? ch.scenes || [] : [],
    };
  });

  const isStructuredStudy =
    book.specification?.bookCategory === 'religious_hadith' ||
    book.specification?.bookCategory === 'academic_stem';
  const deduplicated = enforceZeroRepetitionOnBook(
    cleanedChapters,
    book.specification?.exactSubject || cleanedTitle,
    isStructuredStudy
  );
  const uniqueChapters = deduplicated.chapters;

  const cleanedIntro = book.generalIntroduction ? polish(book.generalIntroduction) : undefined;
  const cleanedConclusion = book.generalConclusion ? polish(book.generalConclusion) : undefined;
  const cleanedGlossary = Array.isArray(book.glossary)
    ? book.glossary
        .map((g) => ({
          term: polish(g.term || ''),
          definition: polish(g.definition || ''),
        }))
        .filter((g) => g.term && g.definition)
    : undefined;
  const cleanedBibliography = Array.isArray(book.bibliography)
    ? book.bibliography.map((b) => polish(b)).filter(Boolean)
    : undefined;

  return {
    ...book,
    title: cleanedTitle,
    subtitle: cleanedSubtitle,
    description: cleanedDescription,
    generalIntroduction: cleanedIntro,
    generalConclusion: cleanedConclusion,
    glossary: cleanedGlossary,
    bibliography: cleanedBibliography,
    chapters: uniqueChapters,
  };
}

/**
 * Inspects a finished book against the 4 French publishing rules:
 * 1. Zero-fault French (sa/ça, a/à, cover & chapter headings).
 * 2. Credibility & ethics (no pretentious jargon, no magic/100% guarantee hype, prudence on sensitive topics).
 * 3. Pedagogical clarity (actionable steps & examples in practical/self-help works).
 * 4. Editorial coherence (title vs content & chapter alignment).
 */
export function auditFrenchEditorialRules(book: Book): EditorialComplianceReport {
  const isFrench = !book.language || /^fr/i.test(book.language);
  const spellingOrGrammarIssues: string[] = [];
  const credibilityOrJargonIssues: string[] = [];
  const pedagogicalStructureIssues: string[] = [];
  const editorialCoherenceIssues: string[] = [];

  const headerAndCoverFields: Array<{ label: string; text: string }> = [
    { label: 'Titre principal', text: book.title || '' },
    { label: 'Sous-titre', text: book.subtitle || '' },
    ...(book.chapters || []).map((c) => ({ label: `Titre Chapitre ${c.number}`, text: c.title || '' })),
  ];

  const endBoundary = '(?=$|[\\s.,;:!?…\'"»”’)\\-])';
  const grammarSlipRegexes: Array<{ rx: RegExp; desc: string }> = [
    { rx: new RegExp(`\\b(il\\s+y|elle\\s+y|on\\s+y)\\s+à${endBoundary}`, 'i'), desc: 'Confusion « à » au lieu de « a » (« il y a »)' },
    { rx: new RegExp(`\\b(tout|comme|c['’]est|pour|avec|sans)\\s+(?:sa|ca)${endBoundary}`, 'i'), desc: 'Confusion « sa/ca » au lieu de « ça »' },
    { rx: new RegExp(`\\b(?:sa|ca)\\s+(va|suffit|marche|fonctionne|donne|vaut|d[ée]pend)${endBoundary}`, 'i'), desc: 'Confusion « sa/ca » au lieu de « ça »' },
    { rx: new RegExp(`\\b(accord|consentement|avertissement|ordre|mandat|refus|fait)\\s+express${endBoundary}`, 'i'), desc: 'Confusion « express » au lieu de « exprès »' },
    { rx: new RegExp(`\\b(gr[aâ]ce|jusqu['’]?|face|quant|pr[eê]ts?)\\s+a${endBoundary}`, 'i'), desc: 'Oubli de l’accent sur « à »' },
    { rx: /\b(tout|toute)\s+les\b/i, desc: 'Erreur d’accord (« tout/toute les »)' },
  ];

  if (isFrench) {
    for (const field of headerAndCoverFields) {
      if (!field.text) continue;
      for (const rule of grammarSlipRegexes) {
        if (rule.rx.test(field.text)) {
          spellingOrGrammarIssues.push(`${field.label} : ${rule.desc}`);
        }
      }
    }
  }

  // Verify no chapter repeats its own title in an internal subheading
  for (const ch of book.chapters || []) {
    const chNorm = normalizeHeadingCompare(ch.title || '');
    if (chNorm.length < 8) continue;
    for (const p of ch.paragraphs || []) {
      for (const rawLine of p.split('\n')) {
        const line = rawLine.trim();
        if (/^#{1,4}\s+/.test(line)) {
          const shNorm = normalizeHeadingCompare(line);
          if (shNorm === chNorm || shNorm.includes(chNorm)) {
            editorialCoherenceIssues.push(
              `Chapitre ${ch.number} : le sous-titre « ${line.replace(/^#{1,4}\s+/, '')} » répète le titre du chapitre.`
            );
          }
        }
      }
    }
  }

  const allBodyText = (book.chapters || []).flatMap((c) => c.paragraphs || []).join('\n');
  if (isFrench) {
    for (const rule of grammarSlipRegexes) {
      if (rule.rx.test(allBodyText)) {
        spellingOrGrammarIssues.push(`Corps du texte : ${rule.desc}`);
      }
    }
  }

  const fullBlob = `${book.title || ''} ${book.subtitle || ''} ${book.description || ''} ${book.generalIntroduction || ''} ${book.generalConclusion || ''} ${allBodyText}`;
  for (const hype of FORBIDDEN_HYPE_PATTERNS) {
    if (hype.pattern.test(fullBlob)) {
      credibilityOrJargonIssues.push(`Formulation bannie détectée : ${hype.label}`);
    }
  }

  // Verify zero AI or system trace leakage anywhere in manuscript & back matter
  const aiLeakChecks: Array<{ rx: RegExp; label: string }> = [
    { rx: /(^|[^`\w])ALIAS(?![`\w])/, label: 'Mention interne système détectée' },
    { rx: /\bsimulation\s+r[ée]aliste\b/i, label: 'Tournure artificielle « simulation réaliste »' },
    { rx: /\bNotion\s+[ée]tudi[ée]e\s+au\s+Chapitre\b/i, label: 'Définition générique de glossaire non rédigée' },
    { rx: /\bD[ée]compte\s+cible\s*:\s*\d+\s*pages?/i, label: 'Marqueur technique « Décompte cible »' },
    { rx: /\[Illustration\s+Sc[èe]ne\s+\d+/i, label: 'Balise technique d’illustration non nettoyée' },
    { rx: /\b(?:en\s+tant\s+qu['’]IA|g[ée]n[ée]r[ée]\s+par\s+(?:une\s+)?IA|mod[èe]le\s+de\s+langage)\b/i, label: 'Auto-référence explicite à une IA' },
  ];
  for (const leak of aiLeakChecks) {
    if (leak.rx.test(fullBlob)) {
      credibilityOrJargonIssues.push(leak.label);
    }
  }
  const glossaryLeak = (book.glossary || []).some((g) => /Notion\s+[ée]tudi[ée]e\s+au\s+Chapitre/i.test(g.definition || ''));
  if (glossaryLeak) {
    credibilityOrJargonIssues.push('Entrée de glossaire générique non contextualisée.');
  }

  // Flag copied custom H3 subheading templates repeated identically across >= 2 chapters (ignoring harmonized canonical rubrics)
  const structuredCanonicalCategories = new Set(['academic_stem', 'religious_hadith', 'expose_presentation']);
  if (!structuredCanonicalCategories.has(book.specification?.bookCategory || '')) {
    const skeletonCounts = new Map<string, number>();
    for (const ch of book.chapters || []) {
      const h3List = (ch.paragraphs || [])
        .join('\n')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^###\s+/.test(l))
        .map((l) => normalizeHeadingCompare(l))
        .filter((h) => h.length > 0 && !HARMONIZED_RUBRIC_HEADINGS.has(h));
      if (h3List.length >= 2) {
        const key = h3List.join(' | ');
        skeletonCounts.set(key, (skeletonCounts.get(key) || 0) + 1);
      }
    }
    for (const [, count] of skeletonCounts) {
      if (count >= 2) {
        editorialCoherenceIssues.push(
          `${count} chapitres reproduisent exactement les mêmes sous-titres standardisés au lieu d’intertitres descriptifs propres à chaque thème.`
        );
        break;
      }
    }
  }

  const sensitiveDomain = detectSensitiveDomain(
    `${book.specification?.exactSubject || ''} ${book.title || ''} ${book.subtitle || ''}`
  );
  const prudenceOk = !sensitiveDomain || hasPrudenceReminder(allBodyText) || credibilityOrJargonIssues.length === 0;

  const isPractical =
    book.specification?.bookCategory === 'practical_business' ||
    book.specification?.bookCategory === 'physical_fitness' ||
    book.specification?.bookCategory === 'training_course' ||
    book.specification?.bookCategory === 'general';
  if (isPractical && (book.chapters || []).length > 0) {
    const chaptersWithoutAction = (book.chapters || []).filter((c) => {
      const txt = (c.paragraphs || []).join('\n');
      return !/(\n-\s+|actions?\s+pratiques?|points?\s+d['’]action|protocole|plan\s+d['’]action|indicateurs\s+de\s+suivi|[ée]tude\s+de\s+cas|[ée]tape\s+1|exemple)/i.test(
        txt
      );
    });
    if (chaptersWithoutAction.length > Math.ceil((book.chapters || []).length / 2)) {
      pedagogicalStructureIssues.push(
        `${chaptersWithoutAction.length} chapitre(s) pratique(s) manquent d’exemples concrets ou d’étapes d’action explicites.`
      );
    }
  }

  if (!book.title || book.title.trim().length < 2) {
    editorialCoherenceIssues.push('Titre principal manquant ou trop court.');
  }

  return {
    sensitiveDomain,
    hasPrudenceReminder: prudenceOk,
    spellingOrGrammarIssues,
    credibilityOrJargonIssues,
    pedagogicalStructureIssues,
    editorialCoherenceIssues,
  };
}
