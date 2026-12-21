import type { FreeMarketValidationReport } from '../engine/freeMarketIntelEngine';
import { triggerReliableFileDownload } from './fileDownload';

export type MarketAnalysisStatus = 'a_etudier' | 'en_cours' | 'validee' | 'archivee';

export interface SavedMarketAnalysis {
  id: string;
  customTitle: string;
  notes: string;
  status: MarketAnalysisStatus;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
  report: FreeMarketValidationReport;
}

export const MARKET_ANALYSES_STORAGE_KEY = 'alias_market_analyses_v1';

export const MARKET_ANALYSIS_STATUS_META: Record<
  MarketAnalysisStatus,
  { label: string; cls: string }
> = {
  a_etudier: {
    label: 'À étudier',
    cls: 'bg-slate-800/90 text-slate-200 border-slate-700',
  },
  en_cours: {
    label: 'En cours',
    cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  },
  validee: {
    label: 'Validée',
    cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  archivee: {
    label: 'Archivée',
    cls: 'bg-slate-900 text-slate-400 border-slate-700/70',
  },
};

export function createAnalysisId(): string {
  return `mkt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function isValidStatus(value: unknown): value is MarketAnalysisStatus {
  return (
    value === 'a_etudier' ||
    value === 'en_cours' ||
    value === 'validee' ||
    value === 'archivee'
  );
}

export function loadSavedMarketAnalyses(): SavedMarketAnalysis[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MARKET_ANALYSES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedMarketAnalysis =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          Boolean(item.report) &&
          typeof item.report === 'object' &&
          typeof item.report.query === 'string'
      )
      .map((item) => ({
        id: item.id,
        customTitle:
          typeof item.customTitle === 'string' && item.customTitle.trim()
            ? item.customTitle.trim()
            : item.report.query,
        notes: typeof item.notes === 'string' ? item.notes : '',
        status: isValidStatus(item.status) ? item.status : 'a_etudier',
        isFavorite: Boolean(item.isFavorite),
        createdAt:
          typeof item.createdAt === 'string'
            ? item.createdAt
            : item.report.analyzedAt || new Date().toISOString(),
        updatedAt:
          typeof item.updatedAt === 'string'
            ? item.updatedAt
            : item.report.analyzedAt || new Date().toISOString(),
        report: item.report,
      }))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

export function persistSavedMarketAnalyses(items: SavedMarketAnalysis[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(MARKET_ANALYSES_STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch {
    // Fallback: trim rawSignalsSample if quota is tight
    try {
      const slimmed = items.slice(0, 60).map((item) => ({
        ...item,
        report: {
          ...item.report,
          rawSignalsSample: Array.isArray(item.report.rawSignalsSample)
            ? item.report.rawSignalsSample.slice(0, 6)
            : [],
        },
      }));
      window.localStorage.setItem(MARKET_ANALYSES_STORAGE_KEY, JSON.stringify(slimmed));
      return true;
    } catch {
      return false;
    }
  }
}

export function buildSavedMarketAnalysis(
  report: FreeMarketValidationReport,
  customTitle?: string
): SavedMarketAnalysis {
  const now = new Date().toISOString();
  return {
    id: createAnalysisId(),
    customTitle: (customTitle || report.query || 'Analyse de marché').trim(),
    notes: '',
    status: 'a_etudier',
    isFavorite: false,
    createdAt: report.analyzedAt || now,
    updatedAt: now,
    report,
  };
}

export function formatAnalysisDate(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export function formatAnalysisAsMarkdown(item: SavedMarketAnalysis): string {
  const { report } = item;
  const statusLabel = MARKET_ANALYSIS_STATUS_META[item.status]?.label || item.status;
  const lines: string[] = [
    `# ${item.customTitle}`,
    '',
    `- **Requête :** ${report.query}`,
    `- **Langue :** ${report.language}`,
    `- **Statut :** ${statusLabel}`,
    `- **Score d’opportunité :** ${report.opportunityScore}/100`,
    `- **Niveau de risque :** ${report.riskScore}/100`,
    `- **Verdict :** ${report.verdict}`,
    `- **Dernière mise à jour :** ${formatAnalysisDate(item.updatedAt)}`,
    '',
    '## Synthèse stratégique',
    report.executiveSummary || '—',
    '',
    '## Prix observés & stratégie tarifaire',
    report.pricingAnalysis || '—',
    '',
  ];

  if (item.notes.trim()) {
    lines.push('## Notes personnelles', item.notes.trim(), '');
  }

  if (report.opportunities.length > 0) {
    lines.push('## Opportunités', ...report.opportunities.map((o) => `- ${o}`), '');
  }

  if (report.risks.length > 0) {
    lines.push('## Risques clés', ...report.risks.map((r) => `- ${r}`), '');
  }

  if (report.differentiationPlan.length > 0) {
    lines.push('## Plan différenciant', ...report.differentiationPlan.map((d) => `- ${d}`), '');
  }

  if (report.competitors.length > 0) {
    lines.push(
      '## Concurrents détectés',
      ...report.competitors.map(
        (c) => `- **${c.name}** (${c.priceObserved}) — ${c.positioning}${c.url ? ` [${c.source}](${c.url})` : ''}`
      ),
      ''
    );
  }

  if (report.customerComplaints.length > 0) {
    lines.push(
      '## Plaintes & besoins clients',
      ...report.customerComplaints.map(
        (c) => `- **${c.complaint}** — ${c.impact}${c.url ? ` [${c.source}](${c.url})` : ''}`
      ),
      ''
    );
  }

  lines.push(
    '## Idée de livre recommandée',
    `**${report.recommendedBookIdea.title}**`,
    report.recommendedBookIdea.idea || '',
    ''
  );

  return lines.join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  void triggerReliableFileDownload(blob, filename, mime);
}

