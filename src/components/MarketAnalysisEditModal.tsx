import React, { useEffect, useState } from 'react';
import { X, Save, Star } from 'lucide-react';
import type { FreeMarketValidationReport } from '../engine/freeMarketIntelEngine';
import {
  MARKET_ANALYSIS_STATUS_META,
  MarketAnalysisStatus,
  SavedMarketAnalysis,
} from '../utils/marketAnalysesStorage';

interface MarketAnalysisEditModalProps {
  analysis: SavedMarketAnalysis | null;
  onClose: () => void;
  onSave: (updated: SavedMarketAnalysis) => void;
}

const VERDICT_OPTIONS: Array<{
  value: FreeMarketValidationReport['verdict'];
  label: string;
}> = [
  { value: 'FORT_POTENTIEL', label: 'Fort potentiel commercial' },
  { value: 'OPPORTUNITE_A_DIFFERENCIER', label: 'Opportunité avec différenciation' },
  { value: 'MARCHE_SATURE_PRUDENCE', label: 'Marché dense — Angle précis requis' },
  { value: 'PIVOT_CONSEILLE', label: 'Pivot recommandé' },
];

const splitLines = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

export const MarketAnalysisEditModal: React.FC<MarketAnalysisEditModalProps> = ({
  analysis,
  onClose,
  onSave,
}) => {
  const [customTitle, setCustomTitle] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<MarketAnalysisStatus>('a_etudier');
  const [isFavorite, setIsFavorite] = useState(false);
  const [opportunityScore, setOpportunityScore] = useState(50);
  const [riskScore, setRiskScore] = useState(50);
  const [verdict, setVerdict] =
    useState<FreeMarketValidationReport['verdict']>('OPPORTUNITE_A_DIFFERENCIER');
  const [executiveSummary, setExecutiveSummary] = useState('');
  const [pricingAnalysis, setPricingAnalysis] = useState('');
  const [notes, setNotes] = useState('');
  const [opportunitiesText, setOpportunitiesText] = useState('');
  const [risksText, setRisksText] = useState('');
  const [differentiationText, setDifferentiationText] = useState('');
  const [recBookTitle, setRecBookTitle] = useState('');
  const [recBookIdea, setRecBookIdea] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!analysis) return;
    setCustomTitle(analysis.customTitle);
    setQuery(analysis.report.query);
    setStatus(analysis.status);
    setIsFavorite(analysis.isFavorite);
    setOpportunityScore(analysis.report.opportunityScore);
    setRiskScore(analysis.report.riskScore);
    setVerdict(analysis.report.verdict);
    setExecutiveSummary(analysis.report.executiveSummary);
    setPricingAnalysis(analysis.report.pricingAnalysis);
    setNotes(analysis.notes);
    setOpportunitiesText((analysis.report.opportunities || []).join('\n'));
    setRisksText((analysis.report.risks || []).join('\n'));
    setDifferentiationText((analysis.report.differentiationPlan || []).join('\n'));
    setRecBookTitle(analysis.report.recommendedBookIdea?.title || '');
    setRecBookIdea(analysis.report.recommendedBookIdea?.idea || '');
    setErrorMsg(null);
  }, [analysis]);

  if (!analysis) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = customTitle.trim();
    const cleanQuery = query.trim();
    if (!cleanTitle) {
      setErrorMsg('Veuillez saisir un titre pour cette analyse.');
      return;
    }
    if (!cleanQuery) {
      setErrorMsg('Veuillez saisir le sujet ou la requête de marché.');
      return;
    }

    const clampedOpp = Math.max(0, Math.min(100, Math.round(Number(opportunityScore) || 0)));
    const clampedRisk = Math.max(0, Math.min(100, Math.round(Number(riskScore) || 0)));

    onSave({
      ...analysis,
      customTitle: cleanTitle,
      notes: notes.trim(),
      status,
      isFavorite,
      updatedAt: new Date().toISOString(),
      report: {
        ...analysis.report,
        query: cleanQuery,
        opportunityScore: clampedOpp,
        riskScore: clampedRisk,
        verdict,
        executiveSummary: executiveSummary.trim(),
        pricingAnalysis: pricingAnalysis.trim(),
        opportunities: splitLines(opportunitiesText),
        risks: splitLines(risksText),
        differentiationPlan: splitLines(differentiationText),
        recommendedBookIdea: {
          ...analysis.report.recommendedBookIdea,
          title: recBookTitle.trim() || analysis.report.recommendedBookIdea.title,
          idea: recBookIdea.trim() || analysis.report.recommendedBookIdea.idea,
        },
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-market-analysis-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="edit-market-analysis-title"
              className="text-base font-bold text-white truncate"
            >
              Modifier l’analyse de marché
            </h2>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">
              Ajustez le titre, les notes, le statut, les scores ou les conclusions.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsFavorite((v) => !v)}
              title={isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
              className={`p-2 rounded-xl border transition-colors ${
                isFavorite
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-amber-200'
              }`}
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block font-medium text-slate-300">Titre affiché</label>
              <input
                type="text"
                maxLength={140}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-slate-300">Sujet / Requête</label>
              <input
                type="text"
                maxLength={200}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block font-medium text-slate-300">Statut</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as MarketAnalysisStatus)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white"
              >
                {(Object.keys(MARKET_ANALYSIS_STATUS_META) as MarketAnalysisStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {MARKET_ANALYSIS_STATUS_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-emerald-300">
                Score d’opportunité ({opportunityScore}/100)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={opportunityScore}
                onChange={(e) => setOpportunityScore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none text-white tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-amber-300">
                Niveau de risque ({riskScore}/100)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={riskScore}
                onChange={(e) => setRiskScore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-white tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-300">Verdict</label>
            <select
              value={verdict}
              onChange={(e) =>
                setVerdict(e.target.value as FreeMarketValidationReport['verdict'])
              }
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white"
            >
              {VERDICT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-indigo-300">Notes personnelles</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ajoutez vos observations, idées de prix, prochaines étapes..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white leading-relaxed resize-y"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-300">Synthèse stratégique</label>
            <textarea
              rows={3}
              value={executiveSummary}
              onChange={(e) => setExecutiveSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white leading-relaxed resize-y"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-medium text-slate-300">
              Prix observés & stratégie tarifaire
            </label>
            <textarea
              rows={2}
              value={pricingAnalysis}
              onChange={(e) => setPricingAnalysis(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white leading-relaxed resize-y"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block font-medium text-emerald-300">
                Opportunités (1 par ligne)
              </label>
              <textarea
                rows={4}
                value={opportunitiesText}
                onChange={(e) => setOpportunitiesText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none text-white leading-relaxed resize-y"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-rose-300">
                Risques clés (1 par ligne)
              </label>
              <textarea
                rows={4}
                value={risksText}
                onChange={(e) => setRisksText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-rose-500 focus:outline-none text-white leading-relaxed resize-y"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-medium text-indigo-300">
                Plan différenciant (1 par ligne)
              </label>
              <textarea
                rows={4}
                value={differentiationText}
                onChange={(e) => setDifferentiationText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-indigo-500 focus:outline-none text-white leading-relaxed resize-y"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Idée de livre recommandée
            </div>
            <input
              type="text"
              value={recBookTitle}
              onChange={(e) => setRecBookTitle(e.target.value)}
              placeholder="Titre du livre recommandé"
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-500 focus:outline-none text-white font-medium"
            />
            <textarea
              rows={2}
              value={recBookIdea}
              onChange={(e) => setRecBookIdea(e.target.value)}
              placeholder="Concept et positionnement du livre..."
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-500 focus:outline-none text-white leading-relaxed resize-y"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-lg shadow-indigo-600/20"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Enregistrer les modifications</span>
          </button>
        </div>
      </form>
    </div>
  );
};
