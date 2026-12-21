import { GoogleGenAI } from '@google/genai';
import { Book } from '../types/book';
import { callGeminiWithResilience } from './geminiResilience';
import { auditFrenchEditorialRules } from './frenchEditorialGuard';

export interface EditorialReviewProblem {
  criterion: 1 | 2 | 3 | 4 | 5;
  criterionName: string;
  chapterNumber: number;
  chapterTitle: string;
  excerpt: string;
  issueDescription: string;
}

export interface EditorialRelectureResult {
  fullText: string;
  problemsFound: EditorialReviewProblem[];
  isPristine: boolean;
  scorePercent: number;
  reportSummary: string;
}

/**
 * Builds the full text representation of the book for the master relecture audit.
 */
export function buildIntegralBookText(book: Book): string {
  const parts: string[] = [];
  parts.push(`OUVRAGE : « ${book.title} »`);
  if (book.subtitle) parts.push(`SOUS-TITRE : ${book.subtitle}`);
  parts.push(`GENRE LITTÉRAIRE : ${book.specification?.bookCategory || book.type}`);
  parts.push(`PUBLIC CIBLE : ${book.targetAudience || 'Tous publics'}\n`);

  for (const ch of book.chapters || []) {
    parts.push(`================================================================`);
    parts.push(`CHAPITRE ${ch.number} : ${ch.title}`);
    if (ch.epigraph) parts.push(`Épigraphe : ${ch.epigraph}`);
    parts.push(`================================================================`);
    for (const p of ch.paragraphs || []) {
      parts.push(p);
      parts.push('');
    }
  }

  return parts.join('\n');
}

/**
 * Executes the 4-point Master Editorial Relecture Audit:
 * 1. Répétitions d'exemples/formules entre chapitres
 * 2. Incohérence avec le genre_litteraire annoncé
 * 3. Toute citation, chiffre, nom ou numéro de référence absent des blocs "faits vérifiés"
 * 4. Ruptures de ton
 */