export type MarketAnalysisAudioSection =
  | 'full'
  | 'summary'
  | 'pricing'
  | 'competitors'
  | 'complaints'
  | 'strategy'
  | 'idea'
  | 'notes';

export const MARKET_ANALYSIS_AUDIO_SECTIONS: Array<{
  id: MarketAnalysisAudioSection;
  label: string;
}> = [
  { id: 'full', label: 'Tout le rapport' },
  { id: 'summary', label: 'Synthèse & verdict' },
  { id: 'pricing', label: 'Prix & tarifs' },
  { id: 'competitors', label: 'Concurrents' },
  { id: 'complaints', label: 'Plaintes clients' },
  { id: 'strategy', label: 'Opportunités & plan' },
  { id: 'idea', label: 'Idée de livre' },
  { id: 'notes', label: 'Mes notes' },
];

function formatVerdictForSpeech(verdict: FreeMarketValidationReport['verdict']): string {
  switch (verdict) {
    case 'FORT_POTENTIEL':
      return 'Fort potentiel commercial.';
    case 'OPPORTUNITE_A_DIFFERENCIER':
      return 'Opportunité avec différenciation.';
    case 'MARCHE_SATURE_PRUDENCE':
      return 'Marché dense, angle précis requis.';
    default:
      return 'Pivot recommandé.';
  }
}

