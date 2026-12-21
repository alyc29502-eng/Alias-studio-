import React, { useRef, useState } from 'react';
import {
  FileUp,
  FileText,
  Sparkles,
  Copy,
  Check,
  Download,
  BookMarked,
  ArrowRight,
  Trash2,
  AlertCircle,
  Loader2,
  BookOpen,
  Calculator,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { Book, Chapter } from '../types/book';
import { sanitizeForPdfText } from '../utils/pdfExport';
import {
  PreparedDownload,
  triggerReliableFileDownload,
} from '../utils/fileDownload';
import { DownloadReadyCard } from './DownloadReadyCard';

export interface SolvedExerciseItem {
  numberLabel: string;
  title: string;
  statementSummary: string;
  givenData: string[];
  methodAndFormulas: string;
  stepByStepSolution: string[];
  finalResult: string;
  sanityCheck: string;
}

export interface ExerciseSolutionBundle {
  title: string;
  detectedSubject: string;
  levelUsed: string;
  documentSummary: string;
  analyzedPagesLabel?: string;
  totalPages?: number;
  hasMoreExercises: boolean;
  suggestedNextScope?: string;
  exercises: SolvedExerciseItem[];
}

interface ExercisesSolverScreenProps {
  onSaveAsBook: (book: Book) => void;
  onOpenBook?: (book: Book) => void;
}

const LEVELS = [
  'Collège (3e)',
  'Lycée / Seconde – Première',
  'Lycée / Terminale',
  'Université / Prépas / Licence',
  'Concours & Master',
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier.'));
    reader.readAsDataURL(file);
  });
}

function formatExercisePlainText(ex: SolvedExerciseItem): string {
  const given = Array.isArray(ex.givenData) ? ex.givenData : [];
  const steps = Array.isArray(ex.stepByStepSolution) ? ex.stepByStepSolution : [];
  const lines = [
    `${ex.numberLabel} — ${ex.title}`,
    `Énoncé : ${ex.statementSummary}`,
    given.length > 0 ? `Données :\n${given.map((d) => `  - ${d}`).join('\n')}` : '',
    `Méthode & Formules : ${ex.methodAndFormulas}`,
    `Résolution étape par étape :\n${steps.map((s, idx) => `  ${idx + 1}. ${s}`).join('\n')}`,
    `Résultat final : ${ex.finalResult}`,
    `Vérification : ${ex.sanityCheck}`,
  ].filter(Boolean);
  return lines.join('\n\n');
}

