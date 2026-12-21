import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Edit3,
  Sparkles,
  Check,
  Share2,
  Trash2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Globe,
  Palette,
  Loader2,
  Upload,
  Copy,
  Megaphone,
  Image as ImageIcon,
  AlertTriangle,
  Wrench,
  Pause,
  Play,
} from 'lucide-react';
import { Book, IllustrationMode } from '../types/book';
import { exportBookToPdfWithResult, PdfExportBlockedError } from '../utils/pdfExport';
import { PreparedDownload } from '../utils/fileDownload';
import { DownloadReadyCard } from './DownloadReadyCard';
import { processUploadedCoverFile } from '../utils/coverImageUpload';
import { buildPersuasiveSalesDescription, generateAiSalesDescription } from '../utils/salesDescriptionBuilder';
import { generateCoverImageWithAiHorde } from '../utils/aiHordeImage';
import {
  assignIllustrationSlotsToBook,
  formatSelectedPagesList,
  getIllustrationSlotDetails,
  parseSelectedPagesInput,
  resolveEffectiveIllustrationMode,
} from '../utils/illustrationPlanner';
import { runResilientIllustrationBatch } from '../utils/illustrationBatchRunner';
import { DeleteBookModal } from './DeleteBookModal';
import { PromoVoiceoverBox } from './PromoVoiceoverBox';
import { BookLaunchTrackerPanel } from './BookLaunchTrackerPanel';

interface BookCoverPreviewProps {
  book: Book;
  onBack: () => void;
  onRead: () => void;
  onEdit: () => void;
  onDownload?: () => void;
  onUpdateBook?: (updatedBook: Book) => void;
  onOpenCoverEditor?: (book: Book) => void;
  onShareBook?: (book: Book) => Promise<string | null>;
  onDelete?: () => void;
}

const COVER_SWATCHES = [
  { hex: '#0F172A', label: 'Bleu nuit', bgClass: 'bg-[#0F172A]' },
  { hex: '#1E3A8A', label: 'Bleu royal', bgClass: 'bg-[#1E3A8A]' },
  { hex: '#065F46', label: 'Émeraude', bgClass: 'bg-[#065F46]' },
  { hex: '#581C87', label: 'Pourpre', bgClass: 'bg-[#581C87]' },
  { hex: '#7F1D1D', label: 'Bordeaux', bgClass: 'bg-[#7F1D1D]' },
  { hex: '#92400E', label: 'Or ambré', bgClass: 'bg-[#92400E]' },
  { hex: '#115E59', label: 'Sarcelle', bgClass: 'bg-[#115E59]' },
  { hex: '#1E293B', label: 'Anthracite', bgClass: 'bg-[#1E293B]' },
];

