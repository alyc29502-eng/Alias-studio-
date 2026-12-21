import React, { useState, useEffect } from 'react';
import {
  X,
  Palette,
  Upload,
  Sparkles,
  Loader2,
  Check,
  RotateCcw,
  Image as ImageIcon,
  Save,
} from 'lucide-react';
import { Book, CoverArtBrief } from '../types/book';
import { processUploadedCoverFile } from '../utils/coverImageUpload';
import { generateCoverImageWithAiHorde } from '../utils/aiHordeImage';

interface CoverEditorModalProps {
  isOpen: boolean;
  book: Book;
  onClose: () => void;
  onUpdateBook: (updatedBook: Book) => void;
}

const COVER_SWATCHES = [
  { hex: '#0F172A', label: 'Bleu nuit', bgClass: 'bg-[#0F172A]' },
  { hex: '#1E3A8A', label: 'Bleu royal', bgClass: 'bg-[#1E3A8A]' },
  { hex: '#065F46', label: 'Émeraude', bgClass: 'bg-[#065F46]' },
  { hex: '#581C87', label: 'Pourpre', bgClass: 'bg-[#581C87]' },
  { hex: '#7F1D1D', label: 'Bordeaux', bgClass: 'bg-[#7F1D1D]' },
  { hex: '#92400E', label: 'Or ambré', bgClass: 'bg-[#92400E]' },
  { hex: '#115E59', label: 'Sarcelle', bgClass: 'bg-[#115E59]' },
  { hex: '#1E293B', label: 'Anthracite', bgClass: 'bg-[#1E293B]' },
];

const TITLE_ZONES: Array<{ id: 'haut' | 'centre' | 'bas'; label: string }> = [
  { id: 'haut', label: 'En haut' },
  { id: 'centre', label: 'Au centre' },
  { id: 'bas', label: 'En bas' },
];

