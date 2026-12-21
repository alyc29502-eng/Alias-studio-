import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Sparkles,
  Book,
  Compass,
  GraduationCap,
  Briefcase,
  Church,
  LayoutGrid,
  FileText,
  Lightbulb,
  Mic,
  Image as ImageIcon,
  CheckCircle2,
  ChevronRight,
  ArrowLeft,
  Sliders,
  AlignLeft,
  AlignCenter,
  AlignJustify,
  Info,
  Flame,
  Globe,
  AlertCircle,
  Palette,
  Presentation,
  Upload,
  Trash2,
  Wand2,
  RotateCcw,
  Loader2,
  Check,
  HeartPulse,
  Dumbbell,
  Award
} from 'lucide-react';
import { useAppSettings } from '../context/AppSettingsContext';
import {
  BookType,
  WritingStyle,
  VisualStyle,
  LayoutTemplate,
  TextDensity,
  IllustrationMode,
} from '../types/book';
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
import {
  formatSelectedPagesList,
  parseSelectedPagesInput,
} from '../utils/illustrationPlanner';
import {
  estimateDefaultBookStructure,
  estimateVerbatimBookStructure,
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

interface BookCreationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartGeneration: (params: {
    mode: 'idea' | 'existing_text';
    title: string;
    authorName?: string;
    storeName?: string;
    storeUrl?: string;
    idea?: string;
    existingText?: string;
    bookType: BookType;
    lockCategory?: boolean;
    language: string;
    targetAudience: string;
    chaptersCount: number;
    targetPages: number;
    textDensity: TextDensity;
    customWordsPerPage?: number;
    illustrationsCount?: number;
    writingStyle: WritingStyle;
    visualStyle: VisualStyle;
    layoutTemplate: LayoutTemplate;
    coverColor?: string;
    coverMode?: 'auto' | 'import';
    importedCoverImage?: string;
    documentBackgroundMode?: 'default' | 'color' | 'image';
    documentBackgroundColor?: string;
    documentBackgroundImage?: string;
    enableImages: boolean;
    illustrationMode?: IllustrationMode;
    selectedIllustrationPages?: number[];
    enableVoice: boolean;
    enableWebResearch?: boolean;
  }) => void;
  initialData?: {
    mode?: 'idea' | 'existing_text';
    title?: string;
    authorName?: string;
    storeName?: string;
    storeUrl?: string;
    idea?: string;
    existingText?: string;
    type?: BookType;
    style?: VisualStyle;
    writingStyle?: WritingStyle;
    layoutTemplate?: LayoutTemplate;
    textDensity?: TextDensity;
    customWordsPerPage?: number;
    language?: string;
    targetAudience?: string;
    chaptersCount?: number;
    targetPages?: number;
    coverColor?: string;
    coverMode?: 'auto' | 'import';
    importedCoverImage?: string;
    documentBackgroundMode?: 'default' | 'color' | 'image';
    documentBackgroundColor?: string;
    documentBackgroundImage?: string;
    enableImages?: boolean;
    illustrationMode?: IllustrationMode;
    selectedIllustrationPages?: number[];
    enableVoice?: boolean;
    enableWebResearch?: boolean;
  } | null;
}

