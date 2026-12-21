import React, { useState } from 'react';
import {
  X,
  Save,
  RefreshCw,
  Image as ImageIcon,
  Sparkles,
  Users,
  BookOpen,
  Trash2,
  Plus,
  ArrowUp,
  ArrowDown,
  Sliders,
  Layers,
  CheckCircle2,
  AlertCircle,
  Palette,
  Upload
} from 'lucide-react';
import { Book, Chapter, VisualScene, CharacterSheet, TextDensity } from '../types/book';
import { compileBookToPages } from '../utils/pageLayout';
import { generateAiHordeImageDataUrl } from '../utils/aiHordeImage';
import { assignIllustrationSlotsToBook } from '../utils/illustrationPlanner';
import { processUploadedDocumentBackgroundFile } from '../utils/coverImageUpload';
import { DOCUMENT_BG_COLOR_PRESETS, isDarkBackgroundColor } from '../utils/documentBackground';

interface BookEditorModalProps {
  isOpen: boolean;
  book: Book;
  onClose: () => void;
  onSave: (updatedBook: Book) => void;
}

export const BookEditorModal: React.FC<BookEditorModalProps> = ({
  isOpen,
  book,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(book.title);
  const [subtitle, setSubtitle] = useState(book.subtitle || '');
  const [authorName, setAuthorName] = useState(book.authorName || '');
  const [chapters, setChapters] = useState<Chapter[]>(JSON.parse(JSON.stringify(book.chapters)));
  const [characters, setCharacters] = useState<CharacterSheet[]>(JSON.parse(JSON.stringify(book.characters || [])));
  const [selectedChapIdx, setSelectedChapIdx] = useState<number>(0);
  const [targetPages, setTargetPages] = useState<number>(book.targetPages || (book.chapters.length * 4));
  const [textDensity, setTextDensity] = useState<TextDensity>(book.textDensity || 'moyenne');
  const [customWordsPerPage, setCustomWordsPerPage] = useState<number>(book.wordsPerPage || 250);
  const [regeneratingSceneId, setRegeneratingSceneId] = useState<string | null>(null);
  const [recalculatingSuccess, setRecalculatingSuccess] = useState<boolean>(false);
  const [editorMessage, setEditorMessage] = useState<string | null>(null);
  const [confirmDeleteChapIdx, setConfirmDeleteChapIdx] = useState<number | null>(null);
  const [documentBackgroundMode, setDocumentBackgroundMode] = useState<'default' | 'color' | 'image'>(
    book.documentBackgroundMode || 'default'
  );
  const [documentBackgroundColor, setDocumentBackgroundColor] = useState<string>(
    book.documentBackgroundColor || '#FCFAF6'
  );
  const [documentBackgroundImage, setDocumentBackgroundImage] = useState<string | undefined>(
    book.documentBackgroundImage
  );
  const [isUploadingBg, setIsUploadingBg] = useState<boolean>(false);

  if (!isOpen) return null;

  // Active chapter safe check
  const activeChapterIndex = Math.min(Math.max(0, selectedChapIdx), Math.max(0, chapters.length - 1));
  const activeChapter = chapters[activeChapterIndex] || chapters[0];

  // Calculated pages count with current settings
  const compiledPages = compileBookToPages({
    ...book,
    title,
    subtitle,
    chapters,
    characters,
    targetPages,
    textDensity,
    wordsPerPage: customWordsPerPage,
  });

  const handleUpdateParagraph = (pIdx: number, val: string) => {
    const updated = [...chapters];
    updated[activeChapterIndex].paragraphs[pIdx] = val;
    setChapters(updated);
  };

  const handleAddParagraph = () => {
    const updated = [...chapters];
    updated[activeChapterIndex].paragraphs.push('Nouveau paragraphe rédigé...');
    setChapters(updated);
  };

  const handleDeleteParagraph = (pIdx: number) => {
    const updated = [...chapters];
    updated[activeChapterIndex].paragraphs.splice(pIdx, 1);
    setChapters(updated);
  };

  // Chapter Management (Add, Delete, Reorder)
  const handleAddChapter = () => {
    const newNumber = chapters.length + 1;
    const newChapter: Chapter = {
      id: `chap-${Date.now()}`,
      number: newNumber,
      title: `Nouveau Chapitre ${newNumber}`,
      epigraph: `« Un nouveau pas vers l'horizon inconnu. »`,
      paragraphs: [
        `Une nouvelle étape commence ici, apportant son lot d'interrogations et de découvertes inattendues.`,
        `Le périple se poursuit avec une intensité renouvelée.`
      ],
      scenes: []
    };
    const updated = [...chapters, newChapter];
    setChapters(updated);
    setSelectedChapIdx(updated.length - 1);
  };

  const handleDeleteChapter = (idxToDelete: number) => {
    if (chapters.length <= 1) {
      setEditorMessage('Un livre doit comporter au moins un chapitre.');
      return;
    }
    if (confirmDeleteChapIdx !== idxToDelete) {
      setConfirmDeleteChapIdx(idxToDelete);
      return;
    }
    const updated = chapters.filter((_, idx) => idx !== idxToDelete).map((ch, idx) => ({
      ...ch,
      number: idx + 1
    }));
    setChapters(updated);
    setConfirmDeleteChapIdx(null);
    setSelectedChapIdx(Math.max(0, idxToDelete - 1));
  };

  const handleMoveChapter = (idx: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= chapters.length) return;

    const updated = [...chapters];
    const temp = updated[idx];
    updated[idx] = updated[targetIdx];
    updated[targetIdx] = temp;

    // Renumber
    const renumbered = updated.map((ch, i) => ({
      ...ch,
      number: i + 1
    }));

    setChapters(renumbered);
    setSelectedChapIdx(targetIdx);
  };

  // Regenerate individual scene illustration via hybrid Nano Banana + AI Horde pipeline
  const handleRegenerateScene = async (scene: VisualScene) => {
    setRegeneratingSceneId(scene.id);
    setEditorMessage('Préparation de l’illustration ciblée sur ce passage...');
    try {
      const characterDetails = characters
        .map((c) => `${c.name}: ${c.appearance}, vêtements: ${c.clothing}`)
        .join('. ');

      const activeChapter = chapters[activeChapterIndex];
      const paraIdx =
        typeof scene.paragraphIndex === 'number' &&
        scene.paragraphIndex >= 0 &&
        scene.paragraphIndex < (activeChapter?.paragraphs || []).length
          ? scene.paragraphIndex
          : 0;
      const targetedPassage = (activeChapter?.paragraphs?.[paraIdx] || '').slice(0, 1400);

      const fullPrompt = `${targetedPassage || scene.imagePrompt || scene.actions || ''}`.trim();

      const imageUrl = await generateAiHordeImageDataUrl(fullPrompt, {
        style: 'realiste',
        maxWidth: 800,
        maxHeight: 600,
        subject: title || book.title,
        sectionTitle: activeChapter ? `Chapitre ${activeChapter.number} : ${activeChapter.title}` : undefined,
        passageContext: targetedPassage,
        characterDetails,
        bookType: book.type,
        aspectRatio: '4:3',
        onStatus: (msg) => setEditorMessage(msg),
      });

      const updatedChaps = [...chapters];
      const sceneInChap = updatedChaps[activeChapterIndex]?.scenes?.find((s) => s.id === scene.id);
      if (sceneInChap) {
        sceneInChap.imageUrl = imageUrl;
        setChapters(updatedChaps);
      }
      setEditorMessage('Illustration mise à jour avec succès.');
    } catch (err: any) {
      setEditorMessage(`Erreur de régénération : ${err.message || 'Service indisponible'}`);
    } finally {
      setRegeneratingSceneId(null);
    }
  };

  const handleRecalculatePagination = () => {
    setRecalculatingSuccess(true);
    setTimeout(() => setRecalculatingSuccess(false), 2000);
  };

  const handleBackgroundFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingBg(true);
    try {
      const dataUrl = await processUploadedDocumentBackgroundFile(file);
      setDocumentBackgroundImage(dataUrl);
      setDocumentBackgroundMode('image');
      setEditorMessage("Image d'arrière-plan chargée pour les pages du livre.");
    } catch (err: any) {
      setEditorMessage(err?.message || "Impossible de charger cette image d'arrière-plan.");
    } finally {
      setIsUploadingBg(false);
      e.target.value = '';
    }
  };

  const handleSave = () => {
    const nextBook: Book = {
      ...book,
      title,
      subtitle,
      authorName: authorName.trim() || undefined,
      documentBackgroundMode,
      documentBackgroundColor: documentBackgroundMode === 'color' ? documentBackgroundColor : undefined,
      documentBackgroundImage: documentBackgroundMode === 'image' ? documentBackgroundImage : undefined,
      chapters,
      characters,
      targetChapters: chapters.length,
      targetPages,
      textDensity,
      wordsPerPage: customWordsPerPage,
      totalPagesActual: compiledPages.length,
      updatedAt: new Date().toISOString(),
    };
    const finalBook =
      nextBook.enableImages && nextBook.illustrationMode !== 'none'
        ? assignIllustrationSlotsToBook(nextBook)
        : nextBook;
    onSave(finalBook);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto text-slate-100 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-950 border-b border-slate-800 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-white flex items-center space-x-2 min-w-0">
              <BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="truncate">Studio d'édition & personnalisation ALIAS</span>
            </h2>
            <p className="text-xs text-slate-400 break-words">
              Modifiez le texte, ajoutez ou supprimez des chapitres, ajustez la pagination ({compiledPages.length} pages calculées)
            </p>
          </div>
          <div className="flex items-center space-x-2 shrink-0 ml-auto">
            <button
              onClick={handleSave}
              className="px-3.5 sm:px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md flex items-center space-x-1.5 transition-colors whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Sauvegarder</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Editor Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {editorMessage && (
            <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="min-w-0 break-words">{editorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditorMessage(null)}
                className="text-amber-300 hover:text-white font-semibold ml-2 shrink-0"
              >
                OK
              </button>
            </div>
          )}

          {/* Metadata Section */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-2xl bg-slate-950 border border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Titre de l'e-book</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Sous-titre</label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">Nom de l'auteur</label>
              <input
                type="text"
                placeholder="ex: Prénom Nom (optionnel)"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Document Background Control */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
                <Palette className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Arrière-plan du document (pages)</span>
              </div>
              <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 gap-0.5">
                {(['default', 'color', 'image'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDocumentBackgroundMode(m)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      documentBackgroundMode === m ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {m === 'default' ? 'Par défaut' : m === 'color' ? 'Couleur' : 'Image'}
                  </button>
                ))}
              </div>
            </div>

            {documentBackgroundMode === 'color' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {DOCUMENT_BG_COLOR_PRESETS.map((sw) => {
                  const active = documentBackgroundColor.toUpperCase() === sw.hex.toUpperCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setDocumentBackgroundColor(sw.hex)}
                      title={sw.label}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                        active ? 'border-amber-400 bg-slate-800 text-white' : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full border border-slate-400/40" style={{ backgroundColor: sw.hex }} />
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
                <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="color"
                    value={documentBackgroundColor}
                    onChange={(e) => setDocumentBackgroundColor(e.target.value.toUpperCase())}
                    className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                  />
                  <span className="font-mono">{documentBackgroundColor}</span>
                </label>
                <span
                  className="ml-auto px-2.5 py-1 rounded-lg text-[11px] font-serif border border-slate-700"
                  style={{
                    backgroundColor: documentBackgroundColor,
                    color: isDarkBackgroundColor(documentBackgroundColor) ? '#F8FAFC' : '#0F172A',
                  }}
                >
                  Aperçu lisible
                </span>
              </div>
            )}

            {documentBackgroundMode === 'image' && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-400">
                  {documentBackgroundImage ? 'Image prête pour les pages et l’export PDF.' : 'Importez une image (JPG, PNG, WebP).'}
                </span>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer inline-flex items-center gap-1.5">
                    <input type="file" accept="image/*" onChange={handleBackgroundFileUpload} className="hidden" />
                    <Upload className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{isUploadingBg ? 'Chargement...' : documentBackgroundImage ? 'Remplacer' : 'Importer une image'}</span>
                  </label>
                  {documentBackgroundImage && (
                    <button
                      type="button"
                      onClick={() => setDocumentBackgroundImage(undefined)}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 text-xs font-semibold"
                    >
                      Retirer
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Pagination & Structure Settings Control */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-800">
              <div className="flex items-center space-x-2 min-w-0">
                <Sliders className="w-4 h-4 text-indigo-400 shrink-0" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider leading-tight">
                  Structure & Pagination personnalisée
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400 font-mono break-words">
                  {chapters.length} chapitres • {targetPages} pages demandées ({compiledPages.length} pages réelles)
                </span>
                <button
                  type="button"
                  onClick={handleRecalculatePagination}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-[11px] font-semibold transition-all flex items-center space-x-1 shrink-0"
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span>{recalculatingSuccess ? 'Pagination à jour !' : 'Recalculer la pagination'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Objectif total de pages</label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={targetPages}
                  onChange={(e) => setTargetPages(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Densité de texte</label>
                <select
                  value={textDensity}
                  onChange={(e) => setTextDensity(e.target.value as TextDensity)}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                >
                  <option value="courte">Court (~200 mots/p.)</option>
                  <option value="moyenne">Moyen (~275 mots/p.)</option>
                  <option value="bien_remplie">Développé (~330 mots/p.)</option>
                  <option value="personnalisee">Sur mesure</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Mots / page (si personnalisé)</label>
                <input
                  type="number"
                  min="80"
                  max="800"
                  disabled={textDensity !== 'personnalisee'}
                  value={customWordsPerPage}
                  onChange={(e) => setCustomWordsPerPage(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono disabled:opacity-40"
                />
              </div>
            </div>
          </div>

          {/* Chapter Selector & Management Bar */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center space-x-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <span>Chapitres ({chapters.length})</span>
              </h3>
              <button
                type="button"
                onClick={handleAddChapter}
                className="px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center space-x-1 shadow-sm transition-all shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Ajouter un chapitre</span>
              </button>
            </div>

            <div className="flex space-x-2 overflow-x-auto pb-2 border-b border-slate-800">
              {chapters.map((chap, idx) => (
                <button
                  key={chap.id || idx}
                  onClick={() => setSelectedChapIdx(idx)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold shrink-0 transition-all flex items-center space-x-1.5 ${
                    activeChapterIndex === idx
                      ? 'bg-indigo-600 text-white shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  <span>Ch. {chap.number} : {chap.title.slice(0, 16)}...</span>
                </button>
              ))}
            </div>
          </div>

          {/* Current Chapter Editor & Reordering */}
          {activeChapter && (
            <div className="space-y-5 p-4 rounded-2xl bg-slate-950/80 border border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                    Chapitre {activeChapter.number} sur {chapters.length}
                  </span>
                  <input
                    type="text"
                    value={activeChapter.title}
                    onChange={(e) => {
                      const updated = [...chapters];
                      updated[activeChapterIndex].title = e.target.value;
                      setChapters(updated);
                    }}
                    className="mt-1 w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-bold text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Chapter Reorder & Delete actions */}
                <div className="flex items-center space-x-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={activeChapterIndex === 0}
                    onClick={() => handleMoveChapter(activeChapterIndex, 'up')}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30"
                    title="Monter ce chapitre"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={activeChapterIndex === chapters.length - 1}
                    onClick={() => handleMoveChapter(activeChapterIndex, 'down')}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-30"
                    title="Descendre ce chapitre"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteChapter(activeChapterIndex)}
                    className={`px-2.5 py-1.5 rounded-lg border transition-colors text-xs font-medium flex items-center gap-1 ${
                      confirmDeleteChapIdx === activeChapterIndex
                        ? 'bg-rose-600 text-white border-rose-500'
                        : 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/20'
                    }`}
                    title="Supprimer ce chapitre"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {confirmDeleteChapIdx === activeChapterIndex && <span>Confirmer</span>}
                  </button>
                </div>
              </div>

              {/* Epigraph */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Épigraphe / Citation</label>
                <input
                  type="text"
                  value={activeChapter.epigraph || ''}
                  onChange={(e) => {
                    const updated = [...chapters];
                    updated[activeChapterIndex].epigraph = e.target.value;
                    setChapters(updated);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs italic text-slate-300 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Paragraphs and Inline Scenes */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  <span>Paragraphes ({activeChapter.paragraphs?.length || 0})</span>
                  <span>Modifiable en direct</span>
                </div>

                {activeChapter.paragraphs?.map((para, pIdx) => {
                  const matchingScene = activeChapter.scenes?.find((s) => s.paragraphIndex === pIdx);

                  return (
                    <div key={pIdx} className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="font-semibold text-white">Paragraphe {pIdx + 1}</span>
                        <div className="flex flex-wrap items-center gap-2">
                          {matchingScene && (
                            <span className="text-indigo-400 font-medium flex items-center space-x-1">
                              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>Scène #{matchingScene.sceneNumber} liée</span>
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteParagraph(pIdx)}
                            className="text-red-400 hover:text-red-300 text-[11px]"
                          >
                            Supprimer
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={3}
                        value={para}
                        onChange={(e) => handleUpdateParagraph(pIdx, e.target.value)}
                        className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 leading-relaxed"
                      />

                      {/* Scene card if attached */}
                      {matchingScene && (
                        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center gap-3 min-w-0">
                          <div className="w-24 h-24 rounded-lg overflow-hidden shrink-0 bg-slate-900 border border-slate-700 relative">
                            {matchingScene.imageUrl ? (
                              <img
                                src={matchingScene.imageUrl}
                                alt="Illustration"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-500">Pas d'image</div>
                            )}
                          </div>
                          <div className="flex-1 w-full min-w-0 text-xs space-y-1">
                            <div className="font-semibold text-white truncate">
                              Action: {matchingScene.actions}
                            </div>
                            <div className="text-slate-400 line-clamp-2 text-[11px] break-words">
                              Lieu: {matchingScene.location} • Atmosphère: {matchingScene.atmosphere}
                            </div>
                            <div className="pt-1">
                              <button
                                type="button"
                                disabled={regeneratingSceneId === matchingScene.id}
                                onClick={() => handleRegenerateScene(matchingScene)}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-[11px] font-medium transition-all inline-flex items-center justify-center space-x-1.5 disabled:opacity-50 max-w-full text-center leading-snug"
                              >
                                <RefreshCw className={`w-3 h-3 shrink-0 ${regeneratingSceneId === matchingScene.id ? 'animate-spin' : ''}`} />
                                <span>{regeneratingSceneId === matchingScene.id ? 'Régénération...' : 'Régénérer cette illustration'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={handleAddParagraph}
                  className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-700 hover:border-indigo-500 text-slate-400 hover:text-white text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors text-center leading-snug"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Ajouter un paragraphe à ce chapitre</span>
                </button>
              </div>
            </div>
          )}

          {/* Character Sheets consistency inspector */}
          <div className="pt-4 border-t border-slate-800">
            <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center space-x-2">
              <Users className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Cohérence des Personnages (Fiches visuelles stables)</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {characters.map((char, cIdx) => (
                <div key={char.id || cIdx} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-2 min-w-0 overflow-hidden">
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={char.name}
                      onChange={(e) => {
                        const updated = [...characters];
                        updated[cIdx].name = e.target.value;
                        setCharacters(updated);
                      }}
                      className="w-full min-w-0 font-bold text-white text-sm bg-slate-900 px-2 py-1 rounded border border-slate-700"
                    />
                    <input
                      type="text"
                      value={char.role}
                      onChange={(e) => {
                        const updated = [...characters];
                        updated[cIdx].role = e.target.value;
                        setCharacters(updated);
                      }}
                      className="w-full min-w-0 text-indigo-400 text-xs bg-slate-900 px-2 py-1 rounded border border-slate-700 min-[380px]:text-right"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase">Apparence physique</span>
                    <textarea
                      rows={2}
                      value={char.appearance}
                      onChange={(e) => {
                        const updated = [...characters];
                        updated[cIdx].appearance = e.target.value;
                        setCharacters(updated);
                      }}
                      className="w-full mt-0.5 p-1.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-300"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase">Tenue vestimentaire</span>
                    <input
                      type="text"
                      value={char.clothing}
                      onChange={(e) => {
                        const updated = [...characters];
                        updated[cIdx].clothing = e.target.value;
                        setCharacters(updated);
                      }}
                      className="w-full mt-0.5 p-1.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-300"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
