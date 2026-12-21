import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  DollarSign,
  ExternalLink,
  Loader2,
  Search,
  Square,
  Trash2,
  TrendingUp,
  Volume2,
  Wand2,
  Zap,
} from 'lucide-react';
import type { BookType, VisualStyle } from '../types/book';
import type {
  HighTicketBookEstimate,
  HighTicketBookEstimatesReport,
  HighTicketPriceRange,
  SalesVelocityLevel,
} from '../engine/highTicketBookEstimator';
import { useAppSettings } from '../context/AppSettingsContext';
import { speakTextSmart, stopAllSpeech } from '../utils/speechPlayback';
import { formatAnalysisDate } from '../utils/marketAnalysesStorage';

const HIGH_TICKET_STORAGE_KEY = 'alias_high_ticket_estimates_v1';

interface HighTicketEstimatesSectionProps {
  onSelectPrompt: (prompt: {
    title: string;
    idea: string;
    type: BookType;
    style: VisualStyle;
    targetAudience?: string;
    language?: string;
  }) => void;
  onAnalyzeTopic: (query: string, language: string) => void;
  onBeforeSpeak?: () => void;
}

function loadSavedEstimatesReport(): HighTicketBookEstimatesReport | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(HIGH_TICKET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.estimates)) return null;
    return parsed as HighTicketBookEstimatesReport;
  } catch {
    return null;
  }
}

function persistEstimatesReport(report: HighTicketBookEstimatesReport | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!report) {
      window.localStorage.removeItem(HIGH_TICKET_STORAGE_KEY);
    } else {
      window.localStorage.setItem(HIGH_TICKET_STORAGE_KEY, JSON.stringify(report));
    }
  } catch {
    // ignore storage errors
  }
}

function getVelocityMeta(level: SalesVelocityLevel): { label: string; cls: string } {
  switch (level) {
    case 'TRES_RAPIDE':
      return {
        label: 'Vente très rapide',
        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      };
    case 'RAPIDE':
      return {
        label: 'Vente rapide',
        cls: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
      };
    default:
      return {
        label: 'Vente régulière',
        cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-500/40',
      };
  }
}