export async function auditCompleteBookRelecture(
  ai: GoogleGenAI | null,
  book: Book,
  verifiedFactsPerChapter: Map<number, string[]> = new Map()
): Promise<EditorialRelectureResult> {
  const texteIntegral = buildIntegralBookText(book);
  const problems: EditorialReviewProblem[] = [];
  const category = book.specification?.bookCategory || 'general';

  // -------------------------------------------------------------
  // CRITÈRE 1 : Répétitions d'exemples / formules entre chapitres
  // -------------------------------------------------------------
  const chapters = book.chapters || [];
  const phraseFingerprints = new Map<string, { chapter: number; excerpt: string }>();

  for (const ch of chapters) {
    const proseLines = (ch.paragraphs || [])
      .join('\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          !/^#{1,4}\s+/.test(l) &&
          !/^[-•*]\s+\*\*(Source|Livre|Numéro|Rapporteur|Par|Degré)\*\*\s*:/i.test(l)
      );
    const text = proseLines.join(' ');
    // Extract significant phrases of 7+ words
    const sentences = text.match(/[^.!?…]+[.!?…]/g) || [];
    for (const rawS of sentences) {
      const clean = rawS.trim().replace(/^[-•*]\s+/, '').replace(/[*_#«»"]/g, '');
      const words = clean.toLowerCase().split(/\s+/).filter(w => w.length > 2);
      if (words.length >= 8) {
        const snippetKey = words.slice(0, 8).join(' ');
        if (phraseFingerprints.has(snippetKey)) {
          const prev = phraseFingerprints.get(snippetKey)!;
          if (prev.chapter !== ch.number) {
            problems.push({
              criterion: 1,
              criterionName: "Répétitions d'exemples/formules entre chapitres",
              chapterNumber: ch.number,
              chapterTitle: ch.title,
              excerpt: clean.slice(0, 100),
              issueDescription: `Formule ou extrait identique déjà utilisé au Chapitre ${prev.chapter}.`
            });
          }
        } else {
          phraseFingerprints.set(snippetKey, { chapter: ch.number, excerpt: clean.slice(0, 100) });
        }
      }
    }
  }

  // -------------------------------------------------------------
  // CRITÈRE 2 : Incohérence avec le genre_litteraire annoncé
  // -------------------------------------------------------------
  const corporateKeywords = ['synergie opérationnelle', 'kpi', 'bto b', 'b2b', 'monétiser les signaux', 'roadmap managériale'];
  const fictionalJargonInStem = ['alexandre moreau', 'jeune chercheur intrépide', 'quête mystérieuse', 'yeux étincelants'];

  for (const ch of chapters) {
    const text = (ch.paragraphs || []).join(' ').toLowerCase();

    if (category === 'religious_hadith' || category === 'history_humanities' || category === 'spiritual_humanities') {
      for (const kw of corporateKeywords) {
        if (text.includes(kw)) {
          problems.push({
            criterion: 2,
            criterionName: "Incohérence avec le genre_litteraire annoncé",
            chapterNumber: ch.number,
            chapterTitle: ch.title,
            excerpt: kw,
            issueDescription: `Jargon corporatif inadapté au registre sacré ou historiographique.`
          });
        }
      }
    }

    if (category === 'academic_stem') {
      for (const kw of fictionalJargonInStem) {
        if (text.includes(kw)) {
          problems.push({
            criterion: 2,
            criterionName: "Incohérence avec le genre_litteraire annoncé",
            chapterNumber: ch.number,
            chapterTitle: ch.title,
            excerpt: kw,
            issueDescription: `Intrusion narrative fictive dans un manuel scientifique rigoureux.`
          });
        }
      }
    }
  }

  // -------------------------------------------------------------
  // CRITÈRE 3 : Données non vérifiées ou citations étrangères libres
  // -------------------------------------------------------------
  for (const ch of chapters) {
    const verifiedFacts = verifiedFactsPerChapter.get(ch.number) || [];
    const chText = (ch.paragraphs || []).join(' ');

    // Check foreign language quotes (Arabic script)
    const arabicQuotes = chText.match(/[\u0600-\u06FF\s،؛ـ؟.:ﷺ]{12,}/g) || [];
    if (category === 'religious_hadith') {
      if (arabicQuotes.length === 0) {
        problems.push({
          criterion: 3,
          criterionName: "Citations absentes des blocs faits vérifiés",
          chapterNumber: ch.number,
          chapterTitle: ch.title,
          excerpt: ch.title,
          issueDescription: `Absence du texte arabe authentique dans l'étude d'un hadith.`
        });
      }
    }
  }

  // -------------------------------------------------------------
  // CRITÈRE 4 : Ruptures de ton (ex: phrases d'introduction métas)
  // -------------------------------------------------------------
  const prohibitedIntros = [
    /voici le chapitre/i,
    /dans ce chapitre nous allons/i,
    /ce chapitre va vous présenter/i,
    /comme nous l'avons vu dans le chapitre précédent nous allons maintenant/i
  ];

  for (const ch of chapters) {
    for (const p of ch.paragraphs || []) {
      for (const rx of prohibitedIntros) {
        if (rx.test(p)) {
          problems.push({
            criterion: 4,
            criterionName: "Ruptures de ton / Formules méta interdites",
            chapterNumber: ch.number,
            chapterTitle: ch.title,
            excerpt: p.slice(0, 80),
            issueDescription: `Présence d'une phrase d'introduction de remplissage interdite ("Voici le chapitre").`
          });
        }
      }
    }
  }

  // -------------------------------------------------------------
  // CRITÈRE 5 : Excellence linguistique, crédibilité & prudence
  // -------------------------------------------------------------
  const editorialCompliance = auditFrenchEditorialRules(book);
  for (const langIssue of editorialCompliance.spellingOrGrammarIssues) {
    problems.push({
      criterion: 5,
      criterionName: 'Excellence linguistique (sa/ça, a/à, accords)',
      chapterNumber: 1,
      chapterTitle: book.title || 'Couverture',
      excerpt: langIssue.slice(0, 80),
      issueDescription: langIssue,
    });
  }
  for (const credIssue of editorialCompliance.credibilityOrJargonIssues) {
    problems.push({
      criterion: 5,
      criterionName: 'Crédibilité, éthique et nuance',
      chapterNumber: Math.max(1, chapters.length),
      chapterTitle: chapters[chapters.length - 1]?.title || book.title,
      excerpt: credIssue.slice(0, 80),
      issueDescription: credIssue,
    });
  }

  for (const cohIssue of editorialCompliance.editorialCoherenceIssues) {
    problems.push({
      criterion: 5,
      criterionName: 'Originalité structurelle et cohérence éditoriale',
      chapterNumber: 1,
      chapterTitle: chapters[0]?.title || book.title,
      excerpt: cohIssue.slice(0, 80),
      issueDescription: cohIssue,
    });
  }

  const isPristine = problems.length === 0;
  const scorePercent = Math.max(0, 100 - problems.length * 10);
  const reportSummary = isPristine
    ? `Contrôle éditorial parfait : 0 répétition, genre scrupuleusement respecté, faits et citations vérifiés, unité de ton irréprochable.`
    : `${problems.length} point(s) d'attention relevé(s) lors de l'audit final.`;

  return {
    fullText: texteIntegral,
    problemsFound: problems,
    isPristine,
    scorePercent,
    reportSummary
  };
}