export const BookCoverPreview: React.FC<BookCoverPreviewProps> = ({
  book,
  onBack,
  onRead,
  onEdit,
  onDownload,
  onUpdateBook,
  onOpenCoverEditor,
  onShareBook,
  onDelete,
}) => {
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportMessage, setExportMessage] = useState<string>('');
  const [readyPdfFile, setReadyPdfFile] = useState<PreparedDownload | null>(null);
  const [isSharing, setIsSharing] = useState<boolean>(false);
  const [sharedBookUrl, setSharedBookUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [coverStatusMsg, setCoverStatusMsg] = useState<string | null>(null);
  const [coverLoadingMsg, setCoverLoadingMsg] = useState<string | null>(null);
  const [coverErrorMsg, setCoverErrorMsg] = useState<string | null>(null);
  const [isGeneratingCover, setIsGeneratingCover] = useState<boolean>(false);
  const [isGeneratingIllustrations, setIsGeneratingIllustrations] = useState<boolean>(false);
  const [illustrationProgressText, setIllustrationProgressText] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState<boolean>(false);
  const [showAuditDetails, setShowAuditDetails] = useState<boolean>(false);
  const [isRepairing, setIsRepairing] = useState<boolean>(false);
  const [salesDraft, setSalesDraft] = useState<string>(
    () => book.salesDescription || buildPersuasiveSalesDescription(book)
  );
  const [copiedSalesDesc, setCopiedSalesDesc] = useState<boolean>(false);
  const [isOptimizingSales, setIsOptimizingSales] = useState<boolean>(false);
  const [salesStatusMsg, setSalesStatusMsg] = useState<string | null>(null);
  const [salesErrorMsg, setSalesErrorMsg] = useState<string | null>(null);
  const [coverImgFailed, setCoverImgFailed] = useState<boolean>(false);
  const [selectedPagesDraft, setSelectedPagesDraft] = useState<string>(
    () => formatSelectedPagesList(book.selectedIllustrationPages) || '1-3'
  );
  const illustrationAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      illustrationAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setSelectedPagesDraft(formatSelectedPagesList(book.selectedIllustrationPages) || '1-3');
  }, [book.id, book.selectedIllustrationPages]);

  useEffect(() => {
    setCoverImgFailed(false);
  }, [book.coverImage]);

  useEffect(() => {
    setSalesDraft(book.salesDescription || buildPersuasiveSalesDescription(book));
  }, [book.id, book.salesDescription]);

  useEffect(() => {
    if (!onUpdateBook) return;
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
  }, [salesDraft, book, onUpdateBook]);

  const activeCoverColor =
    book.coverColor || book.coverBrief?.palette_dominante?.[0] || '#1E3A8A';

  const handleSelectCoverColor = (hex: string) => {
    const cleanHex = hex.toUpperCase();
    setCoverStatusMsg(null);
    if (!onUpdateBook) return;
    const now = new Date().toISOString();
    const existingPalette = (book.coverBrief?.palette_dominante || []).filter(
      (c) => c.toLowerCase() !== cleanHex.toLowerCase()
    );
    onUpdateBook({
      ...book,
      coverColor: cleanHex,
      coverBrief: book.coverBrief
        ? {
            ...book.coverBrief,
            palette_dominante: [cleanHex, ...existingPalette].slice(0, 4),
          }
        : undefined,
      coverUpdatedAt: now,
      updatedAt: now,
    });
  };

  const activeIllustrationMode: IllustrationMode = resolveEffectiveIllustrationMode(book);
  const preparedSlotsBook =
    activeIllustrationMode !== 'none' ? assignIllustrationSlotsToBook(book) : book;
  const slotDetails = getIllustrationSlotDetails(preparedSlotsBook);

  const handleChangeIllustrationMode = (
    nextMode: IllustrationMode,
    customPages?: number[]
  ) => {
    if (!onUpdateBook) return;
    if (isGeneratingIllustrations) {
      illustrationAbortRef.current?.abort();
    }
    const now = new Date().toISOString();
    const updated = assignIllustrationSlotsToBook({
      ...book,
      enableImages: nextMode !== 'none',
      illustrationMode: nextMode,
      selectedIllustrationPages:
        nextMode === 'selected'
          ? customPages && customPages.length > 0
            ? customPages
            : parseSelectedPagesInput(selectedPagesDraft, book.targetPages || 200)
          : undefined,
      updatedAt: now,
    });
    onUpdateBook(updated);
    setCoverStatusMsg(
      nextMode === 'essential'
        ? 'Mode « Pages clés » activé : seules les pages utiles à la compréhension de chaque partie sont illustrées.'
        : nextMode === 'all'
        ? 'Illustrations activées sur toutes les pages. Cliquez sur « Lancer / Continuer » pour générer les visuels manquants.'
        : nextMode === 'selected'
        ? 'Pages ciblées enregistrées pour les illustrations.'
        : 'Illustrations désactivées pour ce livre.'
    );
  };

  const handleGenerateRealCover = async () => {
    try {
      setIsGeneratingCover(true);
      setCoverStatusMsg(null);
      setCoverErrorMsg(null);
      setCoverLoadingMsg('Création de la couverture fidèle au sujet...');
      setErrorMessage(null);

      const hordeRes = await generateCoverImageWithAiHorde(
        book,
        { coverColor: activeCoverColor },
        (msg) => setCoverLoadingMsg(msg)
      );
      const now = new Date().toISOString();
      onUpdateBook?.({
        ...book,
        coverColor: activeCoverColor,
        coverMode: 'auto',
        coverImage: hordeRes.coverImage,
        coverBrief: hordeRes.coverBrief,
        imageGenerationNotice: undefined,
        coverUpdatedAt: now,
        updatedAt: now,
      });
      setCoverStatusMsg('Image de couverture créée et appliquée au livre.');
    } catch (err: any) {
      const msg = err?.message || 'Erreur lors de la génération de l’image de couverture.';
      setCoverErrorMsg(msg);
      setErrorMessage(msg);
    } finally {
      setIsGeneratingCover(false);
      setCoverLoadingMsg(null);
    }
  };

  const handlePauseChapterIllustrations = () => {
    illustrationAbortRef.current?.abort();
    setIllustrationProgressText('Mise en pause et sauvegarde de la progression...');
  };

  const handleGenerateChapterIllustrations = async () => {
    if (!onUpdateBook || isGeneratingIllustrations) return;

    const controller = new AbortController();
    illustrationAbortRef.current = controller;

    try {
      setIsGeneratingIllustrations(true);
      setErrorMessage(null);
      setCoverErrorMsg(null);
      setCoverStatusMsg(null);
      setIllustrationProgressText('Préparation des pages à illustrer...');

      const result = await runResilientIllustrationBatch({
        book: {
          ...book,
          enableImages: true,
          illustrationMode: activeIllustrationMode === 'none' ? 'essential' : activeIllustrationMode,
        },
        signal: controller.signal,
        perImageMaxWaitMs: 95000,
        onProgress: (p) => {
          setIllustrationProgressText(p.statusMessage);
        },
        onBookUpdated: (updated) => {
          onUpdateBook(updated);
        },
      });

      if (result.aborted) {
        setCoverStatusMsg(
          `Pause enregistrée (${result.generatedCount} ajoutée(s) durant cette session · ${result.remainingCount} restante(s)).`
        );
      } else if (result.generatedCount > 0 && result.remainingCount === 0) {
        setCoverStatusMsg(
          `Toutes les illustrations (${slotDetails.total}) sont maintenant générées et intégrées !`
        );
      } else if (result.generatedCount > 0) {
        setCoverStatusMsg(
          `${result.generatedCount} illustration(s) sauvegardée(s) — ${result.remainingCount} restante(s). Vous pouvez cliquer sur « Continuer les illustrations » pour reprendre.`
        );
      } else if (result.lastError) {
        setCoverErrorMsg(result.lastError);
        setErrorMessage(result.lastError);
      }
    } catch (err: any) {
      const msg = err?.message || 'Erreur lors de la création des illustrations des pages.';
      setCoverErrorMsg(msg);
      setErrorMessage(msg);
    } finally {
      if (illustrationAbortRef.current === controller) {
        illustrationAbortRef.current = null;
      }
      setIsGeneratingIllustrations(false);
      setIllustrationProgressText(null);
    }
  };

  const handleUploadOwnCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateBook) return;
    setCoverStatusMsg(null);
    setErrorMessage(null);
    setIsUploadingCover(true);
    try {
      const dataUrl = await processUploadedCoverFile(file);
      const now = new Date().toISOString();
      onUpdateBook({
        ...book,
        coverImage: dataUrl,
        coverMode: 'import',
        coverUpdatedAt: now,
        updatedAt: now,
      });
      setCoverStatusMsg('Votre image de couverture importée a été appliquée au livre et au PDF.');
    } catch (err: any) {
      setErrorMessage(err?.message || "Impossible d'importer cette image de couverture.");
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleResetTypographicCover = () => {
    if (!onUpdateBook) return;
    setCoverStatusMsg(null);
    const now = new Date().toISOString();
    onUpdateBook({
      ...book,
      coverImage: undefined,
      coverMode: 'auto',
      coverUpdatedAt: now,
      updatedAt: now,
    });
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
        throw new Error(data?.error || 'Réparation éditoriale impossible pour le moment.');
      }
      onUpdateBook?.(data.book);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erreur lors de la réparation automatique.');
    } finally {
      setIsRepairing(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setIsExporting(true);
      setErrorMessage(null);
      setReadyPdfFile(null);
      const res = await exportBookToPdfWithResult(book, (msg) => setExportMessage(msg), {
        bypassAuditBlock: true,
      });
      if (res.url || res.dataUrl) {
        setReadyPdfFile(res);
      }
    } catch (err: any) {
      if (err instanceof PdfExportBlockedError) {
        onUpdateBook?.({
          ...book,
          qualityAudit: err.auditReport,
          updatedAt: new Date().toISOString(),
        });
        setErrorMessage(err.message);
      } else {
        setErrorMessage(`Erreur d'exportation: ${err.message}`);
        setTimeout(() => setErrorMessage(null), 4000);
      }
    } finally {
      setIsExporting(false);
      setExportMessage('');
    }
  };

  const handleShare = async () => {
    if (onShareBook) {
      try {
        setIsSharing(true);
        setErrorMessage(null);
        const url = await onShareBook(book);
        if (url) {
          setSharedBookUrl(url);
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2600);
        }
      } catch (err: any) {
        setErrorMessage(err?.message || 'Impossible de générer le lien de partage.');
      } finally {
        setIsSharing(false);
      }
      return;
    }
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopySalesDesc = () => {
    const textToCopy = salesDraft.trim() || buildPersuasiveSalesDescription(book);
    navigator.clipboard.writeText(textToCopy);
    setCopiedSalesDesc(true);
    setSalesStatusMsg('Description copiée : prête à être collée sur votre plateforme de vente.');
    setTimeout(() => {
      setCopiedSalesDesc(false);
    }, 2400);
  };

  const handleSalesDraftBlur = () => {
    if (!onUpdateBook) return;
    const trimmed = salesDraft.trim();
    if (trimmed && trimmed !== (book.salesDescription || '').trim()) {
      onUpdateBook({
        ...book,
        salesDescription: trimmed,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleOptimizeSalesWithAi = async () => {
    try {
      setIsOptimizingSales(true);
      setSalesErrorMsg(null);
      setSalesStatusMsg(null);
      const enhanced = await generateAiSalesDescription(book);
      setSalesDraft(enhanced);
      onUpdateBook?.({
        ...book,
        salesDescription: enhanced,
        updatedAt: new Date().toISOString(),
      });
      setSalesStatusMsg('Description commerciale rédigée et enregistrée pour ce livre.');
    } catch (err: any) {
      setSalesErrorMsg(
        err?.message || 'Impossible de générer la version IA pour le moment. Vous pouvez copier la description prête ci-dessus.'
      );
    } finally {
      setIsOptimizingSales(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070b16] text-slate-100 flex flex-col overflow-x-hidden">
      {/* Top Header */}
      <header className="px-4 py-3.5 sm:py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          onClick={onBack}
          className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-sm font-semibold tracking-wide text-white min-w-0 truncate text-center">
          Aperçu de votre e-book
        </h2>
        <button
          onClick={handleShare}
          className="p-2 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
          title="Partager le livre"
        >
          {copiedLink ? <Check className="w-5 h-5 text-emerald-400" /> : <Share2 className="w-5 h-5" />}
        </button>
      </header>

      {/* Main Preview Container */}
      <main className="flex-1 max-w-lg mx-auto w-full p-4 sm:p-6 flex flex-col justify-between items-center text-center min-w-0">
        {/* Clean Commercial Book Cover Card (Ready for selling platforms) */}
        {book.coverMode === 'import' && book.coverImage && !coverImgFailed ? (
          <div
            className="relative group my-auto w-full max-w-[320px] aspect-[1/1.45] rounded-2xl overflow-hidden shadow-[0_20px_50px_rgba(79,70,229,0.28)] border border-slate-700/80 bg-slate-900"
            style={{ borderColor: activeCoverColor }}
          >
            <img
              src={book.coverImage}
              alt={book.title}
              referrerPolicy="no-referrer"
              onError={() => setCoverImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
            />
          </div>
        ) : (
          <div
            className="relative group my-auto w-full max-w-[320px] aspect-[1/1.45] rounded-2xl overflow-hidden shadow-[0_20px_50px_rgba(79,70,229,0.28)] border-2 border-slate-700/80 bg-slate-900 flex flex-col justify-center p-5 sm:p-7"
            style={{ borderColor: activeCoverColor }}
          >
            {book.coverImage && !coverImgFailed ? (
              <img
                src={book.coverImage}
                alt={book.title}
                referrerPolicy="no-referrer"
                onError={() => setCoverImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover brightness-[0.82] transition-transform duration-700 group-hover:scale-105"
              />
            ) : (
              <div
                className="absolute inset-0 pointer-events-none flex items-center justify-center"
                style={{
                  background: `radial-gradient(circle at 50% 30%, ${activeCoverColor}, #070b16 88%)`,
                }}
              >
                <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-full border border-amber-400/20 flex items-center justify-center">
                  <div className="w-36 h-36 sm:w-40 sm:h-40 rotate-45 border border-amber-400/20 flex items-center justify-center" />
                </div>
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-slate-950/50 pointer-events-none" />

            {/* Clean Typographic Title & Optional Subtitle Only */}
            <div className="relative z-10 space-y-3 my-auto px-2 min-w-0 w-full">
              <h1 className="text-2xl sm:text-3xl font-serif font-black tracking-wide text-white drop-shadow-md leading-tight text-balance break-anywhere">
                {book.title}
              </h1>
              {book.subtitle && (
                <p className="text-xs sm:text-sm font-serif italic text-amber-200/95 drop-shadow break-anywhere">
                  {book.subtitle}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Cover Color & Real AI Cover Image Control Card */}
        {onUpdateBook && (
          <div className="w-full max-w-sm mt-5 p-4 rounded-2xl bg-slate-900/90 border border-slate-800 text-left space-y-3 shadow-lg min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <Palette className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-white uppercase tracking-wider leading-tight">
                  Couleur & Image de couverture
                </span>
              </div>
              <span className="text-[10px] font-mono text-slate-400 shrink-0">{activeCoverColor}</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {COVER_SWATCHES.map((sw) => {
                const isActive = activeCoverColor.toUpperCase() === sw.hex.toUpperCase();
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => handleSelectCoverColor(sw.hex)}
                    title={sw.label}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${sw.bgClass} ${
                      isActive ? 'border-amber-400 scale-110 ring-2 ring-amber-400/40' : 'border-white/20 hover:scale-105'
                    }`}
                    aria-label={sw.label}
                  />
                );
              })}
              <label
                className="ml-auto flex items-center space-x-1.5 px-2.5 py-1 rounded-xl border border-slate-700 bg-slate-950 hover:border-indigo-400 text-[11px] text-slate-300 cursor-pointer transition-colors"
                title="Choisir une couleur sur mesure"
              >
                <input
                  type="color"
                  value={activeCoverColor}
                  onChange={(e) => handleSelectCoverColor(e.target.value)}
                  className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                  aria-label="Couleur personnalisée de la couverture"
                />
                <span>Libre</span>
              </label>
            </div>

            <p className="text-[11px] text-slate-400">
              Page de couverture : c’est vous qui l’importez ou c’est à l’app de la créer ?
            </p>

            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
              <label className="py-2.5 px-3 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center leading-tight min-w-0">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadOwnCover}
                  className="hidden"
                />
                {isUploadingCover ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Importation...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    <span>C’est moi qui l’importe</span>
                  </>
                )}
              </label>

              <button
                type="button"
                onClick={handleGenerateRealCover}
                disabled={isGeneratingCover}
                className="py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 text-center leading-tight min-w-0"
              >
                {isGeneratingCover ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Création...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>À l’app de la créer</span>
                  </>
                )}
              </button>
            </div>

            {book.coverImage && (
              <button
                type="button"
                onClick={handleResetTypographicCover}
                className="text-[11px] text-slate-400 hover:text-white underline-offset-2 hover:underline transition-colors block text-left"
              >
                Revenir à la couverture typographique unie
              </button>
            )}

            {onOpenCoverEditor && (
              <button
                type="button"
                onClick={() => onOpenCoverEditor(book)}
                className="w-full py-2 px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-indigo-300 hover:text-white transition-colors text-center leading-tight break-words"
              >
                Modifier titre, sous-titre & placement sur la couverture
              </button>
            )}

            <div className="pt-3 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-white">
                  <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>Illustrations des pages</span>
                </div>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-indigo-300">
                  {activeIllustrationMode === 'none'
                    ? 'Désactivées'
                    : activeIllustrationMode === 'essential'
                    ? 'Pages clés (auto)'
                    : activeIllustrationMode === 'all'
                    ? 'Toutes les pages'
                    : 'Pages choisies'}
                </span>
              </div>

              {/* 3-stat dashboard: À illustrer / Illustrées / Restantes */}
              {activeIllustrationMode !== 'none' && (
                <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/90 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                    <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">À illustrer</div>
                      <div className="text-sm font-bold text-white mt-0.5">{slotDetails.total}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-500/30">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">Illustrées</div>
                      <div className="text-sm font-bold text-emerald-300 mt-0.5">{slotDetails.completed}</div>
                    </div>
                    <div
                      className={`p-2 rounded-lg border ${
                        slotDetails.missing > 0
                          ? 'bg-amber-950/30 border-amber-500/30'
                          : 'bg-slate-900/90 border-slate-800'
                      }`}
                    >
                      <div
                        className={`text-[10px] uppercase tracking-wider ${
                          slotDetails.missing > 0 ? 'text-amber-300/80' : 'text-slate-400'
                        }`}
                      >
                        Restantes
                      </div>
                      <div
                        className={`text-sm font-bold mt-0.5 ${
                          slotDetails.missing > 0 ? 'text-amber-300' : 'text-slate-300'
                        }`}
                      >
                        {slotDetails.missing}
                      </div>
                    </div>
                  </div>

                  {/* Progress bar */}
                  {slotDetails.total > 0 && (
                    <div className="space-y-1.5">
                      <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                        <div
                          className={`h-full transition-all duration-300 ${
                            slotDetails.missing === 0 ? 'bg-emerald-500' : 'bg-indigo-500'
                          }`}
                          style={{
                            width: `${Math.round((slotDetails.completed / Math.max(1, slotDetails.total)) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="text-[11px] text-slate-400 space-y-0.5 leading-snug break-words">
                        <div>
                          <span className="text-slate-300 font-medium">Pages ciblées :</span>{' '}
                          <span className="font-mono text-slate-300">
                            {formatSelectedPagesList(slotDetails.targetOrdinals) || '—'}
                          </span>
                        </div>
                        {slotDetails.readyOrdinals.length > 0 && (
                          <div className="text-emerald-300/90">
                            <span className="font-medium">Déjà illustrées :</span>{' '}
                            <span className="font-mono">{formatSelectedPagesList(slotDetails.readyOrdinals)}</span>
                          </div>
                        )}
                        {slotDetails.pendingOrdinals.length > 0 && (
                          <div className="text-amber-300/90">
                            <span className="font-medium">Pages restantes :</span>{' '}
                            <span className="font-mono">{formatSelectedPagesList(slotDetails.pendingOrdinals)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Mode switch (4 modes) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleChangeIllustrationMode('essential')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'essential'
                      ? 'bg-emerald-600/25 border-emerald-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Pages clés
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeIllustrationMode('all')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'all'
                      ? 'bg-indigo-600/25 border-indigo-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Toutes
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeIllustrationMode('selected')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'selected'
                      ? 'bg-indigo-600/25 border-indigo-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  À choisir
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeIllustrationMode('none')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'none'
                      ? 'bg-indigo-600/25 border-indigo-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Sans images
                </button>
              </div>

              {activeIllustrationMode === 'selected' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={selectedPagesDraft}
                    onChange={(e) => setSelectedPagesDraft(e.target.value)}
                    placeholder="Ex : 1, 3, 5-8"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseSelectedPagesInput(
                        selectedPagesDraft,
                        book.targetPages || 200
                      );
                      handleChangeIllustrationMode('selected', parsed.length > 0 ? parsed : [1]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold shrink-0"
                  >
                    Appliquer
                  </button>
                </div>
              )}

              {activeIllustrationMode !== 'none' && slotDetails.missing > 0 && (
                <div className="space-y-2">
                  {isGeneratingIllustrations ? (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 min-w-0 py-2.5 px-3 rounded-xl bg-indigo-500/15 border border-indigo-400/40 text-indigo-200 text-xs font-semibold flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span className="min-w-0 break-words">
                          {illustrationProgressText || 'Génération des illustrations...'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handlePauseChapterIllustrations}
                        className="py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-semibold flex items-center gap-1.5 shrink-0"
                        title="Mettre en pause et sauvegarder la progression"
                      >
                        <Pause className="w-3.5 h-3.5 shrink-0" />
                        <span>Pause</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGenerateChapterIllustrations}
                      className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 border border-indigo-400/40 text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 text-center leading-tight shadow-md shadow-indigo-600/20"
                    >
                      <Play className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {slotDetails.completed > 0
                          ? `Continuer les illustrations (${slotDetails.missing} restante${slotDetails.missing > 1 ? 's' : ''})`
                          : `Lancer les illustrations (${slotDetails.missing} page${slotDetails.missing > 1 ? 's' : ''})`}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {activeIllustrationMode !== 'none' && slotDetails.total > 0 && slotDetails.missing === 0 && (
                <div className="px-3 py-2 rounded-xl bg-emerald-950/35 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-2 font-medium">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Toutes les illustrations ciblées ({slotDetails.total}/{slotDetails.total}) sont prêtes dans votre livre.
                  </span>
                </div>
              )}
            </div>

            {coverLoadingMsg && (
              <p className="text-[11px] text-amber-200 flex items-center gap-1.5 min-w-0 break-words">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="min-w-0 break-words">{coverLoadingMsg}</span>
              </p>
            )}
            {coverStatusMsg && (
              <p className="text-[11px] text-emerald-300 break-words">{coverStatusMsg}</p>
            )}
            {coverErrorMsg && (
              <p className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2 break-words">
                {coverErrorMsg}
              </p>
            )}
            {book.imageGenerationNotice && (
              <p className="text-[11px] text-amber-300/90 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3 py-2 break-words">
                {book.imageGenerationNotice}
              </p>
            )}
          </div>
        )}

        {/* Copy-Paste Commercial Sales Description Card */}
        <div className="w-full max-w-sm mt-4 p-4 rounded-2xl bg-slate-900/90 border border-slate-800 text-left space-y-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Description de vente à copier
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Prête à coller sur Amazon KDP, Chariow, Gumroad, Kobo ou Payhip pour convaincre vos acheteurs.
              </p>
            </div>
          </div>

          <textarea
            value={salesDraft}
            onChange={(e) => setSalesDraft(e.target.value)}
            onBlur={handleSalesDraftBlur}
            rows={8}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-indigo-500 resize-y"
            aria-label="Description commerciale du livre"
          />

          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopySalesDesc}
              className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 text-center leading-tight min-w-0"
            >
              {copiedSalesDesc ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>Copié !</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Copier la description</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleOptimizeSalesWithAi}
              disabled={isOptimizingSales}
              className="py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 hover:text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 text-center leading-tight min-w-0"
            >
              {isOptimizingSales ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Rédaction...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Version IA vendeuse</span>
                </>
              )}
            </button>
          </div>

          {salesStatusMsg && (
            <p className="text-[11px] text-emerald-300 break-words">{salesStatusMsg}</p>
          )}
          {salesErrorMsg && (
            <p className="text-[11px] text-rose-300 break-words">{salesErrorMsg}</p>
          )}
        </div>

        {/* 10s Promotional Voiceover Card */}
        <div className="w-full max-w-sm mt-4 shadow-xl">
          <PromoVoiceoverBox book={book} onUpdateBook={onUpdateBook} compact />
        </div>

        {/* Pre-publication [À VÉRIFIER] scan, Launch Checklist & Real Sales Tracker */}
        <div className="w-full max-w-sm mt-4 shadow-xl">
          <BookLaunchTrackerPanel book={book} onEditBook={onEdit} compact />
        </div>

        {/* Quality Audit Certification Card (4 Axes + Blocking) */}
        {book.qualityAudit && (
          <div
            className={`w-full max-w-sm mt-4 p-4 rounded-2xl bg-slate-900/90 border text-left space-y-2.5 shadow-xl backdrop-blur-md min-w-0 ${
              book.qualityAudit.exportBlocked
                ? 'border-rose-500/50'
                : book.qualityAudit.isApproved
                ? 'border-emerald-500/40'
                : 'border-amber-500/40'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                {book.qualityAudit.exportBlocked ? (
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                )}
                <span className="text-xs font-bold text-white uppercase tracking-wider truncate">
                  Contrôle Qualité ALIAS
                </span>
              </div>
              <span
                className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                  book.qualityAudit.exportBlocked
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : book.qualityAudit.isApproved
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                {book.qualityAudit.exportBlocked ? 'Bloqué' : 'Validé'} · {book.qualityAudit.score}/100
              </span>
            </div>

            <p className="text-[11px] text-slate-300 font-medium leading-relaxed">
              {book.qualityAudit.statusSummary}
            </p>

            {/* 4-Axis Compact Pills */}
            {book.qualityAudit.fourAxisChecks && (
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {[
                  { code: 'A Contenu', axis: book.qualityAudit.fourAxisChecks.content },
                  { code: 'B Scientifique', axis: book.qualityAudit.fourAxisChecks.scientific },
                  { code: 'C Visuel', axis: book.qualityAudit.fourAxisChecks.visual },
                  { code: 'D Document', axis: book.qualityAudit.fourAxisChecks.document },
                ].map(({ code, axis }) => {
                  const statusKind = !axis.passed
                    ? 'fail'
                    : axis.errors.length > 0
                    ? 'warning'
                    : 'pass';
                  const badgeCls =
                    statusKind === 'pass'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : statusKind === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-300';
                  return (
                    <div
                      key={code}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] font-semibold flex items-center justify-between min-w-0 ${badgeCls}`}
                      title={axis.errors[0] || axis.summary || axis.label}
                    >
                      <span className="truncate min-w-0">{code}</span>
                      <span className="ml-1 uppercase font-mono shrink-0">
                        {statusKind === 'pass' ? 'OK' : statusKind === 'warning' ? 'ATTN' : 'ERR'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Critical Errors & Auto-Repair Trigger */}
            {book.qualityAudit.exportBlocked && book.qualityAudit.criticalErrors && book.qualityAudit.criticalErrors.length > 0 && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/30 space-y-2">
                <div className="text-[10px] font-bold text-rose-200 uppercase tracking-wide">
                  Export PDF bloqué — corrections requises :
                </div>
                <ul className="space-y-1 text-[10px] text-rose-200/90 list-disc pl-4">
                  {book.qualityAudit.criticalErrors.slice(0, 4).map((err, idx) => (
                    <li key={idx} className="break-words">{err}</li>
                  ))}
                </ul>
                {onUpdateBook && (
                  <button
                    type="button"
                    onClick={handleRepairBook}
                    disabled={isRepairing}
                    className="w-full py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-tight"
                  >
                    {isRepairing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Réparation et revalidation en cours...</span>
                      </>
                    ) : (
                      <>
                        <Wrench className="w-3.5 h-3.5 shrink-0" />
                        <span>Corriger automatiquement et revérifier</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAuditDetails(!showAuditDetails)}
              className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center space-x-1 pt-0.5 font-semibold"
            >
              <span>{showAuditDetails ? 'Masquer la grille d’évaluation' : 'Afficher les détails de contrôle'}</span>
              {showAuditDetails ? <ChevronUp className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
            </button>

            {showAuditDetails && (
              <div className="pt-2 border-t border-slate-800 text-[10px] space-y-1.5 text-slate-300">
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Conformité au sujet</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.subjectRelevance}/25</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Exactitude & Fiabilité factuelle</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.accuracyAndFactuality}/20</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Profondeur & Utilité</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.depthAndUtility}/15</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Originalité & Anti-répétition</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.originalityAndAntiRepetition}/15</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Cohérence & Progression</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.coherenceAndStructure}/10</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Qualité de la langue</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.languageQuality}/10</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="min-w-0">Mise en page & Découpage</span>
                  <span className="font-mono text-emerald-400 shrink-0">{book.qualityAudit.scores.layoutAndPageCompliance}/5</span>
                </div>
                <div className="pt-1.5 text-[9px] text-slate-400 border-t border-slate-800/60 space-y-0.5">
                  {book.qualityAudit.passedChecks.slice(0, 4).map((check, i) => (
                    <div key={i} className="text-emerald-300/80 break-words">✓ {check}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Research Dossier Badge if present */}
        {book.researchDossier && (
          <div className="w-full max-w-sm mt-3 p-3.5 rounded-2xl bg-blue-950/40 border border-blue-500/30 text-left space-y-1 shadow-lg backdrop-blur-md min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <Globe className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="text-xs font-bold text-white uppercase tracking-wider truncate">
                  Documentation Web Intégrée
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 shrink-0 whitespace-nowrap">
                Google Search
              </span>
            </div>
            <p className="text-[11px] text-slate-300 break-words">
              {book.researchDossier.keyFacts?.length || 0} faits vérifiés et {book.researchDossier.technicalFormulasOrConcepts?.length || 0} formules/concepts documentés en arrière-plan.
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="w-full space-y-3 pt-6 max-w-sm">
          {/* Read Now Button */}
          <button
            onClick={onRead}
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-bold text-sm shadow-xl shadow-indigo-600/30 transition-all flex items-center justify-center gap-2 text-center leading-tight"
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Lire maintenant (Feuilleter le livre)</span>
          </button>

          {/* Edit Button */}
          <button
            onClick={onEdit}
            className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 text-center leading-tight"
          >
            <Edit3 className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Modifier le contenu & illustrations</span>
          </button>

          {/* Download Center Button */}
          <button
            onClick={() => {
              if (onDownload) {
                onDownload();
              } else {
                handleDownloadPdf();
              }
            }}
            disabled={isExporting}
            className="w-full py-3 px-4 rounded-2xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 text-center leading-tight min-w-0"
          >
            <Download className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="min-w-0 break-words">{isExporting ? exportMessage || 'Exportation...' : 'Télécharger (PDF, EPUB, TXT, JSON)'}</span>
          </button>

          {/* Share Book Link Button */}
          {onShareBook && (
            <button
              type="button"
              onClick={handleShare}
              disabled={isSharing}
              className="w-full py-3 px-4 rounded-2xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-2 text-center leading-tight min-w-0 disabled:opacity-60"
            >
              {isSharing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Publication du lien de partage...</span>
                </>
              ) : copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>Lien du livre copié !</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span>Partager ce livre par lien</span>
                </>
              )}
            </button>
          )}

          {sharedBookUrl && (
            <div className="p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 text-left space-y-1.5 min-w-0">
              <p className="text-[11px] font-semibold text-emerald-200">
                Lien public prêt (lecture & téléchargement sur tous appareils) :
              </p>
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  readOnly
                  value={sharedBookUrl}
                  onFocus={(e) => e.target.select()}
                  className="flex-1 min-w-0 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(sharedBookUrl).catch(() => {});
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold shrink-0"
                >
                  Copier
                </button>
              </div>
            </div>
          )}

          {readyPdfFile && (readyPdfFile.url || readyPdfFile.dataUrl) && (
            <DownloadReadyCard
              file={readyPdfFile}
              title={book.title}
              formatLabel="PDF"
              onClose={() => setReadyPdfFile(null)}
            />
          )}

          {/* Delete Book Button */}
          {onDelete && (
            <button
              onClick={() => setShowDeleteModal(true)}
              className="w-full py-2.5 px-4 rounded-2xl bg-red-950/40 hover:bg-red-900/50 border border-red-500/30 text-red-300 hover:text-red-100 text-xs font-semibold transition-all flex items-center justify-center gap-2 text-center leading-tight"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Supprimer cet e-book</span>
            </button>
          )}

          {errorMessage && (
            <p className="text-xs text-rose-400 animate-in fade-in break-words">{errorMessage}</p>
          )}
        </div>
      </main>

      {/* In-App Delete Confirmation Modal */}
      <DeleteBookModal
        isOpen={showDeleteModal}
        book={book}
        onClose={() => setShowDeleteModal(false)}
        onConfirmDelete={() => onDelete?.()}
      />
    </div>
  );
};