export const CoverEditorModal: React.FC<CoverEditorModalProps> = ({
  isOpen,
  book,
  onClose,
  onUpdateBook,
}) => {
  const [title, setTitle] = useState<string>(book.title || '');
  const [subtitle, setSubtitle] = useState<string>(book.subtitle || '');
  const [coverColor, setCoverColor] = useState<string>(
    book.coverColor || book.coverBrief?.palette_dominante?.[0] || '#1E3A8A'
  );
  const [coverMode, setCoverMode] = useState<'auto' | 'import'>(
    book.coverMode === 'import' && book.coverImage ? 'import' : 'auto'
  );
  const [coverImage, setCoverImage] = useState<string | undefined>(book.coverImage);
  const [zoneLibre, setZoneLibre] = useState<'haut' | 'centre' | 'bas'>(
    book.coverBrief?.zone_libre_pour_titre || 'centre'
  );
  const [coverBriefDraft, setCoverBriefDraft] = useState<CoverArtBrief | undefined>(
    book.coverBrief
  );

  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(book.title || '');
    setSubtitle(book.subtitle || '');
    setCoverColor(book.coverColor || book.coverBrief?.palette_dominante?.[0] || '#1E3A8A');
    setCoverMode(book.coverMode === 'import' && book.coverImage ? 'import' : 'auto');
    setCoverImage(book.coverImage);
    setZoneLibre(book.coverBrief?.zone_libre_pour_titre || 'centre');
    setCoverBriefDraft(book.coverBrief);
    setStatusMsg(null);
    setErrorMsg(null);
  }, [isOpen, book.id]);

  if (!isOpen) return null;

  const buildUpdatedBook = (overrides?: Partial<Book>): Book => {
    const cleanHex = coverColor.toUpperCase();
    const cleanTitle = title.trim() || book.title;
    const cleanSubtitle = subtitle.trim();
    const existingPalette = (coverBriefDraft?.palette_dominante || []).filter(
      (c) => c.toLowerCase() !== cleanHex.toLowerCase()
    );
    const nextBrief: CoverArtBrief | undefined = coverBriefDraft
      ? {
          ...coverBriefDraft,
          palette_dominante: [cleanHex, ...existingPalette].slice(0, 4),
          zone_libre_pour_titre: zoneLibre,
        }
      : {
          style_visuel: 'realiste',
          palette_dominante: [cleanHex],
          zone_libre_pour_titre: zoneLibre,
          image_prompt: '',
          negative_prompt: '',
          contient_personnes_reelles_identifiables: false,
          contient_figures_religieuses: false,
        };

    const now = new Date().toISOString();
    return {
      ...book,
      title: cleanTitle,
      subtitle: cleanSubtitle || undefined,
      coverColor: cleanHex,
      coverMode,
      coverImage,
      coverBrief: nextBrief,
      coverUpdatedAt: now,
      updatedAt: now,
      ...overrides,
    };
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setIsUploading(true);
    try {
      const dataUrl = await processUploadedCoverFile(file);
      setCoverImage(dataUrl);
      setCoverMode('import');
      setStatusMsg('Image importée prête. Cliquez sur « Enregistrer la couverture » pour la fixer.');
    } catch (err: any) {
      setErrorMsg(err?.message || "Impossible d'importer cette image.");
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleGenerateAiCover = async () => {
    setErrorMsg(null);
    setStatusMsg('Création de la couverture fidèle au sujet...');
    setIsGenerating(true);
    try {
      const hordeRes = await generateCoverImageWithAiHorde(
        book,
        {
          title: title.trim() || book.title,
          subtitle: subtitle.trim(),
          coverColor,
        },
        (msg) => setStatusMsg(msg)
      );
      setCoverImage(hordeRes.coverImage);
      setCoverMode('auto');
      setCoverBriefDraft(hordeRes.coverBrief);
      setStatusMsg('Nouvelle image de couverture créée. Cliquez sur « Enregistrer la couverture ».');
    } catch (err: any) {
      setStatusMsg(null);
      setErrorMsg(err?.message || 'Impossible de générer une couverture pour le moment.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleResetTypographic = () => {
    setCoverImage(undefined);
    setCoverMode('auto');
    setErrorMsg(null);
    setStatusMsg('Couverture typographique sélectionnée.');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Le titre sur la couverture ne peut pas être vide.');
      return;
    }
    const updated = buildUpdatedBook();
    onUpdateBook(updated);
    onClose();
  };

  const previewZoneClass =
    zoneLibre === 'haut'
      ? 'justify-start pt-5'
      : zoneLibre === 'bas'
      ? 'justify-end pb-5'
      : 'justify-center';

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto text-slate-100 flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Modifier la page de couverture
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Modifications conservées durablement sur cet appareil et dans vos exports PDF
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6">
          {/* Left: Live Cover Preview */}
          <div className="flex flex-col items-center space-y-2.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Aperçu couverture
            </span>

            {coverMode === 'import' && coverImage ? (
              <div
                className="w-48 sm:w-56 aspect-[1/1.45] rounded-2xl overflow-hidden shadow-2xl border-2 bg-slate-950"
                style={{ borderColor: coverColor }}
              >
                <img
                  src={coverImage}
                  alt={title || book.title}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div
                className={`relative w-48 sm:w-56 aspect-[1/1.45] rounded-2xl overflow-hidden shadow-2xl border-2 bg-slate-950 flex flex-col p-5 text-center ${previewZoneClass}`}
                style={{ borderColor: coverColor }}
              >
                {coverImage ? (
                  <img
                    src={coverImage}
                    alt={title || book.title}
                    className="absolute inset-0 w-full h-full object-cover brightness-[0.82]"
                  />
                ) : (
                  <div
                    className="absolute inset-0 pointer-events-none flex items-center justify-center"
                    style={{
                      background: `radial-gradient(circle at 50% 30%, ${coverColor}, #070b16 88%)`,
                    }}
                  >
                    <div className="w-44 h-44 rounded-full border border-amber-400/20 flex items-center justify-center">
                      <div className="w-32 h-32 rotate-45 border border-amber-400/20" />
                    </div>
                  </div>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-slate-950/50 pointer-events-none" />

                <div
                  className={`relative z-10 px-2 py-3 rounded-xl space-y-2 min-w-0 w-full ${
                    coverImage ? 'bg-slate-950/60 border border-amber-400/40 backdrop-blur-[2px]' : ''
                  }`}
                >
                  <div className="text-base sm:text-lg font-serif font-black tracking-wide text-white leading-tight drop-shadow break-anywhere">
                    {title.trim() || book.title}
                  </div>
                  {subtitle.trim() && (
                    <div className="text-[11px] font-serif italic text-amber-200/95 leading-snug break-anywhere">
                      {subtitle.trim()}
                    </div>
                  )}
                </div>
              </div>
            )}

            <span className="text-[11px] text-slate-500 text-center">
              {coverMode === 'import' && coverImage
                ? 'Image importée pleine page (sans texte superposé)'
                : coverImage
                ? 'Image IA avec cartouche titre'
                : 'Couverture typographique commerciale'}
            </span>
          </div>

          {/* Right: Controls */}
          <div className="space-y-4">
            {/* Title & Subtitle */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-950 border border-slate-800">
              <div>
                <label
                  htmlFor="cover-title-input"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Titre affiché sur la couverture
                </label>
                <input
                  id="cover-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Titre du livre..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="cover-subtitle-input"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Sous-titre (optionnel)
                </label>
                <input
                  id="cover-subtitle-input"
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Accroche ou sous-titre commercial..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {coverMode !== 'import' && (
                <div>
                  <span className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Position du titre sur la couverture
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {TITLE_ZONES.map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => setZoneLibre(z.id)}
                        className={`py-1.5 px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                          zoneLibre === z.id
                            ? 'bg-indigo-600 border-indigo-500 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {z.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Color Palette */}
            <div className="space-y-2.5 p-4 rounded-xl bg-slate-950 border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">
                  Teinte dominante de la couverture
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {coverColor.toUpperCase()}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {COVER_SWATCHES.map((sw) => {
                  const isActive = coverColor.toUpperCase() === sw.hex.toUpperCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setCoverColor(sw.hex)}
                      title={sw.label}
                      aria-label={sw.label}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${sw.bgClass} ${
                        isActive
                          ? 'border-amber-400 scale-110 ring-2 ring-amber-400/40'
                          : 'border-white/25 hover:scale-105'
                      }`}
                    />
                  );
                })}
                <label className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-700 bg-slate-900 hover:border-indigo-400 text-xs text-slate-300 cursor-pointer transition-colors">
                  <input
                    type="color"
                    value={coverColor}
                    onChange={(e) => setCoverColor(e.target.value.toUpperCase())}
                    className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                    aria-label="Couleur personnalisée"
                  />
                  <span>Libre</span>
                </label>
              </div>
            </div>

            {/* Visual Source */}
            <div className="space-y-2.5 p-4 rounded-xl bg-slate-950 border border-slate-800">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-indigo-400" />
                <span>Visuel de couverture</span>
              </span>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
                <label className="py-2.5 px-3 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center leading-tight min-w-0">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadImage}
                    className="hidden"
                  />
                  {isUploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Chargement...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                      <span>Importer mon image</span>
                    </>
                  )}
                </label>

                <button
                  type="button"
                  onClick={handleGenerateAiCover}
                  disabled={isGenerating}
                  className="py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 hover:text-white text-xs font-semibold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 text-center leading-tight min-w-0"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Création IA...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>Générer par l’app</span>
                    </>
                  )}
                </button>
              </div>

              {coverImage && (
                <button
                  type="button"
                  onClick={handleResetTypographic}
                  className="inline-flex items-start gap-1.5 text-[11px] text-slate-400 hover:text-white transition-colors pt-1 text-left"
                >
                  <RotateCcw className="w-3 h-3 shrink-0 mt-0.5" />
                  <span>Revenir à la couverture typographique unie (sans image)</span>
                </button>
              )}
            </div>

            {statusMsg && (
              <p className="text-xs text-emerald-300 flex items-start gap-1.5 break-words">
                {isGenerating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 mt-0.5" />
                ) : (
                  <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                )}
                <span className="min-w-0 break-words">{statusMsg}</span>
              </p>
            )}
            {errorMsg && <p className="text-xs text-rose-300 break-words">{errorMsg}</p>}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition-colors"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="px-4 sm:px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-colors inline-flex items-center justify-center gap-2 text-center leading-tight"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>Enregistrer la couverture</span>
          </button>
        </div>
      </form>
    </div>
  );
};
