import React, { useState, useEffect } from 'react';
import {
  X,
  Copy,
  Check,
  Sparkles,
  Megaphone,
  Loader2,
  RotateCcw,
  Eye
} from 'lucide-react';
import { Book } from '../types/book';
import { BookCoverThumb } from './BookCoverThumb';
import {
  buildPersuasiveSalesDescription,
  generateAiSalesDescription,
} from '../utils/salesDescriptionBuilder';
import { PromoVoiceoverBox } from './PromoVoiceoverBox';

interface SalesDescriptionModalProps {
  isOpen: boolean;
  book: Book;
  onClose: () => void;
  onUpdateBook: (updatedBook: Book) => void;
  onOpenBookPreview?: (book: Book) => void;
}

export const SalesDescriptionModal: React.FC<SalesDescriptionModalProps> = ({
  isOpen,
  book,
  onClose,
  onUpdateBook,
  onOpenBookPreview,
}) => {
  const [draft, setDraft] = useState<string>(
    () => book.salesDescription || buildPersuasiveSalesDescription(book)
  );
  const [copied, setCopied] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);

  useEffect(() => {
    setDraft(book.salesDescription || buildPersuasiveSalesDescription(book));
    setCopied(false);
    setSavedNotice(null);
    setErrorMsg(null);
  }, [book.id, book.salesDescription]);

  useEffect(() => {
    if (!isOpen) return;
    const clean = draft.trim();
    if (!clean || clean === (book.salesDescription || '').trim()) return;
    const timer = setTimeout(() => {
      onUpdateBook({
        ...book,
        salesDescription: clean,
        updatedAt: new Date().toISOString(),
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [draft, isOpen, book, onUpdateBook]);

  if (!isOpen) return null;

  const persistDraft = (nextText: string, showNotice = true) => {
    const clean = nextText.trim();
    if (!clean) return;
    if (clean !== (book.salesDescription || '').trim()) {
      onUpdateBook({
        ...book,
        salesDescription: clean,
        updatedAt: new Date().toISOString(),
      });
    }
    if (showNotice) {
      setSavedNotice('Description enregistrée définitivement pour ce livre.');
    }
  };

  const handleCloseModal = () => {
    persistDraft(draft, false);
    onClose();
  };

  const handleCopy = () => {
    const content = draft.trim() || buildPersuasiveSalesDescription(book);
    persistDraft(content, false);
    navigator.clipboard.writeText(content);
    setCopied(true);
    setSavedNotice('Description copiée et enregistrée : prête à être collée pour vendre votre livre.');
    setTimeout(() => setCopied(false), 2400);
  };

  const handleResetDefault = () => {
    const regenerated = buildPersuasiveSalesDescription(book);
    setDraft(regenerated);
    persistDraft(regenerated, true);
    setErrorMsg(null);
  };

  const handleOptimizeAi = async () => {
    try {
      setIsOptimizing(true);
      setErrorMsg(null);
      setSavedNotice(null);
      const enhanced = await generateAiSalesDescription(book);
      setDraft(enhanced);
      persistDraft(enhanced, true);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Impossible de générer la version IA pour le moment. La description ci-dessous reste enregistrée et prête à copier.'
      );
    } finally {
      setIsOptimizing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto"
      onClick={handleCloseModal}
    >
      <div
        className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto text-slate-100 flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Description pour la vente
              </h2>
              <p className="text-xs text-slate-400 truncate">{book.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Book summary strip */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-12 h-16 rounded-lg overflow-hidden border border-slate-800 shrink-0">
                <BookCoverThumb book={book} compact />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-serif font-bold text-white truncate">
                  {book.title}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 break-words">
                  Texte commercial prêt à coller sur Amazon KDP, Chariow, Gumroad, Kobo ou Payhip.
                </p>
              </div>
            </div>

            {onOpenBookPreview && (
              <button
                type="button"
                onClick={() => {
                  persistDraft(draft, false);
                  onClose();
                  onOpenBookPreview(book);
                }}
                className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Couverture</span>
              </button>
            )}
          </div>

          {/* Editable full sales description */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="sales-description-textarea"
                className="text-xs font-semibold text-slate-300 min-w-0 break-words"
              >
                Texte complet de présentation pour convaincre l’acheteur
              </label>
              <button
                type="button"
                onClick={handleResetDefault}
                className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Réinitialiser le modèle</span>
              </button>
            </div>

            <textarea
              id="sales-description-textarea"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (savedNotice) setSavedNotice(null);
              }}
              onBlur={() => persistDraft(draft, true)}
              rows={11}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-3 text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-indigo-500 resize-y"
            />
          </div>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 text-center leading-snug"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>Description copiée !</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copier la description</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleOptimizeAi}
              disabled={isOptimizing}
              className="py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 hover:text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 text-center leading-snug"
            >
              {isOptimizing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Rédaction IA...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>Version IA vendeuse</span>
                </>
              )}
            </button>
          </div>

          {savedNotice && (
            <p className="text-xs text-emerald-300">{savedNotice}</p>
          )}
          {errorMsg && (
            <p className="text-xs text-rose-300">{errorMsg}</p>
          )}

          <PromoVoiceoverBox book={book} onUpdateBook={onUpdateBook} />
        </div>
      </div>
    </div>
  );
};
