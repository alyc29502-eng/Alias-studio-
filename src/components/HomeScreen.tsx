import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Sparkles,
  BookOpen,
  Sliders,
  ArrowRight,
  Trash2,
  Download,
  FileText,
  Lightbulb,
  Compass,
  Plus,
  Upload,
  Image as ImageIcon,
  X,
  Calculator,
  Wand2,
  RotateCcw,
  Loader2,
  Check,
  Megaphone,
  Palette,
  Share2,
  Cloud,
  MessageSquare,
  Settings,
} from 'lucide-react';
import { Book, BookType, TextDensity } from '../types/book';
import { useAppSettings } from '../context/AppSettingsContext';
import { DeleteBookModal } from './DeleteBookModal';
import { BookCoverThumb } from './BookCoverThumb';
import {
  processUploadedCoverFile,
  processUploadedDocumentBackgroundFile,
} from '../utils/coverImageUpload';
import {
  DOCUMENT_BG_COLOR_PRESETS,
  isDarkBackgroundColor,
} from '../utils/documentBackground';
import { analyzeVerbatimTextStats } from '../engine/verbatimBookBuilder';
import { improveBookIdea, ImproveIdeaResult } from '../utils/ideaImprover';
import { PWAInstallButton } from './PWAInstallButton';
import { getTotalIllustrationSlotsCount } from '../utils/illustrationPlanner';
import {
  EstimatedBookStructure,
  requestAiBookStructureEstimate,
} from '../utils/structureEstimator';
import {
  ACCEPTED_MANUSCRIPT_FILE_EXTENSIONS,
  extractVerbatimTextFromFile,
} from '../utils/documentFileExtractor';
import {
  loadSavedStoreDefaults,
  sanitizeStoreUrl,
  saveStoreDefaults,
} from '../utils/storeCta';

export interface QuickCreatePayload {
  mode: 'idea' | 'existing_text';
  title: string;
  storeName?: string;
  storeUrl?: string;
  idea?: string;
  existingText?: string;
  bookType: BookType;
  lockCategory?: boolean;
  chaptersCount: number;
  targetPages: number;
  textDensity?: TextDensity;
  customWordsPerPage?: number;
  coverColor?: string;
  coverMode?: 'auto' | 'import';
  importedCoverImage?: string;
  documentBackgroundMode?: 'default' | 'color' | 'image';
  documentBackgroundColor?: string;
  documentBackgroundImage?: string;
}

interface HomeScreenProps {
  books: Book[];
  onOpenBook: (book: Book) => void;
  onCreateNew: () => void;
  onQuickCreate: (payload: QuickCreatePayload) => void;
  onOpenAdvancedWith: (payload: QuickCreatePayload) => void;
  onExplore: () => void;
  onOpenExercises?: () => void;
  onOpenChat?: () => void;
  onOpenSettings?: () => void;
  onOpenDownloads?: (book?: Book) => void;
  onOpenSalesDescription?: (book: Book) => void;
  onOpenCoverEditor?: (book: Book) => void;
  onDeleteBook?: (bookId: string) => void;
  onShareBook?: (book: Book) => Promise<string | null>;
  authUserEmail?: string | null;
  isSyncingCloud?: boolean;
  onSignInGoogle?: () => void;
}

const DOMAIN_OPTIONS: { id: BookType; label: string }[] = [
  { id: 'autre', label: 'Auto (IA) / Libre' },
  { id: 'formation', label: 'Formation' },
  { id: 'entretien_physique', label: 'Entretien physique' },
  { id: 'remede', label: 'Remèdes & Santé' },
  { id: 'expose', label: 'Exposé de cours (Classe)' },
  { id: 'motivation', label: 'Motivation' },
  { id: 'religieux', label: 'Religieux' },
  { id: 'guide', label: 'Guide & Réseaux' },
  { id: 'professionnel', label: 'Business' },
  { id: 'scolaire', label: 'Scolaire' },
  { id: 'roman', label: 'Roman' },
];

const QUICK_COVER_COLORS = [
  { hex: '#0F172A', label: 'Bleu nuit', bgClass: 'bg-[#0F172A]' },
  { hex: '#1E3A8A', label: 'Bleu royal', bgClass: 'bg-[#1E3A8A]' },
  { hex: '#065F46', label: 'Émeraude', bgClass: 'bg-[#065F46]' },
  { hex: '#581C87', label: 'Pourpre', bgClass: 'bg-[#581C87]' },
  { hex: '#7F1D1D', label: 'Bordeaux', bgClass: 'bg-[#7F1D1D]' },
  { hex: '#92400E', label: 'Or ambré', bgClass: 'bg-[#92400E]' },
];

