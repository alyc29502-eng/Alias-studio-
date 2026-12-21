import { Book } from '../types/book';

/**
 * Engine 6 (Exercises & Solutions) & Arithmetic/Factual Verification Helper
 * Checks that STEM exercises include structured step-by-step solutions
 * (Données, Formule utilisée, Méthode, Calculs intermédiaires, Résultat final + Unité, Vérification)
 * and verifies mathematical consistency on business case studies & numerical claims.
 */

export interface ExerciseAndFactAuditResult {
  passed: boolean;
  errors: string[];
  warnings: string[];
  failingChapters: number[];
}

const UNVERIFIED_FABRICATION_PATTERNS: Array<{ rx: RegExp; label: string }> = [
  {
    rx: /\bselon\s+une\s+[ée]tude\s+(?:interne|confidentielle|secr[èe]te|r[ée]cente\s+anonyme)\b/i,
    label: 'référence vague à une étude non identifiable (« étude interne / anonyme »)',
  },
  {
    rx: /\b100\s*%\s+des\s+(?:clients|utilisateurs|lecteurs|entreprises|cas)\b/i,
    label: 'affirmation statistique absolue non vérifiable (« 100 % des clients/cas »)',
  },
  {
    rx: /\b(?:sans\s+aucune\s+erreur|exactitude\s+absolue\s+garantie|jamais\s+d['’][ée]chec)\b/i,
    label: 'assertion dogmatique contraire à la prudence scientifique ou factuelle',
  },
];

function normalizeNumericToken(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function auditStemExercisesAndCalculations(book: Book): ExerciseAndFactAuditResult {
  if (book.isVerbatimUserText) {
    return { passed: true, errors: [], warnings: [], failingChapters: [] };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const failingChapters = new Set<number>();
  const category = book.specification?.bookCategory;
  const isStem = category === 'academic_stem' || category === 'science_tech';
  const isBusinessLaunch = Boolean(book.specification?.isBusinessLaunch);

  const chapters = book.chapters || [];

  for (const ch of chapters) {
    const chText = (ch.paragraphs || []).join('\n');

    // 1. Check for fabricated/dogmatic statistical assertions
    for (const { rx, label } of UNVERIFIED_FABRICATION_PATTERNS) {
      if (rx.test(chText)) {
        errors.push(`Chapitre ${ch.number} (« ${ch.title} ») : ${label}.`);
        failingChapters.add(ch.number);
      }
    }

    // 2. STEM Chapters: Verify exercise & detailed correction completeness
    if (isStem) {
      const hasExerciseSection =
        /exercice|application\s+type|probl[èe]me\s+r[ée]solu|application\s+(?:num[ée]rique|chiffr[ée]e|synth[ée]tique)|[ée]tude\s+de\s+cas/i.test(
          chText
        );

      if (!hasExerciseSection) {
        errors.push(
          `Chapitre ${ch.number} (« ${ch.title} ») : aucun exercice d'application ou problème résolu trouvé dans ce chapitre scientifique.`
        );
        failingChapters.add(ch.number);
        continue;
      }

      // Check that the solution isn't just "Réponse : 12" with zero formula/intermediate steps
      const bareAnswerOnlyRx =
        /(?:correction|solution|r[ée]ponse)\s*[:\-]\s*[-+]?\d+(?:[.,]\d+)?\s*(?:[a-zA-Z°Ωµ/%·²³⁻⁰¹⁴⁵⁶⁷⁸⁹]+)?\s*$/im;
      const hasFormulaOrCalculation =
        /[=≈]|formule|calcul|donn[ée]es|m[ée]thode|substitution|application\s+num[ée]rique|\//i.test(
          chText
        );
      if (bareAnswerOnlyRx.test(chText) && !hasFormulaOrCalculation) {
        errors.push(
          `Chapitre ${ch.number} (« ${ch.title} ») : correction incomplète (résultat final seul sans données, formule ni calculs intermédiaires).`
        );
        failingChapters.add(ch.number);
      }

      // Check structured 6-element pedagogical solution components
      const hasData = /donn[ée]es|soit\s+[a-zA-Z]|avec\s+[a-zA-Z0-9]|valeurs?\s+initiales?|on\s+donne|masse\s+m\s*=|vitesse|longueur|dur[ée]e|angle/i.test(chText);
      const hasFormula = /formule|loi\s+de|relation|équation|[a-zA-ZΔωλνΦEFPvma]\s*=\s*[^=\n]{2,}/i.test(chText);
      const hasMethodOrSteps = /m[ée]thode|calculs?\s+interm[ée]diaires?|d['’]o[ùu]|soit\s*:/i.test(chText);
      const hasResultAndUnit =
        /(?:r[ée]sultat\s+final|soit|donc|on\s+obtient|vaut)\s*[:\s]*[^.\n]*?(?:\d+[.,]?\d*\s*(?:m·s|m\/s|m|km|s|kg|N|J|W|Hz|rad|eV|V|A|Ω|%|mol|K|°C|°|ans|mm|nm|mJ|cm⁻¹|g|L)|sans\s+unit[ée]|dimensionless|sp²|sp³|\(2[RS]\)|alc[èe]ne)/i.test(
          chText
        );
      const hasCoherenceCheck =
        /v[ée]rification|coh[ée]rence|homog[èe]n|ordre\s+de\s+grandeur|dimensionnel|crit[èe]re|diagnostic|contr[ôo]le|stabilité|plausible/i.test(
          chText
        );

      const missingParts: string[] = [];
      if (!hasData) missingParts.push('données initiales');
      if (!hasFormula) missingParts.push('formule utilisée');
      if (!hasMethodOrSteps) missingParts.push('méthode / calculs intermédiaires');
      if (!hasResultAndUnit) missingParts.push('résultat chiffré avec unité');
      if (!hasCoherenceCheck) missingParts.push('vérification de cohérence');

      if (missingParts.length >= 2) {
        errors.push(
          `Chapitre ${ch.number} (« ${ch.title} ») : correction d'exercice incomplète (${missingParts.join(', ')} manquant(s)).`
        );
        failingChapters.add(ch.number);
      } else if (missingParts.length === 1) {
        warnings.push(
          `Chapitre ${ch.number} : penser à expliciter « ${missingParts[0]} » dans la correction.`
        );
      }
    }

    // 3. Business Launch Case Study Arithmetic Coherence (CA - coûts ≈ marge nette)
    if (isBusinessLaunch) {
      const caMatch = chText.match(
        /(?:chiffre\s+d['’]affaires|CA(?:\s+brut|\s+mensuel)?)\s*(?:de|:|=)?\s*([\d\s]{2,10}(?:[.,]\d+)?)\s*(?:€|euros?|\$|USD|FCFA)/i
      );
      const costsMatch = chText.match(
        /(?:co[ûu]ts?(?:\s+totaux|\s+variables|\s+directs)?|charges?(?:\s+totales)?|d[ée]penses?)\s*(?:de|:|=)?\s*([\d\s]{1,10}(?:[.,]\d+)?)\s*(?:€|euros?|\$|USD|FCFA)/i
      );
      const marginMatch = chText.match(
        /(?:marge\s+nette|b[ée]n[ée]fice\s+net|r[ée]sultat\s+net)\s*(?:de|:|=)?\s*([\d\s]{1,10}(?:[.,]\d+)?)\s*(?:€|euros?|\$|USD|FCFA)/i
      );

      if (caMatch && costsMatch && marginMatch) {
        const ca = normalizeNumericToken(caMatch[1]);
        const costs = normalizeNumericToken(costsMatch[1]);
        const margin = normalizeNumericToken(marginMatch[1]);

        if (ca !== null && costs !== null && margin !== null && ca > 0) {
          const expected = ca - costs;
          const diff = Math.abs(expected - margin);
          const tolerance = Math.max(15, ca * 0.12);
          if (diff > tolerance) {
            errors.push(
              `Chapitre ${ch.number} (« ${ch.title} ») : incohérence arithmétique dans l'étude de cas (CA ${ca} − Coûts ${costs} = ${expected}, mais Marge nette affichée = ${margin}).`
            );
            failingChapters.add(ch.number);
          }
        }
      }
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    failingChapters: Array.from(failingChapters),
  };
}