export const BookCreationModal: React.FC<BookCreationModalProps> = ({
  isOpen,
  onClose,
  onStartGeneration,
  initialData,
}) => {
  const { settings, languageOption } = useAppSettings();
  const [step, setStep] = useState<1 | 2>(1);

  // Form State
  const [selectedType, setSelectedType] = useState<BookType>('roman');
  const [hasManualTypeSelection, setHasManualTypeSelection] = useState<boolean>(false);
  const [categoryReason, setCategoryReason] = useState<string>('L’IA oriente automatiquement la catégorie selon votre sujet.');
  const [mode, setMode] = useState<'idea' | 'existing_text'>('idea');
  const [title, setTitle] = useState<string>('');
  const [authorName, setAuthorName] = useState<string>(() => settings.profileName || '');
  const [storeName, setStoreName] = useState<string>(() => loadSavedStoreDefaults().storeName);
  const [storeUrl, setStoreUrl] = useState<string>(() => loadSavedStoreDefaults().storeUrl);
  const [ideaOrText, setIdeaOrText] = useState<string>('');
  const [language, setLanguage] = useState<string>(languageOption.bookLanguageLabel);
  const [targetAudience, setTargetAudience] = useState<string>('Tous publics');

  // Structure du livre (1 à 50 chapitres, 1 à 200 pages) — mesurée selon le sujet sauf choix manuel
  const initialStructureEstimate = estimateDefaultBookStructure({
    bookType: 'roman',
    textDensity: settings.defaultTextDensity,
  });
  const [chaptersCount, setChaptersCount] = useState<number>(initialStructureEstimate.chaptersCount);
  const [targetPages, setTargetPages] = useState<number>(initialStructureEstimate.targetPages);
  const [hasManualStructureOverride, setHasManualStructureOverride] = useState<boolean>(false);
  const [structureSource, setStructureSource] = useState<'ai' | 'heuristic' | 'user'>('heuristic');
  const [structureReason, setStructureReason] = useState<string>(initialStructureEstimate.reason);
  const [isEstimatingStructure, setIsEstimatingStructure] = useState<boolean>(false);
  const [textDensity, setTextDensity] = useState<TextDensity>(settings.defaultTextDensity);
  const [customWordsPerPage, setCustomWordsPerPage] = useState<number>(300);

  const [writingStyle, setWritingStyle] = useState<WritingStyle>('creatif');
  const [visualStyle, setVisualStyle] = useState<VisualStyle>('realiste');
  const [layoutTemplate, setLayoutTemplate] = useState<LayoutTemplate>('roman_illustre');
  const [hasCustomLayout, setHasCustomLayout] = useState<boolean>(false);
  const [coverColor, setCoverColor] = useState<string>('#1E3A8A');
  const [coverMode, setCoverMode] = useState<'auto' | 'import'>('auto');
  const [importedCoverImage, setImportedCoverImage] = useState<string | undefined>(undefined);
  const [isUploadingCover, setIsUploadingCover] = useState<boolean>(false);
  const [documentBackgroundMode, setDocumentBackgroundMode] = useState<'default' | 'color' | 'image'>('default');
  const [documentBackgroundColor, setDocumentBackgroundColor] = useState<string>('#FCFAF6');
  const [documentBackgroundImage, setDocumentBackgroundImage] = useState<string | undefined>(undefined);
  const [isUploadingBgImage, setIsUploadingBgImage] = useState<boolean>(false);
  const [enableImages, setEnableImages] = useState<boolean>(settings.defaultEnableImages);
  const [illustrationMode, setIllustrationMode] = useState<IllustrationMode>(
    settings.defaultEnableImages ? 'essential' : 'none'
  );
  const [selectedIllustrationPages, setSelectedIllustrationPages] = useState<number[]>([1, 2, 3]);
  const [selectedPagesInput, setSelectedPagesInput] = useState<string>('1-3');
  const [enableVoice, setEnableVoice] = useState<boolean>(true);
  const [enableWebResearch, setEnableWebResearch] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isImprovingIdea, setIsImprovingIdea] = useState<boolean>(false);
  const [isImportingFile, setIsImportingFile] = useState<boolean>(false);
  const [previousIdeaDraft, setPreviousIdeaDraft] = useState<string | null>(null);
  const [improvedInsight, setImprovedInsight] = useState<ImproveIdeaResult | null>(null);

  const COVER_COLOR_SWATCHES = [
    { hex: '#0F172A', label: 'Bleu nuit', bgClass: 'bg-[#0F172A]' },
    { hex: '#1E3A8A', label: 'Bleu royal', bgClass: 'bg-[#1E3A8A]' },
    { hex: '#065F46', label: 'Émeraude', bgClass: 'bg-[#065F46]' },
    { hex: '#581C87', label: 'Pourpre', bgClass: 'bg-[#581C87]' },
    { hex: '#7F1D1D', label: 'Bordeaux', bgClass: 'bg-[#7F1D1D]' },
    { hex: '#92400E', label: 'Or ambré', bgClass: 'bg-[#92400E]' },
    { hex: '#115E59', label: 'Sarcelle', bgClass: 'bg-[#115E59]' },
    { hex: '#1E293B', label: 'Anthracite', bgClass: 'bg-[#1E293B]' },
  ];

  // Initialize or update from initialData if provided
  useEffect(() => {
    if (initialData) {
      if (initialData.mode) setMode(initialData.mode);
      if (initialData.title !== undefined) setTitle(initialData.title);
      if (initialData.authorName !== undefined) setAuthorName(initialData.authorName);
      if (initialData.storeName !== undefined) setStoreName(initialData.storeName);
      if (initialData.storeUrl !== undefined) setStoreUrl(initialData.storeUrl);
      if (initialData.existingText !== undefined) {
        setIdeaOrText(initialData.existingText);
      } else if (initialData.idea !== undefined) {
        setIdeaOrText(initialData.idea);
      }
      if (initialData.type) {
        setSelectedType(initialData.type);
        setHasManualTypeSelection(initialData.type !== 'autre');
      } else {
        setHasManualTypeSelection(false);
      }
      if (initialData.style) setVisualStyle(initialData.style);
      if (initialData.writingStyle) setWritingStyle(initialData.writingStyle);
      if (initialData.layoutTemplate) {
        setLayoutTemplate(initialData.layoutTemplate);
        setHasCustomLayout(true);
      }
      if (initialData.textDensity) setTextDensity(initialData.textDensity);
      if (initialData.customWordsPerPage) setCustomWordsPerPage(initialData.customWordsPerPage);
      if (initialData.language) setLanguage(initialData.language);
      if (initialData.targetAudience) setTargetAudience(initialData.targetAudience);

      const resolvedMode = initialData.mode || 'idea';
      const resolvedType = initialData.type || 'roman';
      const resolvedDensity = initialData.textDensity || 'bien_remplie';
      const fallbackEstimate =
        resolvedMode === 'existing_text'
          ? estimateVerbatimBookStructure({
              title: initialData.title,
              existingText: initialData.existingText || initialData.idea || '',
              bookType: resolvedType,
              textDensity: initialData.textDensity,
              customWordsPerPage: initialData.customWordsPerPage,
              manualDensityOverride: Boolean(initialData.textDensity),
              targetAudience: initialData.targetAudience,
            })
          : estimateDefaultBookStructure({
              title: initialData.title,
              idea: initialData.idea,
              bookType: resolvedType,
              textDensity: resolvedDensity,
              targetAudience: initialData.targetAudience,
            });

      if (resolvedMode === 'existing_text' && !initialData.textDensity && fallbackEstimate.recommendedDensity) {
        setTextDensity(fallbackEstimate.recommendedDensity);
      }
      if (resolvedMode === 'existing_text' && !initialData.customWordsPerPage && fallbackEstimate.recommendedWordsPerPage) {
        setCustomWordsPerPage(fallbackEstimate.recommendedWordsPerPage);
      }

      const hasExplicitPreset =
        resolvedMode === 'idea' && Boolean(initialData.chaptersCount || initialData.targetPages);
      setChaptersCount(initialData.chaptersCount || fallbackEstimate.chaptersCount);
      setTargetPages(initialData.targetPages || fallbackEstimate.targetPages);
      setHasManualStructureOverride(hasExplicitPreset);
      setStructureSource(hasExplicitPreset ? 'ai' : 'heuristic');
      setStructureReason(
        hasExplicitPreset
          ? 'Structure pré-calibrée pour votre demande — vous restez libre de la modifier.'
          : fallbackEstimate.reason
      );

      if (initialData.coverColor) setCoverColor(initialData.coverColor);
      if (typeof initialData.enableVoice === 'boolean') setEnableVoice(initialData.enableVoice);
      if (typeof initialData.enableWebResearch === 'boolean') {
        setEnableWebResearch(initialData.enableWebResearch);
      }
      const nextIllMode: IllustrationMode =
        initialData.illustrationMode ||
        (initialData.enableImages === false ? 'none' : 'essential');
      setIllustrationMode(nextIllMode);
      setEnableImages(nextIllMode !== 'none');
      if (
        Array.isArray(initialData.selectedIllustrationPages) &&
        initialData.selectedIllustrationPages.length > 0
      ) {
        const cleanPages = Array.from(
          new Set(
            initialData.selectedIllustrationPages
              .map((n) => Math.max(1, Math.min(200, Math.round(Number(n) || 1))))
          )
        ).sort((a, b) => a - b);
        setSelectedIllustrationPages(cleanPages);
        setSelectedPagesInput(formatSelectedPagesList(cleanPages));
      }
      setCoverMode(initialData.coverMode || 'auto');
      setImportedCoverImage(initialData.importedCoverImage);
      setDocumentBackgroundMode(initialData.documentBackgroundMode || 'default');
      setDocumentBackgroundColor(initialData.documentBackgroundColor || '#FCFAF6');
      setDocumentBackgroundImage(initialData.documentBackgroundImage);
      setPreviousIdeaDraft(null);
      setImprovedInsight(null);
      setStep(1);
    }
  }, [initialData]);

  useEffect(() => {
    if (isOpen && !initialData?.authorName && settings.profileName.trim()) {
      setAuthorName((prev) => (prev.trim() ? prev : settings.profileName.trim()));
    }
    if (isOpen && !initialData?.language) {
      setLanguage(languageOption.bookLanguageLabel);
    }
    if (isOpen && !initialData?.textDensity) {
      setTextDensity(settings.defaultTextDensity);
    }
    if (isOpen && initialData?.enableImages === undefined && !initialData?.illustrationMode) {
      setEnableImages(settings.defaultEnableImages);
      setIllustrationMode(settings.defaultEnableImages ? 'essential' : 'none');
    }
    if (!isOpen && !initialData) {
      setHasManualStructureOverride(false);
      setHasManualTypeSelection(false);
    }
  }, [
    isOpen,
    initialData,
    languageOption.bookLanguageLabel,
    settings.defaultTextDensity,
    settings.defaultEnableImages,
    settings.profileName,
  ]);

  const applyRecommendedTypeAndLayout = (nextType?: BookType, reason?: string) => {
    if (!nextType || hasManualTypeSelection) return;
    setSelectedType(nextType);
    if (reason) setCategoryReason(reason);
    if (!hasCustomLayout) {
      const defaultLayout: LayoutTemplate =
        nextType === 'scolaire' || nextType === 'expose'
          ? 'manuel_scolaire'
          : nextType === 'guide' ||
            nextType === 'remede' ||
            nextType === 'entretien_physique' ||
            nextType === 'formation'
          ? 'guide_pratique'
          : nextType === 'professionnel'
          ? 'livre_pro'
          : nextType === 'jeunesse' || nextType === 'conte'
          ? 'album_jeunesse'
          : 'roman_illustre';
      setLayoutTemplate(defaultLayout);
    }
  };

  // Automatic subject- or pasted-text measurement + category orientation
  useEffect(() => {
    if (!isOpen) return;

    if (mode === 'existing_text') {
      const localVerbatim = estimateVerbatimBookStructure({
        title,
        existingText: ideaOrText,
        bookType: selectedType,
        lockCategory: hasManualTypeSelection,
        textDensity,
        customWordsPerPage,
        manualDensityOverride: hasManualStructureOverride,
        targetAudience,
      });

      if (!hasManualTypeSelection && localVerbatim.recommendedBookType) {
        applyRecommendedTypeAndLayout(localVerbatim.recommendedBookType, localVerbatim.categoryReason);
      }

      if (!hasManualStructureOverride) {
        if (localVerbatim.recommendedDensity && localVerbatim.recommendedDensity !== textDensity) {
          setTextDensity(localVerbatim.recommendedDensity);
        }
        if (
          localVerbatim.recommendedWordsPerPage &&
          localVerbatim.recommendedWordsPerPage !== customWordsPerPage
        ) {
          setCustomWordsPerPage(localVerbatim.recommendedWordsPerPage);
        }
        setChaptersCount(localVerbatim.chaptersCount);
        setTargetPages(localVerbatim.targetPages);
        setStructureSource('heuristic');
        setStructureReason(localVerbatim.reason);
      } else {
        setChaptersCount(localVerbatim.chaptersCount);
        setTargetPages(localVerbatim.targetPages);
        setStructureReason(localVerbatim.reason);
      }

      if (!localVerbatim.wordCount || localVerbatim.wordCount === 0) {
        setIsEstimatingStructure(false);
        return;
      }

      const controller = new AbortController();
      const timer = window.setTimeout(async () => {
        setIsEstimatingStructure(true);
        try {
          const aiEstimate = await requestAiBookStructureEstimate({
            mode: 'existing_text',
            title,
            existingText: ideaOrText,
            bookType: selectedType,
            lockCategory: hasManualTypeSelection,
            textDensity,
            customWordsPerPage,
            manualDensityOverride: hasManualStructureOverride,
            targetAudience,
            language,
            signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            if (!hasManualTypeSelection && aiEstimate.recommendedBookType) {
              applyRecommendedTypeAndLayout(aiEstimate.recommendedBookType, aiEstimate.categoryReason);
            }
            if (!hasManualStructureOverride) {
              if (aiEstimate.recommendedDensity) {
                setTextDensity(aiEstimate.recommendedDensity);
              }
              if (aiEstimate.recommendedWordsPerPage) {
                setCustomWordsPerPage(aiEstimate.recommendedWordsPerPage);
              }
            }
            setChaptersCount(aiEstimate.chaptersCount);
            setTargetPages(aiEstimate.targetPages);
            setStructureSource(hasManualStructureOverride ? 'user' : aiEstimate.source);
            setStructureReason(aiEstimate.reason);
          }
        } catch (err: any) {
          if (err?.name !== 'AbortError') {
            // Keep local exact verbatim count
          }
        } finally {
          if (!controller.signal.aborted) {
            setIsEstimatingStructure(false);
          }
        }
      }, 650);

      return () => {
        window.clearTimeout(timer);
        controller.abort();
      };
    }

    const localEstimate = estimateDefaultBookStructure({
      title,
      idea: ideaOrText,
      bookType: selectedType,
      lockCategory: hasManualTypeSelection,
      textDensity,
      targetAudience,
    });
    if (!hasManualTypeSelection && localEstimate.recommendedBookType) {
      applyRecommendedTypeAndLayout(localEstimate.recommendedBookType, localEstimate.categoryReason);
    }
    if (!hasManualStructureOverride) {
      setChaptersCount(localEstimate.chaptersCount);
      setTargetPages(localEstimate.targetPages);
      setStructureSource('heuristic');
      setStructureReason(localEstimate.reason);
    }

    const hasRichSubject =
      title.trim().length >= 3 || ideaOrText.trim().length >= 8;
    if (!hasRichSubject) {
      setIsEstimatingStructure(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsEstimatingStructure(true);
      try {
        const aiEstimate = await requestAiBookStructureEstimate({
          mode: 'idea',
          title,
          idea: ideaOrText,
          bookType: selectedType,
          lockCategory: hasManualTypeSelection,
          textDensity,
          targetAudience,
          language,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          if (!hasManualTypeSelection && aiEstimate.recommendedBookType) {
            applyRecommendedTypeAndLayout(aiEstimate.recommendedBookType, aiEstimate.categoryReason);
          }
          if (!hasManualStructureOverride) {
            setChaptersCount(aiEstimate.chaptersCount);
            setTargetPages(aiEstimate.targetPages);
            setStructureSource(aiEstimate.source);
            setStructureReason(aiEstimate.reason);
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          // Keep local estimate on transient network issues
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsEstimatingStructure(false);
        }
      }
    }, 650);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    isOpen,
    mode,
    hasManualStructureOverride,
    hasManualTypeSelection,
    hasCustomLayout,
    title,
    ideaOrText,
    selectedType,
    textDensity,
    customWordsPerPage,
    targetAudience,
    language,
  ]);

  const handleMeasureStructureWithAi = async () => {
    if (isEstimatingStructure) return;
    setHasManualStructureOverride(false);

    if (mode === 'existing_text') {
      const localVerbatim = estimateVerbatimBookStructure({
        title,
        existingText: ideaOrText,
        bookType: selectedType,
        lockCategory: hasManualTypeSelection,
        manualDensityOverride: false,
        targetAudience,
      });
      if (!hasManualTypeSelection && localVerbatim.recommendedBookType) {
        applyRecommendedTypeAndLayout(localVerbatim.recommendedBookType, localVerbatim.categoryReason);
      }
      if (localVerbatim.recommendedDensity) setTextDensity(localVerbatim.recommendedDensity);
      if (localVerbatim.recommendedWordsPerPage) setCustomWordsPerPage(localVerbatim.recommendedWordsPerPage);
      setChaptersCount(localVerbatim.chaptersCount);
      setTargetPages(localVerbatim.targetPages);
      setStructureSource('heuristic');
      setStructureReason(localVerbatim.reason);

      if (!ideaOrText.trim()) return;
      setIsEstimatingStructure(true);
      try {
        const aiEstimate = await requestAiBookStructureEstimate({
          mode: 'existing_text',
          title,
          existingText: ideaOrText,
          bookType: selectedType,
          lockCategory: hasManualTypeSelection,
          manualDensityOverride: false,
          targetAudience,
          language,
        });
        if (!hasManualTypeSelection && aiEstimate.recommendedBookType) {
          applyRecommendedTypeAndLayout(aiEstimate.recommendedBookType, aiEstimate.categoryReason);
        }
        if (aiEstimate.recommendedDensity) setTextDensity(aiEstimate.recommendedDensity);
        if (aiEstimate.recommendedWordsPerPage) setCustomWordsPerPage(aiEstimate.recommendedWordsPerPage);
        setChaptersCount(aiEstimate.chaptersCount);
        setTargetPages(aiEstimate.targetPages);
        setStructureSource(aiEstimate.source);
        setStructureReason(aiEstimate.reason);
      } finally {
        setIsEstimatingStructure(false);
      }
      return;
    }

    const localEstimate = estimateDefaultBookStructure({
      title,
      idea: ideaOrText,
      bookType: selectedType,
      lockCategory: hasManualTypeSelection,
      textDensity,
      targetAudience,
    });
    if (!hasManualTypeSelection && localEstimate.recommendedBookType) {
      applyRecommendedTypeAndLayout(localEstimate.recommendedBookType, localEstimate.categoryReason);
    }
    setChaptersCount(localEstimate.chaptersCount);
    setTargetPages(localEstimate.targetPages);
    setStructureSource('heuristic');
    setStructureReason(localEstimate.reason);

    if (!title.trim() && !ideaOrText.trim()) return;
    setIsEstimatingStructure(true);
    try {
      const aiEstimate = await requestAiBookStructureEstimate({
        mode: 'idea',
        title,
        idea: ideaOrText,
        bookType: selectedType,
        lockCategory: hasManualTypeSelection,
        textDensity,
        targetAudience,
        language,
      });
      if (!hasManualTypeSelection && aiEstimate.recommendedBookType) {
        applyRecommendedTypeAndLayout(aiEstimate.recommendedBookType, aiEstimate.categoryReason);
      }
      setChaptersCount(aiEstimate.chaptersCount);
      setTargetPages(aiEstimate.targetPages);
      setStructureSource(aiEstimate.source);
      setStructureReason(aiEstimate.reason);
    } finally {
      setIsEstimatingStructure(false);
    }
  };

  const handleImproveModalIdea = async () => {
    if (mode !== 'idea' || isImprovingIdea) return;
    const cleanIdea = ideaOrText.trim();
    const cleanTitle = title.trim();
    if (!cleanIdea && !cleanTitle) {
      setFormError("Écrivez d'abord un début d'idée ou un titre pour que l'application puisse l'améliorer.");
      return;
    }
    setFormError(null);
    setIsImprovingIdea(true);
    try {
      const result = await improveBookIdea({
        title: cleanTitle,
        idea: cleanIdea || cleanTitle,
        bookType: selectedType,
        language,
        targetAudience,
      });
      setPreviousIdeaDraft(ideaOrText);
      setIdeaOrText(result.improvedIdea);
      if (!cleanTitle && result.improvedTitle) {
        setTitle(result.improvedTitle);
      }
      setImprovedInsight(result);
    } catch (err: any) {
      setFormError(err?.message || "Impossible d'améliorer votre idée pour le moment.");
    } finally {
      setIsImprovingIdea(false);
    }
  };

  const handleRestoreModalDraft = () => {
    if (previousIdeaDraft === null) return;
    setIdeaOrText(previousIdeaDraft);
    setPreviousIdeaDraft(null);
    setImprovedInsight(null);
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setIsUploadingCover(true);
    try {
      const dataUrl = await processUploadedCoverFile(file);
      setImportedCoverImage(dataUrl);
      setCoverMode('import');
    } catch (err: any) {
      setFormError(err?.message || "Impossible d'importer cette image de couverture.");
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleBackgroundFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setIsUploadingBgImage(true);
    try {
      const dataUrl = await processUploadedDocumentBackgroundFile(file);
      setDocumentBackgroundImage(dataUrl);
      setDocumentBackgroundMode('image');
    } catch (err: any) {
      setFormError(err?.message || "Impossible d'importer cette image d'arrière-plan.");
    } finally {
      setIsUploadingBgImage(false);
      e.target.value = '';
    }
  };

  const handleVerbatimFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setIsImportingFile(true);
    try {
      const extracted = await extractVerbatimTextFromFile(file);
      setIdeaOrText(extracted.text);
      if (!title.trim() && extracted.suggestedTitle) {
        setTitle(extracted.suggestedTitle);
      }
      setMode('existing_text');
    } catch (err: any) {
      setFormError(
        err?.message || 'Impossible de lire ce fichier (.txt, .md, .docx ou .pdf).'
      );
    } finally {
      setIsImportingFile(false);
      e.target.value = '';
    }
  };

  const verbatimStats = useMemo(() => {
    if (!isOpen || mode !== 'existing_text') return null;
    return analyzeVerbatimTextStats(ideaOrText, textDensity, customWordsPerPage, {
      bookType: selectedType,
      targetAudience,
      layoutTemplate,
    });
  }, [isOpen, mode, ideaOrText, textDensity, customWordsPerPage, selectedType, targetAudience, layoutTemplate]);

  if (!isOpen) return null;

  // Dynamic pages per chapter calculation
  const pagesPerChapter = (targetPages / Math.max(1, chaptersCount)).toFixed(1);

  const bookTypes: { id: BookType; label: string; desc: string; icon: any }[] = [
    { id: 'roman', label: 'Roman', desc: 'Fiction, aventure, fantastique, mystère...', icon: Book },
    { id: 'expose', label: 'Exposé de cours (Classe)', desc: 'Exposé oral en classe + Q&R prof et élèves...', icon: Presentation },
    { id: 'motivation', label: 'Motivation & Réussite', desc: 'Mindset, discipline, résilience...', icon: Flame },
    { id: 'guide', label: 'Guide / Tutoriel', desc: 'Viralité réseaux, business, méthodes...', icon: Compass },
    { id: 'scolaire', label: 'Livre scolaire', desc: 'Physique, chimie, maths, cours...', icon: GraduationCap },
    { id: 'professionnel', label: 'Livre professionnel', desc: 'Marketing, finance, management...', icon: Briefcase },
    { id: 'religieux', label: 'Livre religieux', desc: 'Hadiths, spiritualité, méditation...', icon: Church },
    { id: 'remede', label: 'Remèdes & Soins', desc: 'Plantes, santé naturelle, bien-être...', icon: HeartPulse },
    { id: 'entretien_physique', label: 'Entretien physique', desc: 'Musculation, cardio, mobilité, remise en forme...', icon: Dumbbell },
    { id: 'formation', label: 'Formation', desc: 'Modules progressifs, compétences, ateliers, exercices...', icon: Award },
    { id: 'autre', label: 'Autres', desc: 'Histoire, contes, recettes, biographie...', icon: LayoutGrid },
  ];

  const handleLaunchGeneration = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTitle = title.trim();
    const cleanIdea = ideaOrText.trim();

    if (mode === 'existing_text') {
      if (!cleanIdea) {
        setFormError('Collez votre texte complet ou importez un fichier .txt / .md pour créer le livre sans rien modifier.');
        return;
      }
    } else if (!cleanTitle && !cleanIdea) {
      setFormError("Veuillez saisir un titre ou le sujet de votre e-book pour lancer la création.");
      return;
    }

    if (coverMode === 'import' && !importedCoverImage) {
      setFormError("Vous avez choisi d'importer votre couverture : veuillez sélectionner une image ou choisir « C'est à l'app de la créer ».");
      return;
    }

    if (documentBackgroundMode === 'image' && !documentBackgroundImage) {
      setFormError("Vous avez choisi d'importer un arrière-plan pour le document : sélectionnez une image ou choisissez une couleur / le fond par défaut.");
      return;
    }

    setFormError(null);

    // Auto-resolve title or idea if one is left empty
    const effectiveTitle = cleanTitle || (cleanIdea.length > 50 ? `${cleanIdea.slice(0, 47)}...` : cleanIdea) || 'Mon E-book';
    const effectiveIdea = cleanIdea || cleanTitle;

    const resolvedEnableImages =
      mode === 'existing_text' ? illustrationMode !== 'none' : illustrationMode !== 'none';
    const resolvedIllustrationMode: IllustrationMode = resolvedEnableImages
      ? illustrationMode
      : 'none';
    const parsedSelectedPages =
      resolvedIllustrationMode === 'selected'
        ? (() => {
            const fromInput = parseSelectedPagesInput(selectedPagesInput, targetPages);
            return fromInput.length > 0
              ? fromInput
              : selectedIllustrationPages.length > 0
              ? selectedIllustrationPages
              : [1];
          })()
        : undefined;

    if (resolvedIllustrationMode === 'selected' && (!parsedSelectedPages || parsedSelectedPages.length === 0)) {
      setFormError('Indiquez au moins un numéro de page à illustrer (ex : 1, 3, 5-8) ou choisissez « Toutes les pages ».');
      return;
    }

    const normalizedStoreUrl = storeUrl.trim() ? sanitizeStoreUrl(storeUrl) : '';
    if (storeUrl.trim() && !normalizedStoreUrl) {
      setFormError('Le lien de votre boutique est invalide (exemple valide : https://maboutique.chariow.com).');
      return;
    }
    saveStoreDefaults(storeName, normalizedStoreUrl);

    onStartGeneration({
      mode,
      title: effectiveTitle,
      authorName: authorName.trim() || undefined,
      storeName: storeName.trim() || undefined,
      storeUrl: normalizedStoreUrl || undefined,
      idea: mode === 'idea' ? effectiveIdea : undefined,
      existingText: mode === 'existing_text' ? ideaOrText : undefined,
      bookType: selectedType,
      lockCategory: hasManualTypeSelection,
      language,
      targetAudience,
      chaptersCount:
        mode === 'existing_text' && verbatimStats
          ? verbatimStats.chaptersCount
          : Math.max(1, Math.min(50, Number(chaptersCount) || 6)),
      targetPages:
        mode === 'existing_text' && verbatimStats
          ? verbatimStats.estimatedPages
          : Math.max(1, Math.min(200, Number(targetPages) || 48)),
      textDensity,
      customWordsPerPage:
        textDensity === 'personnalisee' || mode === 'existing_text'
          ? Number(customWordsPerPage)
          : undefined,
      writingStyle,
      visualStyle,
      layoutTemplate,
      coverColor,
      coverMode,
      importedCoverImage: coverMode === 'import' ? importedCoverImage : undefined,
      documentBackgroundMode,
      documentBackgroundColor: documentBackgroundMode === 'color' ? documentBackgroundColor : undefined,
      documentBackgroundImage: documentBackgroundMode === 'image' ? documentBackgroundImage : undefined,
      enableImages: resolvedEnableImages,
      illustrationMode: resolvedIllustrationMode,
      selectedIllustrationPages: parsedSelectedPages,
      enableVoice,
      enableWebResearch: mode === 'existing_text' ? false : enableWebResearch,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto text-slate-100 flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Top Bar */}
        <div className="px-4 sm:px-6 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0 flex-1">
            {step === 2 && (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
                title="Revenir à l'étape 1"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-lg font-bold text-white flex flex-wrap items-center gap-2">
                <span className="min-w-0">{step === 1 ? 'Créer un e-book' : 'Structure avancée & Paramètres'}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30 shrink-0 whitespace-nowrap">
                  {step === 1 ? 'Étape 1/2' : 'Étape 2/2'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 break-words">
                {step === 1
                  ? "Indiquez votre sujet ou titre et lancez la création directement ou personnalisez la structure"
                  : 'Ajustez la pagination, le style d’écriture, la narration vocale et la recherche'}
              </p>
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
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {formError && (
            <div className="mb-4 p-3.5 bg-rose-950/80 border border-rose-500/40 rounded-2xl flex items-start space-x-3 text-rose-200 text-xs animate-in fade-in min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{formError}</span>
            </div>
          )}

          {step === 1 ? (
            /* STEP 1: DIRECT CREATION & TOPIC INPUT */
            <div className="space-y-5">
              {/* Genre Selector */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    1. Catégorie de votre e-book
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextManual = !hasManualTypeSelection;
                      setHasManualTypeSelection(nextManual);
                      if (!nextManual) {
                        setCategoryReason('Orientation automatique par l’IA activée selon votre sujet.');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                      !hasManualTypeSelection
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                    title="Cliquer pour activer ou désactiver l'orientation automatique par l'IA"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>
                      {!hasManualTypeSelection
                        ? 'Orientation auto IA active'
                        : 'Choix manuel (activer auto IA)'}
                    </span>
                  </button>
                </div>
                {!hasManualTypeSelection && mode === 'idea' && (
                  <p className="text-[11px] text-emerald-300/90 mb-2 leading-snug">
                    {categoryReason}
                  </p>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {bookTypes.map((t) => {
                    const Icon = t.icon;
                    const isSelected = selectedType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedType(t.id);
                          setHasManualTypeSelection(t.id !== 'autre');
                          if (t.id === 'autre') {
                            setCategoryReason('L’IA orientera automatiquement votre sujet vers la bonne catégorie.');
                          }
                          if (!hasCustomLayout) {
                            const defaultLayout: LayoutTemplate =
                              t.id === 'scolaire' || t.id === 'expose'
                                ? 'manuel_scolaire'
                                : t.id === 'guide' ||
                                  t.id === 'remede' ||
                                  t.id === 'entretien_physique' ||
                                  t.id === 'formation'
                                ? 'guide_pratique'
                                : t.id === 'professionnel'
                                ? 'livre_pro'
                                : t.id === 'jeunesse' || t.id === 'conte'
                                ? 'album_jeunesse'
                                : 'roman_illustre';
                            setLayoutTemplate(defaultLayout);
                          }
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between min-w-0 overflow-hidden ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-500/20 shadow-md shadow-indigo-500/10 ring-2 ring-indigo-500'
                            : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/60 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0" />}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-semibold text-xs text-white leading-tight break-words">{t.label}</h4>
                          <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{t.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Explicit Choice: User Pastes Verbatim Text vs App Writes Book */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 min-w-0">
                <div className="flex items-start space-x-2 text-xs font-semibold text-slate-200 min-w-0">
                  <FileText className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                  <span className="min-w-0 break-words leading-snug">
                    Texte du livre : c’est vous qui le collez (sans rien modifier) ou c’est à l’app de le rédiger ?
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('idea');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      mode === 'idea'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                    <span>C’est à l’app de le rédiger</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('existing_text');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      mode === 'existing_text'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 text-indigo-300" />
                    <span>C’est moi qui colle le texte (sans rien modifier)</span>
                  </button>
                </div>

                {mode === 'existing_text' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 min-w-0">
                    <span className="text-[11px] text-emerald-300 min-w-0 break-words">
                      ALIAS compose et met en livre votre manuscrit mot pour mot : zéro réécriture, zéro correction, zéro ajout.
                    </span>
                    <label className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0">
                      <input
                        type="file"
                        accept={ACCEPTED_MANUSCRIPT_FILE_EXTENSIONS}
                        onChange={handleVerbatimFileUpload}
                        disabled={isImportingFile}
                        className="hidden"
                      />
                      {isImportingFile ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400 shrink-0" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      )}
                      <span>
                        {isImportingFile ? 'Extraction...' : 'Importer .txt / .md / .docx / .pdf'}
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Title & Author Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <span>Titre de l'e-book</span>
                    <span className="text-[10px] text-slate-500 font-normal">
                      {mode === 'existing_text' ? 'Optionnel (sinon déduit du texte)' : 'Optionnel si vous décrivez le sujet'}
                    </span>
                  </label>
                  <input
                    type="text"
                    placeholder={
                      mode === 'existing_text'
                        ? 'ex: Mon manuscrit original, Recueil de notes...'
                        : 'ex: Femme islamique, Physique en 12ème, Accroches TikTok, Chimie organique...'
                    }
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between gap-1.5">
                    <span>Nom d’auteur</span>
                    <span className="text-[10px] text-slate-500 font-normal">Optionnel</span>
                  </label>
                  <input
                    type="text"
                    placeholder="ex: Prénom Nom"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm"
                  />
                </div>
              </div>

              {/* Boutique officielle pour renvoyer les clients */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800/90">
                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between gap-1.5">
                    <span>Nom de votre boutique</span>
                    <span className="text-[10px] text-amber-400/90 font-normal">Vente & Fidélisation</span>
                  </label>
                  <input
                    type="text"
                    placeholder="ex: Ma Boutique Chariow"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between gap-1.5">
                    <span>Lien vers la boutique</span>
                    <span className="text-[10px] text-slate-500 font-normal">Ajouté en fin de livre + PDF</span>
                  </label>
                  <input
                    type="url"
                    placeholder="ex: https://monnom.chariow.com"
                    value={storeUrl}
                    onChange={(e) => {
                      setStoreUrl(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 text-xs"
                  />
                </div>
              </div>

              {/* Subject / Idea / Verbatim Text Field */}
              <div>
                <label className="text-xs font-semibold text-slate-300 mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="min-w-0">
                    {mode === 'idea'
                      ? 'Sujet, résumé détaillé ou plan du livre'
                      : 'Collez votre texte original complet (conservé mot pour mot)'}
                  </span>
                  <span className="text-[10px] text-indigo-400 font-normal shrink-0">
                    {mode === 'idea' ? 'Sans invention ni répétition' : 'Zéro modification du texte'}
                  </span>
                </label>
                <textarea
                  rows={mode === 'existing_text' ? 6 : 3}
                  placeholder={
                    mode === 'existing_text'
                      ? 'Collez ici votre texte complet exactement tel que vous souhaitez le publier. Pas un mot ne sera modifié (séparez optionnellement vos chapitres par « Chapitre 1 : ... », « # Titre » ou « --- »)...'
                      : selectedType === 'expose'
                      ? 'Indiquez le sujet précis de votre exposé (ex : La genèse de la Négritude entre 1918 et 1928, La photosynthèse...) — texte oral fluide prêt à réciter mot à mot, références historiques/scientifiques exactes et fiche Questions-Réponses du jury.'
                      : 'Décrivez le sujet précis de votre livre, vos instructions exactes, le ton souhaité ou collez votre plan détaillé...'
                  }
                  value={ideaOrText}
                  onChange={(e) => {
                    setIdeaOrText(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm leading-relaxed"
                />
                {mode === 'idea' && (
                  <div className="mt-2.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-[11px] text-slate-400">
                        Au début comme à la fin de votre rédaction, améliorez ce que vous voulez dire pour un résultat fiable.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {previousIdeaDraft !== null && (
                          <button
                            type="button"
                            onClick={handleRestoreModalDraft}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>Rétablir</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleImproveModalIdea}
                          disabled={isImprovingIdea || (!ideaOrText.trim() && !title.trim())}
                          className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-45 disabled:cursor-not-allowed border border-amber-400/40 text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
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
                      <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-emerald-300 font-medium inline-flex items-start gap-1.5 min-w-0">
                            <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span className="min-w-0 break-words">
                              {improvedInsight.claritySummary ||
                                'Votre demande a été clarifiée et structurée.'}
                            </span>
                          </span>
                          {improvedInsight.improvedTitle &&
                            improvedInsight.improvedTitle.toLowerCase() !== title.trim().toLowerCase() && (
                              <button
                                type="button"
                                onClick={() => setTitle(improvedInsight.improvedTitle)}
                                className="text-indigo-300 hover:text-indigo-200 font-semibold underline underline-offset-4 text-left break-words max-w-full"
                              >
                                Appliquer le titre : « {improvedInsight.improvedTitle} »
                              </button>
                            )}
                        </div>
                        {improvedInsight.keyAngles.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-400">
                            {improvedInsight.keyAngles.map((angle, idx) => (
                              <div key={idx} className="flex items-baseline gap-2 min-w-0">
                                <span className="font-mono text-indigo-400 tabular-nums shrink-0">
                                  0{idx + 1}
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

              {/* Cover Choice: Import Own Cover vs App Creates Cover */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start space-x-2 text-xs font-semibold text-slate-200 min-w-0">
                    <Palette className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span className="min-w-0 break-words leading-snug">
                      Page de couverture : c’est vous qui l’importez ou c’est à l’app de la créer ?
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCoverMode('auto');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      coverMode === 'auto'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>C’est à l’app de la créer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCoverMode('import');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      coverMode === 'import'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    <span>C’est moi qui l’importe</span>
                  </button>
                </div>

                {coverMode === 'auto' ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Couleur de couverture souhaitée</span>
                      <span className="font-mono uppercase">{coverColor}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {COVER_COLOR_SWATCHES.map((sw) => {
                        const isActive = coverColor.toUpperCase() === sw.hex.toUpperCase();
                        return (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => setCoverColor(sw.hex)}
                            title={sw.label}
                            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-all whitespace-nowrap ${
                              isActive
                                ? 'border-amber-400 bg-slate-800 text-white ring-1 ring-amber-400/60'
                                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white hover:border-slate-700'
                            }`}
                          >
                            <span className={`w-3.5 h-3.5 rounded-full border border-white/25 ${sw.bgClass}`} />
                            <span>{sw.label}</span>
                          </button>
                        );
                      })}
                      <label className="flex items-center space-x-1.5 px-2.5 py-1 rounded-xl border border-slate-700 bg-slate-900 hover:border-indigo-400 text-[11px] text-slate-300 cursor-pointer transition-colors whitespace-nowrap">
                        <input
                          type="color"
                          value={coverColor}
                          onChange={(e) => setCoverColor(e.target.value.toUpperCase())}
                          className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                          aria-label="Couleur personnalisée de couverture"
                        />
                        <span>Personnaliser</span>
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="pt-1">
                    {importedCoverImage ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                        <img
                          src={importedCoverImage}
                          alt="Aperçu couverture importée"
                          className="w-14 h-20 object-cover rounded-lg border border-slate-700 shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-2">
                          <p className="text-xs font-medium text-emerald-300">
                            Votre couverture importée est prête pour le livre et le PDF.
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer transition-colors whitespace-nowrap">
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleCoverFileChange}
                                className="hidden"
                              />
                              <span>Remplacer</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => setImportedCoverImage(undefined)}
                              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Supprimer</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-slate-700 hover:border-indigo-500 bg-slate-900/60 cursor-pointer transition-colors text-center">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleCoverFileChange}
                          className="hidden"
                        />
                        <Upload className="w-5 h-5 text-indigo-400 mb-1.5 shrink-0" />
                        <span className="text-xs font-semibold text-white break-words">
                          {isUploadingCover ? 'Chargement et optimisation...' : 'Cliquez pour importer votre image de couverture'}
                        </span>
                        <span className="text-[11px] text-slate-400 mt-0.5 break-words">
                          Format JPG, PNG ou WebP (optimisé automatiquement)
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Document Interior Background Question (Step 1): Default vs Color vs Imported Image */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start space-x-2 text-xs font-semibold text-slate-200 min-w-0">
                    <Palette className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span className="min-w-0 break-words leading-snug">
                      Arrière-plan du document (pages intérieures) : couleur ou image ?
                    </span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded font-semibold bg-slate-900 text-slate-300 border border-slate-800 shrink-0">
                    {documentBackgroundMode === 'color'
                      ? documentBackgroundColor
                      : documentBackgroundMode === 'image'
                      ? 'Image importée'
                      : 'Papier standard'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDocumentBackgroundMode('default');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center min-w-0 ${
                      documentBackgroundMode === 'default'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    <span className="truncate">Par défaut</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDocumentBackgroundMode('color');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center min-w-0 ${
                      documentBackgroundMode === 'color'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">Couleur</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDocumentBackgroundMode('image');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center min-w-0 ${
                      documentBackgroundMode === 'image'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    <span className="truncate">Image</span>
                  </button>
                </div>

                {documentBackgroundMode === 'color' && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {DOCUMENT_BG_COLOR_PRESETS.map((sw) => {
                        const isActive = documentBackgroundColor.toUpperCase() === sw.hex.toUpperCase();
                        return (
                          <button
                            key={sw.hex}
                            type="button"
                            onClick={() => setDocumentBackgroundColor(sw.hex)}
                            title={sw.label}
                            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-all whitespace-nowrap ${
                              isActive
                                ? 'border-amber-400 bg-slate-800 text-white ring-1 ring-amber-400/60'
                                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white hover:border-slate-700'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-slate-400/40 shrink-0"
                              style={{ backgroundColor: sw.hex }}
                            />
                            <span>{sw.label}</span>
                          </button>
                        );
                      })}
                      <label className="flex items-center space-x-1.5 px-2.5 py-1 rounded-xl border border-slate-700 bg-slate-900 hover:border-indigo-400 text-[11px] text-slate-300 cursor-pointer transition-colors whitespace-nowrap">
                        <input
                          type="color"
                          value={documentBackgroundColor}
                          onChange={(e) => setDocumentBackgroundColor(e.target.value.toUpperCase())}
                          className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                          aria-label="Couleur personnalisée de l'arrière-plan du document"
                        />
                        <span>Personnaliser ({documentBackgroundColor})</span>
                      </label>
                    </div>
                    <div
                      className="p-3 rounded-xl border border-slate-700/60 text-xs flex items-center justify-between gap-2 transition-colors"
                      style={{
                        backgroundColor: documentBackgroundColor,
                        color: isDarkBackgroundColor(documentBackgroundColor) ? '#F8FAFC' : '#0F172A',
                      }}
                    >
                      <span className="font-serif font-medium truncate">
                        Aperçu d’une page du document : contraste automatique du texte garanti
                      </span>
                      <span className="text-[10px] font-mono opacity-75 shrink-0">{documentBackgroundColor}</span>
                    </div>
                  </div>
                )}

                {documentBackgroundMode === 'image' && (
                  <div className="pt-1">
                    {documentBackgroundImage ? (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                        <div className="relative w-14 h-20 rounded-lg border border-slate-700 overflow-hidden shrink-0">
                          <img
                            src={documentBackgroundImage}
                            alt="Aperçu arrière-plan document"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-[#fcfaf6]/75 flex items-center justify-center p-1">
                            <span className="text-[8px] font-serif font-bold text-slate-900 text-center leading-tight">
                              Texte lisible
                            </span>
                          </div>
                        </div>
                        <div className="flex-1 min-w-0 space-y-2">
                          <p className="text-xs font-medium text-emerald-300">
                            Arrière-plan appliqué à toutes les pages du livre et au PDF (voile de lisibilité inclus).
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer transition-colors whitespace-nowrap">
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleBackgroundFileChange}
                                className="hidden"
                              />
                              <span>Remplacer</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => setDocumentBackgroundImage(undefined)}
                              className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Supprimer</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-slate-700 hover:border-indigo-500 bg-slate-900/60 cursor-pointer transition-colors text-center">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleBackgroundFileChange}
                          className="hidden"
                        />
                        <Upload className="w-5 h-5 text-indigo-400 mb-1.5 shrink-0" />
                        <span className="text-xs font-semibold text-white break-words">
                          {isUploadingBgImage
                            ? 'Chargement et optimisation...'
                            : 'Cliquez pour importer une image d’arrière-plan pour les pages'}
                        </span>
                        <span className="text-[11px] text-slate-400 mt-0.5 break-words">
                          Format JPG, PNG ou WebP (voile clair automatique pour garder le texte net)
                        </span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Illustration Scope Question (Step 1): Essential key pages vs All pages vs Selected pages vs None */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start space-x-2 text-xs font-semibold text-slate-200 min-w-0">
                    <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                    <span className="min-w-0 break-words leading-snug">
                      Illustrations des pages : pages clés utiles, toutes les pages ou pages à choisir ?
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase shrink-0 whitespace-nowrap ${
                      illustrationMode === 'none'
                        ? 'bg-slate-800 text-slate-400'
                        : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                    }`}
                  >
                    {illustrationMode === 'essential'
                      ? 'Pages clés (auto)'
                      : illustrationMode === 'all'
                      ? 'Toutes les pages'
                      : illustrationMode === 'selected'
                      ? `${selectedIllustrationPages.length} page${selectedIllustrationPages.length > 1 ? 's' : ''} choisie${selectedIllustrationPages.length > 1 ? 's' : ''}`
                      : 'Sans images'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIllustrationMode('essential');
                      setEnableImages(true);
                      setVisualStyle('realiste');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      illustrationMode === 'essential'
                        ? 'border-emerald-500 bg-emerald-500/20 text-white ring-1 ring-emerald-500/70'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span className="truncate">Pages clés</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIllustrationMode('all');
                      setEnableImages(true);
                      setVisualStyle('realiste');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      illustrationMode === 'all'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white ring-1 ring-indigo-500/70'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">Toutes</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIllustrationMode('selected');
                      setEnableImages(true);
                      setVisualStyle('realiste');
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      illustrationMode === 'selected'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white ring-1 ring-indigo-500/70'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    <span className="truncate">À choisir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIllustrationMode('none');
                      setEnableImages(false);
                      if (formError) setFormError(null);
                    }}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all text-center leading-snug min-w-0 ${
                      illustrationMode === 'none'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white ring-1 ring-indigo-500/70'
                        : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">Sans images</span>
                  </button>
                </div>

                {illustrationMode === 'selected' && (
                  <div className="p-3 rounded-xl bg-slate-900/90 border border-indigo-500/30 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                      <span>Numéros de pages à illustrer (1 à {targetPages}) :</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const maxPreview = Math.min(200, Math.max(1, targetPages));
                            const oddPages = Array.from({ length: maxPreview }, (_, i) => i + 1).filter(
                              (n) => n % 2 === 1
                            );
                            setSelectedIllustrationPages(oddPages);
                            setSelectedPagesInput(formatSelectedPagesList(oddPages));
                          }}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-indigo-300 font-semibold"
                        >
                          Pages impaires
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIllustrationMode('essential');
                            setEnableImages(true);
                          }}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-emerald-300 font-semibold"
                        >
                          Pages clés
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={selectedPagesInput}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setSelectedPagesInput(raw);
                        const parsed = parseSelectedPagesInput(raw, targetPages);
                        setSelectedIllustrationPages(parsed);
                      }}
                      placeholder="Ex : 1, 3, 5-8, 12"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
                      {Array.from({ length: Math.min(24, Math.max(1, targetPages)) }, (_, i) => i + 1).map((p) => {
                        const active = selectedIllustrationPages.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? selectedIllustrationPages.filter((x) => x !== p)
                                : [...selectedIllustrationPages, p].sort((a, b) => a - b);
                              setSelectedIllustrationPages(next);
                              setSelectedPagesInput(formatSelectedPagesList(next));
                            }}
                            className={`w-7 h-7 rounded-lg text-[11px] font-mono font-bold transition-colors ${
                              active
                                ? 'bg-indigo-600 text-white border border-indigo-400'
                                : 'bg-slate-950 text-slate-400 border border-slate-800 hover:border-slate-600'
                            }`}
                          >
                            {p}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-snug break-words">
                  {illustrationMode === 'essential'
                    ? 'Illustre uniquement les pages clés qui facilitent la compréhension de chaque partie (ouvertures, étapes, préparations, scènes importantes).'
                    : illustrationMode === 'all'
                    ? 'Chaque page de contenu du livre recevra sa propre illustration réaliste fidèle au passage.'
                    : illustrationMode === 'selected'
                    ? `Seules les pages choisies (${formatSelectedPagesList(selectedIllustrationPages) || 'aucune'}) recevront une illustration.`
                    : 'Livre 100 % texte, épuré et rapide à lire.'}
                </p>
              </div>

              {/* Quick Structure Bar */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2 text-xs min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  {mode === 'existing_text' ? (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums min-w-0">
                      <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span className="font-semibold text-slate-300">Volume exact :</span>
                      <strong className="text-white font-mono">
                        {verbatimStats?.wordCount.toLocaleString('fr-FR') || 0} mots
                      </strong>
                      <span className="text-slate-500">·</span>
                      <strong className="text-white font-mono">
                        {verbatimStats?.chaptersCount || 1}{' '}
                        {(verbatimStats?.chaptersCount || 1) > 1 ? 'sections' : 'section'}
                      </strong>
                      <span className="text-slate-500">·</span>
                      <strong className="text-white font-mono">
                        {verbatimStats?.estimatedPages || 1} p. (~{verbatimStats?.wordsPerPage || 275} mots/p.)
                      </strong>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap ${
                          isEstimatingStructure
                            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                            : hasManualStructureOverride || structureSource === 'user'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : structureSource === 'ai'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                        }`}
                      >
                        {isEstimatingStructure
                          ? 'Analyse IA...'
                          : hasManualStructureOverride || structureSource === 'user'
                          ? 'Densité choisie'
                          : structureSource === 'ai'
                          ? 'Calculé par l’IA'
                          : 'Calcul exact'}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                      <Sliders className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span className="font-semibold text-slate-300">Mesure du livre :</span>
                      <strong className="text-white font-mono">{chaptersCount} chapitres</strong>
                      <span className="text-slate-500">•</span>
                      <strong className="text-white font-mono">{targetPages} pages</strong>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap ${
                          isEstimatingStructure
                            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                            : hasManualStructureOverride || structureSource === 'user'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : structureSource === 'ai'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                        }`}
                      >
                        {isEstimatingStructure
                          ? 'Analyse IA...'
                          : hasManualStructureOverride || structureSource === 'user'
                          ? 'Choix personnalisé'
                          : structureSource === 'ai'
                          ? 'Mesuré par l’IA'
                          : 'Calibré au sujet'}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-2.5 ml-auto shrink-0">
                    {(hasManualStructureOverride || (mode === 'existing_text' && Boolean(ideaOrText.trim()))) && (
                      <button
                        type="button"
                        onClick={handleMeasureStructureWithAi}
                        disabled={isEstimatingStructure}
                        className="text-[11px] text-emerald-300 hover:text-emerald-200 font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        {isEstimatingStructure ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        <span>{mode === 'existing_text' ? 'Calculer pages IA' : 'Remesurer IA'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold flex items-center space-x-1 whitespace-nowrap"
                    >
                      <span>Modifier</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug break-words">
                  {mode === 'existing_text'
                    ? structureReason || verbatimStats?.reason
                    : structureReason}
                </p>
              </div>

              {/* Action Buttons for Step 1 */}
              <div className="pt-2 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => handleLaunchGeneration()}
                  className="flex-1 py-3.5 px-4 sm:px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-bold text-sm shadow-xl shadow-indigo-600/30 transition-all flex items-center justify-center gap-2 text-center leading-snug min-w-0"
                >
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="min-w-0 break-words">
                    {mode === 'existing_text'
                      ? `Créer mon livre sans rien modifier (${verbatimStats?.estimatedPages || 1} p.)`
                      : `Lancer la création de mon livre (${chaptersCount} ch. / ${targetPages} p.)`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 sm:px-5 py-3 rounded-2xl bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white font-semibold text-xs border border-slate-700 transition-colors flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Sliders className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <span>Options avancées</span>
                </button>
              </div>
            </div>
          ) : (
            /* STEP 2: ADVANCED STRUCTURE & AI CONFIGURATION */
            <form onSubmit={handleLaunchGeneration} className="space-y-6">
              {/* Structure Controls */}
              <div className="p-4 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                  <div className="flex items-center space-x-2 min-w-0">
                    <Sliders className="w-4 h-4 text-indigo-400 shrink-0" />
                    <h3 className="text-sm font-bold text-white min-w-0 break-words">
                      {mode === 'existing_text'
                        ? 'Mise en pages du texte original'
                        : 'Structure détaillée du livre'}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleMeasureStructureWithAi}
                      disabled={isEstimatingStructure || (!title.trim() && !ideaOrText.trim())}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                    >
                      {isEstimatingStructure ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>
                        {isEstimatingStructure
                          ? 'Calcul...'
                          : mode === 'existing_text'
                          ? 'Calculer pages IA'
                          : 'Mesurer selon le sujet'}
                      </span>
                    </button>
                    <span className="text-[11px] font-mono text-indigo-400 font-semibold tabular-nums">
                      {mode === 'existing_text'
                        ? `${(verbatimStats?.wordCount || 0).toLocaleString('fr-FR')} mots · ${verbatimStats?.chaptersCount || 1} ${(verbatimStats?.chaptersCount || 1) > 1 ? 'sections' : 'section'} · ${verbatimStats?.estimatedPages || 1} pages`
                        : `${chaptersCount} chapitres • ${targetPages} pages`}
                    </span>
                  </div>
                </div>

                {mode === 'existing_text' ? (
                  <div className="flex items-start space-x-2 text-xs text-emerald-300 bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {(verbatimStats?.wordCount || 0).toLocaleString('fr-FR')} mots analysés →{' '}
                      <strong>{verbatimStats?.chaptersCount || 1} {(verbatimStats?.chaptersCount || 1) > 1 ? 'sections' : 'section'}</strong> et{' '}
                      <strong>{verbatimStats?.estimatedPages || 1} {(verbatimStats?.estimatedPages || 1) > 1 ? 'pages' : 'page'}</strong> (~{verbatimStats?.wordsPerPage || 275} mots/p., {verbatimStats?.totalBookPages || 5} pages avec couverture et sommaire). Aucun mot ne sera modifié, ajouté ni retiré.
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Number of Chapters (1 to 50) */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center text-xs font-semibold text-slate-300">
                          <span>Nombre de chapitres</span>
                          <span className="font-mono text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                            {chaptersCount} ch.
                          </span>
                        </div>
                        <div className="flex items-center space-x-3">
                          <input
                            type="range"
                            min="1"
                            max="50"
                            value={chaptersCount}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setHasManualStructureOverride(true);
                              setStructureSource('user');
                              setStructureReason('Réglage manuel choisi par vous — vos chiffres seront strictement conservés.');
                              setChaptersCount(val);
                              if (targetPages < val) {
                                setTargetPages(val);
                              }
                            }}
                            className="flex-1 min-w-0 accent-indigo-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                          />
                          <input
                            type="number"
                            min="1"
                            max="50"
                            value={chaptersCount}
                            onChange={(e) => {
                              const val = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                              setHasManualStructureOverride(true);
                              setStructureSource('user');
                              setStructureReason('Réglage manuel choisi par vous — vos chiffres seront strictement conservés.');
                              setChaptersCount(val);
                              if (targetPages < val) {
                                setTargetPages(val);
                              }
                            }}
                            className="w-14 px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white text-center font-mono"
                          />
                        </div>
                      </div>

                      {/* Total Number of Pages (1 to 200) */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center text-xs font-semibold text-slate-300">
                          <span>Nombre total de pages</span>
                          <span className="font-mono text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                            {targetPages} pages
                          </span>
                        </div>
                        <div className="flex items-center space-x-3">
                          <input
                            type="range"
                            min="1"
                            max="200"
                            value={targetPages}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setHasManualStructureOverride(true);
                              setStructureSource('user');
                              setStructureReason('Réglage manuel choisi par vous — vos chiffres seront strictement conservés.');
                              setTargetPages(val);
                            }}
                            className="flex-1 min-w-0 accent-indigo-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                          />
                          <input
                            type="number"
                            min="1"
                            max="200"
                            value={targetPages}
                            onChange={(e) => {
                              const val = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                              setHasManualStructureOverride(true);
                              setStructureSource('user');
                              setStructureReason('Réglage manuel choisi par vous — vos chiffres seront strictement conservés.');
                              setTargetPages(val);
                            }}
                            className="w-16 px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white text-center font-mono"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start space-x-2 text-xs text-slate-400 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                      <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                      <span className="min-w-0 break-words leading-relaxed">
                        Format actuel : <strong className="text-white">{chaptersCount} chapitres · {targetPages} pages</strong> (~{pagesPerChapter} p./chapitre — calibré librement sans limite fixe).{' '}
                        <span className={hasManualStructureOverride || structureSource === 'user' ? 'text-amber-300' : 'text-emerald-300'}>
                          {structureReason}
                        </span>
                      </span>
                    </div>
                  </>
                )}

                {/* Text Density Modes */}
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-semibold text-slate-300">
                    Densité du texte par page
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTextDensity('courte');
                        if (mode === 'existing_text') {
                          setHasManualStructureOverride(true);
                          setStructureSource('user');
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        textDensity === 'courte'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500'
                          : 'border-slate-800 bg-slate-900/60 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-white">
                        <AlignLeft className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Court</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        ~200 mots/p., aéré et rapide.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTextDensity('moyenne');
                        if (mode === 'existing_text') {
                          setHasManualStructureOverride(true);
                          setStructureSource('user');
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        textDensity === 'moyenne'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500'
                          : 'border-slate-800 bg-slate-900/60 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-white">
                        <AlignCenter className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Moyen</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        ~275 mots/p., équilibre standard.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTextDensity('bien_remplie');
                        if (mode === 'existing_text') {
                          setHasManualStructureOverride(true);
                          setStructureSource('user');
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        textDensity === 'bien_remplie'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500'
                          : 'border-slate-800 bg-slate-900/60 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-white">
                        <AlignJustify className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Développé</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        ~330 mots/p., page pleine commerciale.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTextDensity('personnalisee');
                        if (mode === 'existing_text') {
                          setHasManualStructureOverride(true);
                          setStructureSource('user');
                        }
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        textDensity === 'personnalisee'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500'
                          : 'border-slate-800 bg-slate-900/60 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-center space-x-1.5 font-bold text-xs text-white">
                        <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Sur mesure</span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                        Choisissez vos mots/page.
                      </p>
                    </button>
                  </div>

                  {textDensity === 'personnalisee' && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-slate-900/80 border border-indigo-500/30 text-xs">
                      <span className="text-slate-300 font-medium">Nombre de mots souhaité par page :</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          min={120}
                          max={800}
                          step={10}
                          value={customWordsPerPage}
                          onChange={(e) => {
                            setCustomWordsPerPage(Math.max(120, Math.min(800, Number(e.target.value) || 280)));
                            if (mode === 'existing_text') {
                              setHasManualStructureOverride(true);
                              setStructureSource('user');
                            }
                          }}
                          className="w-20 px-2.5 py-1 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white text-center font-mono"
                        />
                        <span className="text-slate-400">mots/p.</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Language, Audience, Writing Style & Layout Template */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Langue du livre
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Français">Français</option>
                    <option value="English">English</option>
                    <option value="Español">Español</option>
                    <option value="العربية">العربية (Arabe)</option>
                    <option value="中文">中文 (Chinois)</option>
                    <option value="Português">Português</option>
                    <option value="Deutsch">Deutsch</option>
                    <option value="Italiano">Italiano</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Public cible
                  </label>
                  <input
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    placeholder="ex : Débutants, Lycéens, Entrepreneurs, Enfants 8-12 ans..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {mode !== 'existing_text' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Style d'écriture
                    </label>
                    <select
                      value={writingStyle}
                      onChange={(e) => setWritingStyle(e.target.value as WritingStyle)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-indigo-500"
                    >
                      <option value="ami_conteur">Comme un ami qui raconte (Direct, vivant, captivant)</option>
                      <option value="creatif">Créatif & Immersif (Recommandé)</option>
                      <option value="simple">Simple & Fluide</option>
                      <option value="professionnel">Professionnel & Analytique</option>
                      <option value="poetique">Poétique & Évocateur</option>
                      <option value="academique">Académique & Rigoureux</option>
                      <option value="journalistique">Journalistique & Factuel</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Mise en page (Gabarit)
                  </label>
                  <select
                    value={layoutTemplate}
                    onChange={(e) => {
                      setLayoutTemplate(e.target.value as LayoutTemplate);
                      setHasCustomLayout(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value="roman_illustre">Classique / Roman illustré</option>
                    <option value="manuel_scolaire">Manuel scolaire & Exposés aérés</option>
                    <option value="guide_pratique">Guide pratique structuré</option>
                    <option value="livre_pro">Édition professionnelle</option>
                    <option value="album_jeunesse">Album illustré / Contes</option>
                  </select>
                </div>
              </div>

              {/* Three-way choice for book page illustrations (All pages vs Selected pages vs None) */}
              {mode !== 'existing_text' && (
                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2 min-w-0">
                      <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                      <h3 className="text-sm font-bold text-white">Illustrations des pages</h3>
                    </div>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase shrink-0 whitespace-nowrap ${
                        illustrationMode !== 'none'
                          ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {illustrationMode === 'all'
                        ? 'Toutes les pages'
                        : illustrationMode === 'selected'
                        ? `${selectedIllustrationPages.length} page(s) choisie(s)`
                        : 'Sans images'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIllustrationMode('all');
                        setEnableImages(true);
                        setVisualStyle('realiste');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center space-x-2.5 min-w-0 ${
                        illustrationMode === 'all'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500 text-white'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="text-xs font-semibold leading-tight">Toutes les pages</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIllustrationMode('selected');
                        setEnableImages(true);
                        setVisualStyle('realiste');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center space-x-2.5 min-w-0 ${
                        illustrationMode === 'selected'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500 text-white'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span className="text-xs font-semibold leading-tight">Pages à choisir</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIllustrationMode('none');
                        setEnableImages(false);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center space-x-2.5 min-w-0 ${
                        illustrationMode === 'none'
                          ? 'border-indigo-500 bg-indigo-500/20 ring-1 ring-indigo-500 text-white'
                          : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span className="text-xs font-semibold leading-tight">Sans images</span>
                    </button>
                  </div>

                  {illustrationMode === 'selected' && (
                    <div className="p-3 rounded-xl bg-slate-900/90 border border-indigo-500/30 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>Pages choisies (ex : 1, 3, 5-8) :</span>
                        <span className="font-mono text-indigo-300">Max {targetPages} p.</span>
                      </div>
                      <input
                        type="text"
                        value={selectedPagesInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setSelectedPagesInput(raw);
                          setSelectedIllustrationPages(parseSelectedPagesInput(raw, targetPages));
                        }}
                        placeholder="Ex : 1, 3, 5-8"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}

                  <p className="text-[11px] text-slate-400 leading-snug break-words">
                    {illustrationMode === 'all'
                      ? 'Chaque page de contenu du livre recevra sa propre illustration en lien direct avec le texte de la page.'
                      : illustrationMode === 'selected'
                      ? `Uniquement les pages sélectionnées (${formatSelectedPagesList(selectedIllustrationPages) || 'aucune'}) seront illustrées.`
                      : 'Livre 100 % texte, épuré et rapide à lire.'}
                  </p>
                </div>
              )}

              {/* Synchronized Voice & Background Web Research */}
              <div className={`grid grid-cols-1 ${mode === 'existing_text' ? '' : 'sm:grid-cols-2'} gap-3`}>
                <label className="flex items-center space-x-3 p-3 rounded-2xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700 transition-colors min-w-0">
                  <input
                    type="checkbox"
                    checked={enableVoice}
                    onChange={(e) => setEnableVoice(e.target.checked)}
                    className="w-4 h-4 rounded text-indigo-600 accent-indigo-500 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white flex items-center space-x-1.5">
                      <Mic className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>Narration vocale</span>
                    </div>
                    <p className="text-[10px] text-slate-400 break-words">Audio synchronisé mot par mot</p>
                  </div>
                </label>

                {mode !== 'existing_text' && (
                  <label className="flex items-center space-x-3 p-3 rounded-2xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700 transition-colors min-w-0">
                    <input
                      type="checkbox"
                      checked={enableWebResearch}
                      onChange={(e) => setEnableWebResearch(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600 accent-indigo-500 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white flex items-center space-x-1.5">
                        <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span>Recherche Web en direct</span>
                      </div>
                      <p className="text-[10px] text-slate-400 break-words">Collecte des sources & données réelles</p>
                    </div>
                  </label>
                )}
              </div>

              {/* Submit CTA Button */}
              <div className="pt-2 flex flex-col-reverse sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-5 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs transition-colors shrink-0"
                >
                  Retour
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 text-white font-bold text-sm shadow-xl shadow-indigo-600/30 transition-all flex items-center justify-center gap-2 text-center leading-snug min-w-0"
                >
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="min-w-0 break-words">
                    {mode === 'existing_text'
                      ? 'Valider et créer mon livre sans rien modifier'
                      : `Valider et créer mon livre (${chaptersCount} ch. / ${targetPages} p.)`}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
