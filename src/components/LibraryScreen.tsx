import React, { useState } from 'react';
import {
  Search,
  BookOpen,
  MoreVertical,
  Download,
  Trash2,
  Edit,
  Sparkles,
  Plus,
  BookCheck,
  Calendar,
  Layers,
  Megaphone,
  Palette,
  Share2,
  Cloud,
  Upload,
  Loader2,
  LogOut,
  Image as ImageIcon,
  Store,
} from 'lucide-react';
import { Book } from '../types/book';
import { exportBookToPdfWithResult, PdfExportBlockedError } from '../utils/pdfExport';
import { PreparedDownload } from '../utils/fileDownload';
import { DownloadReadyCard } from './DownloadReadyCard';
import { DeleteBookModal } from './DeleteBookModal';
import { BookCoverThumb } from './BookCoverThumb';
import { getTotalIllustrationSlotsCount } from '../utils/illustrationPlanner';
import { computeCatalogRevenueSummary, formatMoney } from '../utils/bookLaunchTracker';

interface LibraryScreenProps {
  books: Book[];
  onOpenBook: (book: Book) => void;
  onEditBook: (book: Book) => void;
  onDeleteBook: (bookId: string) => void;
  onCreateNew: () => void;
  onOpenDownloads?: (book: Book) => void;
  onOpenSalesDescription?: (book: Book) => void;
  onOpenCoverEditor?: (book: Book) => void;
  onShareBook?: (book: Book) => Promise<string | null>;
  onImportJsonBook?: (file: File) => Promise<void>;
  authUserEmail?: string | null;
  isSyncingCloud?: boolean;
  onSignInGoogle?: () => void;
  onSignOut?: () => void;
  onOpenStores?: () => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  books,
  onOpenBook,
  onEditBook,
  onDeleteBook,
  onCreateNew,
  onOpenDownloads,
  onOpenSalesDescription,
  onOpenCoverEditor,
  onShareBook,
  onImportJsonBook,
  authUserEmail,
  isSyncingCloud,
  onSignInGoogle,
  onSignOut,
  onOpenStores,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'all' | 'creations' | 'downloaded'>('all');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [isExportingId, setIsExportingId] = useState<string | null>(null);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [readyPdfFile, setReadyPdfFile] = useState<PreparedDownload | null>(null);

  // Filter books
  const filteredBooks = books.filter((b) => {
    const matchesSearch =
      b.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.type.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    if (activeTab === 'creations') {
      return b.isUserCreation === true;
    }
    if (activeTab === 'downloaded') {
      return b.isUserCreation === false;
    }
    return true;
  });

