import React, { useState, useEffect } from 'react';
import {
  X,
  Download,
  FileText,
  Smartphone,
  CheckCircle2,
  Sparkles,
  FileCode,
  HardDriveDownload,
  Copy,
  Check,
  Megaphone,
  Loader2,
  Globe,
  WifiOff,
  AlertTriangle,
  Wrench,
  ShieldCheck,
  Share2
} from 'lucide-react';
import { Book, PdfLanguageCode, PdfLanguageSelection, QualityAuditReport } from '../types/book';
import { exportBookToPdfWithResult, PdfExportBlockedError } from '../utils/pdfExport';
import { auditBookQuality } from '../engine/qualityAuditor';
import {
  PDF_LANGUAGE_OPTIONS,
  computeBookFingerprint,
  detectLanguageCode,
  resolveTranslatedBookForPdf,
} from '../utils/offlineTranslator';
import { downloadTextFile, downloadJsonBackup, downloadEpubBook, downloadHtmlBook } from '../utils/textExport';
import { PreparedDownload } from '../utils/fileDownload';
import { DownloadReadyCard } from './DownloadReadyCard';
import { buildPersuasiveSalesDescription, generateAiSalesDescription } from '../utils/salesDescriptionBuilder';
import { BookCoverThumb } from './BookCoverThumb';
import { PromoVoiceoverBox } from './PromoVoiceoverBox';
import { BookLaunchTrackerPanel } from './BookLaunchTrackerPanel';
import { markLaunchChecklistStep } from '../utils/bookLaunchTracker';
import { sanitizeStoreUrl, saveStoreDefaults } from '../utils/storeCta';

interface DownloadModalProps {
  isOpen: boolean;
  book: Book;
  onClose: () => void;
  onUpdateBook?: (updatedBook: Book) => void;
  onShareBook?: (book: Book) => Promise<string | null>;
}

