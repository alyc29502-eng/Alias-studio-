import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  Volume2,
  Square,
  Copy,
  Check,
  Sparkles,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { Book } from '../types/book';
import {
  buildPromoVoiceover10s,
  estimateVoiceoverDuration,
  generateAiPromoVoiceover10s,
} from '../utils/bookExtras';
import { useAppSettings } from '../context/AppSettingsContext';
import { speakTextSmart, stopAllSpeech } from '../utils/speechPlayback';

interface PromoVoiceoverBoxProps {
  book: Book;
  onUpdateBook?: (updatedBook: Book) => void;
  compact?: boolean;
}

export const PromoVoiceoverBox: React.FC<PromoVoiceoverBoxProps> = ({
  book,
  onUpdateBook,
  compact = false,
}) => {
  const { settings, resolveAudioBcp47 } = useAppSettings();
  const [draft, setDraft] = useState<string>(
    () => book.promoVoiceover10s?.trim() || buildPromoVoiceover10s(book)
  );
  const [copied, setCopied] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const audioAbortRef = useRef<AbortController | null>(null);
  const isDirtyRef = useRef(false);

  useEffect(() => {
    setDraft(book.promoVoiceover10s?.trim() || buildPromoVoiceover10s(book));
    isDirtyRef.current = false;
    setCopied(false);
    setStatusMsg(null);
    setErrorMsg(null);
    stopAllSpeech(audioAbortRef);
    setIsAudioLoading(false);
    setIsAudioPlaying(false);
  }, [book.id]);

  useEffect(() => {
    const incoming = book.promoVoiceover10s?.trim();
    if (incoming && incoming !== draft.trim()) {
      setDraft(incoming);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.promoVoiceover10s]);

  useEffect(() => {
    if (!onUpdateBook || !isDirtyRef.current) return;
    const clean = draft.trim();
    if (!clean || clean === (book.promoVoiceover10s || '').trim()) return;
    const timer = setTimeout(() => {
      isDirtyRef.current = false;
      onUpdateBook({
        ...book,
        promoVoiceover10s: clean,
        updatedAt: new Date().toISOString(),
      });
    }, 450);
    return () => clearTimeout(timer);
  }, [draft, book, onUpdateBook]);

  useEffect(() => {
    return () => {
      stopAllSpeech(audioAbortRef);
    };
  }, []);

  const persistDraft = (nextText: string, notice?: string) => {
    const clean = nextText.trim();
    if (!clean) return;
    if (onUpdateBook && clean !== (book.promoVoiceover10s || '').trim()) {
      onUpdateBook({
        ...book,
        promoVoiceover10s: clean,
        updatedAt: new Date().toISOString(),
      });
    }
    if (notice) {
      setStatusMsg(notice);
      setErrorMsg(null);
    }
  };

  const handleCopy = async () => {
    const textToCopy = draft.trim() || buildPromoVoiceover10s(book);
    persistDraft(textToCopy);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setStatusMsg('Texte de la voix off copié et prêt pour votre montage.');
      setErrorMsg(null);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setErrorMsg('Impossible de copier automatiquement. Sélectionnez le texte puis copiez-le.');
    }
  };

  const handleReset = () => {
    stopAllSpeech(audioAbortRef);
    setIsAudioLoading(false);
    setIsAudioPlaying(false);
    const fresh = buildPromoVoiceover10s(book);
    setDraft(fresh);
    persistDraft(fresh, 'Script par défaut rétabli (~10 s).');
  };

  const handleGenerateAi = async () => {
    try {
      setIsGenerating(true);
      setErrorMsg(null);
      setStatusMsg(null);
      stopAllSpeech(audioAbortRef);
      setIsAudioLoading(false);
      setIsAudioPlaying(false);
      const generated = await generateAiPromoVoiceover10s(book);
      setDraft(generated);
      persistDraft(generated, 'Nouvelle voix off publicitaire enregistrée pour ce livre.');
    } catch (err: any) {
      setErrorMsg(
        err?.message || 'Impossible de générer une nouvelle version pour le moment.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleAudio = () => {
    if (isAudioLoading || isAudioPlaying) {
      stopAllSpeech(audioAbortRef);
      setIsAudioLoading(false);
      setIsAudioPlaying(false);
      return;
    }
    const textToRead = draft.trim() || buildPromoVoiceover10s(book);
    if (!textToRead) return;
    setErrorMsg(null);
    void speakTextSmart({
      text: textToRead,
      bcp47: resolveAudioBcp47(book.language),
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
      onEnd: () => {
        setIsAudioLoading(false);
        setIsAudioPlaying(false);
      },
      onError: () => {
        setIsAudioLoading(false);
        setIsAudioPlaying(false);
        setErrorMsg('Lecture audio indisponible pour le moment. Réessayez.');
      },
    });
  };

  const { words, seconds } = estimateVoiceoverDuration(draft);
  const isIdealDuration = seconds >= 7 && seconds <= 13;

  return (
    <div
      className={`${
        compact ? 'p-3.5 rounded-2xl' : 'p-4 rounded-2xl'
      } bg-slate-950 border border-rose-500/30 space-y-2.5 text-left min-w-0`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 flex items-center justify-center shrink-0">
            <Mic className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-white leading-tight break-words">
              Voix off publicitaire (~10 s)
            </h3>
            <p className="text-[11px] text-slate-400 leading-tight break-words">
              Script court pour vidéo / Reel avec appel vers le lien en bio
            </p>
          </div>
        </div>

        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${
            isIdealDuration
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          ~{seconds} s · {words} mots
        </span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => {
          isDirtyRef.current = true;
          setDraft(e.target.value);
          if (statusMsg) setStatusMsg(null);
        }}
        onBlur={() => {
          if (isDirtyRef.current) {
            isDirtyRef.current = false;
            persistDraft(draft);
          }
        }}
        rows={compact ? 4 : 3}
        aria-label="Texte de la voix off publicitaire de 10 secondes"
        className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2.5 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-rose-500/60 resize-y"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleAudio}
          className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
            isAudioLoading || isAudioPlaying
              ? 'bg-rose-600 hover:bg-rose-500 text-white'
              : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100'
          }`}
        >
          {isAudioLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Chargement...</span>
            </>
          ) : isAudioPlaying ? (
            <>
              <Square className="w-3 h-3 fill-current shrink-0" />
              <span>Arrêter</span>
            </>
          ) : (
            <>
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span>Écouter</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>Copié !</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span>Copier</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleGenerateAi}
          disabled={isGenerating}
          className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 hover:text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Création...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              <span>Nouvelle version IA</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleReset}
          className="px-2.5 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
          title="Réinitialiser le script"
        >
          <RotateCcw className="w-3 h-3 shrink-0" />
          <span>Réinitialiser</span>
        </button>
      </div>

      {statusMsg && (
        <p className="text-[11px] text-emerald-300 break-words">{statusMsg}</p>
      )}
      {errorMsg && (
        <p className="text-[11px] text-rose-300 break-words">{errorMsg}</p>
      )}
    </div>
  );
};