  const handleExportPdf = async (e: React.MouseEvent, book: Book) => {
    e.stopPropagation();
    setExportError(null);
    setReadyPdfFile(null);
    try {
      setIsExportingId(book.id);
      const res = await exportBookToPdfWithResult(book, undefined, { bypassAuditBlock: true });
      if (res.url || res.dataUrl) {
        setReadyPdfFile(res);
      }
    } catch (err: any) {
      if (err instanceof PdfExportBlockedError) {
        setExportError(err.message);
      } else {
        setExportError(`Erreur d'exportation : ${err.message || 'Impossible de générer le PDF'}`);
      }
    } finally {
      setIsExportingId(null);
      setActiveMenuId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 max-w-4xl mx-auto w-full pb-24">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-white break-words">Ma bibliothèque</h1>
          <p className="text-xs text-slate-400">Tous vos livres générés, illustrés et synchronisés</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onImportJsonBook && (
            <label className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void onImportJsonBook(file);
                  e.target.value = '';
                }}
              />
              <Upload className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="hidden sm:inline">Importer .json</span>
            </label>
          )}
          {onOpenStores && (
            <button
              type="button"
              onClick={onOpenStores}
              className="px-3 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Boutiques</span>
            </button>
          )}
          <button
            onClick={onCreateNew}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-lg shadow-indigo-600/30 flex items-center space-x-1.5 transition-all shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Créer</span>
          </button>
        </div>
      </div>

      {/* Cloud Sync Banner */}
      <div className="mb-4 p-3 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
        {authUserEmail ? (
          <>
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {isSyncingCloud ? (
                <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
              ) : (
                <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="text-xs text-slate-200 truncate">
                {isSyncingCloud
                  ? 'Synchronisation de vos livres avec le cloud...'
                  : `Synchronisé (${authUserEmail})`}
              </span>
            </div>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
              >
                <LogOut className="w-3 h-3 shrink-0" />
                <span>Déconnexion</span>
              </button>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Cloud className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="text-xs text-slate-300 break-words">
                Connectez Google pour retrouver vos créations et partager des liens directs partout.
              </span>
            </div>
            {onSignInGoogle && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0 whitespace-nowrap"
              >
                Connecter Google
              </button>
            )}
          </>
        )}
      </div>

      {(() => {
        const rev = computeCatalogRevenueSummary();
        const currencies = Object.entries(rev.byCurrency);
        if (rev.totalUnits <= 0 && currencies.length === 0) return null;
        return (
          <div className="mb-4 p-3 rounded-2xl bg-emerald-950/35 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-emerald-200 font-semibold">
              Ventes réelles enregistrées : {rev.totalUnits} ex. ({rev.totalBooksWithSales} livre{rev.totalBooksWithSales > 1 ? 's' : ''})
            </span>
            <span className="text-emerald-300 font-bold">
              {currencies.map(([cur, total]) => formatMoney(total, cur)).join(' · ')}
            </span>
          </div>
        );
      })()}

      {/* Search Input */}
      <div className="relative mb-4">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder="Rechercher dans mes e-books, par titre ou thème..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      {/* Tabs Filter */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          { id: 'all', label: 'Tous' },
          { id: 'creations', label: 'Mes créations' },
          { id: 'downloaded', label: 'Modèles & Exemples' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {exportError && (
        <div className="mb-4 p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-start justify-between">
          <span className="whitespace-pre-line leading-relaxed">{exportError}</span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            className="text-rose-300 hover:text-white font-semibold ml-3 shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {readyPdfFile && (readyPdfFile.url || readyPdfFile.dataUrl) && (
        <div className="mb-4">
          <DownloadReadyCard
            file={readyPdfFile}
            formatLabel="PDF"
            onClose={() => setReadyPdfFile(null)}
          />
        </div>
      )}

      {/* Book List / Cards */}
      {filteredBooks.length === 0 ? (
        <div className="text-center py-16 bg-slate-900/40 rounded-3xl border border-dashed border-slate-800 p-8">
          <BookOpen className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-slate-300">Aucun e-book trouvé</h3>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Commencez par créer votre premier livre avec ALIAS Studio.
          </p>
          <button
            onClick={onCreateNew}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-lg"
          >
            Créer un e-book maintenant
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBooks.map((book) => {
            const pagesCount = book.chapters.reduce(
              (acc, ch) => acc + (ch.paragraphs ? Math.ceil(ch.paragraphs.length * 1.5) : 3),
              6
            );
            const illCounts = getTotalIllustrationSlotsCount(book);

            return (
              <div
                key={book.id}
                onClick={() => onOpenBook(book)}
                className="relative p-3.5 sm:p-4 rounded-2xl bg-slate-900/80 hover:bg-slate-800/90 border border-slate-800/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer group shadow-sm"
              >
                <div className="flex items-center space-x-3.5 min-w-0 flex-1 w-full">
                  {/* Thumbnail */}
                  <div className="w-14 h-20 sm:w-16 sm:h-24 rounded-xl overflow-hidden bg-slate-950 border border-slate-700/80 shrink-0 relative shadow-md">
                    <BookCoverThumb book={book} compact />
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 mb-0.5 tabular-nums">
                      <span className="uppercase tracking-wider font-semibold text-indigo-400">
                        {book.type === 'expose'
                          ? 'Exposé de cours'
                          : book.type === 'remede'
                          ? 'Remèdes & Santé'
                          : book.type === 'entretien_physique'
                          ? 'Entretien physique'
                          : book.type === 'formation'
                          ? 'Formation'
                          : book.type === 'autre'
                          ? 'Autres'
                          : book.type}
                      </span>
                      {book.readingProgress !== undefined && book.readingProgress > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400 font-medium">
                            {book.readingProgress}% lu
                          </span>
                        </>
                      )}
                      {illCounts.total > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              illCounts.missing > 0 ? 'text-amber-300' : 'text-emerald-400'
                            }`}
                          >
                            <ImageIcon className="w-3 h-3 shrink-0" />
                            <span>
                              {illCounts.completed}/{illCounts.total}
                              {illCounts.missing > 0 ? ` (${illCounts.missing} rest.)` : ' ill.'}
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-semibold text-white truncate group-hover:text-indigo-300 transition-colors">
                      {book.title}
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-1 mt-0.5 break-words">
                      {book.subtitle || book.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 mt-2 tabular-nums">
                      <span className="flex items-center space-x-1">
                        <Layers className="w-3 h-3 shrink-0" />
                        <span>{book.chapters.length} ch. (~{pagesCount} p.)</span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center space-x-1">
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span>{new Date(book.createdAt).toLocaleDateString('fr-FR')}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions Bar (cleanly aligned inside bottom frame on mobile, right-aligned on desktop) */}
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-800/80 shrink-0">
                  {/* Quick Read Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenBook(book);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold flex items-center space-x-1.5 transition-all shadow-sm"
                    title="Lire maintenant"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Lire</span>
                  </button>

                  {/* Open Sales Description Button */}
                  {onOpenSalesDescription && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenSalesDescription(book);
                      }}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl border bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-amber-200 border-amber-500/30 text-xs font-medium flex items-center space-x-1.5 transition-all whitespace-nowrap"
                      title="Ouvrir et copier la description pour la vente"
                    >
                      <Megaphone className="w-3.5 h-3.5 shrink-0" />
                      <span>Description</span>
                    </button>
                  )}

                  {/* Edit Cover Button */}
                  {onOpenCoverEditor && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenCoverEditor(book);
                      }}
                      className="p-2 sm:px-3 sm:py-1.5 rounded-xl border bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 hover:text-white border-indigo-500/30 text-xs font-medium flex items-center space-x-1.5 transition-all whitespace-nowrap"
                      title="Modifier la page de couverture"
                    >
                      <Palette className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden lg:inline">Couverture</span>
                    </button>
                  )}

                  {/* Share Link Button */}
                  {onShareBook && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void onShareBook(book);
                      }}
                      className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 text-xs font-medium flex items-center space-x-1.5 transition-all"
                      title="Partager ce livre par lien"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden lg:inline">Partager</span>
                    </button>
                  )}

                  {/* Quick Download Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onOpenDownloads) {
                        onOpenDownloads(book);
                      } else {
                        handleExportPdf(e, book);
                      }
                    }}
                    className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-medium flex items-center space-x-1.5 transition-all"
                    title="Télécharger (PDF, EPUB, TXT)"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-400" />
                    <span className="hidden md:inline">Télécharger</span>
                  </button>

                  {/* Quick Delete Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setBookToDelete(book);
                    }}
                    className="p-2 rounded-xl bg-red-950/20 hover:bg-red-900/40 text-red-400 hover:text-red-300 border border-red-500/20 hover:border-red-500/40 transition-all"
                    title="Supprimer définitivement ce livre"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  {/* Dots menu button */}
                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuId(activeMenuId === book.id ? null : book.id);
                      }}
                      className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                      title="Plus d'actions"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {/* Dropdown Menu */}
                    {activeMenuId === book.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 top-10 w-44 bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl p-1.5 z-30 text-xs space-y-1 animate-in fade-in zoom-in-95"
                      >
                        <button
                          onClick={() => {
                            setActiveMenuId(null);
                            onOpenBook(book);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-200 flex items-center space-x-2"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Lire le livre</span>
                        </button>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(null);
                            if (onOpenDownloads) {
                              onOpenDownloads(book);
                            } else {
                              handleExportPdf(e, book);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-200 flex items-center space-x-2"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-400" />
                          <span>Télécharger (PDF, EPUB)</span>
                        </button>

                        {onOpenSalesDescription && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(null);
                              onOpenSalesDescription(book);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-200 flex items-center space-x-2"
                          >
                            <Megaphone className="w-3.5 h-3.5 text-amber-400" />
                            <span>Description de vente</span>
                          </button>
                        )}

                        {onOpenCoverEditor && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(null);
                              onOpenCoverEditor(book);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-200 flex items-center space-x-2"
                          >
                            <Palette className="w-3.5 h-3.5 text-indigo-400" />
                            <span>Modifier la couverture</span>
                          </button>
                        )}

                        <button
                          onClick={() => {
                            setActiveMenuId(null);
                            onEditBook(book);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-left hover:bg-slate-800 text-slate-200 flex items-center space-x-2"
                        >
                          <Edit className="w-3.5 h-3.5 text-amber-400" />
                          <span>Modifier l'e-book</span>
                        </button>

                        <div className="border-t border-slate-800 my-1" />

                        <button
                          onClick={() => {
                            setActiveMenuId(null);
                            setBookToDelete(book);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-left hover:bg-red-500/20 text-red-400 flex items-center space-x-2 font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Supprimer</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-App Delete Confirmation Modal (Safe and functional in iframes) */}
      <DeleteBookModal
        isOpen={!!bookToDelete}
        book={bookToDelete}
        onClose={() => setBookToDelete(null)}
        onConfirmDelete={(id) => onDeleteBook(id)}
      />
    </div>
  );
};