interface ReadyDownloadFile extends PreparedDownload {
  formatLabel: string;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({
  isOpen,
  book,
  onClose,
  onUpdateBook,
  onShareBook,
}) => {
  const [downloadingFormat, setDownloadingFormat] = useState<string | null>(null);
  const [downloadProgressMsg, setDownloadProgressMsg] = useState<string>('');
  const [downloadSuccessFormat, setDownloadSuccessFormat] = useState<string | null>(null);
  const [readyFile, setReadyFile] = useState<ReadyDownloadFile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [appStoreNotice, setAppStoreNotice] = useState<string | null>(null);
  const [selectedPdfLang, setSelectedPdfLang] = useState<PdfLanguageSelection>(() =>
    detectLanguageCode(book.language)
  );
  const [isCachingLanguages, setIsCachingLanguages] = useState<boolean>(false);
  const [cacheProgressMsg, setCacheProgressMsg] = useState<string | null>(null);
  const [salesDraft, setSalesDraft] = useState<string>(
    () => book.salesDescription || buildPersuasiveSalesDescription(book)
  );
  const [copiedSales, setCopiedSales] = useState<boolean>(false);
  const [isOptimizingSales, setIsOptimizingSales] = useState<boolean>(false);
  const [isRepairing, setIsRepairing] = useState<boolean>(false);
  const [blockedAudit, setBlockedAudit] = useState<QualityAuditReport | null>(null);
  const [isSharingLink, setIsSharingLink] = useState<boolean>(false);
  const [sharedUrl, setSharedUrl] = useState<string | null>(null);
  const [copiedShareUrl, setCopiedShareUrl] = useState<boolean>(false);
  const [storeNameDraft, setStoreNameDraft] = useState<string>(() => book.storeName || '');
  const [storeUrlDraft, setStoreUrlDraft] = useState<string>(() => book.storeUrl || '');

  const liveAudit: QualityAuditReport | null = React.useMemo(() => {
    if (book.isVerbatimUserText) return null;
    if (blockedAudit) return blockedAudit;
    return auditBookQuality(book);
  }, [book, blockedAudit]);

  const isPdfBlocked = Boolean(liveAudit?.exportBlocked);

  useEffect(() => {
    setBlockedAudit(null);
    setReadyFile(null);
    setSelectedPdfLang(detectLanguageCode(book.language));
    setSharedUrl(null);
    setStoreNameDraft(book.storeName || '');
    setStoreUrlDraft(book.storeUrl || '');
  }, [book.id]);

  useEffect(() => {
    setBlockedAudit(null);
  }, [book.updatedAt]);

  useEffect(() => {
    setSalesDraft(book.salesDescription || buildPersuasiveSalesDescription(book));
    setCopiedSales(false);
  }, [book.id, book.salesDescription]);

  useEffect(() => {
    if (!isOpen || !onUpdateBook) return;
    const trimmed = salesDraft.trim();
    if (!trimmed || trimmed === (book.salesDescription || '').trim()) return;
    const timer = setTimeout(() => {
      onUpdateBook({
        ...book,
        salesDescription: trimmed,
        updatedAt: new Date().toISOString(),
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [salesDraft, isOpen, book, onUpdateBook]);

  if (!isOpen) return null;

  const sourceLang = detectLanguageCode(book.language);
  const fingerprint = computeBookFingerprint(book);
  const cachedLangCount = PDF_LANGUAGE_OPTIONS.filter((opt) => {
    if (opt.code === sourceLang) return true;
    const snap = book.translations?.[opt.code];
    return Boolean(snap && snap.sourceFingerprint === fingerprint);
  }).length;

  const handleCopySales = () => {
    const content = salesDraft.trim() || buildPersuasiveSalesDescription(book);
    navigator.clipboard?.writeText(content).catch(() => {});
    setCopiedSales(true);
    setTimeout(() => setCopiedSales(false), 2200);
  };

  const handleShareOnline = async () => {
    if (!onShareBook || isSharingLink) return;
    try {
      setErrorMessage(null);
      setIsSharingLink(true);
      const url = await onShareBook(book);
      if (url) {
        setSharedUrl(url);
        setCopiedShareUrl(true);
        setTimeout(() => setCopiedShareUrl(false), 2600);
      }
    } catch (e: any) {
      setErrorMessage(e?.message || 'Impossible de créer le lien de partage.');
    } finally {
      setIsSharingLink(false);
    }
  };

  const handleOptimizeSales = async () => {
    try {
      setErrorMessage(null);
      setIsOptimizingSales(true);
      const enhanced = await generateAiSalesDescription(book);
      setSalesDraft(enhanced);
      onUpdateBook?.({
        ...book,
        salesDescription: enhanced,
        updatedAt: new Date().toISOString(),
      });
    } catch (e: any) {
      setErrorMessage(e?.message || 'Impossible de générer la version IA pour le moment.');
    } finally {
      setIsOptimizingSales(false);
    }
  };

  const handlePrepareAllLanguagesOffline = async () => {
    try {
      setErrorMessage(null);
      setIsCachingLanguages(true);
      let workingBook = book;
      const targets: PdfLanguageCode[] = ['fr', 'en', 'es', 'ar', 'zh'];
      for (const code of targets) {
        if (code === sourceLang) continue;
        const meta = PDF_LANGUAGE_OPTIONS.find((l) => l.code === code);
        setCacheProgressMsg(`Préparation ${meta?.nativeName || code}...`);
        await resolveTranslatedBookForPdf(workingBook, code, {
          preferAiOnline: true,
          onUpdateBook: (updated) => {
            workingBook = updated;
            onUpdateBook?.(updated);
          },
        });
      }
      setCacheProgressMsg('Les 5 langues sont prêtes pour vos exports PDF hors ligne.');
      setTimeout(() => setCacheProgressMsg(null), 4000);
    } catch (e: any) {
      setErrorMessage(e?.message || 'Erreur lors de la préparation multilingue.');
      setCacheProgressMsg(null);
    } finally {
      setIsCachingLanguages(false);
    }
  };

  const handleRepairBook = async () => {
    try {
      setIsRepairing(true);
      setErrorMessage(null);
      const res = await fetch('/api/repair-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book }),
      });
      const data = await res.json();
      if (!res.ok || !data?.book) {
        throw new Error(data?.error || 'Impossible de réparer ce livre automatiquement.');
      }
      setBlockedAudit(data.book.qualityAudit || null);
      onUpdateBook?.(data.book);
    } catch (e: any) {
      setErrorMessage(e?.message || 'Erreur lors de la réparation éditoriale.');
    } finally {
      setIsRepairing(false);
    }
  };

  const handleDownloadPdf = async (bypassAuditBlock = false) => {
    try {
      setErrorMessage(null);
      setDownloadingFormat('pdf');
      const result = await exportBookToPdfWithResult(
        book,
        (msg) => setDownloadProgressMsg(msg),
        {
          language: selectedPdfLang,
          preferAiOnline: true,
          bypassAuditBlock,
          onUpdateBook,
        }
      );
      setBlockedAudit(null);
      setReadyFile({
        ...result,
        formatLabel: 'PDF',
      });
      markLaunchChecklistStep(book.id, 'pdfExported', true);
      setDownloadSuccessFormat('pdf');
      setTimeout(() => setDownloadSuccessFormat(null), 4000);
    } catch (e: any) {
      if (e instanceof PdfExportBlockedError) {
        setBlockedAudit(e.auditReport);
        onUpdateBook?.({
          ...book,
          qualityAudit: e.auditReport,
          updatedAt: new Date().toISOString(),
        });
        setErrorMessage(e.message);
      } else {
        setErrorMessage(`Erreur de génération PDF: ${e.message || 'Téléchargement interrompu'}`);
      }
    } finally {
      setDownloadingFormat(null);
      setDownloadProgressMsg('');
    }
  };

  const resolveBookForSingleLanguageExport = async () => {
    const targetCode: PdfLanguageCode =
      selectedPdfLang === 'multi' ? sourceLang : selectedPdfLang;
    if (targetCode === sourceLang) return book;
    const { translatedBook } = await resolveTranslatedBookForPdf(book, targetCode, {
      preferAiOnline: true,
      onUpdateBook,
      onProgress: (msg) => setDownloadProgressMsg(msg),
    });
    return translatedBook;
  };

  const handleDownloadEpub = async () => {
    try {
      setErrorMessage(null);
      setDownloadingFormat('epub');
      const exportBook = await resolveBookForSingleLanguageExport();
      const res = await downloadEpubBook(exportBook);
      markLaunchChecklistStep(book.id, 'epubExported', true);
      setReadyFile({
        ...res,
        formatLabel: 'EPUB 3 (.epub)',
      });
      setDownloadSuccessFormat('epub');
      setTimeout(() => setDownloadSuccessFormat(null), 3500);
    } catch (e: any) {
      setErrorMessage(`Erreur d’exportation EPUB : ${e?.message || 'Téléchargement interrompu'}`);
    } finally {
      setDownloadingFormat(null);
      setDownloadProgressMsg('');
    }
  };

  const handleDownloadHtml = async () => {
    try {
      setErrorMessage(null);
      setDownloadingFormat('html');
      const exportBook = await resolveBookForSingleLanguageExport();
      const res = await downloadHtmlBook(exportBook);
      setReadyFile({
        ...res,
        formatLabel: 'Web (.html)',
      });
      setDownloadSuccessFormat('html');
      setTimeout(() => setDownloadSuccessFormat(null), 3500);
    } catch (e: any) {
      setErrorMessage(`Erreur d’exportation HTML : ${e?.message || 'Téléchargement interrompu'}`);
    } finally {
      setDownloadingFormat(null);
      setDownloadProgressMsg('');
    }
  };

  const handleDownloadTxt = async () => {
    try {
      setErrorMessage(null);
      setDownloadingFormat('txt');
      const exportBook = await resolveBookForSingleLanguageExport();
      const res = await downloadTextFile(exportBook);
      setReadyFile({
        ...res,
        formatLabel: 'TXT',
      });
      setDownloadSuccessFormat('txt');
      setTimeout(() => setDownloadSuccessFormat(null), 3500);
    } catch (e: any) {
      setErrorMessage(`Erreur d’exportation TXT : ${e?.message || 'Téléchargement interrompu'}`);
    } finally {
      setDownloadingFormat(null);
      setDownloadProgressMsg('');
    }
  };

  const handleDownloadJson = async () => {
    try {
      setErrorMessage(null);
      setDownloadingFormat('json');
      const res = await downloadJsonBackup(book);
      setReadyFile({
        ...res,
        formatLabel: 'Archive JSON',
      });
      setDownloadSuccessFormat('json');
      setTimeout(() => setDownloadSuccessFormat(null), 3500);
    } catch (e: any) {
      setErrorMessage(`Erreur d’exportation JSON : ${e?.message || 'Téléchargement interrompu'}`);
    } finally {
      setDownloadingFormat(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto text-slate-100 flex flex-col max-h-[92vh]">
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">Centre de Téléchargement</h2>
              <p className="text-xs text-slate-400 truncate">Exportez votre e-book et installez l'application ALIAS</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {/* Active Book Card Preview */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex items-center space-x-4">
            <div className="w-16 h-22 rounded-xl overflow-hidden bg-slate-900 border border-slate-700/80 shrink-0 shadow-md">
              <BookCoverThumb book={book} compact />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-400">
                {book.type}
              </span>
              <h3 className="text-sm font-bold text-white truncate mt-1">{book.title}</h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">{book.subtitle || book.description}</p>
              <div className="text-[11px] text-slate-500 mt-1">
                {book.chapters.length} chapitres • {book.language} •{' '}
                {book.enableImages ? 'Illustrations intégrées' : 'Texte seul'}
              </div>
            </div>
          </div>

          {/* 4-Axis Editorial Pre-Flight Check & Hard Export Block Panel */}
          {liveAudit && (
            <div
              className={`p-3.5 rounded-2xl border space-y-2.5 ${
                isPdfBlocked
                  ? 'bg-rose-950/50 border-rose-500/40'
                  : 'bg-emerald-950/25 border-emerald-500/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {isPdfBlocked ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-white min-w-0 break-words">
                    {isPdfBlocked
                      ? 'Export PDF bloqué — erreurs critiques détectées'
                      : 'Contrôle éditorial complet (4 axes validés)'}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                    isPdfBlocked
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  {liveAudit.score}/100
                </span>
              </div>

              {liveAudit.fourAxisChecks && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { code: 'A Contenu', axis: liveAudit.fourAxisChecks.content },
                    { code: 'B Scientifique', axis: liveAudit.fourAxisChecks.scientific },
                    { code: 'C Visuel', axis: liveAudit.fourAxisChecks.visual },
                    { code: 'D Document', axis: liveAudit.fourAxisChecks.document },
                  ].map(({ code, axis }) => {
                    const statusKind = !axis.passed
                      ? 'fail'
                      : axis.errors.length > 0
                      ? 'warning'
                      : 'pass';
                    return (
                      <div
                        key={code}
                        title={axis.errors[0] || axis.summary || axis.label}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between ${
                          statusKind === 'pass'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : statusKind === 'warning'
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                            : 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                        }`}
                      >
                        <span className="truncate">{code}</span>
                        <span className="ml-1 font-mono">
                          {statusKind === 'pass' ? 'OK' : statusKind === 'warning' ? 'ATTN' : 'ERR'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {isPdfBlocked && (
                <div className="space-y-2 pt-1">
                  {liveAudit.criticalErrors && liveAudit.criticalErrors.length > 0 && (
                    <ul className="space-y-1 text-[11px] text-rose-200 list-disc pl-4">
                      {liveAudit.criticalErrors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                  {onUpdateBook && (
                    <button
                      type="button"
                      onClick={handleRepairBook}
                      disabled={isRepairing}
                      className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                    >
                      {isRepairing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Réparation automatique et revalidation...</span>
                        </>
                      ) : (
                        <>
                          <Wrench className="w-3.5 h-3.5" />
                          <span>Corriger automatiquement et revérifier</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Formats de Téléchargement */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center space-x-2">
              <HardDriveDownload className="w-4 h-4 text-indigo-400" />
              <span>Formats d'exportation disponibles</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* PDF Card (Multilingual & Offline Ready) */}
              <div className="sm:col-span-2 p-4 rounded-2xl bg-slate-950/80 border border-indigo-500/40 hover:border-indigo-400/70 transition-all space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-8 h-8 rounded-lg bg-red-500/20 text-red-400 flex items-center justify-center font-bold text-xs shrink-0">
                      PDF
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-sm text-white break-words">Livre PDF Haute Définition</h4>
                      <p className="text-[11px] text-slate-400 break-words">
                        L’acheteur peut choisir sa langue directement dans le PDF, même sans connexion internet.
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20 inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                    <WifiOff className="w-3 h-3 shrink-0" />
                    <span>Hors ligne ({cachedLangCount}/5)</span>
                  </span>
                </div>

                {/* Language Selector inside PDF Card */}
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Langue d’exportation (PDF, EPUB, TXT) :</span>
                    </span>
                    <button
                      type="button"
                      onClick={handlePrepareAllLanguagesOffline}
                      disabled={isCachingLanguages}
                      className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline-offset-2 hover:underline disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      {isCachingLanguages ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>{cacheProgressMsg || 'Préparation...'}</span>
                        </>
                      ) : (
                        <span>Pré-traduire les 5 langues pour hors-ligne</span>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedPdfLang('multi')}
                      className={`col-span-2 sm:col-span-3 px-3 py-2 rounded-xl border text-left transition-all flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 min-w-0 ${
                        selectedPdfLang === 'multi'
                          ? 'bg-indigo-600/25 border-indigo-400 text-white'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="text-xs font-semibold min-w-0 break-words">
                        Multilingue (5 langues dans le PDF : FR · EN · ES · AR · ZH)
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 shrink-0 whitespace-nowrap">
                        Menu interactif
                      </span>
                    </button>

                    {PDF_LANGUAGE_OPTIONS.map((opt) => {
                      const active = selectedPdfLang === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => setSelectedPdfLang(opt.code)}
                          className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all flex items-center justify-between gap-1.5 min-w-0 ${
                            active
                              ? 'bg-indigo-600/25 border-indigo-400 text-white'
                              : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <span className="truncate min-w-0">{opt.nativeName}</span>
                          <span className="text-[10px] text-slate-400 font-mono shrink-0">{opt.shortTag}</span>
                        </button>
                      );
                    })}
                  </div>

                  {cacheProgressMsg && !isCachingLanguages && (
                    <p className="text-[11px] text-emerald-300 break-words">{cacheProgressMsg}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDownloadPdf(true)}
                  disabled={downloadingFormat === 'pdf'}
                  className={`w-full py-2.5 px-3 rounded-xl text-white text-xs font-semibold shadow-md transition-all flex items-center justify-center gap-1.5 text-center leading-snug min-w-0 disabled:opacity-50 ${
                    isPdfBlocked
                      ? 'bg-amber-600/80 hover:bg-amber-500 border border-amber-400/40'
                      : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/30'
                  }`}
                >
                  {downloadSuccessFormat === 'pdf' ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                      <span>Fichier prêt !</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span className="min-w-0 break-words">
                        {downloadingFormat === 'pdf'
                          ? downloadProgressMsg || 'Génération...'
                          : selectedPdfLang === 'multi'
                          ? 'Télécharger le PDF Multilingue (5 langues)'
                          : `Télécharger le PDF (${
                              PDF_LANGUAGE_OPTIONS.find((l) => l.code === selectedPdfLang)?.nativeName
                            })`}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* EPUB & Web Card */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="w-11 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-[11px]">
                      EPUB 3
                    </div>
                    <span className="text-[10px] text-emerald-400 font-semibold">Natif .epub</span>
                  </div>
                  <h4 className="font-semibold text-sm text-white">EPUB 3 pour Boutiques</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Archive officielle .epub prête pour Amazon KDP, Kobo, Apple Books et Calibre.
                  </p>
                </div>
                <div className="pt-3 space-y-2">
                  <button
                    onClick={handleDownloadEpub}
                    disabled={downloadingFormat === 'epub'}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-all flex items-center justify-center space-x-1.5"
                  >
                    {downloadSuccessFormat === 'epub' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>EPUB 3 prêt !</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {downloadingFormat === 'epub'
                            ? downloadProgressMsg || 'Génération EPUB 3...'
                            : selectedPdfLang === 'multi'
                            ? 'Télécharger EPUB 3 (.epub)'
                            : `Télécharger EPUB 3 (${PDF_LANGUAGE_OPTIONS.find((l) => l.code === selectedPdfLang)?.shortTag})`}
                        </span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadHtml}
                    disabled={downloadingFormat === 'html'}
                    className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-[11px] font-medium transition-colors"
                  >
                    {downloadSuccessFormat === 'html'
                      ? 'Version Web (.html) prête !'
                      : downloadingFormat === 'html'
                      ? 'Export HTML...'
                      : 'Télécharger version Web (.html)'}
                  </button>
                </div>
              </div>

              {/* Texte Brut (.txt) */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 transition-all flex flex-col justify-between">
                <div>
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs mb-2">
                    TXT
                  </div>
                  <h4 className="font-semibold text-sm text-white">Manuscrit Texte Brut</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Texte complet ordonné chronologiquement avec repères de scènes pour traitement de texte.
                  </p>
                </div>
                <div className="pt-3">
                  <button
                    onClick={handleDownloadTxt}
                    disabled={downloadingFormat === 'txt'}
                    className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700 transition-all flex items-center justify-center space-x-1.5"
                  >
                    {downloadSuccessFormat === 'txt' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>Fichier prêt !</span>
                      </>
                    ) : (
                      <>
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {downloadingFormat === 'txt'
                            ? downloadProgressMsg || 'Traduction & export...'
                            : selectedPdfLang === 'multi'
                            ? 'Télécharger le Texte (.txt)'
                            : `Télécharger TXT (${PDF_LANGUAGE_OPTIONS.find((l) => l.code === selectedPdfLang)?.shortTag})`}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Sauvegarde JSON */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 transition-all flex flex-col justify-between">
                <div>
                  <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold text-xs mb-2">
                    JSON
                  </div>
                  <h4 className="font-semibold text-sm text-white">Archive Manuscrit Complète</h4>
                  <p className="text-xs text-slate-400 mt-1">
                    Contient toutes les métadonnées, fiches visuelles, prompts et chapitres pour archivage.
                  </p>
                </div>
                <div className="pt-3">
                  <button
                    onClick={handleDownloadJson}
                    disabled={downloadingFormat === 'json'}
                    className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700 transition-all flex items-center justify-center space-x-1.5"
                  >
                    {downloadSuccessFormat === 'json' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                        <span>Fichier prêt !</span>
                      </>
                    ) : (
                      <>
                        <FileCode className="w-3.5 h-3.5" />
                        <span>Exporter Sauvegarde (.json)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {errorMessage && (
              <div className="p-3.5 rounded-2xl bg-red-950/80 border border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-2">
                <span className="break-words">{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="px-2 py-1 bg-red-900/60 hover:bg-red-800 rounded-lg text-[11px] font-bold shrink-0"
                >
                  Fermer
                </button>
              </div>
            )}

            {readyFile && (readyFile.url || readyFile.dataUrl) && (
              <DownloadReadyCard
                file={readyFile}
                title={book.title}
                formatLabel={readyFile.formatLabel}
              />
            )}

            {onShareBook && (
              <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-semibold text-white">Partager ce livre en ligne</h4>
                    <p className="text-[11px] text-slate-400 break-words">
                      Générez un lien direct pour que vos lecteurs ouvrent et téléchargent ce livre depuis n’importe quel appareil.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleShareOnline}
                    disabled={isSharingLink}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    {isSharingLink ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : copiedShareUrl ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    ) : (
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{copiedShareUrl ? 'Lien copié' : 'Créer & copier le lien'}</span>
                  </button>
                </div>
                {sharedUrl && (
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="text"
                      readOnly
                      value={sharedUrl}
                      onFocus={(e) => e.target.select()}
                      className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-[11px] text-slate-200 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(sharedUrl).catch(() => {});
                        setCopiedShareUrl(true);
                        setTimeout(() => setCopiedShareUrl(false), 2000);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0"
                    >
                      Copier
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Description commerciale prête à copier pour la vente */}
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-3 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center space-x-2 min-w-0">
                <Megaphone className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-white uppercase tracking-wider break-words">
                    Description du livre à copier pour vendre
                  </h3>
                  <p className="text-[11px] text-slate-400 break-words">
                    À coller dans la fiche produit sur Amazon KDP, Chariow, Gumroad, Kobo ou Payhip.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleOptimizeSales}
                  disabled={isOptimizingSales}
                  className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                >
                  {isOptimizingSales ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>Version IA</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySales}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedSales ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span>Copié !</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>Copier</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <input
                type="text"
                value={storeNameDraft}
                onChange={(e) => setStoreNameDraft(e.target.value)}
                onBlur={() => {
                  const cleanName = storeNameDraft.trim();
                  const cleanUrl = sanitizeStoreUrl(storeUrlDraft);
                  if (onUpdateBook && cleanName !== (book.storeName || '').trim()) {
                    saveStoreDefaults(cleanName, cleanUrl);
                    const updated: Book = {
                      ...book,
                      storeName: cleanName || undefined,
                      storeUrl: cleanUrl || undefined,
                      updatedAt: new Date().toISOString(),
                    };
                    updated.salesDescription = buildPersuasiveSalesDescription(updated);
                    setSalesDraft(updated.salesDescription);
                    onUpdateBook(updated);
                  }
                }}
                placeholder="Nom de votre boutique (ex: Ma Boutique Chariow)"
                aria-label="Nom de votre boutique"
                className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <input
                type="url"
                value={storeUrlDraft}
                onChange={(e) => setStoreUrlDraft(e.target.value)}
                onBlur={() => {
                  const cleanUrl = sanitizeStoreUrl(storeUrlDraft);
                  const cleanName = storeNameDraft.trim();
                  if (storeUrlDraft.trim() && !cleanUrl) {
                    setErrorMessage('Lien de boutique invalide (utilisez https://...).');
                    return;
                  }
                  if (onUpdateBook && cleanUrl !== (book.storeUrl || '').trim()) {
                    setErrorMessage(null);
                    saveStoreDefaults(cleanName, cleanUrl);
                    const updated: Book = {
                      ...book,
                      storeName: cleanName || undefined,
                      storeUrl: cleanUrl || undefined,
                      updatedAt: new Date().toISOString(),
                    };
                    updated.salesDescription = buildPersuasiveSalesDescription(updated);
                    setSalesDraft(updated.salesDescription);
                    onUpdateBook(updated);
                  }
                }}
                placeholder="Lien boutique inclus dans le PDF (https://...)"
                aria-label="Lien de votre boutique"
                className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <textarea
              value={salesDraft}
              onChange={(e) => setSalesDraft(e.target.value)}
              onBlur={() => {
                const trimmed = salesDraft.trim();
                if (onUpdateBook && trimmed && trimmed !== (book.salesDescription || '').trim()) {
                  onUpdateBook({ ...book, salesDescription: trimmed, updatedAt: new Date().toISOString() });
                }
              }}
              rows={7}
              className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2.5 text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-indigo-500 resize-y"
              aria-label="Description commerciale prête à copier"
            />
          </div>

          <PromoVoiceoverBox book={book} onUpdateBook={onUpdateBook} />

          <BookLaunchTrackerPanel book={book} />

          {/* APPLICATION MOBILE ALIAS (Matching the bottom right banner of the mockup!) */}
          <div className="p-5 rounded-3xl bg-gradient-to-r from-blue-950/90 via-indigo-950/90 to-purple-950/90 border border-indigo-500/40 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start space-x-2">
                <Smartphone className="w-5 h-5 text-indigo-400" />
                <h3 className="text-base font-bold text-white">Télécharger ALIAS</h3>
              </div>
              <p className="text-xs text-slate-300">
                Disponible sur Android et iOS. Emportez votre studio et lisez vos livres avec véritable feuilletage partout.
              </p>
              <div className="text-[11px] text-indigo-300 font-medium pt-1">
                Installation directe PWA et synchronisation multi-écrans.
              </div>
            </div>

            {/* Badges buttons */}
            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              {/* Google Play style button */}
              <button
                onClick={() => setAppStoreNotice("ALIAS est prêt pour l'installation ! Ajoutez cette page à votre écran d'accueil sur Android pour installer l'application complète.")}
                className="px-4 py-2.5 rounded-xl bg-black/80 hover:bg-black border border-slate-700 text-white flex items-center space-x-2 transition-all shadow-md"
              >
                <div className="text-left">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400">DISPONIBLE SUR</div>
                  <div className="text-xs font-bold leading-none">Google Play</div>
                </div>
              </button>

              {/* App Store style button */}
              <button
                onClick={() => setAppStoreNotice("Sur iPhone/iPad, appuyez sur Partager puis 'Sur l'écran d'accueil' pour installer l'application native ALIAS.")}
                className="px-4 py-2.5 rounded-xl bg-black/80 hover:bg-black border border-slate-700 text-white flex items-center space-x-2 transition-all shadow-md"
              >
                <div className="text-left">
                  <div className="text-[9px] uppercase tracking-wider text-slate-400">Télécharger sur l'</div>
                  <div className="text-xs font-bold leading-none">App Store</div>
                </div>
              </button>
            </div>
          </div>

          {/* App Store or Error Notice */}
          {appStoreNotice && (
            <div className="p-3.5 rounded-2xl bg-indigo-950/80 border border-indigo-500/40 text-xs text-indigo-200 flex items-center justify-between">
              <span>{appStoreNotice}</span>
              <button
                onClick={() => setAppStoreNotice(null)}
                className="px-2 py-1 bg-indigo-900/60 hover:bg-indigo-800 rounded-lg text-[11px] font-bold shrink-0 ml-3"
              >
                Fermer
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-red-950/80 border border-red-500/40 text-xs text-red-200 flex items-center justify-between">
              <span>{errorMessage}</span>
              <button
                onClick={() => setErrorMessage(null)}
                className="px-2 py-1 bg-red-900/60 hover:bg-red-800 rounded-lg text-[11px] font-bold shrink-0 ml-3"
              >
                Fermer
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
