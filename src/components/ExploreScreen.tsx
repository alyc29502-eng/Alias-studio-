import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Sparkles,
  Wand2,
  TrendingUp,
  Search,
  Loader2,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  BarChart3,
  MessageSquareWarning,
  Tag,
  History,
  Pencil,
  Trash2,
  Star,
  Copy,
  Download,
  RefreshCw,
  FolderOpen,
  X,
  StickyNote,
  Volume2,
  Square,
  Headphones,
} from 'lucide-react';
import { Book, BookType, VisualStyle } from '../types/book';
import { BookCoverThumb } from './BookCoverThumb';
import type { FreeMarketValidationReport } from '../engine/freeMarketIntelEngine';
import { useAppSettings } from '../context/AppSettingsContext';
import { TTS_VOICE_OPTIONS, TtsVoiceName } from '../types/settings';
import {
  speakTextSmart,
  stopAllSpeech,
  warmUpBrowserVoices,
} from '../utils/speechPlayback';
import {
  buildMarketAnalysisSpeechText,
  buildSavedMarketAnalysis,
  createAnalysisId,
  downloadTextFile,
  formatAnalysisAsMarkdown,
  formatAnalysisDate,
  loadSavedMarketAnalyses,
  MARKET_ANALYSIS_AUDIO_SECTIONS,
  MARKET_ANALYSIS_STATUS_META,
  MarketAnalysisAudioSection,
  MarketAnalysisStatus,
  persistSavedMarketAnalyses,
  SavedMarketAnalysis,
} from '../utils/marketAnalysesStorage';
import { MarketAnalysisEditModal } from './MarketAnalysisEditModal';
import { HighTicketEstimatesSection } from './HighTicketEstimatesSection';

interface ExploreScreenProps {
  onSelectPrompt: (prompt: {
    title: string;
    idea: string;
    type: BookType;
    style: VisualStyle;
    targetAudience?: string;
    language?: string;
  }) => void;
  onOpenBook: (book: Book) => void;
  allBooks: Book[];
}

type HistoryFilter = 'all' | 'favorites' | MarketAnalysisStatus;
type HistorySort = 'recent' | 'score';