export const ExercisesSolverScreen: React.FC<ExercisesSolverScreenProps> = ({
  onSaveAsBook,
  onOpenBook,
}) => {
  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    base64: string;
  } | null>(null);
  const [useSamplePdf, setUseSamplePdf] = useState<boolean>(false);
  const [textInput, setTextInput] = useState<string>('');
  const [level, setLevel] = useState<string>('Lycée / Terminale');
  const [scopeHint, setScopeHint] = useState<string>('');
  const [extraInstructions, setExtraInstructions] = useState<string>('');

  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [solution, setSolution] = useState<ExerciseSolutionBundle | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedBookRef, setSavedBookRef] = useState<Book | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [readyPdfFile, setReadyPdfFile] = useState<PreparedDownload | null>(null);
  const resultsTopRef = useRef<HTMLDivElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setUseSamplePdf(false);

    if (file.size > 25 * 1024 * 1024) {
      setErrorMessage('Le fichier dépasse 25 Mo. Compressez le PDF ou sélectionnez un extrait.');
      e.target.value = '';
      return;
    }

    try {
      const base64 = await readFileAsBase64(file);
      const inferredMime =
        file.type ||
        (file.name.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : file.name.toLowerCase().endsWith('.txt') || file.name.toLowerCase().endsWith('.md')
          ? 'text/plain'
          : 'application/octet-stream');

      setSelectedFile({
        name: file.name,
        mimeType: inferredMime,
        size: file.size,
        base64,
      });
      setInputMode('file');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erreur lors du chargement du fichier.');
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadSamplePdf = () => {
    setErrorMessage(null);
    setSelectedFile(null);
    setUseSamplePdf(true);
    setInputMode('file');
    if (!scopeHint.trim() || scopeHint.trim() === 'Exercices 1 à 5 (premières pages)' || scopeHint.trim() === 'Pages 2 à 3 — Exercice 1 (cas a à c)') {
      setScopeHint('Page 2 — Exercice 1 (cas a à c)');
    }
  };

  const runSolve = async (overrideScope?: string) => {
    const activeScope = overrideScope !== undefined ? overrideScope : scopeHint;
    setErrorMessage(null);
    setErrorReason(null);
    setSavedBookRef(null);

    if (inputMode === 'file' && !selectedFile && !useSamplePdf) {
      setErrorMessage('Importez un fichier PDF, une image ou un fichier texte, ou utilisez le PDF d’exemple.');
      return;
    }
    if (inputMode === 'text' && !textInput.trim()) {
      setErrorMessage('Collez l’énoncé d’au moins un exercice dans la zone prévue.');
      return;
    }

    setIsSolving(true);
    const controller = new AbortController();
    const clientTimer = setTimeout(() => controller.abort(), 75000);
    try {
      const resp = await fetch('/api/solve-exercises', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          fileBase64: inputMode === 'file' && selectedFile ? selectedFile.base64 : '',
          mimeType: inputMode === 'file' && selectedFile ? selectedFile.mimeType : '',
          fileName: inputMode === 'file' && selectedFile ? selectedFile.name : '',
          textInput: inputMode === 'text' ? textInput.trim() : '',
          useSampleKinematicPdf: inputMode === 'file' && useSamplePdf,
          level,
          scopeHint: activeScope.trim(),
          extraInstructions: extraInstructions.trim(),
        }),
      });

      const rawResp = await resp.text();
      let data: any = null;
      try {
        data = JSON.parse(rawResp);
      } catch {
        throw new Error(
          resp.ok
            ? 'Réponse serveur inattendue lors de l’analyse.'
            : `Le serveur a retourné une erreur (${resp.status}). Réessayez avec une plage ciblée (ex : « Pages 2 à 3 »).`
        );
      }

      if (!resp.ok || !data?.success || !data?.solution) {
        setErrorReason(typeof data?.reason === 'string' ? data.reason : null);
        throw new Error(data?.error || 'Impossible de traiter ce document.');
      }

      setSolution(data.solution as ExerciseSolutionBundle);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setErrorReason('timeout');
        setErrorMessage(
          'L’analyse a pris trop de temps. Précisez une plage de 2 pages (ex : « Pages 2 à 3 ») et relancez.'
        );
      } else {
        setErrorMessage(err?.message || 'Erreur lors de la résolution des exercices.');
      }
    } finally {
      clearTimeout(clientTimer);
      setIsSolving(false);
    }
  };

  const handleCopy = async (key: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      setErrorMessage('Copie dans le presse-papiers impossible sur ce navigateur.');
    }
  };

  const handleCopyAll = () => {
    if (!solution) return;
    const allText = [
      solution.title,
      `${solution.detectedSubject} — ${solution.levelUsed}`,
      solution.documentSummary,
      ...solution.exercises.map(formatExercisePlainText),
    ].join('\n\n========================================\n\n');
    handleCopy('all', allText);
  };

  const handleExportPdf = async () => {
    if (!solution) return;
    setIsExportingPdf(true);
    setReadyPdfFile(null);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = 210;
      const pageHeight = 297;
      const margin = 18;
      const contentWidth = pageWidth - margin * 2;
      let curY = 22;

      const ensureSpace = (neededMm: number) => {
        if (curY + neededMm > pageHeight - 18) {
          doc.addPage('a4', 'portrait');
          curY = 20;
        }
      };

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42);
      const titleLines = doc.splitTextToSize(sanitizeForPdfText(solution.title), contentWidth);
      doc.text(titleLines, margin, curY);
      curY += titleLines.length * 7 + 2;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text(
        sanitizeForPdfText(`${solution.detectedSubject} | ${solution.levelUsed} | ${solution.exercises.length} exercice(s)`),
        margin,
        curY
      );
      curY += 8;

      if (solution.documentSummary) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9.5);
        const sumLines = doc.splitTextToSize(sanitizeForPdfText(solution.documentSummary), contentWidth);
        doc.text(sumLines, margin, curY);
        curY += sumLines.length * 4.8 + 6;
      }

      doc.setDrawColor(203, 213, 225);
      doc.line(margin, curY, pageWidth - margin, curY);
      curY += 8;

      for (const ex of solution.exercises) {
        ensureSpace(32);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(30, 41, 59);
        const hLines = doc.splitTextToSize(
          sanitizeForPdfText(`${ex.numberLabel} — ${ex.title}`),
          contentWidth
        );
        doc.text(hLines, margin, curY);
        curY += hLines.length * 5.5 + 3;

        const writeBlock = (label: string, body: string, boldBody = false) => {
          const cleanBody = sanitizeForPdfText(body);
          if (!cleanBody) return;
          ensureSpace(14);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(51, 65, 85);
          doc.text(label, margin, curY);
          curY += 4.5;

          doc.setFont('helvetica', boldBody ? 'bold' : 'normal');
          doc.setFontSize(9.5);
          doc.setTextColor(15, 23, 42);
          const lines = doc.splitTextToSize(cleanBody, contentWidth);
          for (const line of lines) {
            ensureSpace(5.2);
            doc.text(line, margin, curY);
            curY += 4.7;
          }
          curY += 3;
        };

        writeBlock('Enonce :', ex.statementSummary);
        if (ex.givenData.length > 0) {
          writeBlock('Donnees :', ex.givenData.map((d) => `- ${d}`).join('\n'));
        }
        writeBlock('Methode & Formules :', ex.methodAndFormulas);
        if (ex.stepByStepSolution.length > 0) {
          writeBlock(
            'Resolution etape par etape :',
            ex.stepByStepSolution.map((s, idx) => `${idx + 1}. ${s}`).join('\n')
          );
        }
        writeBlock('Resultat final :', ex.finalResult, true);
        writeBlock('Verification :', ex.sanityCheck);

        curY += 4;
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, curY, pageWidth - margin, curY);
        curY += 7;
      }

      const safeName = `${sanitizeForPdfText(solution.title).replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'exercices_corriges'}.pdf`;
      const pdfBlob = doc.output('blob');
      const prepared = await triggerReliableFileDownload(pdfBlob, safeName, 'application/pdf');
      setReadyPdfFile(prepared);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleSaveBook = () => {
    if (!solution) return;
    const now = new Date().toISOString();
    const chapters: Chapter[] = solution.exercises.map((ex, idx) => ({
      id: `exo-ch-${Date.now()}-${idx + 1}`,
      number: idx + 1,
      title: `${ex.numberLabel} — ${ex.title}`,
      paragraphs: [
        `### Énoncé & Données\n${ex.statementSummary}${
          ex.givenData.length > 0 ? `\n${ex.givenData.map((d) => `- ${d}`).join('\n')}` : ''
        }`,
        `### Méthode & Formules\n${ex.methodAndFormulas}`,
        `### Résolution étape par étape\n${ex.stepByStepSolution
          .map((s, sIdx) => `${sIdx + 1}. ${s}`)
          .join('\n')}`,
        `### Résultat final & Vérification\n**Résultat final :** ${ex.finalResult}\n\n**Vérification rapide :** ${ex.sanityCheck}`,
      ],
      scenes: [],
    }));

    const newBook: Book = {
      id: `alias-exo-${Date.now()}`,
      title: solution.title,
      subtitle: `${solution.detectedSubject} · ${solution.levelUsed}`,
      description: solution.documentSummary || `Recueil d'exercices résolus (${solution.exercises.length}).`,
      type: 'scolaire',
      language: 'Français',
      targetAudience: solution.levelUsed,
      writingStyle: 'academique',
      visualStyle: 'minimalist' as any,
      layoutTemplate: 'manuel_scolaire',
      enableImages: false,
      enableVoice: false,
      targetChapters: chapters.length,
      targetPages: Math.max(4, chapters.length * 2),
      textDensity: 'moyenne',
      wordsPerPage: 250,
      coverColor: '#1E3A8A',
      coverMode: 'auto',
      characters: [],
      chapters,
      createdAt: now,
      updatedAt: now,
      isUserCreation: true,
      lastReadPage: 0,
      readingProgress: 0,
      rating: 5.0,
      bookmarks: [],
    };

    onSaveAsBook(newBook);
    setSavedBookRef(newBook);
  };

  const handleNextBatch = () => {
    if (!solution?.suggestedNextScope) return;
    setScopeHint(solution.suggestedNextScope);
    resultsTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    runSolve(solution.suggestedNextScope);
  };

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5 max-w-6xl mx-auto w-full pb-28 space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
            <Calculator className="w-5 h-5 text-indigo-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight break-words">
              Résolution directe d’exercices
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Importez un PDF, une photo de devoir ou un énoncé texte pour obtenir un corrigé fluide étape par étape.
            </p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6 items-start min-w-0">
        {/* LEFT COLUMN: IMPORT & SETTINGS */}
        <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 sm:p-5 space-y-4 min-w-0">
          {/* Input mode toggle */}
          <div className="grid grid-cols-2 w-full p-1 rounded-xl bg-slate-950 border border-slate-800 gap-1">
            <button
              type="button"
              onClick={() => {
                setInputMode('file');
                setErrorMessage(null);
              }}
              className={`px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors min-w-0 text-center leading-tight ${
                inputMode === 'file' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileUp className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">PDF / Fichier</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInputMode('text');
                setErrorMessage(null);
              }}
              className={`px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors min-w-0 text-center leading-tight ${
                inputMode === 'text' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Coller un énoncé</span>
            </button>
          </div>

          {inputMode === 'file' ? (
            <div className="space-y-3">
              <label className="block rounded-xl border border-dashed border-slate-700 hover:border-indigo-500 bg-slate-950/80 p-5 text-center cursor-pointer transition-colors">
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,application/pdf,image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <FileUp className="w-6 h-6 text-indigo-400 mx-auto mb-2" />
                <p className="text-xs font-semibold text-white">
                  Cliquez pour importer un fichier
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  PDF, PNG, JPG, WebP ou TXT / Markdown (max 25 Mo)
                </p>
              </label>

              {/* Quick load button for attached sample PDF */}
              <button
                type="button"
                onClick={handleLoadSamplePdf}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/50 text-left text-xs text-slate-200 flex items-center justify-between gap-2 transition-colors"
              >
                <span className="truncate font-medium">
                  Charger le PDF Cinématique d’exemple (36 p.)
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              </button>

              {(selectedFile || useSamplePdf) && (
                <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-indigo-200 truncate">
                      {useSamplePdf ? 'Kantenium-cinématique.pdf (exemple intégré)' : selectedFile?.name}
                    </p>
                    <p className="text-[11px] text-indigo-300/75 tabular-nums">
                      {useSamplePdf
                        ? 'Document PDF prêt pour analyse'
                        : `${((selectedFile?.size || 0) / 1024).toFixed(1)} Ko`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setUseSamplePdf(false);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 transition-colors shrink-0"
                    title="Retirer le document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Énoncé complet de vos exercices
              </label>
              <textarea
                rows={7}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="Collez ici un ou plusieurs exercices (physique, mathématiques, chimie, commentaire littéraire, exercice de gestion...)..."
                className="w-full px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 leading-relaxed"
              />
            </div>
          )}

          {/* Level */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Niveau scolaire ou universitaire
            </label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-indigo-500"
            >
              {LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          {/* Scope Hint */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Exercices ou pages à traiter <span className="text-slate-500">(optionnel)</span>
            </label>
            <input
              type="text"
              value={scopeHint}
              onChange={(e) => setScopeHint(e.target.value)}
              placeholder="Ex : Exercices 1 à 5, ou Page 4 uniquement"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Extra Instructions */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Consignes spécifiques <span className="text-slate-500">(optionnel)</span>
            </label>
            <input
              type="text"
              value={extraInstructions}
              onChange={(e) => setExtraInstructions(e.target.value)}
              placeholder="Ex : Garder les formules littérales avant le calcul"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="button"
            disabled={isSolving}
            onClick={() => runSolve()}
            className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition-colors text-center leading-tight"
          >
            {isSolving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="min-w-0 break-words">Analyse et résolution en cours...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Traiter les exercices</span>
              </>
            )}
          </button>
        </section>

        {/* RIGHT COLUMN: SOLUTIONS STAGE */}
        <section ref={resultsTopRef} className="space-y-4 min-w-0">
          {errorMessage && (
            <div className="rounded-2xl bg-rose-950/40 border border-rose-500/40 p-4 flex items-start gap-3 text-sm text-rose-200">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-rose-100">
                  {errorReason === 'quota'
                    ? 'Quota API Gemini atteint'
                    : errorReason === 'unavailable'
                    ? 'Serveurs IA momentanément occupés'
                    : errorReason === 'timeout'
                    ? 'Délai d’analyse dépassé'
                    : 'Impossible de finaliser l’analyse'}
                </p>
                <p className="text-xs leading-relaxed text-rose-200/90">{errorMessage}</p>
              </div>
            </div>
          )}

          {!solution && !isSolving && !errorMessage && (
            <div className="rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 p-8 sm:p-10 text-center space-y-3">
              <Calculator className="w-8 h-8 text-slate-500 mx-auto" />
              <h2 className="text-base font-semibold text-white">
                Prêt pour la correction détaillée
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                Importez votre fiche d’exercices en PDF ou en photo, ou cliquez sur le PDF Cinématique d’exemple pour obtenir immédiatement une résolution claire, sans blabla et structurée étape par étape.
              </p>
            </div>
          )}

          {isSolving && !solution && (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-10 text-center space-y-3">
              <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-white">
                Lecture du document et rédaction des démonstrations...
              </p>
              <p className="text-xs text-slate-400">
                Extraction des données exactes, formules littérales, unités S.I. et vérification des résultats.
              </p>
            </div>
          )}

          {solution && (
            <div className="space-y-4">
              {/* Solution Header & Action Toolbar */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-lg font-bold text-white font-serif leading-snug">
                      {solution.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                      <span className="text-indigo-300 font-medium">{solution.detectedSubject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{solution.levelUsed}</span>
                      {solution.analyzedPagesLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300 font-medium">{solution.analyzedPagesLabel}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{solution.exercises.length} exercice{solution.exercises.length > 1 ? 's' : ''}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyAll}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedKey === 'all' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                      <span>{copiedKey === 'all' ? 'Copié' : 'Copier tout'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExportPdf}
                      disabled={isExportingPdf}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-400" />
                      <span>Exporter en PDF</span>
                    </button>

                    {savedBookRef ? (
                      <button
                        type="button"
                        onClick={() => onOpenBook?.(savedBookRef)}
                        className="px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Ouvrir dans la bibliothèque</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSaveBook}
                        className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <BookMarked className="w-3.5 h-3.5" />
                        <span>Enregistrer en livre</span>
                      </button>
                    )}
                  </div>
                </div>

                {solution.documentSummary && (
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed pt-3 border-t border-slate-800/80">
                    {solution.documentSummary}
                  </p>
                )}

                {readyPdfFile && (readyPdfFile.url || readyPdfFile.dataUrl) && (
                  <DownloadReadyCard
                    file={readyPdfFile}
                    title={solution.title}
                    formatLabel="PDF"
                    onClose={() => setReadyPdfFile(null)}
                  />
                )}
              </div>

              {/* Exercise Solution Cards */}
              {solution.exercises.map((ex, idx) => {
                const cardKey = `ex-${idx}`;
                return (
                  <article
                    key={cardKey}
                    className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 sm:p-5 space-y-4 min-w-0 overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800/80 min-w-0">
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-mono font-semibold text-amber-400 uppercase tracking-wider">
                          {ex.numberLabel}
                        </span>
                        <h3 className="text-base font-bold text-white mt-0.5 leading-snug break-words">
                          {ex.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(cardKey, formatExercisePlainText(ex))}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        {copiedKey === cardKey ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span>{copiedKey === cardKey ? 'Copié' : 'Copier'}</span>
                      </button>
                    </div>

                    {/* Énoncé & Données */}
                    <div className="space-y-2 min-w-0">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Énoncé & Données
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed break-words">
                        {ex.statementSummary}
                      </p>
                      {(ex.givenData || []).length > 0 && (
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                          {(ex.givenData || []).map((d, dIdx) => (
                            <li
                              key={dIdx}
                              className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800/80 text-xs font-mono tabular-nums text-slate-300 break-anywhere min-w-0"
                            >
                              {d}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Méthode & Formules */}
                    <div className="space-y-1.5 min-w-0">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Méthode & Formules
                      </h4>
                      <p className="text-xs sm:text-sm text-indigo-100 bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2.5 leading-relaxed font-mono break-anywhere overflow-x-auto">
                        {ex.methodAndFormulas}
                      </p>
                    </div>

                    {/* Résolution étape par étape */}
                    <div className="space-y-2 min-w-0">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Résolution étape par étape
                      </h4>
                      <ol className="space-y-2">
                        {(ex.stepByStepSolution || []).map((step, sIdx) => (
                          <li
                            key={sIdx}
                            className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed min-w-0"
                          >
                            <span className="w-5 h-5 rounded-md bg-slate-800 text-indigo-300 font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                              {sIdx + 1}
                            </span>
                            <span className="min-w-0 flex-1 break-anywhere">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Résultat final & Vérification */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 min-w-0">
                      <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/35 px-3.5 py-2.5 space-y-1 min-w-0">
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                          Résultat final
                        </span>
                        <p className="text-sm font-mono font-bold tabular-nums text-emerald-200 break-anywhere">
                          {ex.finalResult}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 space-y-1 min-w-0">
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Vérification rapide
                        </span>
                        <p className="text-xs text-slate-300 leading-relaxed break-words">
                          {ex.sanityCheck}
                        </p>
                      </div>
                    </div>
                  </article>
                );
              })}

              {/* Next Batch CTA */}
              {solution.hasMoreExercises && solution.suggestedNextScope && (
                <div className="rounded-2xl bg-slate-900/90 border border-indigo-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-300">
                    <span className="font-semibold text-white">Suite disponible : </span>
                    <span>{solution.suggestedNextScope}</span>
                  </div>
                  <button
                    type="button"
                    disabled={isSolving}
                    onClick={handleNextBatch}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <span>Traiter le lot suivant</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