export function buildMarketAnalysisSpeechText(
  item: SavedMarketAnalysis,
  section: MarketAnalysisAudioSection = 'full'
): string {
  const { report } = item;
  const parts: string[] = [];
  const title = (item.customTitle || report.query || 'Analyse de marché').trim();
  const statusLabel = MARKET_ANALYSIS_STATUS_META[item.status]?.label || item.status;

  if (section === 'full' || section === 'summary') {
    parts.push(
      `Analyse de marché : ${title}. Statut : ${statusLabel}. Score d’opportunité : ${report.opportunityScore} sur 100. Niveau de risque : ${report.riskScore} sur 100. Verdict basé sur ${report.rawSignalsCount} signaux réels : ${formatVerdictForSpeech(report.verdict)}`
    );
    if (section === 'full' && Array.isArray(report.sourcesStatus) && report.sourcesStatus.length > 0) {
      const activeSources = report.sourcesStatus
        .filter((s) => s.active && s.itemsFound > 0)
        .map((s) => `${s.name} : ${s.itemsFound} résultat${s.itemsFound > 1 ? 's' : ''}`);
      if (activeSources.length > 0) {
        parts.push(`Sources actives interrogées : ${activeSources.join(', ')}.`);
      }
    }
    if (report.executiveSummary?.trim()) {
      parts.push(`Synthèse stratégique. ${report.executiveSummary.trim()}`);
    }
  }

  if (section === 'full' || section === 'pricing') {
    if (report.pricingAnalysis?.trim()) {
      parts.push(`Prix observés et stratégie tarifaire. ${report.pricingAnalysis.trim()}`);
    } else if (section === 'pricing') {
      parts.push('Aucune donnée tarifaire détaillée n’est disponible pour cette analyse.');
    }
  }

  if (section === 'full' || section === 'competitors') {
    if (report.competitors.length > 0) {
      const lines = report.competitors.map((c, idx) => {
        const price = c.priceObserved ? `prix observé ${c.priceObserved}` : 'prix non précisé';
        const pos = c.positioning ? `. ${c.positioning.trim()}` : '';
        const src = c.source ? ` Source : ${c.source}.` : '';
        return `Concurrent ${idx + 1} : ${c.name}, ${price}${pos}${src}`;
      });
      parts.push(
        `Concurrents et offres détectés, ${report.competitors.length} au total. ${lines.join(' ')}`
      );
    } else if (section === 'competitors') {
      parts.push('Aucun concurrent n’a été détecté dans cette analyse.');
    }
  }

  if (section === 'full' || section === 'complaints') {
    if (report.customerComplaints.length > 0) {
      const lines = report.customerComplaints.map(
        (c, idx) =>
          `Plainte ${idx + 1} : ${c.complaint.trim()}${c.impact?.trim() ? `. Impact : ${c.impact.trim()}.` : '.'}`
      );
      parts.push(
        `Plaintes et besoins clients non résolus, ${report.customerComplaints.length} au total. ${lines.join(' ')}`
      );
    } else if (section === 'complaints') {
      parts.push('Aucune plainte client n’a été relevée pour cette analyse.');
    }
  }

  if (section === 'full' || section === 'strategy') {
    if (report.opportunities.length > 0) {
      parts.push(`Opportunités clés. ${report.opportunities.join('. ')}.`);
    }
    if (report.risks.length > 0) {
      parts.push(`Risques clés. ${report.risks.join('. ')}.`);
    }
    if (report.differentiationPlan.length > 0) {
      parts.push(`Plan différenciant recommandé. ${report.differentiationPlan.join('. ')}.`);
    }
  }

  if (section === 'full' || section === 'idea') {
    if (report.recommendedBookIdea?.title || report.recommendedBookIdea?.idea) {
      parts.push(
        `Idée de livre recommandée : ${report.recommendedBookIdea.title || ''}. ${report.recommendedBookIdea.idea || ''}`
      );
      if (report.recommendedBookIdea.targetAudience?.trim()) {
        parts.push(`Public cible recommandé : ${report.recommendedBookIdea.targetAudience.trim()}.`);
      }
    } else if (section === 'idea') {
      parts.push('Aucune idée de livre recommandée pour cette analyse.');
    }
  }

  if (section === 'full' || section === 'notes') {
    if (item.notes?.trim()) {
      parts.push(`Vos notes personnelles. ${item.notes.trim()}`);
    } else if (section === 'notes') {
      parts.push('Vous n’avez pas encore ajouté de notes personnelles à cette analyse.');
    }
  }

  if (section === 'full') {
    parts.push('Fin de l’analyse complète.');
  }

  return parts
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ');
}

