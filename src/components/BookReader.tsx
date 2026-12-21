import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Sun,
  Moon,
  Bookmark,
  BookmarkCheck,
  Maximize2,
  Minimize2,
  Type,
  List,
  Sparkles,
  Download,
  Share2,
  RotateCcw,
  Trash2,
  Globe,
  X,
  Megaphone,
  Palette,
  Image as ImageIcon,
  Loader2,
  Check,
} from 'lucide-react';
import { Book, BookPage, IllustrationMode } from '../types/book';
import { compileBookToPages } from '../utils/pageLayout';
import { soundPlayer } from '../utils/audioEffects';
import { updateReadingProgress, toggleBookmark } from '../utils/storage';
import { exportBookToPdfWithResult } from '../utils/pdfExport';
import { PreparedDownload } from '../utils/fileDownload';
import { DownloadReadyCard } from './DownloadReadyCard';
import { PhysicalPageFlip } from './PhysicalPageFlip';
import { DeleteBookModal } from './DeleteBookModal';
import { useAppSettings } from '../context/AppSettingsContext';
import {
  speakTextSmart,
  stopAllSpeech,
  warmUpBrowserVoices,
} from '../utils/speechPlayback';
import {
  assignIllustrationSlotsToBook,
  formatSelectedPagesList,
  getIllustrationSlotDetails,
  parseSelectedPagesInput,
  resolveEffectiveIllustrationMode,
} from '../utils/illustrationPlanner';
import {
  IllustrationBatchProgress,
  runResilientIllustrationBatch,
} from '../utils/illustrationBatchRunner';

interface BookReaderProps {
  book: Book;
  onBack: () => void;
  onUpdateBook?: (updatedBook: Book) => void;
  onOpenPreview?: (book: Book) => void;
  onEditBook?: (book: Book) => void;
  onOpenDownloads?: (book: Book) => void;
  onOpenSalesDescription?: (book: Book) => void;
  onOpenCoverEditor?: (book: Book) => void;
  onShareBook?: (book: Book) => Promise<string | null>;
  onDeleteBook?: (bookId: string) => void;
}

type ReaderTheme = 'document' | 'sepia' | 'light' | 'dark' | 'oled';

