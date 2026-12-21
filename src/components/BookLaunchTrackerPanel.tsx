import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2,
  Circle,
  AlertTriangle,
  TrendingUp,
  Plus,
  Trash2,
  Download,
  ShieldCheck,
  Edit3,
  ClipboardCheck,
} from 'lucide-react';
import { Book } from '../types/book';
import { runPrePublishCheck } from '../utils/prePublishCheck';
import {
  BookLaunchTracker,
  CURRENCY_LABELS,
  LAUNCH_CHECKLIST_ITEMS,
  LAUNCH_PLATFORM_LABELS,
  LaunchPlatform,
  computeTrackerMetrics,
  formatMoney,
  getBookLaunchTracker,
  saveBookLaunchTracker,
  buildSalesCsv,
} from '../utils/bookLaunchTracker';
import { triggerReliableFileDownload } from '../utils/fileDownload';

interface BookLaunchTrackerPanelProps {
  book: Book;
  onEditBook?: () => void;
  compact?: boolean;
}

export const BookLaunchTrackerPanel: React.FC<BookLaunchTrackerPanelProps> = ({
  book,
  onEditBook,
  compact = false,
}) => {
  const [activeTab, setActiveTab] = useState<'check' | 'launch' | 'sales'>('check');
  const [tracker, setTracker] = useState<BookLaunchTracker>(() =>
    getBookLaunchTracker(book.id)
  );
  const [saleQty, setSaleQty] = useState('1');
  const [saleAmount, setSaleAmount] = useState('');
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saleNote, setSaleNote] = useState('');
  const [saleError, setSaleError] = useState<string | null>(null);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);

  useEffect(() => {
    const loaded = getBookLaunchTracker(book.id);
    setTracker(loaded);
    setSaleAmount(loaded.unitPrice > 0 ? String(loaded.unitPrice) : '');
    setSaleError(null);
    setCsvNotice(null);
  }, [book.id]);

  const preCheck = useMemo(() => runPrePublishCheck(book), [book]);
  const metrics = useMemo(() => computeTrackerMetrics(tracker), [tracker]);

  const persistTracker = (next: BookLaunchTracker) => {
    const saved = saveBookLaunchTracker(next);
    setTracker(saved);
  };

  const handleToggleChecklist = (key: keyof BookLaunchTracker['checklist']) => {
    persistTracker({
      ...tracker,
      checklist: {
        ...tracker.checklist,
        [key]: !tracker.checklist[key],
      },
    });
  };

  const handleAddSale = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.floor(Number(saleQty) || 0));
    const amt = Number(saleAmount.replace(',', '.'));
    if (!Number.isFinite(amt) || amt < 0) {
      setSaleError('Indiquez un montant réel valide (ex. 9.90).');
      return;
    }
    setSaleError(null);
    const nextSale = {
      id: `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: saleDate || new Date().toISOString().slice(0, 10),
      quantity: qty,
      amount: amt,
      platform: tracker.platform,
      note: saleNote.trim() || undefined,
    };
    persistTracker({
      ...tracker,
      sales: [nextSale, ...tracker.sales],
    });
    setSaleQty('1');
    setSaleNote('');
  };

  const handleDeleteSale = (saleId: string) => {
    persistTracker({
      ...tracker,
      sales: tracker.sales.filter((s) => s.id !== saleId),
    });
  };

  const handleExportCsv = async () => {
    try {
      const csv = buildSalesCsv(book.title, tracker);
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
      const slug =
        (book.title || 'livre')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9_-]+/g, '_')
          .toLowerCase()
          .slice(0, 48) || 'livre';
      await triggerReliableFileDownload(blob, `ventes_${slug}.csv`, 'text/csv;charset=utf-8');
      setCsvNotice('Export CSV téléchargé.');
      setTimeout(() => setCsvNotice(null), 2500);
    } catch {
      setSaleError('Impossible de télécharger le fichier CSV.');
    }
  };

  const progressPct = Math.round(
    (metrics.checklistDone / Math.max(1, metrics.checklistTotal)) * 100
  );

  return (
    <div
      className={`${
        compact ? 'p-3.5 rounded-2xl' : 'p-4 rounded-2xl'
      } bg-slate-950 border border-slate-800 space-y-3 text-left min-w-0`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Pré-publication & suivi des ventes</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5 break-words">
            Contrôle qualité final, checklist de lancement et journal de ventes réelles.
          </p>
        </div>

        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${
            preCheck.totalToVerifyCount === 0 && preCheck.readyScore >= 85
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          Prêt à {preCheck.readyScore} %
        </span>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('check')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors truncate ${
            activeTab === 'check'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Contrôle ({preCheck.totalToVerifyCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('launch')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors truncate ${
            activeTab === 'launch'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Lancement {metrics.checklistDone}/{metrics.checklistTotal}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sales')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors truncate ${
            activeTab === 'sales'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          Ventes ({metrics.totalUnits})
        </button>
      </div>

      {/* Tab 1: Pre-publish Check including [À VÉRIFIER] scan */}
      {activeTab === 'check' && (
        <div className="space-y-2.5">
          {preCheck.totalToVerifyCount > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-amber-200 text-xs font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    {preCheck.totalToVerifyCount} repère
                    {preCheck.totalToVerifyCount > 1 ? 's' : ''} [À VÉRIFIER] détecté
                    {preCheck.totalToVerifyCount > 1 ? 's' : ''}
                  </span>
                </div>
                {onEditBook && (
                  <button
                    type="button"
                    onClick={onEditBook}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3 shrink-0" />
                    <span>Corriger le texte</span>
                  </button>
                )}
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {preCheck.toVerifyOccurrences.map((occ, idx) => (
                  <div
                    key={idx}
                    className="text-[11px] text-amber-100/90 bg-slate-950/60 border border-amber-500/20 rounded-lg p-2"
                  >
                    <div className="font-semibold text-amber-300">
                      {occ.location} ({occ.count}×)
                    </div>
                    <div className="text-slate-300 mt-0.5 break-words">{occ.snippet}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            {preCheck.items.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-2 p-2 rounded-lg bg-slate-900/70 border border-slate-800/80"
              >
                {item.status === 'ok' ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-semibold text-slate-100 leading-snug">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug break-words">
                    {item.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 2: Launch Checklist */}
      {activeTab === 'launch' && (
        <div className="space-y-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Progression avant lancement</span>
              <span className="font-semibold text-emerald-300">{progressPct} %</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            {LAUNCH_CHECKLIST_ITEMS.map((item) => {
              const checked = tracker.checklist[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleToggleChecklist(item.key)}
                  className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {checked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span className={`text-xs leading-snug ${checked ? 'line-through opacity-90' : ''}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Honest Real Sales Ledger */}
      {activeTab === 'sales' && (
        <div className="space-y-3">
          {/* Pricing & platform config */}
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Plateforme</label>
              <select
                value={tracker.platform}
                onChange={(e) =>
                  persistTracker({ ...tracker, platform: e.target.value as LaunchPlatform })
                }
                className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {Object.entries(LAUNCH_PLATFORM_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Prix unitaire</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={tracker.unitPrice}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  persistTracker({ ...tracker, unitPrice: val });
                  setSaleAmount(val > 0 ? String(val * Math.max(1, Number(saleQty) || 1)) : '');
                }}
                className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Devise</label>
              <select
                value={tracker.currency}
                onChange={(e) =>
                  persistTracker({
                    ...tracker,
                    currency: e.target.value as BookLaunchTracker['currency'],
                  })
                }
                className="w-full rounded-lg bg-slate-900 border border-slate-800 px-2 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {Object.entries(CURRENCY_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label} ({code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Ventes réelles</div>
              <div className="text-sm font-bold text-white mt-0.5">{metrics.totalUnits}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Revenu total</div>
              <div className="text-xs sm:text-sm font-bold text-emerald-300 mt-0.5 truncate">
                {formatMoney(metrics.totalRevenue, tracker.currency)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-[10px] text-slate-400">Panier moyen</div>
              <div className="text-xs sm:text-sm font-bold text-indigo-300 mt-0.5 truncate">
                {formatMoney(metrics.averageOrderValue, tracker.currency)}
              </div>
            </div>
          </div>

          {/* Add real sale form */}
          <form
            onSubmit={handleAddSale}
            className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2"
          >
            <div className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Ajouter une vente réelle</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <input
                type="number"
                min="1"
                value={saleQty}
                onChange={(e) => {
                  const q = e.target.value;
                  setSaleQty(q);
                  const qtyNum = Math.max(1, Number(q) || 1);
                  if (tracker.unitPrice > 0) {
                    setSaleAmount(String(Number((tracker.unitPrice * qtyNum).toFixed(2))));
                  }
                }}
                placeholder="Qté"
                aria-label="Quantité vendue"
                className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-emerald-500"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={saleAmount}
                onChange={(e) => setSaleAmount(e.target.value)}
                placeholder={`Montant (${CURRENCY_LABELS[tracker.currency]})`}
                aria-label="Montant encaissé"
                className="rounded-lg bg-slate-950 border border-slate-800 px-2 py-1.5 text-[11px] text-slate-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={saleNote}
                onChange={(e) => setSaleNote(e.target.value)}
                placeholder="Note optionnelle (ex. vente via Reel bio)"
                className="flex-1 min-w-0 rounded-lg bg-slate-950 border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Ajouter</span>
              </button>
            </div>
            {saleError && <p className="text-[11px] text-rose-300">{saleError}</p>}
          </form>

          {/* Sales list */}
          {tracker.sales.length === 0 ? (
            <p className="text-[11px] text-slate-500 text-center py-2">
              Aucune vente enregistrée pour ce livre. Ajoutez vos ventes Chariow, Gumroad ou KDP au fur et à mesure.
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">
                  Historique ({tracker.sales.length})
                </span>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="text-[11px] text-indigo-300 hover:text-white inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3 shrink-0" />
                  <span>Exporter CSV</span>
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {tracker.sales.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-900/70 border border-slate-800/80 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-slate-200 font-medium">{s.date}</span>
                      <span className="text-slate-500 mx-1.5">·</span>
                      <span className="text-slate-300">{s.quantity} ex.</span>
                      <span className="text-slate-500 mx-1.5">·</span>
                      <span className="text-slate-400">
                        {LAUNCH_PLATFORM_LABELS[s.platform] || s.platform}
                      </span>
                      {s.note && (
                        <span className="text-slate-500 block truncate">{s.note}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-emerald-300">
                        {formatMoney(s.amount, tracker.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteSale(s.id)}
                        className="p-1 text-slate-500 hover:text-rose-400 rounded"
                        aria-label="Supprimer cette vente"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {csvNotice && <p className="text-[11px] text-emerald-300">{csvNotice}</p>}
        </div>
      )}
    </div>
  );
};
