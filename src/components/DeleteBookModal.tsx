import React from 'react';
import { Trash2, X } from 'lucide-react';
import { Book } from '../types/book';
import { BookCoverThumb } from './BookCoverThumb';

interface DeleteBookModalProps {
  isOpen: boolean;
  book: Book | null;
  onClose: () => void;
  onConfirmDelete: (bookId: string) => void;
}

export const DeleteBookModal: React.FC<DeleteBookModalProps> = ({
  isOpen,
  book,
  onClose,
  onConfirmDelete,
}) => {
  if (!isOpen || !book) return null;

  const handleDelete = () => {
    onConfirmDelete(book.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-slate-900 border border-red-500/30 rounded-3xl shadow-2xl p-6 text-slate-100 space-y-5 animate-in zoom-in-95 duration-150"
      >
        {/* Top Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Warning Icon & Header */}
        <div className="flex items-center space-x-3.5 pr-8 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-400 border border-red-500/40 flex items-center justify-center shrink-0">
            <Trash2 className="w-6 h-6 text-red-400" />
          </div>
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-white leading-tight break-words">Supprimer cet e-book ?</h3>
            <p className="text-xs text-red-400/90 font-medium break-words">Cette action est définitive et irréversible</p>
          </div>
        </div>

        {/* Book Preview Card */}
        <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center space-x-3.5 min-w-0">
          <div className="w-12 h-16 rounded-lg overflow-hidden bg-slate-900 border border-slate-700 shrink-0">
            <BookCoverThumb book={book} compact />
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-bold text-white truncate">{book.title}</h4>
            <p className="text-xs text-slate-400 truncate mt-0.5">{book.subtitle || book.description}</p>
            <div className="text-[11px] text-slate-500 mt-1 capitalize truncate">
              {book.type} • {book.chapters.length} chapitres
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 leading-relaxed break-words">
          Êtes-vous sûr de vouloir supprimer définitivement <strong className="break-anywhere text-slate-200">« {book.title} »</strong> ? Toutes les pages, textes et illustrations associés seront supprimés de votre espace.
        </p>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-semibold text-xs transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs shadow-lg shadow-red-600/30 transition-all flex items-center justify-center space-x-1.5"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Supprimer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
