import React, { useState, useEffect } from 'react';
import { Book } from '../types/book';

interface BookCoverThumbProps {
  book: Pick<Book, 'title' | 'subtitle' | 'type' | 'coverImage' | 'language' | 'coverColor' | 'coverBrief'>;
  className?: string;
  compact?: boolean;
}

const DOMAIN_PALETTES: Record<string, { bg: string; accent: string; ring: string }> = {
  religieux: {
    bg: 'from-[#0a192f] via-[#13294b] to-[#081020]',
    accent: 'text-amber-300',
    ring: 'border-amber-400/25',
  },
  motivation: {
    bg: 'from-[#17122b] via-[#271d4f] to-[#0c0a1a]',
    accent: 'text-indigo-300',
    ring: 'border-indigo-400/25',
  },
  professionnel: {
    bg: 'from-[#0c1a24] via-[#142c3d] to-[#070f16]',
    accent: 'text-sky-300',
    ring: 'border-sky-400/25',
  },
  guide: {
    bg: 'from-[#0d1f1c] via-[#15362f] to-[#071210]',
    accent: 'text-emerald-300',
    ring: 'border-emerald-400/25',
  },
  scolaire: {
    bg: 'from-[#111827] via-[#1e293b] to-[#090d16]',
    accent: 'text-blue-300',
    ring: 'border-blue-400/25',
  },
  roman: {
    bg: 'from-[#1c1018] via-[#311827] to-[#0e070c]',
    accent: 'text-rose-200',
    ring: 'border-rose-300/25',
  },
  expose: {
    bg: 'from-[#0b1f29] via-[#13384a] to-[#061118]',
    accent: 'text-cyan-300',
    ring: 'border-cyan-400/25',
  },
  remede: {
    bg: 'from-[#071f1a] via-[#113d32] to-[#04110e]',
    accent: 'text-teal-300',
    ring: 'border-teal-400/25',
  },
  entretien_physique: {
    bg: 'from-[#1a130b] via-[#2f1e10] to-[#0c0805]',
    accent: 'text-amber-300',
    ring: 'border-amber-400/25',
  },
  formation: {
    bg: 'from-[#0f172a] via-[#1e2952] to-[#070b18]',
    accent: 'text-indigo-300',
    ring: 'border-indigo-400/25',
  },
  autre: {
    bg: 'from-[#141724] via-[#1e2438] to-[#090b12]',
    accent: 'text-slate-300',
    ring: 'border-slate-400/25',
  },
};

export const BookCoverThumb: React.FC<BookCoverThumbProps> = ({
  book,
  className = '',
  compact = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [book.coverImage]);

  const palette = DOMAIN_PALETTES[book.type] || DOMAIN_PALETTES.motivation;
  const userColor = book.coverColor || book.coverBrief?.palette_dominante?.[0];

  if (book.coverImage && !imgFailed) {
    return (
      <img
        src={book.coverImage}
        alt={book.title}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full ${userColor ? '' : `bg-gradient-to-br ${palette.bg}`} relative flex flex-col justify-center ${
        compact ? 'p-2' : 'p-4'
      } overflow-hidden select-none ${className}`}
      style={
        userColor
          ? { background: `radial-gradient(circle at 30% 25%, ${userColor}, #070b16 90%)` }
          : undefined
      }
    >
      {/* Clean commercial hairline frame */}
      <div className={`absolute inset-2 rounded-lg border ${palette.ring} pointer-events-none`} />

      {/* Centered commercial title & optional subtitle only */}
      <div className="relative z-10 my-auto text-center px-1.5 space-y-1.5 min-w-0 w-full overflow-hidden">
        <div
          className={`font-serif font-bold text-white leading-tight line-clamp-4 break-anywhere ${
            compact ? 'text-[9px]' : 'text-xs sm:text-sm'
          }`}
        >
          {book.title}
        </div>
        {!compact && book.subtitle && (
          <div className={`text-[9px] font-serif italic line-clamp-2 opacity-85 break-anywhere ${palette.accent}`}>
            {book.subtitle}
          </div>
        )}
      </div>
    </div>
  );
};