const LENGTH_PRESETS = [
  { chapters: 1, pages: 10, label: '1 ch. · 10 p.' },
  { chapters: 3, pages: 24, label: '3 ch. · 24 p.' },
  { chapters: 6, pages: 48, label: '6 ch. · 48 p.' },
  { chapters: 12, pages: 96, label: '12 ch. · 96 p.' },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  books,
  onOpenBook,
  onCreateNew,
  onQuickCreate,
  onOpenAdvancedWith,
  onExplore,
  onOpenExercises,
  onOpenChat,
  onOpenSettings,
  onOpenDownloads,
  onOpenSalesDescription,
  onOpenCoverEditor,
  onDeleteBook,
  onShareBook,
  authUserEmail,
  isSyncingCloud,
  onSignInGoogle,
}) => {
  const { languageOption, t } = useAppSettings();
  const [selectedCategory, setSelectedCategory] = useState<string>('Tous');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);

  // Direct Studio Creation state
  const [promptMode, setPromptMode] = useState<'idea' | 'existing_text'>('idea');
  const [quickTitle, setQuickTitle] = useState<string>('');
  const [quickPrompt, setQuickPrompt] = useState<string>('');
  const [quickStoreName, setQuickStoreName] = useState<string>(() => loadSavedStoreDefaults().storeName);
  const [quickStoreUrl, setQuickStoreUrl] = useState<string>(() => loadSavedStoreDefaults().storeUrl);
  const [quickType, setQuickType] = useState<BookType>('autre');
  const [quickLengthIdx, setQuickLengthIdx] = useState<number>(2);
  const [coverMode, setCoverMode] = useState<'auto' | 'import'>('auto');
  const [coverColor, setCoverColor] = useState<string>('#1E3A8A');
  const [importedCoverImage, setImportedCoverImage] = useState<string | undefined>(undefined);
  const [isUploadingCover, setIsUploadingCover] = useState<boolean>(false);
  const [documentBackgroundMode, setDocumentBackgroundMode] = useState<'default' | 'color' | 'image'>('default');
  const [documentBackgroundColor, setDocumentBackgroundColor] = useState<string>('#FCFAF6');
  const [documentBackgroundImage, setDocumentBackgroundImage] = useState<string | undefined>(undefined);
  const [isUploadingBgImage, setIsUploadingBgImage] = useState<boolean>(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Idea Improver state
  const [isImprovingIdea, setIsImprovingIdea] = useState<boolean>(false);
  const [previousIdeaDraft, setPreviousIdeaDraft] = useState<string | null>(null);
  const [improvedInsight, setImprovedInsight] = useState<ImproveIdeaResult | null>(null);

  // Verbatim AI word-count -> page-count estimator state
  const [aiVerbatimRecord, setAiVerbatimRecord] = useState<{
    key: string;
    estimate: EstimatedBookStructure;
  } | null>(null);
  const [isEstimatingVerbatim, setIsEstimatingVerbatim] = useState<boolean>(false);
  const [isImportingFile, setIsImportingFile] = useState<boolean>(false);

  const categories = [
    { label: 'Tous' },
    { label: 'Formation', filterType: 'formation' },
    { label: 'Entretien physique', filterType: 'entretien_physique' },
    { label: 'Remèdes & Santé', filterType: 'remede' },
    { label: 'Exposés de cours', filterType: 'expose' },
    { label: 'Motivation', filterType: 'motivation' },
    { label: 'Romans', filterType: 'roman' },
    { label: 'Scolaire', filterType: 'scolaire' },
    { label: 'Professionnel', filterType: 'professionnel' },
    { label: 'Guide', filterType: 'guide' },
    { label: 'Religieux', filterType: 'religieux' },
    { label: 'Autres', filterType: 'autre' },
  ];

  const popularBooks = books.filter((b) => {
    if (selectedCategory !== 'Tous') {
      const cat = categories.find((c) => c.label === selectedCategory);
      if (cat?.filterType && b.type !== cat.filterType) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        b.title.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        b.type.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleQuickCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQuickError(null);
    setIsUploadingCover(true);
    try {
      const dataUrl = await processUploadedCoverFile(file);
      setImportedCoverImage(dataUrl);
      setCoverMode('import');
    } catch (err: any) {
      setQuickError(err?.message || "Impossible d'importer cette image de couverture.");
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleQuickBackgroundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQuickError(null);
    setIsUploadingBgImage(true);
    try {
      const dataUrl = await processUploadedDocumentBackgroundFile(file);
      setDocumentBackgroundImage(dataUrl);
      setDocumentBackgroundMode('image');
    } catch (err: any) {
      setQuickError(err?.message || "Impossible d'importer cette image d'arrière-plan.");
    } finally {
      setIsUploadingBgImage(false);
      e.target.value = '';
    }
  };

  const handleImportTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQuickError(null);
    setIsImportingFile(true);
    try {
      const extracted = await extractVerbatimTextFromFile(file);
      setQuickPrompt(extracted.text);
      if (!quickTitle.trim() && extracted.suggestedTitle) {
        setQuickTitle(extracted.suggestedTitle);
      }
      setPromptMode('existing_text');
      setPreviousIdeaDraft(null);
      setImprovedInsight(null);
    } catch (err: any) {
      setQuickError(
        err?.message || 'Impossible de lire ce fichier (.txt, .md, .docx ou .pdf).'
      );
    } finally {
      setIsImportingFile(false);
      e.target.value = '';
    }
  };

  const handleImproveQuickIdea = async () => {
    if (promptMode !== 'idea' || isImprovingIdea) return;
    const cleanPrompt = quickPrompt.trim();
    const cleanTitle = quickTitle.trim();

    if (!cleanPrompt && !cleanTitle) {
      setQuickError("Écrivez d'abord un début d'idée ou un titre pour que l'application puisse l'améliorer.");
      return;
    }

    setQuickError(null);
    setIsImprovingIdea(true);
    try {
      const result = await improveBookIdea({
        title: cleanTitle,
        idea: cleanPrompt || cleanTitle,
        bookType: quickType,
        language: 'Français',
      });
      setPreviousIdeaDraft(quickPrompt);
      setQuickPrompt(result.improvedIdea);
      if (!cleanTitle && result.improvedTitle) {
        setQuickTitle(result.improvedTitle);
      }
      setImprovedInsight(result);
    } catch (err: any) {
      setQuickError(err?.message || "Impossible d'améliorer votre idée pour le moment.");
    } finally {
      setIsImprovingIdea(false);
    }
  };

  const handleRestorePreviousDraft = () => {
    if (previousIdeaDraft === null) return;
    setQuickPrompt(previousIdeaDraft);
    setPreviousIdeaDraft(null);
    setImprovedInsight(null);
  };

  const verbatimTextKey =
    promptMode === 'existing_text'
      ? `${quickType}::${quickTitle.trim()}::${quickPrompt.length}::${quickPrompt.slice(0, 80)}::${quickPrompt.slice(-80)}`
      : '';

  const activeAiVerbatim =
    promptMode === 'existing_text' && aiVerbatimRecord?.key === verbatimTextKey
      ? aiVerbatimRecord.estimate
      : null;

  const verbatimStats = useMemo(() => {
    if (promptMode !== 'existing_text') return null;
    return analyzeVerbatimTextStats(
      quickPrompt,
      activeAiVerbatim?.recommendedDensity,
      activeAiVerbatim?.recommendedWordsPerPage,
      {
        bookType:
          quickType === 'autre' && activeAiVerbatim?.recommendedBookType
            ? activeAiVerbatim.recommendedBookType
            : quickType,
      }
    );
  }, [promptMode, quickPrompt, activeAiVerbatim, quickType]);

  useEffect(() => {
    if (promptMode !== 'existing_text') {
      setIsEstimatingVerbatim(false);
      return;
    }
    const cleanText = quickPrompt.trim();
    if (cleanText.length < 4) {
      setIsEstimatingVerbatim(false);
      return;
    }

    const requestKey = verbatimTextKey;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsEstimatingVerbatim(true);
      try {
        const estimate = await requestAiBookStructureEstimate({
          mode: 'existing_text',
          title: quickTitle,
          existingText: quickPrompt,
          bookType: quickType,
          lockCategory: quickType !== 'autre',
          language: 'Français',
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setAiVerbatimRecord({ key: requestKey, estimate });
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          // Keep local exact calculation
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsEstimatingVerbatim(false);
        }
      }
    }, 650);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [promptMode, verbatimTextKey, quickTitle, quickPrompt, quickType]);

  const handleCalculateVerbatimPagesWithAi = async () => {
    if (promptMode !== 'existing_text' || isEstimatingVerbatim || !quickPrompt.trim()) return;
    const requestKey = verbatimTextKey;
    setIsEstimatingVerbatim(true);
    try {
      const estimate = await requestAiBookStructureEstimate({
        mode: 'existing_text',
        title: quickTitle,
        existingText: quickPrompt,
        bookType: quickType,
        lockCategory: quickType !== 'autre',
        language: 'Français',
      });
      setAiVerbatimRecord({ key: requestKey, estimate });
    } finally {
      setIsEstimatingVerbatim(false);
    }
  };

  const resolvedQuickBookType: BookType =
    promptMode === 'existing_text' &&
    quickType === 'autre' &&
    activeAiVerbatim?.recommendedBookType
      ? activeAiVerbatim.recommendedBookType
      : quickType;

  const currentDomainLabel =
    quickType === 'autre' && promptMode === 'existing_text' && activeAiVerbatim?.recommendedBookType
      ? DOMAIN_OPTIONS.find((d) => d.id === activeAiVerbatim.recommendedBookType)?.label ||
        'Auto (IA) / Libre'
      : DOMAIN_OPTIONS.find((d) => d.id === quickType)?.label || 'Auto (IA) / Libre';
  const currentPreset = LENGTH_PRESETS[quickLengthIdx] || LENGTH_PRESETS[2];

  const buildPayload = (): QuickCreatePayload | null => {
    const cleanPrompt = quickPrompt.trim();
    const cleanTitle = quickTitle.trim();
    if (promptMode === 'existing_text') {
      if (!cleanPrompt) {
        setQuickError('Collez votre texte ou importez un fichier .txt / .md pour créer le livre sans rien modifier.');
        return null;
      }
    } else if (!cleanPrompt && !cleanTitle) {
      setQuickError('Écrivez votre sujet, votre demande exacte ou collez un texte pour démarrer.');
      return null;
    }
    if (coverMode === 'import' && !importedCoverImage) {
      setQuickError("Sélectionnez votre image de couverture à importer ou choisissez « C'est à l'app de la créer ».");
      return null;
    }
    if (documentBackgroundMode === 'image' && !documentBackgroundImage) {
      setQuickError("Sélectionnez votre image d'arrière-plan pour le document ou choisissez une couleur / le fond par défaut.");
      return null;
    }
    const cleanStoreUrl = quickStoreUrl.trim() ? sanitizeStoreUrl(quickStoreUrl) : '';
    if (quickStoreUrl.trim() && !cleanStoreUrl) {
      setQuickError('Le lien de votre boutique est invalide (exemple : https://monnom.chariow.com).');
      return null;
    }
    saveStoreDefaults(quickStoreName, cleanStoreUrl);
    setQuickError(null);
    const preset = LENGTH_PRESETS[quickLengthIdx] || LENGTH_PRESETS[2];
    const resolvedTitle =
      cleanTitle ||
      (cleanPrompt.length > 52 ? `${cleanPrompt.slice(0, 49)}...` : cleanPrompt);

    return {
      mode: promptMode,
      title: resolvedTitle,
      storeName: quickStoreName.trim() || undefined,
      storeUrl: cleanStoreUrl || undefined,
      idea: promptMode === 'idea' ? cleanPrompt || resolvedTitle : undefined,
      existingText: promptMode === 'existing_text' ? quickPrompt : undefined,
      bookType: resolvedQuickBookType,
      lockCategory: quickType !== 'autre',
      chaptersCount:
        promptMode === 'existing_text' && verbatimStats
          ? verbatimStats.chaptersCount
          : preset.chapters,
      targetPages:
        promptMode === 'existing_text' && verbatimStats
          ? verbatimStats.estimatedPages
          : preset.pages,
      textDensity:
        promptMode === 'existing_text' && verbatimStats
          ? activeAiVerbatim?.recommendedDensity || verbatimStats.recommendedDensity
          : undefined,
      customWordsPerPage:
        promptMode === 'existing_text' && verbatimStats
          ? activeAiVerbatim?.recommendedWordsPerPage || verbatimStats.wordsPerPage
          : undefined,
      coverColor: coverMode === 'auto' ? coverColor : undefined,
      coverMode,
      importedCoverImage: coverMode === 'import' ? importedCoverImage : undefined,
      documentBackgroundMode,
      documentBackgroundColor: documentBackgroundMode === 'color' ? documentBackgroundColor : undefined,
      documentBackgroundImage: documentBackgroundMode === 'image' ? documentBackgroundImage : undefined,
    };
  };

  const handleSubmitQuick = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildPayload();
    if (payload) onQuickCreate(payload);
  };

  const handleOpenAdvanced = () => {
    const preset = LENGTH_PRESETS[quickLengthIdx] || LENGTH_PRESETS[2];
    const cleanStoreUrl = sanitizeStoreUrl(quickStoreUrl);
    saveStoreDefaults(quickStoreName, cleanStoreUrl || quickStoreUrl);
    onOpenAdvancedWith({
      mode: promptMode,
      title: quickTitle.trim(),
      storeName: quickStoreName.trim() || undefined,
      storeUrl: cleanStoreUrl || undefined,
      idea: promptMode === 'idea' ? quickPrompt.trim() : undefined,
      existingText: promptMode === 'existing_text' ? quickPrompt : undefined,
      bookType: resolvedQuickBookType,
      lockCategory: quickType !== 'autre',
      chaptersCount:
        promptMode === 'existing_text' && verbatimStats
          ? verbatimStats.chaptersCount
          : preset.chapters,
      targetPages:
        promptMode === 'existing_text' && verbatimStats
          ? verbatimStats.estimatedPages
          : preset.pages,
      textDensity:
        promptMode === 'existing_text' && verbatimStats
          ? activeAiVerbatim?.recommendedDensity || verbatimStats.recommendedDensity
          : undefined,
      customWordsPerPage:
        promptMode === 'existing_text' && verbatimStats
          ? activeAiVerbatim?.recommendedWordsPerPage || verbatimStats.wordsPerPage
          : undefined,
      coverColor: coverMode === 'auto' ? coverColor : undefined,
      coverMode,
      importedCoverImage: coverMode === 'import' ? importedCoverImage : undefined,
      documentBackgroundMode,
      documentBackgroundColor: documentBackgroundMode === 'color' ? documentBackgroundColor : undefined,
      documentBackgroundImage: documentBackgroundMode === 'image' ? documentBackgroundImage : undefined,
    });
  };

  const previewCoverBook = {
    title:
      quickTitle.trim() ||
      (quickPrompt.trim()
        ? quickPrompt.trim().slice(0, 44)
        : quickType === 'expose'
        ? 'Votre exposé de cours'
        : 'Votre prochain ouvrage'),
    subtitle: '',
    type: quickType,
    coverImage: coverMode === 'import' ? importedCoverImage : undefined,
    language: 'Français',
    coverColor: coverMode === 'auto' ? coverColor : undefined,
  };

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 sm:px-6 lg:px-8 py-5 max-w-6xl mx-auto w-full pb-28 space-y-10">
      {/* STRICT 1-ROW, 3-ZONE TOP BAR */}
      <header className="flex items-center justify-between gap-2 sm:gap-4 pb-4 border-b border-slate-800/80 min-w-0">
        <span className="text-lg sm:text-xl font-serif font-bold tracking-[0.14em] text-white whitespace-nowrap shrink-0">
          ALIAS
        </span>

        <nav className="flex items-center gap-3 sm:gap-6 min-w-0" aria-label="Navigation principale">
          {onOpenExercises && (
            <button
              type="button"
              onClick={onOpenExercises}
              className="text-xs sm:text-sm font-medium text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Calculator className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="hidden min-[440px]:inline">{t('home.exercisesPdf')}</span>
              <span className="min-[440px]:hidden">{t('home.exercises')}</span>
            </button>
          )}
          {onOpenChat && (
            <button
              type="button"
              onClick={onOpenChat}
              className="text-xs sm:text-sm font-medium text-indigo-300 hover:text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>{t('nav.chat')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExplore}
            className="hidden sm:inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{t('home.templates')}</span>
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title={`${t('common.settings')} (${languageOption.shortTag})`}
              aria-label={t('common.settings')}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors shrink-0 inline-flex items-center gap-1"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden lg:inline text-[11px] font-mono text-indigo-300">
                {languageOption.shortTag}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onCreateNew}
            className="px-3 sm:px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-lg shadow-indigo-600/20"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden min-[360px]:inline">Studio complet</span>
            <span className="min-[360px]:hidden">Studio</span>
          </button>
        </div>
      </header>

      {/* EDITORIAL ENTRANCE STUDIO */}
      <section className="space-y-6 min-w-0">
        <div className="max-w-3xl space-y-2 min-w-0">
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-indigo-400 truncate">
            {previewCoverBook.title}
          </p>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-serif font-bold text-white tracking-tight text-balance break-words">
            Composez votre ouvrage ou votre exposé avec précision.
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Choisissez la rédaction guidée par l’application — avec amélioration instantanée de votre idée à tout moment — ou collez votre propre texte mot pour mot.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.48fr_0.82fr] gap-6 items-stretch min-w-0">
          {/* LEFT COLUMN: SINGLE-ELEVATION COMPOSER WITH HAIRLINE DIVIDERS */}
          <form
            onSubmit={handleSubmitQuick}
            className="min-w-0 rounded-2xl bg-[#0c1222] border border-slate-800/90 divide-y divide-slate-800/80 flex flex-col justify-between overflow-hidden"
          >
            {/* 1. TEXT OWNERSHIP CHOICE */}
            <div className="p-4 sm:p-5 space-y-3 min-w-0">
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 min-w-0">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span className="min-w-0 break-words leading-snug">Texte du livre : vous le collez tel quel ou l’app le rédige ?</span>
                </span>

                <div className="grid grid-cols-1 min-[400px]:grid-cols-2 xl:inline-flex p-0.5 rounded-lg bg-[#060913] border border-slate-800 w-full xl:w-auto shrink-0 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPromptMode('idea');
                      if (quickError) setQuickError(null);
                    }}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors text-center leading-tight min-w-0 ${
                      promptMode === 'idea'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">C’est à l’app de rédiger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPromptMode('existing_text');
                      setImprovedInsight(null);
                      if (quickError) setQuickError(null);
                    }}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors text-center leading-tight min-w-0 ${
                      promptMode === 'existing_text'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Je colle mon texte</span>
                  </button>
                </div>
              </div>

              {promptMode === 'existing_text' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                  <span className="text-xs text-emerald-300">
                    Manuscrit composé par ALIAS sans changer un seul mot du texte importé ou collé.
                  </span>
                  <label className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0">
                    <input
                      type="file"
                      accept={ACCEPTED_MANUSCRIPT_FILE_EXTENSIONS}
                      onChange={handleImportTextFile}
                      disabled={isImportingFile}
                      className="hidden"
                    />
                    {isImportingFile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400 shrink-0" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    )}
                    <span>
                      {isImportingFile ? 'Extraction du texte...' : 'Importer .txt / .md / .docx / .pdf'}
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* 2. DOMAIN, TITLE, IDEA & IDEA IMPROVER */}
            <div className="p-4 sm:p-5 space-y-4 min-w-0">
              {/* Domain Selector */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {DOMAIN_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuickType(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                      quickType === opt.id
                        ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                        : 'bg-[#060913] border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Title */}
              <input
                type="text"
                placeholder={
                  promptMode === 'existing_text'
                    ? 'Titre de votre livre (optionnel — ex : Mon manuscrit, Recueil de textes...)'
                    : 'Titre souhaité (optionnel — ex : La genèse de la Négritude, Physique 12e...)'
                }
                value={quickTitle}
                onChange={(e) => {
                  setQuickTitle(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                className="w-full px-4 py-2.5 rounded-xl bg-[#060913] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
              />

              {/* Main Draft / Idea Textarea */}
              <div className="space-y-2.5">
                <textarea
                  rows={promptMode === 'existing_text' ? 7 : 4}
                  placeholder={
                    promptMode === 'existing_text'
                      ? 'Collez ici votre texte complet tel quel. Pas un seul mot ne sera modifié (séparez optionnellement vos chapitres par « Chapitre 1 : ... », « # Titre » ou « --- »)...'
                      : quickType === 'expose'
                      ? 'Commencez ou écrivez le sujet de votre exposé académique (ex : La genèse de la Négritude entre 1918 et 1928)... puis cliquez sur « Améliorer mon idée » pour le structurer.'
                      : 'Commencez votre idée en quelques mots ou rédigez votre consigne complète — cliquez ensuite sur « Améliorer mon idée » pour obtenir une formulation claire et fiable...'
                  }
                  value={quickPrompt}
                  onChange={(e) => {
                    setQuickPrompt(e.target.value);
                    if (quickError) setQuickError(null);
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-[#060913] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors leading-relaxed"
                />

                {/* CLICKABLE IDEA IMPROVER BAR (Start OR End of drafting, Idea Mode only) */}
                {promptMode === 'idea' && (
                  <div className="pt-1 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <p className="text-xs text-slate-400">
                        Au début comme à la fin de votre rédaction, affinez ce que vous voulez dire pour un résultat fiable.
                      </p>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {previousIdeaDraft !== null && (
                          <button
                            type="button"
                            onClick={handleRestorePreviousDraft}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Rétablir</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleImproveQuickIdea}
                          disabled={isImprovingIdea || (!quickPrompt.trim() && !quickTitle.trim())}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-45 disabled:cursor-not-allowed border border-amber-400/40 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          {isImprovingIdea ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          )}
                          <span>{isImprovingIdea ? 'Amélioration...' : 'Améliorer mon idée'}</span>
                        </button>
                      </div>
                    </div>

                    {improvedInsight && (
                      <div className="pt-3 border-t border-slate-800/70 space-y-2 text-xs min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <span className="text-emerald-300 font-medium inline-flex items-start gap-1.5 min-w-0 break-words">
                            <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span className="min-w-0 break-words">
                              {improvedInsight.claritySummary ||
                                'Votre demande a été clarifiée et structurée pour une génération fiable.'}
                            </span>
                          </span>
                          {improvedInsight.improvedTitle &&
                            improvedInsight.improvedTitle.toLowerCase() !== quickTitle.trim().toLowerCase() && (
                              <button
                                type="button"
                                onClick={() => setQuickTitle(improvedInsight.improvedTitle)}
                                className="text-indigo-300 hover:text-indigo-200 font-semibold underline underline-offset-4 text-left break-words max-w-full"
                              >
                                Appliquer le titre : « {improvedInsight.improvedTitle} »
                              </button>
                            )}
                        </div>

                        {improvedInsight.keyAngles.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-slate-400">
                            {improvedInsight.keyAngles.map((angle, i) => (
                              <div key={i} className="flex items-baseline gap-2 min-w-0">
                                <span className="font-mono text-[11px] text-indigo-400 tabular-nums shrink-0">
                                  0{i + 1}
                                </span>
                                <span className="min-w-0 break-words">{angle}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 3. COVER OWNERSHIP CHOICE */}
            <div className="p-4 sm:p-5 space-y-3 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="min-w-0 break-words leading-snug">Page de couverture : vous l’importez ou l’app la crée ?</span>
                </span>

                <div className="grid grid-cols-2 sm:inline-flex p-0.5 rounded-lg bg-[#060913] border border-slate-800 w-full sm:w-auto shrink-0 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCoverMode('auto');
                      if (quickError) setQuickError(null);
                    }}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors text-center leading-tight min-w-0 ${
                      coverMode === 'auto' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    À l’app de la créer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCoverMode('import');
                      if (quickError) setQuickError(null);
                    }}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors text-center leading-tight min-w-0 ${
                      coverMode === 'import' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    C’est moi qui l’importe
                  </button>
                </div>
              </div>

              {coverMode === 'auto' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                  <span className="text-xs text-slate-400">Teinte dominante :</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {QUICK_COVER_COLORS.map((sw) => {
                      const isActive = coverColor.toUpperCase() === sw.hex.toUpperCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => setCoverColor(sw.hex)}
                          title={sw.label}
                          aria-label={sw.label}
                          className={`w-5 h-5 rounded-full border-2 transition-transform ${sw.bgClass} ${
                            isActive ? 'border-amber-400 scale-110 ring-1 ring-amber-400/50' : 'border-white/25 hover:scale-105'
                          }`}
                        />
                      );
                    })}
                    <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-[#060913] hover:border-indigo-400 text-xs text-slate-300 cursor-pointer transition-colors whitespace-nowrap">
                      <input
                        type="color"
                        value={coverColor}
                        onChange={(e) => setCoverColor(e.target.value.toUpperCase())}
                        className="w-3.5 h-3.5 rounded cursor-pointer bg-transparent border-0 p-0"
                        aria-label="Couleur personnalisée"
                      />
                      <span className="font-mono text-[11px]">{coverColor}</span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                  <span className="text-xs text-slate-400">
                    {importedCoverImage ? 'Image prête pour votre couverture.' : 'Choisissez votre fichier image (JPG, PNG, WebP).'}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleQuickCoverUpload}
                        className="hidden"
                      />
                      <Upload className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>
                        {isUploadingCover
                          ? 'Chargement...'
                          : importedCoverImage
                          ? 'Changer'
                          : 'Choisir une image'}
                      </span>
                    </label>
                    {importedCoverImage && (
                      <button
                        type="button"
                        onClick={() => setImportedCoverImage(undefined)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                        title="Retirer l'image importée"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Document Interior Background Selection */}
              <div className="space-y-2.5 pt-2.5 border-t border-slate-800/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-semibold text-slate-200 flex items-center gap-2 min-w-0">
                    <Palette className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span className="min-w-0 break-words leading-snug">Arrière-plan des pages du livre :</span>
                  </span>

                  <div className="grid grid-cols-3 sm:inline-flex p-0.5 rounded-lg bg-[#060913] border border-slate-800 w-full sm:w-auto shrink-0 gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDocumentBackgroundMode('default');
                        if (quickError) setQuickError(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors text-center leading-tight min-w-0 ${
                        documentBackgroundMode === 'default' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Défaut
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDocumentBackgroundMode('color');
                        if (quickError) setQuickError(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors text-center leading-tight min-w-0 ${
                        documentBackgroundMode === 'color' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Couleur
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDocumentBackgroundMode('image');
                        if (quickError) setQuickError(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors text-center leading-tight min-w-0 ${
                        documentBackgroundMode === 'image' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Image
                    </button>
                  </div>
                </div>

                {documentBackgroundMode === 'color' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-slate-400">
                      Couleur des pages ({isDarkBackgroundColor(documentBackgroundColor) ? 'texte clair auto' : 'texte foncé auto'}) :
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {DOCUMENT_BG_COLOR_PRESETS.slice(0, 7).map((sw) => {
                        const isActive = documentBackgroundColor.toUpperCase() === sw.hex.toUpperCase();
                        return (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => setDocumentBackgroundColor(sw.hex)}
                            title={sw.label}
                            aria-label={sw.label}
                            className={`w-5 h-5 rounded-full border-2 transition-transform ${
                              isActive ? 'border-amber-400 scale-110 ring-1 ring-amber-400/50' : 'border-slate-500/40 hover:scale-105'
                            }`}
                            style={{ backgroundColor: sw.hex }}
                          />
                        );
                      })}
                      <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-[#060913] hover:border-indigo-400 text-xs text-slate-300 cursor-pointer transition-colors whitespace-nowrap">
                        <input
                          type="color"
                          value={documentBackgroundColor}
                          onChange={(e) => setDocumentBackgroundColor(e.target.value.toUpperCase())}
                          className="w-3.5 h-3.5 rounded cursor-pointer bg-transparent border-0 p-0"
                          aria-label="Couleur personnalisée de fond du document"
                        />
                        <span className="font-mono text-[11px]">{documentBackgroundColor}</span>
                      </label>
                    </div>
                  </div>
                )}

                {documentBackgroundMode === 'image' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs text-slate-400">
                      {documentBackgroundImage ? 'Arrière-plan des pages prêt (voile lisible actif).' : 'Importez votre image d’arrière-plan (JPG, PNG, WebP).'}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white cursor-pointer inline-flex items-center gap-1.5 transition-colors whitespace-nowrap">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleQuickBackgroundUpload}
                          className="hidden"
                        />
                        <Upload className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>
                          {isUploadingBgImage
                            ? 'Chargement...'
                            : documentBackgroundImage
                            ? 'Changer'
                            : 'Choisir une image'}
                        </span>
                      </label>
                      {documentBackgroundImage && (
                        <button
                          type="button"
                          onClick={() => setDocumentBackgroundImage(undefined)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                          title="Retirer l'image d'arrière-plan"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-800/60">
                <input
                  type="text"
                  value={quickStoreName}
                  onChange={(e) => setQuickStoreName(e.target.value)}
                  placeholder="Nom de votre boutique (ex: Ma Boutique Chariow)"
                  aria-label="Nom de votre boutique"
                  className="w-full rounded-lg bg-[#060913] border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="url"
                  value={quickStoreUrl}
                  onChange={(e) => {
                    setQuickStoreUrl(e.target.value);
                    if (quickError) setQuickError(null);
                  }}
                  placeholder="Lien boutique inclus en fin de livre (https://...)"
                  aria-label="Lien de votre boutique"
                  className="w-full rounded-lg bg-[#060913] border border-slate-800 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* 4. LENGTH PRESETS & PRIMARY SUBMISSION */}
            <div className="p-4 sm:p-5 space-y-3 bg-[#090e1b]/80 rounded-b-2xl min-w-0">
              {quickError && (
                <p className="text-xs text-rose-400 font-medium break-words">{quickError}</p>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                {promptMode === 'existing_text' ? (
                  <div className="text-xs text-slate-300 tabular-nums min-w-0 break-words space-y-1">
                    {verbatimStats && verbatimStats.wordCount > 0 ? (
                      <>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-semibold text-white">
                            {verbatimStats.wordCount.toLocaleString('fr-FR')} mots
                          </span>
                          <span className="text-slate-500">·</span>
                          <span>
                            {verbatimStats.chaptersCount}{' '}
                            {verbatimStats.chaptersCount > 1 ? 'sections' : 'section'}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="font-semibold text-indigo-300">
                            {verbatimStats.estimatedPages}{' '}
                            {verbatimStats.estimatedPages > 1 ? 'pages' : 'page'} (~{verbatimStats.wordsPerPage} mots/p.)
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                              isEstimatingVerbatim
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                : activeAiVerbatim?.source === 'ai'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {isEstimatingVerbatim
                              ? 'Calcul IA...'
                              : activeAiVerbatim?.source === 'ai'
                              ? 'Pages choisies par l’IA'
                              : 'Calcul exact · 0 modification'}
                          </span>
                          <button
                            type="button"
                            onClick={handleCalculateVerbatimPagesWithAi}
                            disabled={isEstimatingVerbatim}
                            className="text-[11px] text-emerald-300 hover:text-emerald-200 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            {isEstimatingVerbatim ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Sparkles className="w-3 h-3" />
                            )}
                            <span>Calculer pages (IA)</span>
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {activeAiVerbatim?.reason || verbatimStats.reason}
                        </p>
                      </>
                    ) : (
                      <span className="text-slate-400">Texte conservé mot pour mot sans aucune retouche</span>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-[#060913] border border-slate-800 w-full sm:w-auto gap-1">
                    {LENGTH_PRESETS.map((preset, idx) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setQuickLengthIdx(idx)}
                        className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums text-center ${
                          quickLengthIdx === idx
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto min-w-0">
                  <button
                    type="button"
                    onClick={handleOpenAdvanced}
                    className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Sliders className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span>Configurer</span>
                  </button>

                  <button
                    type="submit"
                    className="flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-indigo-600/25 transition-colors inline-flex items-center justify-center gap-2 min-w-0 text-center leading-tight"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="min-w-0 break-words">
                      {promptMode === 'existing_text'
                        ? 'Créer sans rien modifier'
                        : 'Créer maintenant'}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          </form>

          {/* RIGHT COLUMN: LIVE COVER MOCKUP & EDITORIAL LEDGER */}
          <aside className="min-w-0 rounded-2xl bg-[#0a0f1d] border border-slate-800/80 p-5 sm:p-6 flex flex-col justify-between gap-6 overflow-hidden">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="font-mono uppercase tracking-[0.14em] text-slate-400 truncate">
                  Aperçu couverture
                </span>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {coverMode === 'import' ? 'Image importée' : coverColor}
                </span>
              </div>

              <div className="w-44 sm:w-48 max-w-full mx-auto aspect-[3/4] rounded-xl overflow-hidden border border-slate-800 shadow-2xl shadow-black/60">
                <BookCoverThumb book={previewCoverBook} />
              </div>
            </div>

            <div className="divide-y divide-slate-800/70 text-xs border-t border-slate-800/70">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-400 shrink-0">Rédaction</span>
                <span className="text-slate-200 font-medium text-right min-w-0 break-words">
                  {promptMode === 'existing_text'
                    ? 'Manuscrit ALIAS (texte original intact)'
                    : 'Rédigée par ALIAS'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-400 shrink-0">Domaine</span>
                <span className="text-slate-200 font-medium text-right min-w-0 break-words">{currentDomainLabel}</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3 tabular-nums">
                <span className="text-slate-400 shrink-0">Calibre</span>
                <span className="text-slate-200 font-medium text-right min-w-0 break-words">
                  {promptMode === 'existing_text'
                    ? `${(verbatimStats?.wordCount || 0).toLocaleString('fr-FR')} mots · ${verbatimStats?.chaptersCount || 1} section(s) · ${verbatimStats?.estimatedPages || 1} p.`
                    : `${currentPreset.chapters} chapitres · ${currentPreset.pages} pages`}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-400 shrink-0">Couverture</span>
                <span className="text-slate-200 font-medium text-right min-w-0 break-words">
                  {coverMode === 'import'
                    ? importedCoverImage
                      ? 'Fichier prêt'
                      : 'En attente d’image'
                    : 'Générée par l’app'}
                </span>
              </div>
            </div>

            <div className="space-y-3 pt-3 border-t border-slate-800/70">
              {onOpenExercises && (
                <button
                  type="button"
                  onClick={onOpenExercises}
                  className="w-full flex items-center justify-between text-xs text-slate-300 hover:text-white transition-colors group"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Calculator className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>Résoudre des exercices (PDF / photo)</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-300 transition-colors shrink-0" />
                </button>
              )}

              <div className={onOpenExercises ? 'pt-3 border-t border-slate-800/70' : ''}>
                <PWAInstallButton variant="row" />
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* BOOKS WORKSPACE & FILTERING */}
      <section className="space-y-4 pt-2 border-t border-slate-800/70">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-lg font-serif font-bold text-white">Vos e-books</h2>
            <span className="text-xs text-slate-500 tabular-nums">{popularBooks.length} ouvrages</span>
            {authUserEmail ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 max-w-full min-w-0">
                {isSyncingCloud ? (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : (
                  <Cloud className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">
                  {isSyncingCloud ? 'Synchro...' : `Cloud : ${authUserEmail}`}
                </span>
              </span>
            ) : (
              onSignInGoogle && (
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-[11px] font-medium text-indigo-200 transition-colors"
                >
                  <Cloud className="w-3 h-3 shrink-0" />
                  <span>Synchroniser (Google)</span>
                </button>
              )
            )}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filtrer par titre ou sujet..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0c1222] border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {categories.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => setSelectedCategory(c.label)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors whitespace-nowrap ${
                selectedCategory === c.label
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[#0c1222] border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Books Grid */}
        {popularBooks.length === 0 ? (
          <div className="text-center py-12 rounded-2xl bg-[#0c1222]/60 border border-dashed border-slate-800">
            <p className="text-sm text-slate-300 font-medium">Aucun e-book dans cette sélection</p>
            <p className="text-xs text-slate-500 mt-1">
              Utilisez l’établi ci-dessus pour générer votre prochain ouvrage.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {popularBooks.map((b) => {
              const illCounts = getTotalIllustrationSlotsCount(b);
              return (
              <div
                key={b.id}
                onClick={() => onOpenBook(b)}
                className="group cursor-pointer flex flex-col rounded-2xl bg-[#0c1222] border border-slate-800 p-2.5 hover:border-indigo-500/50 transition-colors min-w-0 overflow-hidden"
              >
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#060913] border border-slate-800/80 mb-2.5">
                  <BookCoverThumb book={b} />
                </div>

                <div className="space-y-1 flex-1 flex flex-col justify-between min-w-0">
                  <h4 className="text-xs sm:text-sm font-semibold text-white line-clamp-1 group-hover:text-indigo-300 transition-colors break-words">
                    {b.title}
                  </h4>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-400 tabular-nums min-w-0">
                    <span className="capitalize truncate min-w-0">
                      {b.type === 'expose'
                        ? 'Exposé de cours'
                        : b.type === 'remede'
                        ? 'Remèdes & Santé'
                        : b.type === 'entretien_physique'
                        ? 'Entretien physique'
                        : b.type === 'formation'
                        ? 'Formation'
                        : b.type === 'autre'
                        ? 'Autres'
                        : b.type}
                    </span>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="shrink-0">{b.chapters.length} ch.</span>
                    {illCounts.total > 0 && (
                      <>
                        <span aria-hidden="true" className="shrink-0">·</span>
                        <span
                          className={`shrink-0 font-medium ${
                            illCounts.missing > 0 ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {illCounts.completed}/{illCounts.total} ill.
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 mt-2.5 border-t border-slate-800/80 space-y-1.5 text-xs min-w-0">
                  <div className={`grid gap-1.5 ${onOpenSalesDescription ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenBook(b);
                      }}
                      className="py-1.5 px-2 rounded-lg bg-indigo-600/15 hover:bg-indigo-600/25 border border-indigo-500/25 text-indigo-300 hover:text-white font-semibold flex items-center justify-center gap-1 transition-colors min-w-0 overflow-hidden"
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Lire</span>
                    </button>

                    {onOpenSalesDescription && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSalesDescription(b);
                        }}
                        className="py-1.5 px-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-300 hover:text-amber-200 transition-colors flex items-center justify-center gap-1 text-[11px] font-semibold min-w-0 overflow-hidden"
                        title="Ouvrir et copier la description pour la vente"
                      >
                        <Megaphone className="w-3 h-3 shrink-0" />
                        <span className="truncate hidden sm:inline">Description</span>
                        <span className="truncate sm:hidden">Vente</span>
                      </button>
                    )}
                  </div>

                  <div
                    className={`grid gap-1.5 ${
                      [onOpenCoverEditor, true, onShareBook, onDeleteBook].filter(Boolean).length === 4
                        ? 'grid-cols-4'
                        : [onOpenCoverEditor, true, onShareBook, onDeleteBook].filter(Boolean).length === 3
                        ? 'grid-cols-3'
                        : [onOpenCoverEditor, true, onShareBook, onDeleteBook].filter(Boolean).length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    {onOpenCoverEditor && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenCoverEditor(b);
                        }}
                        className="py-1.5 px-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-indigo-300 transition-colors flex flex-col items-center justify-center gap-0.5 min-w-0 overflow-hidden"
                        title="Modifier la page de couverture"
                        aria-label="Modifier la page de couverture"
                      >
                        <Palette className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden xl:block text-[10px] leading-tight truncate max-w-full px-0.5">Couv.</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDownloads?.(b);
                      }}
                      className="py-1.5 px-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-blue-400 transition-colors flex flex-col items-center justify-center gap-0.5 min-w-0 overflow-hidden"
                      title="Télécharger (PDF, EPUB)"
                      aria-label="Télécharger"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden xl:block text-[10px] leading-tight truncate max-w-full px-0.5">PDF</span>
                    </button>

                    {onShareBook && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void onShareBook(b);
                        }}
                        className="py-1.5 px-1 rounded-lg bg-slate-900/90 hover:bg-emerald-950/50 border border-slate-800 hover:border-emerald-500/30 text-slate-300 hover:text-emerald-300 transition-colors flex flex-col items-center justify-center gap-0.5 min-w-0 overflow-hidden"
                        title="Partager ce livre par lien"
                        aria-label="Partager ce livre"
                      >
                        <Share2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden xl:block text-[10px] leading-tight truncate max-w-full px-0.5">Partager</span>
                      </button>
                    )}

                    {onDeleteBook && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setBookToDelete(b);
                        }}
                        className="py-1.5 px-1 rounded-lg bg-slate-900/90 hover:bg-rose-950/50 border border-slate-800 hover:border-rose-500/30 text-slate-300 hover:text-rose-400 transition-colors flex flex-col items-center justify-center gap-0.5 min-w-0 overflow-hidden"
                        title="Supprimer"
                        aria-label="Supprimer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden xl:block text-[10px] leading-tight truncate max-w-full px-0.5">Effacer</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>

      <footer className="pt-6 border-t border-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 text-center sm:text-left">
        <span className="font-serif font-semibold tracking-wider text-slate-300">ALIAS Studio</span>
        <span className="break-words">
          Créé et développé par <strong className="text-indigo-300 font-semibold">Mamadou Aliou Camara</strong>
        </span>
      </footer>

      <DeleteBookModal
        isOpen={!!bookToDelete}
        book={bookToDelete}
        onClose={() => setBookToDelete(null)}
        onConfirmDelete={(id) => onDeleteBook?.(id)}
      />
    </div>
  );
};