function buildEstimateSpeechText(est: HighTicketBookEstimate, index?: number): string {
  const prefix = typeof index === 'number' ? `Estimation ${index + 1}. ` : '';
  const velLabel = getVelocityMeta(est.salesVelocity).label;
  return [
    `${prefix}${est.title}.`,
    `Niche : ${est.niche}.`,
    `Fourchette de prix estimée : ${est.estimatedPriceRange}.`,
    `Vitesse de vente estimée : ${velLabel}.`,
    `Score de rentabilité : ${est.profitabilityScore} sur 100. Score de demande : ${est.demandScore} sur 100.`,
    est.observedMarketPrices ? `Prix réels observés : ${est.observedMarketPrices}.` : '',
    est.whyHighPrice ? `Pourquoi il se vend cher : ${est.whyHighPrice}.` : '',
    est.whyFastSelling ? `Pourquoi il se vend vite : ${est.whyFastSelling}.` : '',
    est.winningAngle ? `Angle gagnant recommandé : ${est.winningAngle}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildFullReportSpeechText(report: HighTicketBookEstimatesReport): string {
  const parts: string[] = [
    `Meilleures estimations de livres qui se vendent cher et vite.`,
    report.nicheQuery
      ? `Niche demandée : ${report.nicheQuery}.`
      : 'Recherche multi-niches à forte valeur.',
    `Analyse basée sur ${report.signalsCount} signaux réels, dont ${report.paidBooksObservedCount} livres payants observés sur Apple Books.`,
  ];
  if (report.marketTakeaway) {
    parts.push(`Vue d'ensemble. ${report.marketTakeaway}`);
  }
  report.estimates.forEach((est, idx) => {
    parts.push(buildEstimateSpeechText(est, idx));
  });
  parts.push('Fin des estimations.');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

export const HighTicketEstimatesSection: React.FC<HighTicketEstimatesSectionProps> = ({
  onSelectPrompt,
  onAnalyzeTopic,
  onBeforeSpeak,
}) => {
  const { settings, resolveAudioBcp47 } = useAppSettings();
  const [nicheInput, setNicheInput] = useState<string>('');
  const [language, setLanguage] = useState<string>('Français');
  const [priceRange, setPriceRange] = useState<HighTicketPriceRange>('all_high');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<HighTicketBookEstimatesReport | null>(() =>
    loadSavedEstimatesReport()
  );

  // Audio playback state
  const [playingTargetId, setPlayingTargetId] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [audioProgress, setAudioProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      stopAllSpeech(audioAbortRef);
    };
  }, []);

  const stopEstimatesAudio = () => {
    stopAllSpeech(audioAbortRef);
    setPlayingTargetId(null);
    setIsAudioLoading(false);
    setIsAudioPlaying(false);
    setAudioProgress(null);
  };

  const playEstimatesSpeech = (targetId: string, text: string, langText: string) => {
    if (playingTargetId === targetId && (isAudioLoading || isAudioPlaying)) {
      stopEstimatesAudio();
      return;
    }

    onBeforeSpeak?.();
    setAudioError(null);
    setPlayingTargetId(targetId);
    setIsAudioLoading(false);
    setIsAudioPlaying(false);
    setAudioProgress(null);

    void speakTextSmart({
      text,
      bcp47: resolveAudioBcp47(langText),
      voice: settings.ttsVoice,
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
        setPlayingTargetId(null);
        setIsAudioLoading(false);
        setIsAudioPlaying(false);
        setAudioProgress(null);
      },
      onError: (msg) => {
        setPlayingTargetId(null);
        setIsAudioLoading(false);
        setIsAudioPlaying(false);
        setAudioProgress(null);
        setAudioError(msg);
      },
    });
  };

  const handleRequestEstimates = async (e: React.FormEvent) => {
    e.preventDefault();
    stopEstimatesAudio();
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/market-high-ticket-estimates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          niche: nicheInput.trim(),
          language,
          priceRange,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data?.success || !data?.report) {
        throw new Error(
          data?.error || 'Impossible de récupérer les estimations pour le moment.'
        );
      }
      const nextReport = data.report as HighTicketBookEstimatesReport;
      setReport(nextReport);
      persistEstimatesReport(nextReport);
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la recherche des meilleures estimations.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearReport = () => {
    stopEstimatesAudio();
    setReport(null);
    persistEstimatesReport(null);
  };

  return (
    <section className="p-4 sm:p-5 rounded-2xl bg-slate-900/95 border border-amber-500/30 space-y-4 shadow-xl">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Meilleures estimations : livres chers & rapides à vendre</span>
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Lancé uniquement sur votre demande : croise les prix réels Apple Books, les éditions OpenLibrary et les discussions Hacker News pour identifier les livres à forte marge et forte demande.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-200 whitespace-nowrap">
          Sur demande uniquement
        </span>
      </div>

      <form onSubmit={handleRequestEstimates} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="relative sm:col-span-6 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={nicheInput}
              onChange={(e) => setNicheInput(e.target.value)}
              placeholder="Niche optionnelle : Immobilier, IA, Finance, Santé..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 focus:border-amber-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <select
            value={priceRange}
            onChange={(e) => setPriceRange(e.target.value as HighTicketPriceRange)}
            className="sm:col-span-3 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
          >
            <option value="all_high">Tous prix élevés (15+)</option>
            <option value="15_29">Prix cible : 15 – 29</option>
            <option value="25_49">Prix cible : 25 – 49</option>
            <option value="39_99">Prix cible : 39 – 99</option>
          </select>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="sm:col-span-3 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:border-amber-500 focus:outline-none"
          >
            <option value="Français">Français</option>
            <option value="English">English</option>
            <option value="Español">Español</option>
            <option value="العربية">العربية</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-400">
            Laissez le champ vide pour explorer automatiquement les niches les plus rentables.
          </p>
          <button
            type="submit"
            disabled={isLoading}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Recherche des opportunités...</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4" />
                <span>Trouver les meilleures estimations</span>
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!report && !isLoading && (
        <div className="p-5 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-center space-y-1.5">
          <TrendingUp className="w-6 h-6 text-amber-400/70 mx-auto" />
          <p className="text-xs sm:text-sm font-medium text-slate-300">
            Aucune recherche lancée pour le moment
          </p>
          <p className="text-[11px] text-slate-500">
            Cliquez sur « Trouver les meilleures estimations » quand vous souhaitez obtenir la liste basée sur les signaux réels du marché.
          </p>
        </div>
      )}

      {report && (
        <div className="space-y-4 pt-3 border-t border-slate-800/80">
          {/* Header summary & Audio Controls */}
          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">
                  {report.nicheQuery
                    ? `Estimations : ${report.nicheQuery}`
                    : 'Top estimations multi-niches'}
                </h3>
                <span className="text-[11px] text-slate-400">
                  {report.signalsCount} signaux réels ({report.paidBooksObservedCount} payants) •{' '}
                  {formatAnalysisDate(report.analyzedAt)}
                </span>
              </div>
              {report.marketTakeaway && (
                <p className="text-xs text-slate-300 leading-relaxed">{report.marketTakeaway}</p>
              )}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {report.methodologyNote}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  playEstimatesSpeech(
                    'all_estimates',
                    buildFullReportSpeechText(report),
                    report.language
                  )
                }
                className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  playingTargetId === 'all_estimates' && (isAudioLoading || isAudioPlaying)
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                }`}
              >
                {playingTargetId === 'all_estimates' && isAudioLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : playingTargetId === 'all_estimates' && isAudioPlaying ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {playingTargetId === 'all_estimates' && (isAudioLoading || isAudioPlaying)
                    ? audioProgress
                      ? `Arrêter (${audioProgress.current}/${audioProgress.total})`
                      : 'Arrêter'
                    : 'Tout écouter'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleClearReport}
                className="p-2 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 transition-colors"
                title="Effacer ces estimations"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {audioError && (
            <p className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
              {audioError}
            </p>
          )}

          {/* Estimates Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {report.estimates.map((est, idx) => {
              const vel = getVelocityMeta(est.salesVelocity);
              const isPlayingCard =
                playingTargetId === est.id && (isAudioLoading || isAudioPlaying);
              return (
                <div
                  key={est.id}
                  className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 hover:border-amber-500/40 transition-colors flex flex-col justify-between gap-3 min-w-0"
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                          #{idx + 1} • {est.niche}
                        </span>
                        <h4 className="text-sm font-bold text-white leading-snug break-words mt-0.5">
                          {est.title}
                        </h4>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap shrink-0 ${vel.cls}`}
                      >
                        {vel.label}
                      </span>
                    </div>

                    {/* Key numbers */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Prix estimé</span>
                        <span className="text-xs font-bold text-amber-300 tabular-nums">
                          {est.estimatedPriceRange}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Rentabilité</span>
                        <span className="text-xs font-bold text-emerald-400 tabular-nums">
                          {est.profitabilityScore}/100
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800">
                        <span className="text-[10px] text-slate-400 block">Demande</span>
                        <span className="text-xs font-bold text-indigo-300 tabular-nums">
                          {est.demandScore}/100
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400">
                      <strong className="text-slate-200">Prix observés :</strong>{' '}
                      {est.observedMarketPrices}
                    </p>

                    <div className="space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                      {est.whyHighPrice && (
                        <p>
                          <strong className="text-amber-200">Prix élevé justifié :</strong>{' '}
                          {est.whyHighPrice}
                        </p>
                      )}
                      {est.whyFastSelling && (
                        <p>
                          <strong className="text-emerald-300">Vente rapide :</strong>{' '}
                          {est.whyFastSelling}
                        </p>
                      )}
                      {est.winningAngle && (
                        <p>
                          <strong className="text-indigo-300">Angle gagnant :</strong>{' '}
                          {est.winningAngle}
                        </p>
                      )}
                    </div>

                    {est.evidence.length > 0 && (
                      <div className="pt-1 space-y-1">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                          Sources réelles vérifiées
                        </span>
                        <div className="space-y-1">
                          {est.evidence.map((ev, evIdx) => (
                            <a
                              key={evIdx}
                              href={ev.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-start justify-between gap-2 text-[11px] text-indigo-300 hover:text-indigo-200 bg-slate-900/70 border border-slate-800/80 rounded-lg px-2.5 py-1.5"
                            >
                              <span className="min-w-0 truncate">
                                {ev.source} — {ev.title}
                              </span>
                              <span className="inline-flex items-center gap-1 shrink-0 text-[10px] text-slate-300">
                                {ev.priceObserved && (
                                  <span className="text-amber-300 font-semibold">
                                    {ev.priceObserved}
                                  </span>
                                )}
                                <ExternalLink className="w-3 h-3" />
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() =>
                        playEstimatesSpeech(
                          est.id,
                          buildEstimateSpeechText(est),
                          report.language
                        )
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                        isPlayingCard
                          ? 'bg-rose-600 hover:bg-rose-500 border-rose-500 text-white'
                          : 'bg-slate-900 hover:bg-indigo-950/60 border-slate-700 hover:border-indigo-500/40 text-indigo-200'
                      }`}
                    >
                      {isPlayingCard && isAudioLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : isPlayingCard ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Volume2 className="w-3 h-3" />
                      )}
                      <span>{isPlayingCard ? 'Stop' : 'Écouter'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAnalyzeTopic(est.niche || est.title, report.language)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 inline-flex items-center gap-1"
                    >
                      <BarChart3 className="w-3 h-3 text-emerald-400" />
                      <span>Analyser</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectPrompt({
                          title: est.title,
                          idea: `${est.ideaPrompt}\n\nPositionnement prix estimé : ${est.estimatedPriceRange}\nAngle gagnant : ${est.winningAngle}`,
                          type: est.bookType,
                          style: est.visualStyle,
                          targetAudience: est.targetAudience,
                          language: report.language,
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 ml-auto"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Créer</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