export const BookReader: React.FC<BookReaderProps> = ({
  book,
  onBack,
  onUpdateBook,
  onOpenPreview,
  onEditBook,
  onOpenDownloads,
  onOpenSalesDescription,
  onOpenCoverEditor,
  onShareBook,
  onDeleteBook,
}) => {
  const { settings, languageOption, resolveAudioBcp47, t } = useAppSettings();
  const pages: BookPage[] = useMemo(() => compileBookToPages(book), [book]);
  const totalPages = pages.length;

  const hasCustomDocumentBg =
    (book.documentBackgroundMode === 'color' && Boolean(book.documentBackgroundColor)) ||
    (book.documentBackgroundMode === 'image' && Boolean(book.documentBackgroundImage));

  // View state
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(() => {
    return Math.min(Math.max(0, (book.lastReadPage || 1) - 1), totalPages - 1);
  });
  const [theme, setTheme] = useState<ReaderTheme>(() =>
    hasCustomDocumentBg ? 'document' : settings.defaultReaderTheme
  );
  const [fontSize, setFontSize] = useState<number>(settings.defaultReaderFontSize);

  useEffect(() => {
    if (hasCustomDocumentBg) {
      setTheme('document');
    } else {
      setTheme((prev) => (prev === 'document' ? settings.defaultReaderTheme : prev));
    }
  }, [
    book.id,
    book.documentBackgroundMode,
    book.documentBackgroundColor,
    book.documentBackgroundImage,
    hasCustomDocumentBg,
    settings.defaultReaderTheme,
  ]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(settings.readerSoundEffects);
  const [showToc, setShowToc] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [bookmarks, setBookmarks] = useState<number[]>(book.bookmarks || []);
  const [pdfGenerating, setPdfGenerating] = useState<string | null>(null);
  const [readyPdfFile, setReadyPdfFile] = useState<PreparedDownload | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);
  const [showResearchModal, setShowResearchModal] = useState<boolean>(false);
  const [showIllustrationsPanel, setShowIllustrationsPanel] = useState<boolean>(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(false);
  const [isGeneratingIllustrations, setIsGeneratingIllustrations] = useState<boolean>(false);
  const [illustrationProgress, setIllustrationProgress] = useState<IllustrationBatchProgress | null>(null);
  const [selectedPagesDraft, setSelectedPagesDraft] = useState<string>(
    () => formatSelectedPagesList(book.selectedIllustrationPages) || '1-3'
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const illustrationAbortRef = useRef<AbortController | null>(null);

  const activeIllustrationMode = resolveEffectiveIllustrationMode(book);
  const slotDetails = useMemo(() => {
    if (activeIllustrationMode === 'none') {
      return getIllustrationSlotDetails(book);
    }
    const hasAssignedScenes = (book.chapters || []).some((ch) => (ch.scenes || []).length > 0);
    return getIllustrationSlotDetails(
      hasAssignedScenes ? book : assignIllustrationSlotsToBook(book)
    );
  }, [book, activeIllustrationMode]);

  useEffect(() => {
    setSelectedPagesDraft(formatSelectedPagesList(book.selectedIllustrationPages) || '1-3');
  }, [book.id, book.selectedIllustrationPages]);

  useEffect(() => {
    return () => {
      illustrationAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3800);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleChangeReaderIllustrationMode = (
    nextMode: IllustrationMode,
    customPages?: number[]
  ) => {
    if (!onUpdateBook) return;
    if (isGeneratingIllustrations) {
      illustrationAbortRef.current?.abort();
    }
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
      updatedAt: new Date().toISOString(),
    });
    onUpdateBook(updated);
    setToastMessage(
      nextMode === 'essential'
        ? 'Mode Pages clés activé pour faciliter la compréhension.'
        : nextMode === 'all'
        ? 'Toutes les pages sélectionnées pour les illustrations.'
        : nextMode === 'selected'
        ? 'Pages ciblées enregistrées.'
        : 'Illustrations désactivées pour ce livre.'
    );
  };

  const handlePauseIllustrations = () => {
    illustrationAbortRef.current?.abort();
    setToastMessage('Mise en pause et sauvegarde de la progression...');
  };

  const handleContinueIllustrations = async () => {
    if (!onUpdateBook || isGeneratingIllustrations) return;
    const controller = new AbortController();
    illustrationAbortRef.current = controller;

    try {
      setIsGeneratingIllustrations(true);
      setBannerDismissed(false);
      setIllustrationProgress({
        completed: slotDetails.completed,
        total: slotDetails.total,
        remaining: slotDetails.missing,
        generatedInRun: 0,
        failedInRun: 0,
        statusMessage: 'Préparation des illustrations manquantes...',
      });

      const result = await runResilientIllustrationBatch({
        book: {
          ...book,
          enableImages: true,
          illustrationMode: activeIllustrationMode === 'none' ? 'essential' : activeIllustrationMode,
        },
        signal: controller.signal,
        perImageMaxWaitMs: 95000,
        onProgress: (p) => setIllustrationProgress(p),
        onBookUpdated: (updated) => {
          onUpdateBook(updated);
        },
      });

      if (result.aborted) {
        setToastMessage(
          `Pause enregistrée (${result.generatedCount} ajoutée(s) · ${result.remainingCount} restante(s)).`
        );
      } else if (result.remainingCount === 0) {
        setToastMessage('Toutes les illustrations sont terminées et affichées dans le livre !');
      } else if (result.generatedCount > 0) {
        setToastMessage(
          `${result.generatedCount} illustration(s) enregistrée(s) — ${result.remainingCount} restante(s).`
        );
      } else if (result.lastError) {
        setToastMessage(result.lastError);
      }
    } catch (err: any) {
      setToastMessage(err?.message || 'Erreur lors de la génération des illustrations.');
    } finally {
      if (illustrationAbortRef.current === controller) {
        illustrationAbortRef.current = null;
      }
      setIsGeneratingIllustrations(false);
      setIllustrationProgress(null);
    }
  };

  // Responsive: Two pages on desktop (>=900px), single on mobile
  const [isDesktop, setIsDesktop] = useState<boolean>(false);

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 900);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Debounced sync reading progress to prevent localStorage serialization jank on page flip
  useEffect(() => {
    const timer = setTimeout(() => {
      updateReadingProgress(book.id, currentPageIndex + 1, totalPages);
    }, 350);
    return () => clearTimeout(timer);
  }, [book.id, currentPageIndex, totalPages]);

  const step = isDesktop ? 2 : 1;

  const nextPage = () => {
    setCurrentPageIndex((prev) => {
      if (!isDesktop) {
        if (prev >= totalPages - 1) return prev;
        if (soundEnabled) soundPlayer.playFlipSound();
        return Math.min(prev + 1, totalPages - 1);
      }
      // Desktop normalized spread: 0 -> 1, odd -> odd + 2, even -> even + 1
      const target = prev === 0 ? 1 : prev % 2 === 1 ? prev + 2 : prev + 1;
      if (target >= totalPages) return prev;
      if (soundEnabled) soundPlayer.playFlipSound();
      return target;
    });
  };

  const prevPage = () => {
    setCurrentPageIndex((prev) => {
      if (prev <= 0) return prev;
      if (!isDesktop) {
        if (soundEnabled) soundPlayer.playFlipSound();
        return Math.max(0, prev - 1);
      }
      const leftIdx = prev % 2 === 1 ? prev : prev - 1;
      const target = leftIdx <= 1 ? 0 : Math.max(1, leftIdx - 2);
      if (soundEnabled) soundPlayer.playFlipSound();
      return target;
    });
  };

  // Single authoritative keyboard navigation (never duplicated inside PhysicalPageFlip)
  const nextRef = useRef(nextPage);
  const prevRef = useRef(prevPage);
  nextRef.current = nextPage;
  prevRef.current = prevPage;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        nextRef.current();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        prevRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const jumpToPage = (targetIdx: number) => {
    if (soundEnabled) soundPlayer.playFlipSound();
    setCurrentPageIndex(Math.min(Math.max(0, targetIdx), totalPages - 1));
    setShowToc(false);
  };

  const handleToggleBookmark = () => {
    const updated = toggleBookmark(book.id, currentPageIndex + 1);
    setBookmarks(updated);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setReadyPdfFile(null);
      const res = await exportBookToPdfWithResult(book, (msg) => setPdfGenerating(msg), {
        bypassAuditBlock: true,
      });
      if (res.url || res.dataUrl) {
        setReadyPdfFile(res);
      }
      setToastMessage('PDF prêt !');
    } catch (err: any) {
      setToastMessage(`Erreur export PDF: ${err.message || 'Téléchargement interrompu'}`);
    } finally {
      setPdfGenerating(null);
    }
  };

  const handleDownloadClick = () => {
    if (onOpenDownloads) {
      onOpenDownloads(book);
    } else {
      handleDownloadPdf();
    }
  };

  const handleShareClick = async () => {
    if (!onShareBook) return;
    try {
      setToastMessage('Création du lien de partage...');
      const url = await onShareBook(book);
      if (url) {
        setToastMessage('Lien de partage copié ! Quiconque ouvre ce lien pourra lire et télécharger ce livre.');
      }
    } catch (err: any) {
      setToastMessage(err?.message || 'Impossible de partager ce livre.');
    }
  };

  // ----------------------------------------------------
  // AUDIO NARRATION STATE & TTS (Follows App Settings Language)
  // ----------------------------------------------------
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [speechRate, setSpeechRate] = useState<number>(settings.speechRate);
  const [activeSpeechText, setActiveSpeechText] = useState<string>('');
  const speechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const readerAudioRef = useRef<HTMLAudioElement | null>(null);
  const readerTtsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setSpeechRate(settings.speechRate);
  }, [settings.speechRate]);

  const activeAudioBcp47 = resolveAudioBcp47(book.language);

  // Extract readable text from current visible page
  const currentVisibleText = useMemo(() => {
    const leftPage = pages[currentPageIndex];
    const rightPage = isDesktop && pages[currentPageIndex + 1] ? pages[currentPageIndex + 1] : null;

    let textChunks: string[] = [];
    if (leftPage?.chapterTitle) textChunks.push(leftPage.chapterTitle);
    if (leftPage?.text) textChunks.push(...leftPage.text);
    if (rightPage?.chapterTitle) textChunks.push(rightPage.chapterTitle);
    if (rightPage?.text) textChunks.push(...rightPage.text);

    return textChunks.join('. ');
  }, [currentPageIndex, isDesktop, pages]);

  const stopAudio = () => {
    stopAllSpeech(readerTtsAbortRef);
    setIsLoadingAudio(false);
    setIsPlayingAudio(false);
  };

  const toggleAudio = () => {
    if (isPlayingAudio || isLoadingAudio) {
      stopAudio();
      return;
    }

    const textToRead = currentVisibleText || book.description || book.title;
    if (!textToRead.trim()) return;

    setActiveSpeechText(textToRead);

    void speakTextSmart({
      text: textToRead,
      bcp47: activeAudioBcp47,
      voice: settings.ttsVoice,
      rate: speechRate,
      abortRef: readerTtsAbortRef,
      onLoading: () => {
        setIsLoadingAudio(true);
        setIsPlayingAudio(false);
      },
      onStart: () => {
        setIsLoadingAudio(false);
        setIsPlayingAudio(true);
        setActiveSpeechText(textToRead);
      },
      onEnd: () => {
        setIsLoadingAudio(false);
        setIsPlayingAudio(false);
        if (currentPageIndex + step < totalPages) {
          nextPage();
        }
      },
      onError: (msg) => {
        setIsLoadingAudio(false);
        setIsPlayingAudio(false);
        setToastMessage(msg);
      },
    });
  };

  useEffect(() => {
    const cleanupVoices = warmUpBrowserVoices();
    return () => {
      cleanupVoices();
      stopAllSpeech(readerTtsAbortRef);
    };
  }, []);

  // Theme styles
  const themeStyles = {
    sepia: {
      bg: 'bg-[#18130e]',
      pageBg: 'bg-[#fbf4e4]',
      pageText: 'text-[#2e2318]',
      pageMuted: 'text-[#7a6a57]',
      border: 'border-[#ebd9be]',
      spine: 'from-black/20 via-black/5 to-transparent',
      bookShadow: 'shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)]',
      font: 'font-serif'
    },
    light: {
      bg: 'bg-[#0f172a]',
      pageBg: 'bg-[#ffffff]',
      pageText: 'text-[#0f172a]',
      pageMuted: 'text-[#64748b]',
      border: 'border-[#e2e8f0]',
      spine: 'from-black/15 via-black/5 to-transparent',
      bookShadow: 'shadow-[0_25px_60px_-15px_rgba(0,0,0,0.8)]',
      font: 'font-serif'
    },
    dark: {
      bg: 'bg-[#060913]',
      pageBg: 'bg-[#121929]',
      pageText: 'text-[#e2e8f0]',
      pageMuted: 'text-[#94a3b8]',
      border: 'border-[#1e293b]',
      spine: 'from-white/10 via-transparent to-black/30',
      bookShadow: 'shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)]',
      font: 'font-sans'
    },
    oled: {
      bg: 'bg-[#000000]',
      pageBg: 'bg-[#09090b]',
      pageText: 'text-[#d4d4d8]',
      pageMuted: 'text-[#71717a]',
      border: 'border-[#27272a]',
      spine: 'from-white/5 via-transparent to-black/40',
      bookShadow: 'shadow-[0_25px_60px_-15px_rgba(0,0,0,0.95)]',
      font: 'font-sans'
    },
    document: {
      bg: 'bg-[#0b101d]',
      pageBg: 'bg-[#fcfaf6]',
      pageText: 'text-[#1e293b]',
      pageMuted: 'text-[#64748b]',
      border: 'border-[#e2e8f0]',
      spine: 'from-black/15 via-black/5 to-transparent',
      bookShadow: 'shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)]',
      font: 'font-serif'
    }
  }[theme];

  return (
    <div className={`fixed inset-0 z-50 flex flex-col ${themeStyles.bg} text-slate-100 transition-colors select-none overflow-x-hidden`}>
      {/* TOP READER BAR */}
      <header className="h-14 px-2.5 sm:px-4 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-1">
          <button
            onClick={onBack}
            className="p-1.5 sm:p-2 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition-colors flex items-center space-x-1 shrink-0"
            title="Retour à la bibliothèque"
          >
            <ArrowLeft className="w-5 h-5" />
            <span className="text-xs hidden sm:inline">{t('reader.library')}</span>
          </button>
          <div className="h-5 w-px bg-slate-700 shrink-0" />
          <div className="min-w-0 flex-1 max-w-[260px] sm:max-w-xs">
            <h1 className="text-sm font-semibold truncate text-white">{book.title}</h1>
            <p className="text-[10px] text-slate-400 truncate">{book.subtitle || `Style ${book.visualStyle}`}</p>
          </div>
        </div>

        {/* Actions & Settings */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {/* Audio narration button */}
          <button
            onClick={() => void toggleAudio()}
            className={`px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-medium flex items-center space-x-1.5 transition-all shrink-0 ${
              isPlayingAudio
                ? 'bg-indigo-600 text-white animate-pulse shadow-lg shadow-indigo-500/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
            title={`${t('reader.audioLangLabel')} (${activeAudioBcp47})`}
          >
            {isLoadingAudio ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isPlayingAudio ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {isPlayingAudio ? t('reader.pause') : t('reader.listen')}
            </span>
          </button>

          {/* Illustrations Tracker & Resume Toggle */}
          {(activeIllustrationMode !== 'none' || onUpdateBook) && (
            <button
              type="button"
              onClick={() => {
                setShowIllustrationsPanel(!showIllustrationsPanel);
                setShowSettings(false);
              }}
              className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors shrink-0 border ${
                isGeneratingIllustrations
                  ? 'bg-indigo-600 text-white border-indigo-400'
                  : slotDetails.missing > 0
                  ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/40'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
              }`}
              title="Suivi et reprise des illustrations du livre"
            >
              {isGeneratingIllustrations ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="font-mono tabular-nums">
                {activeIllustrationMode === 'none'
                  ? 'Images'
                  : `${slotDetails.completed}/${slotDetails.total}`}
              </span>
              {slotDetails.missing > 0 && (
                <span className="hidden md:inline text-[10px] opacity-90">
                  ({slotDetails.missing} rest.)
                </span>
              )}
            </button>
          )}

          {/* Table of contents toggle */}
          <button
            onClick={() => setShowToc(!showToc)}
            className={`p-1.5 sm:p-2 rounded-lg transition-colors shrink-0 ${showToc ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 text-slate-300'}`}
            title="Table des matières"
          >
            <List className="w-4 h-4" />
          </button>

          {/* Bookmark toggle */}
          <button
            onClick={handleToggleBookmark}
            className="p-1.5 sm:p-2 rounded-lg hover:bg-slate-800 text-slate-300 transition-colors shrink-0"
            title="Ajouter un marque-page"
          >
            {bookmarks.includes(currentPageIndex + 1) ? (
              <BookmarkCheck className="w-4 h-4 text-amber-400" />
            ) : (
              <Bookmark className="w-4 h-4" />
            )}
          </button>

          {/* Research Dossier button if present */}
          {book.researchDossier && (
            <button
              onClick={() => setShowResearchModal(true)}
              className="hidden sm:inline-flex p-2 rounded-lg hover:bg-slate-800 text-blue-400 hover:text-blue-300 transition-colors shrink-0"
              title="Dossier de recherche Web & Sources vérifiées"
            >
              <Globe className="w-4 h-4" />
            </button>
          )}

          {/* Font / Layout Settings */}
          <button
            onClick={() => {
              setShowSettings(!showSettings);
              setShowIllustrationsPanel(false);
            }}
            className={`p-1.5 sm:p-2 rounded-lg transition-colors shrink-0 ${showSettings ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 text-slate-300'}`}
            title="Paramètres d'affichage"
          >
            <Type className="w-4 h-4" />
          </button>

          {/* Sales Description */}
          {onOpenSalesDescription && (
            <button
              onClick={() => onOpenSalesDescription(book)}
              className="hidden sm:inline-flex p-2 rounded-lg hover:bg-slate-800 text-amber-300 hover:text-amber-200 transition-colors shrink-0"
              title="Voir et copier la description pour la vente"
            >
              <Megaphone className="w-4 h-4" />
            </button>
          )}

          {/* Edit Cover */}
          {onOpenCoverEditor && (
            <button
              onClick={() => onOpenCoverEditor(book)}
              className="hidden sm:inline-flex p-2 rounded-lg hover:bg-slate-800 text-indigo-300 hover:text-white transition-colors shrink-0"
              title="Modifier la page de couverture"
              aria-label="Modifier la page de couverture"
            >
              <Palette className="w-4 h-4" />
            </button>
          )}

          {/* Share */}
          {onShareBook && (
            <button
              onClick={handleShareClick}
              className="hidden sm:inline-flex p-2 rounded-lg hover:bg-slate-800 text-emerald-300 hover:text-emerald-200 transition-colors shrink-0"
              title="Partager ce livre par lien"
              aria-label="Partager ce livre par lien"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}

          {/* Download */}
          <button
            onClick={handleDownloadClick}
            disabled={!!pdfGenerating}
            className="p-1.5 sm:p-2 rounded-lg hover:bg-slate-800 text-slate-300 transition-colors relative shrink-0"
            title="Télécharger l'e-book (PDF, EPUB, TXT, JSON)"
          >
            <Download className="w-4 h-4 text-indigo-400" />
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 transition-colors hidden sm:block shrink-0"
            title="Plein écran"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* SLIM IN-BOOK ILLUSTRATION PROGRESS & RESUME BAR */}
      {onUpdateBook && activeIllustrationMode !== 'none' && (isGeneratingIllustrations || (slotDetails.missing > 0 && !bannerDismissed)) && (
        <div className="px-3 sm:px-5 py-2 bg-slate-900/95 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs z-20">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {isGeneratingIllustrations ? (
              <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin shrink-0" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className="text-slate-200 truncate">
              {isGeneratingIllustrations
                ? illustrationProgress?.statusMessage || 'Génération des illustrations...'
                : `Illustrations : ${slotDetails.completed}/${slotDetails.total} terminée(s) · ${slotDetails.missing} restante(s)`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isGeneratingIllustrations ? (
              <button
                type="button"
                onClick={handlePauseIllustrations}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold flex items-center gap-1"
              >
                <Pause className="w-3 h-3" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleContinueIllustrations}
                className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center gap-1"
              >
                <Play className="w-3 h-3" />
                <span>Continuer ({slotDetails.missing})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowIllustrationsPanel(true)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
            >
              Détails
            </button>
            {!isGeneratingIllustrations && (
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                aria-label="Masquer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* PDF Generating toast */}
      {pdfGenerating && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] bg-indigo-600 text-white px-4 py-2 rounded-2xl text-xs shadow-xl flex items-center space-x-2 text-center animate-bounce">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="break-words">{pdfGenerating}</span>
        </div>
      )}

      {/* Ready PDF direct fallback bar */}
      {readyPdfFile && (readyPdfFile.url || readyPdfFile.dataUrl) && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50">
          <DownloadReadyCard
            file={readyPdfFile}
            title={book.title}
            compact
            onClose={() => setReadyPdfFile(null)}
          />
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] bg-slate-800 border border-slate-600 text-slate-100 px-4 py-2.5 rounded-2xl text-xs shadow-2xl flex items-center space-x-2 text-center animate-fade-in">
          <span className="break-words">{toastMessage}</span>
        </div>
      )}

      {/* ILLUSTRATIONS PROGRESS & RESUME PANEL */}
      {showIllustrationsPanel && (
        <div className="absolute top-16 right-4 z-40 w-80 sm:w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5.5rem)] overflow-y-auto bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl p-4 text-slate-200 space-y-3.5 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Suivi des illustrations
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowIllustrationsPanel(false)}
              className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {activeIllustrationMode !== 'none' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="p-2 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-[10px] text-slate-400 uppercase">À illustrer</div>
                  <div className="text-sm font-bold text-white mt-0.5">{slotDetails.total}</div>
                </div>
                <div className="p-2 rounded-xl bg-emerald-950/35 border border-emerald-500/30">
                  <div className="text-[10px] text-emerald-300/80 uppercase">Illustrées</div>
                  <div className="text-sm font-bold text-emerald-300 mt-0.5">{slotDetails.completed}</div>
                </div>
                <div
                  className={`p-2 rounded-xl border ${
                    slotDetails.missing > 0
                      ? 'bg-amber-950/35 border-amber-500/30'
                      : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div
                    className={`text-[10px] uppercase ${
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

              {slotDetails.total > 0 && (
                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                    <div
                      className={`h-full transition-all duration-300 ${
                        slotDetails.missing === 0 ? 'bg-emerald-500' : 'bg-indigo-500'
                      }`}
                      style={{
                        width: `${Math.round((slotDetails.completed / Math.max(1, slotDetails.total)) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 space-y-1 leading-snug break-words">
                    <div>
                      <span className="text-slate-300 font-medium">Pages ciblées :</span>{' '}
                      <span className="font-mono">{formatSelectedPagesList(slotDetails.targetOrdinals) || '—'}</span>
                    </div>
                    {slotDetails.readyOrdinals.length > 0 && (
                      <div className="text-emerald-300/90">
                        <span className="font-medium">Déjà prêtes :</span>{' '}
                        <span className="font-mono">{formatSelectedPagesList(slotDetails.readyOrdinals)}</span>
                      </div>
                    )}
                    {slotDetails.pendingOrdinals.length > 0 && (
                      <div className="text-amber-300/90">
                        <span className="font-medium">Restantes :</span>{' '}
                        <span className="font-mono">{formatSelectedPagesList(slotDetails.pendingOrdinals)}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Les illustrations sont actuellement désactivées sur ce livre. Choisissez « Pages clés » ci-dessous pour illustrer les parties importantes.
            </p>
          )}

          {onUpdateBook && (
            <>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleChangeReaderIllustrationMode('essential')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'essential'
                      ? 'bg-emerald-600/25 border-emerald-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Pages clés (recommandé)
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeReaderIllustrationMode('all')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'all'
                      ? 'bg-indigo-600/25 border-indigo-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Toutes les pages
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeReaderIllustrationMode('selected')}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                    activeIllustrationMode === 'selected'
                      ? 'bg-indigo-600/25 border-indigo-400 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Pages à choisir
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeReaderIllustrationMode('none')}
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
                      handleChangeReaderIllustrationMode('selected', parsed.length > 0 ? parsed : [1]);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold shrink-0"
                  >
                    Appliquer
                  </button>
                </div>
              )}

              {activeIllustrationMode !== 'none' && slotDetails.missing > 0 && (
                isGeneratingIllustrations ? (
                  <div className="space-y-2">
                    <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-[11px] text-indigo-200 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span className="min-w-0 break-words">
                        {illustrationProgress?.statusMessage || 'Génération en cours...'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handlePauseIllustrations}
                      className="w-full py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Mettre en pause et sauvegarder</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleContinueIllustrations}
                    className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-600/25"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {slotDetails.completed > 0
                        ? `Continuer les illustrations (${slotDetails.missing} restantes)`
                        : `Lancer les illustrations (${slotDetails.missing})`}
                    </span>
                  </button>
                )
              )}

              {activeIllustrationMode !== 'none' && slotDetails.total > 0 && slotDetails.missing === 0 && (
                <div className="p-2.5 rounded-xl bg-emerald-950/35 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Toutes les illustrations prévues ({slotDetails.total}/{slotDetails.total}) sont prêtes.</span>
                </div>
              )}
            </>
          )}

          {onOpenPreview && (
            <button
              type="button"
              onClick={() => {
                setShowIllustrationsPanel(false);
                onOpenPreview(book);
              }}
              className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 text-center"
            >
              Ouvrir la fiche complète du livre
            </button>
          )}
        </div>
      )}

      {/* SETTINGS DRAWER POPUP */}
      {showSettings && (
        <div className="absolute top-16 right-4 z-40 w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-5rem)] overflow-y-auto bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl p-4 text-slate-200 space-y-4 backdrop-blur-xl">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Thème de papier</div>
            <div className={`grid ${hasCustomDocumentBg ? 'grid-cols-3' : 'grid-cols-4'} gap-2`}>
              {hasCustomDocumentBg && (
                <button
                  onClick={() => setTheme('document')}
                  className={`p-2 rounded-xl border text-center text-xs font-medium bg-indigo-950 text-indigo-100 col-span-3 ${theme === 'document' ? 'ring-2 ring-indigo-500 border-transparent' : 'border-indigo-500/40'}`}
                >
                  Arrière-plan du livre (Document)
                </button>
              )}
              <button
                onClick={() => setTheme('sepia')}
                className={`p-2 rounded-xl border text-center text-xs font-medium bg-[#fbf4e4] text-[#2e2318] ${theme === 'sepia' ? 'ring-2 ring-indigo-500 border-transparent' : 'border-amber-300'}`}
              >
                Sépia
              </button>
              <button
                onClick={() => setTheme('light')}
                className={`p-2 rounded-xl border text-center text-xs font-medium bg-white text-slate-900 ${theme === 'light' ? 'ring-2 ring-indigo-500 border-transparent' : 'border-slate-300'}`}
              >
                Clair
              </button>
              <button
                onClick={() => setTheme('dark')}
                className={`p-2 rounded-xl border text-center text-xs font-medium bg-slate-900 text-white ${theme === 'dark' ? 'ring-2 ring-indigo-500 border-transparent' : 'border-slate-700'}`}
              >
                Nuit
              </button>
              <button
                onClick={() => setTheme('oled')}
                className={`p-2 rounded-xl border text-center text-xs font-medium bg-black text-slate-300 ${theme === 'oled' ? 'ring-2 ring-indigo-500 border-transparent' : 'border-zinc-800'}`}
              >
                OLED
              </button>
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              <span>Taille du texte</span>
              <span>{fontSize}px</span>
            </div>
            <div className="flex items-center space-x-3">
              <span className="text-xs text-slate-400">A</span>
              <input
                type="range"
                min="13"
                max="24"
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="w-full accent-indigo-500"
              />
              <span className="text-lg font-bold">A</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span>{t('reader.audioLangLabel')}</span>
              <span className="font-mono text-[11px] text-indigo-300">
                {settings.audioFollowsAppLanguage ? languageOption.shortTag : book.language} · {settings.ttsVoice} · {speechRate}×
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span>Bruit de feuilletage sonore</span>
              <button
                onClick={() => setSoundEnabled(!soundEnabled)}
                className={`p-1.5 rounded-lg ${soundEnabled ? 'text-indigo-400 bg-indigo-500/10' : 'text-slate-500'}`}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => {
                setShowSettings(false);
                setShowIllustrationsPanel(true);
              }}
              className="w-full py-2 px-3 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-200 text-xs rounded-xl font-medium transition-colors flex items-center justify-center gap-1.5 text-center leading-tight"
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>
                Illustrations ({slotDetails.completed}/{slotDetails.total}
                {slotDetails.missing > 0 ? ` · ${slotDetails.missing} rest.` : ''})
              </span>
            </button>

            <button
              onClick={() => {
                setShowSettings(false);
                handleDownloadClick();
              }}
              className="w-full py-2.5 px-3 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs rounded-xl font-medium transition-colors flex items-center justify-center space-x-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger l'e-book (PDF, EPUB, TXT)</span>
            </button>

            {onShareBook && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  void handleShareClick();
                }}
                className="w-full py-2 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs rounded-xl font-medium transition-colors flex items-center justify-center gap-1.5 text-center leading-tight"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>Partager ce livre par lien</span>
              </button>
            )}

            {onOpenSalesDescription && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  onOpenSalesDescription(book);
                }}
                className="w-full py-2 px-3 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs rounded-xl font-medium transition-colors flex items-center justify-center gap-1.5 text-center leading-tight"
              >
                <Megaphone className="w-3.5 h-3.5 shrink-0" />
                <span>Description de vente</span>
              </button>
            )}

            {book.researchDossier && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  setShowResearchModal(true);
                }}
                className="w-full py-2 px-3 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-200 text-xs rounded-xl font-medium transition-colors flex items-center justify-center gap-1.5 text-center leading-tight"
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Dossier Web & Sources</span>
              </button>
            )}

            {onOpenCoverEditor && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  onOpenCoverEditor(book);
                }}
                className="w-full py-2 px-3 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-200 text-xs rounded-xl font-medium transition-colors text-center leading-tight"
              >
                Modifier la page de couverture
              </button>
            )}

            {onEditBook && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  onEditBook(book);
                }}
                className="w-full py-2 px-3 bg-slate-800 hover:bg-slate-700 text-xs rounded-xl font-medium transition-colors text-center leading-tight"
              >
                Modifier le contenu & illustrations
              </button>
            )}

            {onDeleteBook && (
              <button
                onClick={() => {
                  setShowSettings(false);
                  setShowDeleteModal(true);
                }}
                className="w-full py-2 px-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs rounded-xl font-medium transition-colors flex items-center justify-center space-x-2 text-center leading-tight"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Supprimer cet e-book</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* TOC DRAWER */}
      {showToc && (
        <div className="absolute top-14 left-0 bottom-14 w-80 max-w-[85vw] bg-slate-950/95 border-r border-slate-800 z-40 p-5 overflow-y-auto backdrop-blur-xl shadow-2xl">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
            <h3 className="font-semibold text-sm">Table des matières</h3>
            <button onClick={() => setShowToc(false)} className="text-slate-400 hover:text-white text-xs">Fermer</button>
          </div>
          <div className="space-y-2">
            <button
              onClick={() => jumpToPage(0)}
              className={`w-full text-left p-2.5 rounded-xl text-xs font-medium transition-colors ${currentPageIndex === 0 ? 'bg-indigo-600 text-white' : 'hover:bg-slate-900 text-slate-300'}`}
            >
              Couverture
            </button>
            {book.chapters.map((chap, idx) => {
              const targetIdx = pages.findIndex(
                (p) => p.type === 'chapter_title' && p.chapterIndex === idx
              );
              return (
                <button
                  key={chap.id}
                  onClick={() => jumpToPage(targetIdx >= 0 ? targetIdx : 0)}
                  className={`w-full text-left p-2.5 rounded-xl text-xs font-medium transition-colors ${
                    pages[currentPageIndex]?.chapterIndex === idx
                      ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/30'
                      : 'hover:bg-slate-900 text-slate-300'
                  }`}
                >
                  {book.isVerbatimUserText ? (
                    <div className="font-bold truncate">{chap.title}</div>
                  ) : (
                    <>
                      <div className="font-bold">Chapitre {chap.number}</div>
                      <div className="text-[11px] opacity-75 truncate">{(chap.title || '').replace(/^Chapitre\s*\d+\s*[:—\-]\s*/i, '').trim()}</div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3D BOOK READING ARENA WITH REAL PHYSICAL PAGE FLIP */}
      <main className="flex-1 relative flex items-center justify-center p-1 sm:p-4 overflow-hidden select-none">
        {/* Navigation Arrows */}
        <button
          onClick={prevPage}
          disabled={currentPageIndex === 0}
          className={`absolute left-2 sm:left-6 z-30 p-3 rounded-full bg-slate-900/80 hover:bg-slate-850 border border-slate-700/60 backdrop-blur-md shadow-2xl text-white transition-all ${
            currentPageIndex === 0 ? 'opacity-20 cursor-not-allowed' : 'opacity-85 hover:opacity-100 hover:scale-110 active:scale-95'
          }`}
          aria-label="Page précédente"
          title="Tourner la page précédente"
        >
          <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
        </button>

        <button
          onClick={nextPage}
          disabled={currentPageIndex >= totalPages - 1}
          className={`absolute right-2 sm:right-6 z-30 p-3 rounded-full bg-slate-900/80 hover:bg-slate-850 border border-slate-700/60 backdrop-blur-md shadow-2xl text-white transition-all ${
            currentPageIndex >= totalPages - 1 ? 'opacity-20 cursor-not-allowed' : 'opacity-85 hover:opacity-100 hover:scale-110 active:scale-95'
          }`}
          aria-label="Page suivante"
          title="Tourner la page suivante"
        >
          <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
        </button>

        {/* Real Physical PageFlip Engine Component */}
        <PhysicalPageFlip
          pages={pages}
          currentPage={currentPageIndex}
          onPageChange={(newPage) => {
            if (soundEnabled) soundPlayer.playFlipSound();
            setCurrentPageIndex(newPage);
          }}
          theme={theme}
          fontSize={fontSize}
          bookmarks={bookmarks}
          bookTitle={book.title}
          subtitle={book.subtitle}
          coverColor={book.coverColor}
          coverMode={book.coverMode}
          documentBackgroundMode={book.documentBackgroundMode}
          documentBackgroundColor={book.documentBackgroundColor}
          documentBackgroundImage={book.documentBackgroundImage}
          isVerbatimUserText={!!book.isVerbatimUserText}
        />
      </main>

      {/* BOTTOM CONTROL & PROGRESS BAR */}
      <footer className="h-16 px-2.5 sm:px-4 bg-slate-900/90 backdrop-blur-md border-t border-slate-800 flex items-center justify-between gap-2 z-30">
        <button
          onClick={prevPage}
          disabled={currentPageIndex === 0}
          className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed flex items-center space-x-1 shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Précédent</span>
        </button>

        {/* Progress Slider */}
        <div className="flex-1 min-w-0 max-w-md mx-1.5 sm:mx-4 flex flex-col items-center">
          <input
            type="range"
            min="0"
            max={Math.max(0, totalPages - 1)}
            value={currentPageIndex}
            onChange={(e) => jumpToPage(Number(e.target.value))}
            className="w-full accent-indigo-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
          />
          <div className="flex justify-between w-full text-[11px] text-slate-400 mt-1 tabular-nums">
            <span>Page {currentPageIndex + 1} / {totalPages}</span>
            <span>{Math.round(((currentPageIndex + 1) / totalPages) * 100)}%</span>
          </div>
        </div>

        <button
          onClick={nextPage}
          disabled={isDesktop ? (currentPageIndex === 0 ? totalPages <= 1 : (currentPageIndex % 2 === 1 ? currentPageIndex : currentPageIndex - 1) + 2 >= totalPages) : currentPageIndex >= totalPages - 1}
          className="px-2.5 sm:px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white shadow-lg shadow-indigo-600/30 disabled:opacity-30 disabled:cursor-not-allowed flex items-center space-x-1 shrink-0"
        >
          <span className="hidden sm:inline">Suivant</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>

      {/* Confirmation Modal to Delete Book */}
      <DeleteBookModal
        isOpen={showDeleteModal}
        book={book}
        onClose={() => setShowDeleteModal(false)}
        onConfirmDelete={(bookId) => {
          if (onDeleteBook) {
            onDeleteBook(bookId);
            onBack();
          }
        }}
      />

      {/* Research Dossier & Web Sources Modal */}
      {showResearchModal && book.researchDossier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col animate-in fade-in zoom-in-95 duration-200 text-slate-100">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-blue-500/20 text-blue-400 shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">Dossier de Recherche Web & Sources</h3>
                  <p className="text-[11px] text-slate-400 truncate">Documentation vérifiée en arrière-plan via Google Search</p>
                </div>
              </div>
              <button
                onClick={() => setShowResearchModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs">
              {/* Executive Summary */}
              {book.researchDossier.synthesisMarkdown && (
                <div className="p-3.5 rounded-xl bg-blue-950/30 border border-blue-500/20 text-slate-200 leading-relaxed font-serif text-[13px] break-words">
                  {book.researchDossier.synthesisMarkdown}
                </div>
              )}

              {/* Key Facts */}
              {book.researchDossier.keyFacts?.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-300 text-xs uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                    <span>Faits clés & Données vérifiées</span>
                  </h4>
                  <ul className="space-y-1.5 pl-2">
                    {book.researchDossier.keyFacts.map((fact, idx) => (
                      <li key={idx} className="flex items-start space-x-2 text-slate-300 min-w-0">
                        <span className="text-blue-400 font-bold shrink-0">•</span>
                        <span className="min-w-0 break-words">{fact}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Technical Formulas & Concepts */}
              {book.researchDossier.technicalFormulasOrConcepts?.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-300 text-xs uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                    <span>Formules, lois & concepts intégrés</span>
                  </h4>
                  <div className="grid grid-cols-1 gap-1.5">
                    {book.researchDossier.technicalFormulasOrConcepts.map((item, idx) => (
                      <div key={idx} className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-indigo-200 font-mono text-[11px] overflow-x-auto break-anywhere max-w-full">
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Real Case Studies / Examples */}
              {book.researchDossier.caseStudiesOrRealExamples?.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-300 text-xs uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                    <span>Études de cas réelles & Applications</span>
                  </h4>
                  <ul className="space-y-1.5 pl-2">
                    {book.researchDossier.caseStudiesOrRealExamples.map((cs, idx) => (
                      <li key={idx} className="flex items-start space-x-2 text-slate-300 min-w-0">
                        <span className="text-emerald-400 font-bold shrink-0">•</span>
                        <span className="min-w-0 break-words">{cs}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Sources Consulted */}
              {book.researchDossier.sourcesConsulted?.length > 0 && (
                <div className="pt-2 border-t border-slate-800">
                  <h4 className="font-bold text-slate-400 text-[11px] uppercase tracking-wider mb-1.5">
                    Sources & Références documentaires
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {book.researchDossier.sourcesConsulted.map((src, idx) => (
                      <span key={idx} className="px-2.5 py-1 rounded-xl bg-slate-800 text-slate-300 text-[10px] border border-slate-700 max-w-full break-words">
                        {src}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setShowResearchModal(false)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
