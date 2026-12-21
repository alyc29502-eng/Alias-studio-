import React from 'react';
import { Sparkles, CheckCircle2, Loader2, BrainCircuit, Layers, BookOpen, Square } from 'lucide-react';

interface GenerationScreenProps {
  progressPercent: number;
  currentStepMessage: string;
  completedSteps: string[];
  totalChapters?: number;
  targetPages?: number;
  currentChapterCount?: number;
  onCancel?: () => void;
  isCancelling?: boolean;
}

export const GenerationScreen: React.FC<GenerationScreenProps> = ({
  progressPercent,
  currentStepMessage,
  completedSteps,
  totalChapters = 3,
  targetPages = 12,
  currentChapterCount = 0,
  onCancel,
  isCancelling = false,
}) => {
  const allSteps = [
    'Étape 1 : Cahier des charges interne & détection rigoureuse du domaine',
    'Étape 2 : Recherche Web en arrière-plan sur Internet (Faits réels, équations & sources)',
    'Étape 3 : Plan éditorial sur mesure documenté (progression didactique ou narrative)',
    `Étape 4 : Rédaction des chapitres avec continuité (zéro répétition, ${totalChapters} chapitres)`,
    `Étape 5 : Composition et calcul de pagination exacte (${targetPages} pages)`,
    'Étape 6 : Audit qualité éditoriale (Grille sur 100, seuil 90) & Certification'
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#070b16]/95 text-white overflow-y-auto">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-8 shadow-2xl flex flex-col items-center text-center space-y-5 my-auto">
        {/* Clean crisp loader icon */}
        <div className="relative w-20 h-20 flex items-center justify-center my-1 shrink-0">
          <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-indigo-600 to-blue-500 flex items-center justify-center shadow-lg shadow-indigo-500/30">
            <BrainCircuit className="w-9 h-9 text-white" />
          </div>
        </div>

        {/* Title & subtitle */}
        <div className="space-y-1 min-w-0 w-full">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white flex flex-wrap items-center justify-center gap-2">
            <span>Création de votre e-book en cours...</span>
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          </h2>
          <p className="text-xs text-slate-400 max-w-sm mx-auto break-words">
            ALIAS génère par étapes : continuité narrative, fiches personnages, scènes illustrées et pagination exacte.
          </p>
        </div>

        {/* Real Counters Info Banner */}
        <div className="w-full grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 sm:gap-3 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center space-x-2.5 min-w-0">
            <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
            <div className="text-left min-w-0">
              <div className="text-[10px] text-slate-400">Objectif chapitres</div>
              <div className="font-bold text-white truncate">
                {currentChapterCount > 0 ? `${currentChapterCount} / ` : ''}{totalChapters} chapitres
              </div>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center space-x-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-blue-400 shrink-0" />
            <div className="text-left min-w-0">
              <div className="text-[10px] text-slate-400">Objectif pagination</div>
              <div className="font-bold text-white truncate">{targetPages} pages de contenu</div>
            </div>
          </div>
        </div>

        {/* Real Step Checklist */}
        <div className="w-full space-y-2.5 text-left bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80">
          {allSteps.map((step, idx) => {
            const isCompleted = completedSteps.some(cs => cs.toLowerCase().includes(step.slice(0, 15).toLowerCase()));
            const isCurrent = !isCompleted && (completedSteps.length === idx || (idx === 0 && completedSteps.length === 0));

            return (
              <div
                key={idx}
                className={`flex items-start space-x-2.5 text-xs transition-colors min-w-0 ${
                  isCompleted
                    ? 'text-emerald-400 font-medium'
                    : isCurrent
                    ? 'text-indigo-300 font-semibold'
                    : 'text-slate-500'
                }`}
              >
                {isCompleted ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : isCurrent ? (
                  <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0 mt-0.5" />
                ) : (
                  <div className="w-4 h-4 rounded-full border border-slate-700 shrink-0 mt-0.5" />
                )}
                <span className="min-w-0 flex-1 text-left break-words leading-snug">{step}</span>
              </div>
            );
          })}
        </div>

        {/* Progress Bar & Percentage */}
        <div className="w-full space-y-2">
          <div className="flex justify-between items-center gap-2 text-xs text-slate-400 font-medium min-w-0">
            <span className="min-w-0 flex-1 truncate text-indigo-300 text-left">{currentStepMessage}</span>
            <span className="font-mono font-bold text-white shrink-0 tabular-nums">{progressPercent}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 via-blue-500 to-indigo-600 rounded-full transition-all duration-300 shadow-md"
              style={{ width: `${Math.min(100, Math.max(5, progressPercent))}%` }}
            />
          </div>
        </div>

        {onCancel && (
          <div className="w-full pt-1 flex items-center justify-center">
            <button
              type="button"
              onClick={onCancel}
              disabled={isCancelling}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                isCancelling
                  ? 'bg-rose-950/50 border-rose-500/30 text-rose-300/80 cursor-not-allowed'
                  : 'bg-slate-950/90 hover:bg-rose-950/80 border-slate-700 hover:border-rose-500/60 text-slate-300 hover:text-rose-200 cursor-pointer shadow-sm'
              }`}
            >
              <Square className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>{isCancelling ? 'Arrêt en cours...' : 'Arrêter la génération'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