export const ExploreScreen: React.FC<ExploreScreenProps> = ({
  onSelectPrompt,
  onOpenBook,
  allBooks,
}) => {
  const [marketQuery, setMarketQuery] = useState<string>('');
  const [marketLanguage, setMarketLanguage] = useState<string>('Français');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [savedAnalyses, setSavedAnalyses] = useState<SavedMarketAnalysis[]>(() =>
    loadSavedMarketAnalyses()
  );
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(() => {
    const initial = loadSavedMarketAnalyses();
    return initial[0]?.id || null;
  });
  const [editingAnalysis, setEditingAnalysis] = useState<SavedMarketAnalysis | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [historySort, setHistorySort] = useState<HistorySort>('recent');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const { settings, updateSettings, resolveAudioBcp47 } = useAppSettings();

  // Audio playback state for Market Analysis reports
  const [selectedAudioSection, setSelectedAudioSection] =
    useState<MarketAnalysisAudioSection>('full');
  const [playingAnalysisId, setPlayingAnalysisId] = useState<string | null>(null);
  const [playingAudioSection, setPlayingAudioSection] =
    useState<MarketAnalysisAudioSection | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [audioProgress, setAudioProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioFallbackNote, setAudioFallbackNote] = useState<string | null>(null);

  const reportSectionRef = useRef<HTMLDivElement | null>(null);
  const historySectionRef = useRef<HTMLElement | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);

  const activeAnalysis = useMemo(
    () => savedAnalyses.find((a) => a.id === activeAnalysisId) || null,
    [savedAnalyses, activeAnalysisId]
  );
  const report = activeAnalysis?.report || null;

  const stopAnalysisAudio = () => {
    stopAllSpeech(audioAbortRef);
    setPlayingAnalysisId(null);
    setPlayingAudioSection(null);
    setIsAudioLoading(false);
    setIsAudioPlaying(false);
    setAudioProgress(null);
  };

  useEffect(() => {
    const cleanupVoices = warmUpBrowserVoices();
    return () => {
      cleanupVoices();
      stopAllSpeech(audioAbortRef);
    };
  }, []);

  const handlePlayAnalysisAudio = (
    item: SavedMarketAnalysis,
    section: MarketAnalysisAudioSection = 'full',
    voiceOverride?: TtsVoiceName
  ) => {
    // Clicking the currently playing button stops playback cleanly
    if (
      !voiceOverride &&
      playingAnalysisId === item.id &&
      playingAudioSection === section &&
      (isAudioLoading || isAudioPlaying)
    ) {
      stopAnalysisAudio();
      return;
    }

    const speechText = buildMarketAnalysisSpeechText(item, section);
    if (!speechText) {
      setAudioError('Aucun contenu à lire pour cette section.');
      return;
    }

    setAudioError(null);
    setAudioFallbackNote(null);
    setSelectedAudioSection(section);
    setPlayingAnalysisId(item.id);
    setPlayingAudioSection(section);
    setIsAudioLoading(false);
    setIsAudioPlaying(false);
    setAudioProgress(null);

    const bcp47 = resolveAudioBcp47(item.report.language);
    const chosenVoice = voiceOverride || settings.ttsVoice;

    void speakTextSmart({
      text: speechText,
      bcp47,
      voice: chosenVoice,
      rate: settings.speechRate,
      abortRef: audioAbortRef,
      onLoading: () => {
        setIsAudioLoading(true);
        setIsAudioPlaying(false);
      },
      onStart: () => {
        setIsAudioLoading(false);
        setIsAudioPlaying(true);
      },
      onProgress: (current, total) => {
        setAudioProgress(total > 1 ? { current, total } : null);
      },
      onEnd: () => {
        setPlayingAnalysisId(null);
        setPlayingAudioSection(null);
        setIsAudioLoading(false);
        setIsAudioPlaying(false);
        setAudioProgress(null);
      },
      onError: (msg) => {
        setPlayingAnalysisId(null);
        setPlayingAudioSection(null);
        setIsAudioLoading(false);
        setIsAudioPlaying(false);
        setAudioProgress(null);
        setAudioError(msg);
      },
      onBrowserFallbackInfo: ({ usedPitchShiftFallback, isMaleRequested, voiceName }) => {
        if (usedPitchShiftFallback && isMaleRequested) {
          const localName = voiceName ? `« ${voiceName} »` : 'locale';
          setAudioFallbackNote(
            `Lecture assurée par la voix du navigateur (${localName}, ton abaissé).`
          );
        } else {
          setAudioFallbackNote(null);
        }
      },
    });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  useEffect(() => {
    persistSavedMarketAnalyses(savedAnalyses);
  }, [savedAnalyses]);

  const filteredAnalyses = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = savedAnalyses.filter((item) => {
      if (historyFilter === 'favorites' && !item.isFavorite) return false;
      if (
        historyFilter !== 'all' &&
        historyFilter !== 'favorites' &&
        item.status !== historyFilter
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.customTitle,
        item.report.query,
        item.notes,
        item.report.language,
        item.report.recommendedBookIdea?.title || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    return [...list].sort((a, b) => {
      if (historySort === 'score') {
        const diff = (b.report.opportunityScore || 0) - (a.report.opportunityScore || 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [savedAnalyses, historySearch, historyFilter, historySort]);

  const runMarketAnalysis = async (queryText: string, langText: string) => {
    const clean = queryText.trim();
    if (clean.length < 3) {
      setAnalysisError('Saisissez un sujet, un produit ou une niche (minimum 3 caractères).');
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const response = await fetch('/api/market-validation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: clean, language: langText }),
      });
      const data = await response.json();
      if (!response.ok || !data?.success || !data?.report) {
        throw new Error(data?.error || "Impossible d'analyser ce marché pour le moment.");
      }
      const saved = buildSavedMarketAnalysis(data.report as FreeMarketValidationReport);
      setSavedAnalyses((prev) => [saved, ...prev]);
      setActiveAnalysisId(saved.id);
      showToast('Analyse enregistrée dans « Mes analyses ».');
    } catch (err: any) {
      setAnalysisError(err?.message || "Erreur lors de l'analyse du marché.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAnalyzeMarket = async (e: React.FormEvent) => {
    e.preventDefault();
    await runMarketAnalysis(marketQuery, marketLanguage);
  };

  const handleOpenSavedAnalysis = (item: SavedMarketAnalysis) => {
    setActiveAnalysisId(item.id);
    setConfirmDeleteId(null);
    reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleFavorite = (id: string) => {
    setSavedAnalyses((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, isFavorite: !item.isFavorite, updatedAt: new Date().toISOString() }
          : item
      )
    );
  };

  const handleDuplicateAnalysis = (item: SavedMarketAnalysis) => {
    const now = new Date().toISOString();
    const copy: SavedMarketAnalysis = {
      ...item,
      id: createAnalysisId(),
      customTitle: `${item.customTitle} (copie)`,
      isFavorite: false,
      createdAt: now,
      updatedAt: now,
      report: JSON.parse(JSON.stringify(item.report)) as FreeMarketValidationReport,
    };
    setSavedAnalyses((prev) => [copy, ...prev]);
    setActiveAnalysisId(copy.id);
    showToast('Analyse dupliquée.');
  };

  const handleSaveEditedAnalysis = (updated: SavedMarketAnalysis) => {
    setSavedAnalyses((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    setEditingAnalysis(null);
    showToast('Modifications enregistrées.');
  };

  const handleDeleteAnalysis = (id: string) => {
    if (playingAnalysisId === id) {
      stopAnalysisAudio();
    }
    setSavedAnalyses((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (activeAnalysisId === id) {
        setActiveAnalysisId(next[0]?.id || null);
      }
      return next;
    });
    setConfirmDeleteId(null);
    showToast('Analyse supprimée.');
  };

  const handleClearAllAnalyses = () => {
    stopAnalysisAudio();
    setSavedAnalyses([]);
    setActiveAnalysisId(null);
    setConfirmClearAll(false);
    setConfirmDeleteId(null);
    showToast('Toutes les analyses ont été supprimées.');
  };

  const handleExportAnalysis = (item: SavedMarketAnalysis) => {
    const safeName = item.customTitle
      .toLowerCase()
      .replace(/[^a-z0-9àâçéèêëîïôùûüÿñœ]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    downloadTextFile(
      `analyse-marche-${safeName || 'rapport'}.md`,
      formatAnalysisAsMarkdown(item)
    );
    showToast('Analyse exportée (.md).');
  };

  const handleRerunAnalysis = async (item: SavedMarketAnalysis) => {
    setMarketQuery(item.report.query);
    setMarketLanguage(item.report.language || 'Français');
    reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    await runMarketAnalysis(item.report.query, item.report.language || 'Français');
  };

  const renderVerdictBadge = (verdict: FreeMarketValidationReport['verdict']) => {
    switch (verdict) {
      case 'FORT_POTENTIEL':
        return {
          label: 'Fort potentiel commercial',
          cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        };
      case 'OPPORTUNITE_A_DIFFERENCIER':
        return {
          label: 'Opportunité avec différenciation',
          cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
        };
      case 'MARCHE_SATURE_PRUDENCE':
        return {
          label: 'Marché dense — Angle précis requis',
          cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        };
      default:
        return {
          label: 'Pivot recommandé',
          cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        };
    }
  };

  const suggestedThemes = [
    {
      title: 'L’odyssée d’un grain de sable',
      desc: 'Un voyage poétique à travers les ères géologiques et les civilisations disparues.',
      type: 'roman' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Poésie & Aventure',
    },
    {
      title: 'L’Art de la négociation silencieuse',
      desc: 'Comment convaincre et désamorcer les conflits sans prononcer un mot superflu.',
      type: 'professionnel' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Business & Psychologie',
    },
    {
      title: 'Le Sanctuaire des Étoiles Oubliées',
      desc: 'Une jeune astronome découvre un signal ancien provenant du cœur de la voie lactée.',
      type: 'roman' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Science-Fiction',
    },
    {
      title: 'Guide Pratique du Sommeil Profond',
      desc: 'Optimiser ses cycles circadiens, son alimentation et son rituel nocturne.',
      type: 'guide' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Santé & Bien-être',
    },
    {
      title: 'Plantes & Remèdes Naturels du Quotidien',
      desc: 'Infusions, décoctions, huiles essentielles, dosages usuels et précautions d’emploi.',
      type: 'remede' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Remèdes & Soins',
    },
    {
      title: 'Entretien Physique, Force & Mobilité Durable',
      desc: 'Séances progressives, biomécanique d’exécution, cardio et récupération articulaire.',
      type: 'entretien_physique' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Entretien physique',
    },
    {
      title: 'Formation Complète : Montage Vidéo & Miniatures',
      desc: 'Modules progressifs, démonstrations pas à pas, ateliers pratiques et auto-évaluation.',
      type: 'formation' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Formation & Cours',
    },
    {
      title: 'Grandes Énigmes & Récits Historiques',
      desc: 'Un ouvrage documenté explorant événements marquants, biographies et faits vérifiés.',
      type: 'autre' as BookType,
      style: 'realiste' as VisualStyle,
      category: 'Autres & Savoirs',
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 max-w-4xl mx-auto w-full pb-24 space-y-6 text-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center space-x-2">
            <Compass className="w-6 h-6 text-indigo-400 shrink-0" />
            <span className="min-w-0 break-words">Explorer & Valider un Marché</span>
          </h1>
          <p className="text-xs text-slate-400">
            Analysez les concurrents réels, leurs prix et les plaintes clients, puis retrouvez, modifiez ou supprimez toutes vos analyses sauvegardées.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            historySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-indigo-200 inline-flex items-center gap-1.5 shrink-0 transition-colors"
        >
          <History className="w-3.5 h-3.5 text-indigo-400" />
          <span>Mes analyses ({savedAnalyses.length})</span>
        </button>
      </div>

      {toastMessage && (
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-xs font-medium text-emerald-200 flex items-center justify-between gap-2">
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-300/80 hover:text-white"
            aria-label="Fermer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 100% Free Real Market Intel & Opportunity Scorer */}
      <section
        ref={reportSectionRef}
        className="p-4 sm:p-5 rounded-2xl bg-slate-900/95 border border-indigo-500/30 space-y-4 shadow-xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Analyseur d’Opportunité & Concurrence (100 % Gratuit)</span>
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Croise en direct Hacker News, Apple Books, OpenLibrary, Reddit, Wikipedia et OpenAlex puis sauvegarde automatiquement votre rapport.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
            0 € • Sauvegarde auto
          </span>
        </div>

        <form onSubmit={handleAnalyzeMarket} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={marketQuery}
              onChange={(e) => setMarketQuery(e.target.value)}
              placeholder="Ex: Phytothérapie sommeil, Micro-SaaS facturation, Plantes Afrique de l'Ouest..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 focus:border-indigo-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>
          <select
            value={marketLanguage}
            onChange={(e) => setMarketLanguage(e.target.value)}
            className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="Français">Français</option>
            <option value="English">English</option>
            <option value="Español">Español</option>
            <option value="العربية">العربية</option>
          </select>
          <button
            type="submit"
            disabled={isAnalyzing}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Collecte & Scoring...</span>
              </>
            ) : (
              <>
                <BarChart3 className="w-4 h-4" />
                <span>Analyser le marché</span>
              </>
            )}
          </button>
        </form>

        {analysisError && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{analysisError}</span>
          </div>
        )}

        {report && activeAnalysis && (
          <div className="space-y-4 pt-3 border-t border-slate-800/80">
            {/* Active Saved Analysis Toolbar */}
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white break-words">
                    {activeAnalysis.customTitle}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${
                      MARKET_ANALYSIS_STATUS_META[activeAnalysis.status].cls
                    }`}
                  >
                    {MARKET_ANALYSIS_STATUS_META[activeAnalysis.status].label}
                  </span>
                  {activeAnalysis.isFavorite && (
                    <Star className="w-3.5 h-3.5 text-amber-300 fill-current shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {activeAnalysis.report.language} • Modifiée le{' '}
                  {formatAnalysisDate(activeAnalysis.updatedAt)}
                  {activeAnalysis.customTitle !== activeAnalysis.report.query
                    ? ` • Requête : « ${activeAnalysis.report.query} »`
                    : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(activeAnalysis.id)}
                  className={`p-2 rounded-lg border text-xs transition-colors ${
                    activeAnalysis.isFavorite
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-amber-200'
                  }`}
                  title={activeAnalysis.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                >
                  <Star
                    className={`w-3.5 h-3.5 ${activeAnalysis.isFavorite ? 'fill-current' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingAnalysis(activeAnalysis)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-[11px] font-semibold text-indigo-200 inline-flex items-center gap-1"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Modifier</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRerunAnalysis(activeAnalysis)}
                  disabled={isAnalyzing}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 disabled:opacity-50"
                  title="Lancer une nouvelle collecte sur ce même sujet"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Relancer</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicateAnalysis(activeAnalysis)}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                  title="Dupliquer cette analyse"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleExportAnalysis(activeAnalysis)}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                  title="Exporter en Markdown (.md)"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                {confirmDeleteId === activeAnalysis.id ? (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDeleteAnalysis(activeAnalysis.id)}
                      className="px-2 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white"
                    >
                      Confirmer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 text-[11px] text-slate-300"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeAnalysis.id)}
                    className="p-2 rounded-lg bg-slate-900 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200"
                    title="Supprimer cette analyse"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {activeAnalysis.notes.trim() && (
              <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 flex items-start gap-2.5 text-xs">
                <StickyNote className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-semibold text-indigo-200 block mb-0.5">
                    Mes notes personnelles
                  </span>
                  <p className="text-slate-200 whitespace-pre-line leading-relaxed">
                    {activeAnalysis.notes}
                  </p>
                </div>
              </div>
            )}

            {/* Market Analysis Audio Player */}
            {(() => {
              const isThisActive =
                playingAnalysisId === activeAnalysis.id && (isAudioLoading || isAudioPlaying);
              const availableSections = MARKET_ANALYSIS_AUDIO_SECTIONS.filter((sec) => {
                if (sec.id === 'notes') return Boolean(activeAnalysis.notes.trim());
                if (sec.id === 'competitors') return report.competitors.length > 0;
                if (sec.id === 'complaints') return report.customerComplaints.length > 0;
                return true;
              });
              const activeVoiceOption =
                TTS_VOICE_OPTIONS.find((v) => v.id === settings.ttsVoice) || TTS_VOICE_OPTIONS[0];
              const femaleVoices = TTS_VOICE_OPTIONS.filter((v) => v.gender === 'female');
              const maleVoices = TTS_VOICE_OPTIONS.filter((v) => v.gender === 'male');

              return (
                <div className="p-3.5 sm:p-4 rounded-xl bg-slate-950/85 border border-indigo-500/35 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
                        <Headphones className="w-4 h-4 text-indigo-300" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xs sm:text-sm font-bold text-white leading-tight">
                          Écouter l’analyse en audio
                        </h3>
                        <p className="text-[11px] text-slate-400 truncate">
                          Voix {activeVoiceOption.label} • Vitesse {settings.speechRate.toFixed(2)}×
                          {isThisActive && audioProgress
                            ? ` • Partie ${audioProgress.current}/${audioProgress.total}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label="Choisir la voix pour écouter l'analyse"
                        value={settings.ttsVoice}
                        onChange={(e) => {
                          const nextVoice = e.target.value as TtsVoiceName;
                          updateSettings({ ttsVoice: nextVoice });
                          if (isThisActive) {
                            handlePlayAnalysisAudio(
                              activeAnalysis,
                              playingAudioSection || selectedAudioSection,
                              nextVoice
                            );
                          }
                        }}
                        className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-200 focus:border-indigo-500 focus:outline-none"
                      >
                        <optgroup label="Voix féminines">
                          {femaleVoices.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label} (F)
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Voix masculines">
                          {maleVoices.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label} (H)
                            </option>
                          ))}
                        </optgroup>
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          isThisActive
                            ? stopAnalysisAudio()
                            : handlePlayAnalysisAudio(activeAnalysis, selectedAudioSection)
                        }
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          isThisActive
                            ? 'bg-rose-600 hover:bg-rose-500 text-white'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        }`}
                      >
                        {isThisActive && isAudioLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Arrêter</span>
                          </>
                        ) : isThisActive ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>Arrêter</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Écouter</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Section selector */}
                  <div className="flex flex-wrap gap-1.5">
                    {availableSections.map((sec) => {
                      const isSecPlaying = isThisActive && playingAudioSection === sec.id;
                      const isSecSelected = selectedAudioSection === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => handlePlayAnalysisAudio(activeAnalysis, sec.id)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                            isSecPlaying
                              ? 'bg-indigo-600 border-indigo-400 text-white'
                              : isSecSelected
                              ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-200 hover:bg-indigo-600/35'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                          }`}
                        >
                          {isSecPlaying ? (
                            <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                          ) : (
                            <Volume2 className="w-3 h-3 shrink-0 opacity-80" />
                          )}
                          <span>{sec.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {audioError && (
                    <p className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                      {audioError}
                    </p>
                  )}
                  {!audioError && audioFallbackNote && isThisActive && (
                    <p className="text-[11px] text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                      {audioFallbackNote}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Scores + Verdict Header */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Score d’Opportunité
                  </span>
                  <span className="text-2xl font-extrabold text-emerald-400">
                    {report.opportunityScore}
                    <span className="text-xs font-medium text-slate-500">/100</span>
                  </span>
                </div>
                <CheckCircle2 className="w-7 h-7 text-emerald-400/70" />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold block">
                    Niveau de Risque
                  </span>
                  <span className="text-2xl font-extrabold text-amber-400">
                    {report.riskScore}
                    <span className="text-xs font-medium text-slate-500">/100</span>
                  </span>
                </div>
                <ShieldAlert className="w-7 h-7 text-amber-400/70" />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col justify-center gap-1.5">
                <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                  Verdict ({report.rawSignalsCount} signaux réels)
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-xs font-semibold w-fit ${
                    renderVerdictBadge(report.verdict).cls
                  }`}
                >
                  {renderVerdictBadge(report.verdict).label}
                </span>
              </div>
            </div>

            {/* Active Free Sources Breakdown */}
            <div className="flex flex-wrap gap-1.5">
              {report.sourcesStatus.map((src, i) => (
                <span
                  key={i}
                  className={`px-2 py-1 rounded-lg text-[10px] font-medium border ${
                    src.active
                      ? 'bg-slate-950 border-slate-700 text-slate-300'
                      : 'bg-slate-950/40 border-slate-800 text-slate-500'
                  }`}
                >
                  {src.name}: {src.itemsFound} résultat{src.itemsFound > 1 ? 's' : ''}
                </span>
              ))}
            </div>

            {/* Executive & Pricing Analysis */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                <h3 className="text-xs font-bold text-indigo-300 uppercase tracking-wider">
                  Synthèse stratégique réelle
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">{report.executiveSummary}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                <h3 className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  <span>Prix observés & Stratégie tarifaire</span>
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">{report.pricingAnalysis}</p>
              </div>
            </div>

            {/* Real Competitors Found */}
            {report.competitors.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Concurrents & offres réelles détectées ({report.competitors.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {report.competitors.map((comp, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-white break-words min-w-0">
                          {comp.name}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/30 text-[10px] font-semibold text-indigo-300 whitespace-nowrap shrink-0">
                          {comp.priceObserved}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">{comp.positioning}</p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-slate-500">{comp.source}</span>
                        {comp.url && /^https?:\/\//i.test(comp.url) && (
                          <a
                            href={comp.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1"
                          >
                            <span>Source</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Real Customer Complaints */}
            {report.customerComplaints.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                  <MessageSquareWarning className="w-3.5 h-3.5" />
                  <span>Plaintes & besoins clients non résolus ({report.customerComplaints.length})</span>
                </h3>
                <div className="space-y-2">
                  {report.customerComplaints.map((c, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-medium text-amber-100">{c.complaint}</p>
                        <p className="text-[11px] text-slate-400">{c.impact}</p>
                      </div>
                      {c.url && /^https?:\/\//i.test(c.url) && (
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 shrink-0"
                        >
                          <span>{c.source}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Opportunities, Risks, Differentiation Plan */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                <h4 className="text-[11px] font-bold text-emerald-300 uppercase">Opportunités</h4>
                <ul className="space-y-1 text-[11px] text-slate-300 list-disc pl-4">
                  {report.opportunities.map((o, idx) => (
                    <li key={idx}>{o}</li>
                  ))}
                </ul>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                <h4 className="text-[11px] font-bold text-rose-300 uppercase">Risques clés</h4>
                <ul className="space-y-1 text-[11px] text-slate-300 list-disc pl-4">
                  {report.risks.map((r, idx) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                <h4 className="text-[11px] font-bold text-indigo-300 uppercase">Plan différenciant</h4>
                <ul className="space-y-1 text-[11px] text-slate-300 list-disc pl-4">
                  {report.differentiationPlan.map((d, idx) => (
                    <li key={idx}>{d}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Turn Winning Gap Into a Commercial E-book */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-950/80 to-emerald-950/50 border border-indigo-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  Créneau recommandé pour publication
                </span>
                <h4 className="text-sm font-bold text-white break-words">
                  {report.recommendedBookIdea.title}
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {report.recommendedBookIdea.idea}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelectPrompt({
                    title: report.recommendedBookIdea.title,
                    idea: `${report.recommendedBookIdea.idea}\n\nDifférenciation basée sur le marché réel :\n- ${report.differentiationPlan.join('\n- ')}`,
                    type: report.recommendedBookIdea.bookType,
                    style: report.recommendedBookIdea.visualStyle,
                    targetAudience: report.recommendedBookIdea.targetAudience,
                    language: report.language,
                  })
                }
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-4 h-4" />
                <span>Créer l’e-book gagnant</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* On-Demand High-Ticket & Fast-Selling Book Estimates */}
      <HighTicketEstimatesSection
        onSelectPrompt={onSelectPrompt}
        onAnalyzeTopic={(topic, lang) => {
          setMarketQuery(topic);
          setMarketLanguage(lang);
          reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          void runMarketAnalysis(topic, lang);
        }}
        onBeforeSpeak={stopAnalysisAudio}
      />

      {/* Saved Market Analyses History */}
      <section
        ref={historySectionRef}
        className="p-4 sm:p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4 shadow-xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Mes analyses enregistrées ({savedAnalyses.length})</span>
            </h2>
            <p className="text-xs text-slate-400">
              Retrouvez toutes vos études de marché, ouvrez-les, modifiez vos notes/scores, dupliquez, exportez ou supprimez-les à tout moment.
            </p>
          </div>

          {savedAnalyses.length >= 2 && (
            <div className="shrink-0">
              {confirmClearAll ? (
                <div className="inline-flex items-center gap-1.5 text-xs">
                  <span className="text-rose-200">Tout effacer ?</span>
                  <button
                    type="button"
                    onClick={handleClearAllAnalyses}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-xs font-semibold text-slate-300 hover:text-rose-200 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Tout supprimer</span>
                </button>
              )}
            </div>
          )}
        </div>

        {savedAnalyses.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-950/60 border border-dashed border-slate-800 text-center space-y-1.5">
            <FolderOpen className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-xs sm:text-sm font-medium text-slate-300">
              Aucune analyse enregistrée pour le moment
            </p>
            <p className="text-[11px] text-slate-500">
              Lancez une analyse juste au-dessus : elle sera automatiquement sauvegardée ici.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Search, Filter & Sort Controls */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Rechercher dans mes analyses (titre, sujet, notes)..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:outline-none text-xs text-white placeholder:text-slate-500"
                />
              </div>

              <select
                value={historySort}
                onChange={(e) => setHistorySort(e.target.value as HistorySort)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="recent">Tri : Plus récentes</option>
                <option value="score">Tri : Meilleur score</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `Toutes (${savedAnalyses.length})` },
                  {
                    id: 'favorites',
                    label: `Favorites (${savedAnalyses.filter((a) => a.isFavorite).length})`,
                  },
                  { id: 'a_etudier', label: 'À étudier' },
                  { id: 'en_cours', label: 'En cours' },
                  { id: 'validee', label: 'Validées' },
                  { id: 'archivee', label: 'Archivées' },
                ] as Array<{ id: HistoryFilter; label: string }>
              ).map((tab) => {
                const active = historyFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                        : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* List */}
            {filteredAnalyses.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/50 border border-slate-800 text-xs text-slate-400 text-center">
                Aucune analyse ne correspond à votre recherche ou à ce filtre.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredAnalyses.map((item) => {
                  const isActive = activeAnalysisId === item.id;
                  const statusMeta = MARKET_ANALYSIS_STATUS_META[item.status];
                  const verdictBadge = renderVerdictBadge(item.report.verdict);
                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border transition-colors flex flex-col justify-between gap-3 min-w-0 ${
                        isActive
                          ? 'bg-indigo-950/30 border-indigo-500/60 shadow-md shadow-indigo-600/10'
                          : 'bg-slate-950/75 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSavedAnalysis(item)}
                            className="text-left min-w-0 flex-1 group"
                          >
                            <h3 className="text-sm font-semibold text-white group-hover:text-indigo-300 transition-colors break-words leading-snug">
                              {item.customTitle}
                            </h3>
                            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                              {item.report.language} • {formatAnalysisDate(item.updatedAt)}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(item.id)}
                            className={`p-1.5 rounded-lg border shrink-0 transition-colors ${
                              item.isFavorite
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-amber-200'
                            }`}
                            title={item.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                          >
                            <Star className={`w-3.5 h-3.5 ${item.isFavorite ? 'fill-current' : ''}`} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 tabular-nums">
                            Opp. {item.report.opportunityScore}/100
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 tabular-nums">
                            Risque {item.report.riskScore}/100
                          </span>
                          <span className={`px-2 py-0.5 rounded border ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="text-[10px]">
                          <span className={`inline-flex px-2 py-0.5 rounded border ${verdictBadge.cls}`}>
                            {verdictBadge.label}
                          </span>
                        </div>

                        {item.notes.trim() && (
                          <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                            {item.notes.trim()}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenSavedAnalysis(item)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                              isActive
                                ? 'bg-indigo-600 text-white'
                                : 'bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/30 text-indigo-200'
                            }`}
                          >
                            {isActive ? 'Affichée' : 'Ouvrir'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePlayAnalysisAudio(item, 'full')}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                              playingAnalysisId === item.id && (isAudioLoading || isAudioPlaying)
                                ? 'bg-rose-600 hover:bg-rose-500 border-rose-500 text-white'
                                : 'bg-slate-900 hover:bg-indigo-950/60 border-slate-700 hover:border-indigo-500/40 text-indigo-200'
                            }`}
                            title={
                              playingAnalysisId === item.id && (isAudioLoading || isAudioPlaying)
                                ? 'Arrêter la lecture audio'
                                : 'Écouter cette analyse en audio'
                            }
                          >
                            {playingAnalysisId === item.id && isAudioLoading ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : playingAnalysisId === item.id && isAudioPlaying ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            <span>
                              {playingAnalysisId === item.id && (isAudioLoading || isAudioPlaying)
                                ? 'Stop'
                                : 'Écouter'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAnalysis(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Modifier</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDuplicateAnalysis(item)}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white"
                            title="Dupliquer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportAnalysis(item)}
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white"
                            title="Exporter (.md)"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteAnalysis(item.id)}
                                className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-[10px] font-semibold text-white"
                              >
                                Suppr.
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 rounded-md bg-slate-800 text-[10px] text-slate-300"
                              >
                                Non
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/70 border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-200"
                              title="Supprimer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Inspiring Ideas */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-white flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Idées de livres prêtes à générer</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {suggestedThemes.map((theme, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 hover:border-indigo-500/40 transition-all flex flex-col justify-between group min-w-0 overflow-hidden"
            >
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider break-words">
                  {theme.category}
                </span>
                <h3 className="font-semibold text-sm text-white mt-1 group-hover:text-indigo-300 transition-colors break-words">
                  {theme.title}
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed break-words">
                  {theme.desc}
                </p>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 truncate">Style: {theme.style}</span>
                <button
                  onClick={() =>
                    onSelectPrompt({
                      title: theme.title,
                      idea: theme.desc,
                      type: theme.type,
                      style: theme.style,
                    })
                  }
                  className="px-3 py-1.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold flex items-center space-x-1.5 transition-all whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Générer</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Community Showcase */}
      <div className="space-y-3 pt-4">
        <h2 className="text-sm font-bold text-white flex items-center space-x-2">
          <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Catalogue en vedette</span>
        </h2>
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3">
          {allBooks.map((b) => (
            <div
              key={b.id}
              onClick={() => onOpenBook(b)}
              className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 hover:bg-slate-800/80 cursor-pointer transition-all flex flex-col justify-between min-w-0 overflow-hidden"
            >
              <div className="aspect-[3/4] rounded-xl overflow-hidden mb-2 bg-slate-950 border border-slate-800">
                <BookCoverThumb book={b} />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-white truncate">{b.title}</h4>
                <p className="text-[10px] text-slate-400 capitalize truncate">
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
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <MarketAnalysisEditModal
        analysis={editingAnalysis}
        onClose={() => setEditingAnalysis(null)}
        onSave={handleSaveEditedAnalysis}
      />
    </div>
  );
};
