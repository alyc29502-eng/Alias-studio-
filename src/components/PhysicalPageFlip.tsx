import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BookPage } from '../types/book';
import { BookmarkCheck, BookOpen, ExternalLink, Heart, ShoppingBag } from 'lucide-react';
import { sanitizeStoreUrl } from '../utils/storeCta';
import { getDocumentThemePalette } from '../utils/documentBackground';

interface PhysicalPageFlipProps {
  pages: BookPage[];
  currentPage: number;
  onPageChange: (newPage: number) => void;
  theme: 'document' | 'sepia' | 'light' | 'dark' | 'oled';
  fontSize: number;
  bookmarks: number[];
  bookTitle: string;
  subtitle?: string;
  coverColor?: string;
  coverMode?: 'auto' | 'import';
  documentBackgroundMode?: 'default' | 'color' | 'image';
  documentBackgroundColor?: string;
  documentBackgroundImage?: string;
  isVerbatimUserText?: boolean;
}

const SafeReaderImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}> = ({ src, alt, className = '', fallback = null }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

function renderInlineEmphasis(text: string, isDarkTheme: boolean): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong
          key={idx}
          className={isDarkTheme ? 'font-bold text-indigo-300' : 'font-bold text-indigo-900'}
        >
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

function renderFormattedBlock(
  para: string,
  isFirstDropCap: boolean,
  isDarkTheme: boolean
): React.ReactNode {
  const trimmed = (para || '').trim();
  if (!trimmed) return null;

  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {lines.map((line, lIdx) => {
        const hasArabic = /[\u0600-\u06FF]/.test(line);

        if (line.startsWith('### ')) {
          const heading = line.replace(/^###\s*/, '').trim();
          return (
            <h3
              key={lIdx}
              className={`text-sm sm:text-[15px] font-serif font-bold mt-1.5 mb-0.5 pb-0.5 border-b break-words ${
                isDarkTheme
                  ? 'text-indigo-300 border-indigo-500/20'
                  : 'text-indigo-950 border-indigo-900/15'
              }`}
            >
              {heading}
            </h3>
          );
        }

        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={lIdx} className="flex items-start gap-2 pl-2 min-w-0">
              <span className={isDarkTheme ? 'text-indigo-400 mt-0.5 text-xs shrink-0' : 'text-indigo-700 mt-0.5 text-xs shrink-0'}>•</span>
              <span className="leading-[1.52] flex-1 min-w-0 text-justify break-words">
                {renderInlineEmphasis(line.replace(/^[\-\*]\s*/, ''), isDarkTheme)}
              </span>
            </div>
          );
        }

        if (hasArabic) {
          return (
            <div
              key={lIdx}
              dir="rtl"
              style={{ fontFamily: '"Amiri", "Noto Naskh Arabic", serif' }}
              className={`my-2 px-3.5 py-2.5 rounded-xl border text-right text-lg sm:text-xl leading-loose break-words overflow-x-auto max-w-full ${
                isDarkTheme
                  ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                  : 'bg-amber-50 border-amber-800/20 text-[#2a1f10]'
              }`}
            >
              {line.replace(/\*\*/g, '')}
            </div>
          );
        }

        const isFormulaCard =
          line.length <= 120 &&
          /[=≈→⇌√ΔΣωλνπΩ₀-₉⁻⁺]/.test(line) &&
          (/[A-Za-zα-ωΑ-ΩΔΣΩ]\s*[=≈→⇌]\s*/.test(line) || /[₀-₉⁰-⁹⁻⁺]/.test(line)) &&
          line.split(/\s+/).length <= 14 &&
          !/^[A-ZÉÈÀ][a-zàâéèêîôûùç]+,/.test(line);

        if (isFormulaCard) {
          return (
            <div
              key={lIdx}
              className={`my-2 px-3.5 py-2 rounded-lg border text-center font-mono text-xs sm:text-sm tracking-wide break-anywhere overflow-x-auto max-w-full ${
                isDarkTheme
                  ? 'bg-indigo-950/60 border-indigo-500/35 text-indigo-100'
                  : 'bg-slate-50 border-indigo-200 text-slate-900'
              }`}
            >
              {renderInlineEmphasis(line, isDarkTheme)}
            </div>
          );
        }

        const applyDropCap = isFirstDropCap && lIdx === 0 && line.length > 40;
        return (
          <p key={lIdx} className="leading-[1.54] text-justify break-words">
            {applyDropCap ? (
              <>
                <span
                  className={`float-left text-3xl sm:text-4xl font-bold leading-none mr-2 mt-0.5 font-serif ${
                    isDarkTheme ? 'text-indigo-400' : 'text-indigo-800'
                  }`}
                >
                  {line.charAt(0)}
                </span>
                {renderInlineEmphasis(line.slice(1), isDarkTheme)}
              </>
            ) : (
              renderInlineEmphasis(line, isDarkTheme)
            )}
          </p>
        );
      })}
    </div>
  );
}

function renderAliasVerbatimBlock(
  para: string,
  isFirstParagraphOfChapter: boolean,
  isDarkTheme: boolean
): React.ReactNode {
  if (!para) return null;
  const isRtl = /^\s*[\u0600-\u06FF]/.test(para);
  const firstChar = para.charAt(0);
  const applyDropCap =
    !isRtl &&
    isFirstParagraphOfChapter &&
    para.trim().length > 40 &&
    /\p{L}/u.test(firstChar);

  return (
    <p
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`leading-[1.6] font-serif whitespace-pre-wrap break-anywhere ${
        isRtl ? 'text-right' : 'text-justify'
      } ${!isFirstParagraphOfChapter && !isRtl ? 'indent-5' : ''}`}
    >
      {applyDropCap ? (
        <>
          <span
            className={`float-left text-3xl sm:text-4xl font-bold leading-none mr-2 mt-0.5 font-serif ${
              isDarkTheme ? 'text-indigo-400' : 'text-indigo-800'
            }`}
          >
            {firstChar}
          </span>
          {para.slice(1)}
        </>
      ) : (
        para
      )}
    </p>
  );
}

export const PhysicalPageFlip: React.FC<PhysicalPageFlipProps> = ({
  pages,
  currentPage,
  onPageChange,
  theme,
  fontSize,
  bookmarks,
  bookTitle,
  subtitle,
  coverColor,
  coverMode,
  documentBackgroundMode,
  documentBackgroundColor,
  documentBackgroundImage,
  isVerbatimUserText,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const prevPageRef = useRef<number>(currentPage);
  const [turnDirection, setTurnDirection] = useState<1 | -1>(1);
  const [flipCounter, setFlipCounter] = useState<number>(0);

  useEffect(() => {
    if (currentPage !== prevPageRef.current) {
      setTurnDirection(currentPage > prevPageRef.current ? 1 : -1);
      setFlipCounter((c) => c + 1);
      prevPageRef.current = currentPage;
    }
  }, [currentPage]);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 900);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const docPalette = getDocumentThemePalette({
    documentBackgroundMode,
    documentBackgroundColor,
    documentBackgroundImage,
  });
  const useCustomDocumentTheme = theme === 'document' && docPalette.hasCustomBg;
  const isDarkTheme =
    theme === 'dark' || theme === 'oled' || (useCustomDocumentTheme && docPalette.isDark);

  const themeClasses = {
    document: {
      page: docPalette.isDark ? 'text-slate-100' : 'text-slate-900',
      border: docPalette.isDark ? 'border-slate-700/70' : 'border-slate-300/80',
      shadow: docPalette.isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(50, 35, 20, 0.16)',
      font: 'font-serif',
      headerBorder: docPalette.isDark ? 'border-slate-600/50' : 'border-slate-900/15',
      paperTexture: 'none',
    },
    sepia: {
      page: 'bg-[#fbf4e4] text-[#2c2214]',
      border: 'border-[#ebd8ba]',
      shadow: 'rgba(50, 35, 20, 0.22)',
      font: 'font-serif',
      headerBorder: 'border-[#2c2214]/15',
      paperTexture: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.12) 0%, transparent 100%)',
    },
    light: {
      page: 'bg-[#ffffff] text-[#0f172a]',
      border: 'border-[#e2e8f0]',
      shadow: 'rgba(0, 0, 0, 0.1)',
      font: 'font-serif',
      headerBorder: 'border-slate-200',
      paperTexture: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.5) 0%, transparent 100%)',
    },
    dark: {
      page: 'bg-[#131b2e] text-[#e2e8f0]',
      border: 'border-[#1e293b]',
      shadow: 'rgba(0, 0, 0, 0.7)',
      font: 'font-sans',
      headerBorder: 'border-slate-700/60',
      paperTexture: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.03) 0%, transparent 100%)',
    },
    oled: {
      page: 'bg-[#09090b] text-[#d4d4d8]',
      border: 'border-[#27272a]',
      shadow: 'rgba(0, 0, 0, 0.9)',
      font: 'font-sans',
      headerBorder: 'border-zinc-800',
      paperTexture: 'none',
    },
  }[theme === 'document' && !useCustomDocumentTheme ? 'sepia' : theme];

  // Normalized 2-page spread indexing (zero odd/even freeze!)
  // Page 0 (cover) -> shown solo on right side (left=-1, right=0)
  // Page >= 1 -> odd left page (1, 3, 5...), even right page (2, 4, 6...)
  const leftPageIndex = isMobile
    ? currentPage
    : currentPage === 0
    ? -1
    : currentPage % 2 === 1
    ? currentPage
    : currentPage - 1;

  const rightPageIndex = isMobile
    ? -1
    : currentPage === 0
    ? 0
    : leftPageIndex + 1;

  const handleTurnForward = () => {
    if (isMobile) {
      if (currentPage < pages.length - 1) onPageChange(currentPage + 1);
      return;
    }
    if (currentPage === 0 && pages.length > 1) {
      onPageChange(1);
    } else {
      const nextLeft = leftPageIndex + 2;
      if (nextLeft < pages.length) {
        onPageChange(nextLeft);
      }
    }
  };

  const handleTurnBackward = () => {
    if (isMobile) {
      if (currentPage > 0) onPageChange(currentPage - 1);
      return;
    }
    if (leftPageIndex <= 1) {
      onPageChange(0);
    } else {
      onPageChange(Math.max(1, leftPageIndex - 2));
    }
  };

  // Touch Swipe Handling (no competing keyboard listener here; handled in BookReader)
  const touchStartXRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = e.changedTouches[0].clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(diff) > 45) {
      if (diff < 0) {
        handleTurnForward();
      } else {
        handleTurnBackward();
      }
    }
  };

  const leftPage = leftPageIndex >= 0 ? pages[leftPageIndex] : undefined;
  const rightPage = rightPageIndex >= 0 && rightPageIndex < pages.length ? pages[rightPageIndex] : undefined;
  const activeMobilePage = pages[currentPage];
  const spreadKey = isMobile ? `m-${currentPage}` : `d-${leftPageIndex}-${rightPageIndex}`;

  const renderPageCard = (page: BookPage | undefined, side: 'left' | 'right' | 'single') => {
    if (!page) {
      return (
        <div
          className={`w-full h-full ${themeClasses.page} ${themeClasses.border} border p-8 flex flex-col items-center justify-center opacity-40 select-none`}
        >
          <BookOpen className="w-10 h-10 mb-2 opacity-50" />
          <div className="font-serif italic text-sm">
            {currentPage === 0 && side === 'left' ? 'Couverture' : "Fin de l'ouvrage"}
          </div>
        </div>
      );
    }

    const isBookmarked = bookmarks.includes(page.pageNumber);
    const isCover = page.type === 'cover';
    const applyCustomToThisPage = !isCover && useCustomDocumentTheme;
    const customPageBgColor =
      applyCustomToThisPage && docPalette.mode === 'color'
        ? docPalette.bgColor
        : applyCustomToThisPage && docPalette.mode === 'image'
        ? '#fcfaf6'
        : isCover && useCustomDocumentTheme
        ? '#fbf4e4'
        : undefined;

    return (
      <div
        className={`relative w-full h-full ${
          isCover && useCustomDocumentTheme ? 'bg-[#fbf4e4] text-[#2c2214]' : themeClasses.page
        } ${themeClasses.font} ${themeClasses.border} border flex flex-col justify-between p-4 sm:px-7 sm:py-5 select-text overflow-hidden min-w-0`}
        style={{
          boxShadow:
            side === 'left'
              ? `inset -18px 0 24px -10px ${themeClasses.shadow}, 0 10px 30px rgba(0,0,0,0.28)`
              : side === 'right'
              ? `inset 18px 0 24px -10px ${themeClasses.shadow}, 0 10px 30px rgba(0,0,0,0.28)`
              : `0 12px 35px rgba(0,0,0,0.45)`,
          backgroundImage: applyCustomToThisPage ? 'none' : themeClasses.paperTexture,
          backgroundColor: customPageBgColor,
          color: applyCustomToThisPage ? docPalette.textHex : undefined,
        }}
      >
        {applyCustomToThisPage && docPalette.mode === 'image' && docPalette.bgImage && (
          <>
            <img
              src={docPalette.bgImage}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none z-0"
            />
            <div className="absolute inset-0 bg-[#fcfaf6]/82 pointer-events-none z-0" />
          </>
        )}

        {isBookmarked && (
          <div className="absolute top-0 right-6 w-5 h-8 bg-amber-500 rounded-b shadow-md flex items-end justify-center pb-1 z-30">
            <BookmarkCheck className="w-3.5 h-3.5 text-white" />
          </div>
        )}

        {side === 'left' && (
          <div className="absolute right-0 top-0 bottom-0 w-7 bg-gradient-to-l from-black/20 via-black/5 to-transparent pointer-events-none z-10" />
        )}
        {side === 'right' && (
          <div className="absolute left-0 top-0 bottom-0 w-7 bg-gradient-to-r from-black/20 via-black/5 to-transparent pointer-events-none z-10" />
        )}

        {/* Running Header */}
        <div
          className={`relative z-10 flex items-center justify-between gap-2 text-[11px] uppercase tracking-widest opacity-65 pb-1.5 border-b ${themeClasses.headerBorder} select-none min-w-0`}
        >
          <span className="truncate min-w-0 flex-1 font-semibold">
            {isCover ? '' : page.chapterTitle || bookTitle}
          </span>
          <span className="font-mono tabular-nums shrink-0">{isCover ? '' : `p. ${page.pageNumber}`}</span>
        </div>

        {/* Main Content */}
        <div
          className="relative z-10 flex-1 min-w-0 my-2 flex flex-col justify-start overflow-y-auto overflow-x-hidden pr-1"
          onClick={(e) => {
            // Allow selecting text cleanly without accidental flips if user highlights text
            if (window.getSelection()?.toString()) {
              e.stopPropagation();
            }
          }}
        >
          {isCover && (
            <div className="flex flex-col items-center justify-between h-full py-4 text-center select-none min-w-0 w-full">
              {coverMode === 'import' && page.image ? (
                <div className="w-48 sm:w-60 max-w-full aspect-[1/1.42] rounded-xl overflow-hidden shadow-2xl border-2 border-amber-500/40 my-auto">
                  <SafeReaderImage
                    src={page.image.url}
                    alt={bookTitle}
                    className="w-full h-full object-cover"
                    fallback={
                      <div
                        className="w-full h-full flex flex-col items-center justify-center p-4 text-center"
                        style={{
                          background: `radial-gradient(circle at 50% 30%, ${coverColor || '#1e3a8a'}, #070b16 90%)`,
                        }}
                      >
                        <BookOpen className="w-8 h-8 text-amber-400/80 mb-2 shrink-0" />
                        <span className="font-serif text-xs font-bold text-amber-100/90 line-clamp-3 break-anywhere">
                          {bookTitle}
                        </span>
                      </div>
                    }
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-1 min-w-0 w-full px-1">
                    <h1 className="text-xl sm:text-3xl font-serif font-black tracking-wide leading-tight mt-1 text-current break-anywhere">
                      {bookTitle}
                    </h1>
                    {subtitle && (
                      <p className="text-xs sm:text-sm font-serif italic opacity-75 break-anywhere">
                        {subtitle}
                      </p>
                    )}
                  </div>

                  {page.image ? (
                    <div className="w-44 sm:w-56 max-w-full h-56 sm:h-60 rounded-xl overflow-hidden shadow-2xl border-2 border-amber-500/40 my-3 shrink-0">
                      <SafeReaderImage
                        src={page.image.url}
                        alt={bookTitle}
                        className="w-full h-full object-cover"
                        fallback={
                          <div
                            className="w-full h-full flex flex-col items-center justify-center p-4 text-center"
                            style={{
                              background: `radial-gradient(circle at 50% 30%, ${coverColor || '#1e3a8a'}, #070b16 90%)`,
                            }}
                          >
                            <BookOpen className="w-8 h-8 text-amber-400/80 mb-2 shrink-0" />
                            <span className="font-serif text-xs font-bold text-amber-100/90 line-clamp-3 break-anywhere">
                              {bookTitle}
                            </span>
                          </div>
                        }
                      />
                    </div>
                  ) : (
                    <div
                      className="w-44 max-w-full h-52 sm:h-56 rounded-xl border border-amber-500/30 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 flex flex-col items-center justify-center p-4 my-3 text-center shrink-0"
                      style={
                        coverColor
                          ? { background: `radial-gradient(circle at 50% 30%, ${coverColor}, #070b16 90%)` }
                          : undefined
                      }
                    >
                      <BookOpen className="w-8 h-8 text-amber-400/80 mb-2 shrink-0" />
                      <span className="font-serif text-xs font-bold text-amber-100/90 line-clamp-3 break-anywhere">
                        {bookTitle}
                      </span>
                    </div>
                  )}
                </>
              )}

              <div className="space-y-1">
                <div className="text-[11px] opacity-60">Cliquez ou utilisez → pour feuilleter</div>
              </div>
            </div>
          )}

          {page.type === 'title' && (
            <div className="flex flex-col items-center justify-center text-center space-y-4 my-auto py-4 min-w-0 w-full px-1">
              <div className="w-12 h-0.5 bg-amber-500/50 mx-auto" />
              {page.chapterTitle && (
                <h2 className="text-xl sm:text-2xl font-serif font-bold tracking-wide break-words max-w-full">
                  {page.chapterTitle}
                </h2>
              )}
              <div className="space-y-3 text-xs sm:text-sm font-serif italic opacity-85 leading-relaxed max-w-md w-full mx-auto">
                {page.text?.map((t, pIdx) => (
                  <p key={pIdx} className="leading-relaxed break-words">
                    {t}
                  </p>
                ))}
              </div>
              <div className="w-12 h-0.5 bg-amber-500/50 mx-auto" />
            </div>
          )}

          {page.type === 'toc' && (
            <div className="space-y-3 py-2 min-w-0">
              <h2 className="text-lg font-serif font-bold text-center tracking-wider pb-1.5 border-b border-current/20">
                Sommaire
              </h2>
              <div className="space-y-2.5 pt-2 text-xs sm:text-sm">
                {page.text?.map((item, pIdx) => (
                  <div
                    key={pIdx}
                    className="flex items-baseline justify-between gap-2 opacity-85 min-w-0"
                  >
                    <span className="font-medium truncate min-w-0 flex-1">{item}</span>
                    <span className="flex-1 min-w-[16px] border-b border-dotted border-current/30" />
                    <span className="font-mono text-[11px] opacity-60 tabular-nums shrink-0">Ch. {pIdx + 1}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {page.type === 'character_gallery' && (
            <div className="space-y-3 py-2 min-w-0">
              <h2 className="text-base font-serif font-bold text-center tracking-wide pb-1 border-b border-current/20">
                Fiches des Personnages
              </h2>
              <div className="space-y-2 text-xs leading-relaxed">
                {page.text?.map((t, pIdx) => (
                  <div key={pIdx} className="p-3 rounded-lg border border-current/15 bg-current/5 break-words">
                    {t}
                  </div>
                ))}
              </div>
            </div>
          )}

          {(page.type === 'intro' ||
            page.type === 'conclusion' ||
            page.type === 'glossary' ||
            page.type === 'bibliography') && (
            <div className="space-y-3.5 py-1 min-w-0">
              <div className="text-center space-y-2 pb-2.5 mb-2 border-b border-current/15">
                <h2 className="text-lg sm:text-xl font-serif font-black tracking-tight leading-snug break-words">
                  {page.chapterTitle}
                </h2>
                <div className="w-12 h-0.5 bg-amber-500 mx-auto mt-1" />
              </div>
              <div className="space-y-3 leading-relaxed font-serif min-w-0" style={{ fontSize: `${fontSize}px` }}>
                {page.text?.map((para, pIdx) => (
                  <React.Fragment key={pIdx}>
                    {renderFormattedBlock(para, pIdx === 0 && page.type === 'intro', isDarkTheme)}
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {page.type === 'thank_you' && (
            <div className="flex flex-col justify-center min-h-[280px] space-y-5 py-4 min-w-0">
              <div className="text-center space-y-2 pb-3 border-b border-current/15">
                <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-400 mx-auto mb-1">
                  <Heart className="w-5 h-5" />
                </div>
                <h2 className="text-lg sm:text-xl font-serif font-black tracking-tight leading-snug break-words">
                  {page.chapterTitle}
                </h2>
                {page.thankYou?.headline && (
                  <p className="text-xs sm:text-sm font-serif italic opacity-80 break-words">
                    {page.thankYou.headline}
                  </p>
                )}
              </div>

              <div className="space-y-3 leading-relaxed font-serif min-w-0 text-justify" style={{ fontSize: `${fontSize}px` }}>
                {page.text?.map((para, pIdx) => (
                  <p key={pIdx} className="break-words">
                    {para}
                  </p>
                ))}
              </div>

              {page.thankYou?.signature && (
                <div className="pt-3 border-t border-current/10 text-center">
                  <p className="font-serif italic text-xs sm:text-sm opacity-90 whitespace-pre-line break-words">
                    {page.thankYou.signature}
                  </p>
                </div>
              )}
            </div>
          )}

          {page.type === 'store_promo' && (
            <div className="flex flex-col justify-center min-h-[280px] space-y-5 py-4 min-w-0">
              <div className="text-center space-y-2 pb-3 border-b border-current/15">
                <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-500 mx-auto mb-1">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <h2 className="text-lg sm:text-xl font-serif font-black tracking-tight leading-snug break-words">
                  {page.chapterTitle}
                </h2>
                {page.storeCta?.headline && (
                  <p className="text-xs sm:text-sm font-semibold opacity-80 break-words">
                    {page.storeCta.headline}
                  </p>
                )}
              </div>

              <div className="space-y-3 leading-relaxed font-serif min-w-0 text-justify" style={{ fontSize: `${fontSize}px` }}>
                {page.text?.map((para, pIdx) => (
                  <p key={pIdx} className="break-words">
                    {para}
                  </p>
                ))}
              </div>

              {(() => {
                const safeHref = sanitizeStoreUrl(page.storeCta?.storeUrl);
                if (!safeHref) return null;
                return (
                  <div className="pt-2 flex justify-center">
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-sans font-bold text-xs sm:text-sm shadow-md transition-colors"
                    >
                      <span>{page.storeCta?.buttonLabel || 'Visiter la boutique'}</span>
                      <ExternalLink className="w-4 h-4 shrink-0" />
                    </a>
                  </div>
                );
              })()}
            </div>
          )}

          {(page.type === 'chapter_title' || page.type === 'content') && (
            <div className="space-y-2.5 min-w-0">
              {page.type === 'chapter_title' && (
                <div className="text-center space-y-1.5 pb-2 mb-1 border-b border-current/15">
                  <h2 className="text-lg sm:text-xl font-serif font-black tracking-tight leading-snug break-words">
                    {page.chapterTitle}
                  </h2>
                  <div className="w-12 h-0.5 bg-amber-500 mx-auto mt-1" />
                </div>
              )}

              {page.image && (
                <div className="space-y-1 my-1.5">
                  <div className="rounded-xl overflow-hidden shadow-md border border-current/20 w-full max-h-48 sm:max-h-52 bg-black/20 flex items-center justify-center">
                    <SafeReaderImage
                      src={page.image.url}
                      alt={page.image.caption || 'Illustration'}
                      className="w-full h-full object-cover"
                      fallback={
                        <div className="py-6 px-4 text-center text-xs opacity-60 italic">
                          {page.image.caption || 'Illustration éditoriale'}
                        </div>
                      }
                    />
                  </div>
                  {page.image.caption && (
                    <p className="text-[10px] font-serif italic text-center opacity-70 break-words">
                      {page.image.caption}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-2 leading-[1.54] font-serif min-w-0" style={{ fontSize: `${fontSize}px` }}>
                {page.text && page.text.length > 0 ? (
                  page.text.map((para, pIdx) => {
                    const isFirst = pIdx === 0 && !page.image && page.type === 'chapter_title';
                    if (isVerbatimUserText) {
                      return (
                        <React.Fragment key={pIdx}>
                          {renderAliasVerbatimBlock(para, isFirst, isDarkTheme)}
                        </React.Fragment>
                      );
                    }
                    return (
                      <React.Fragment key={pIdx}>
                        {renderFormattedBlock(para, isFirst, isDarkTheme)}
                      </React.Fragment>
                    );
                  })
                ) : !isVerbatimUserText ? (
                  <p className="italic opacity-60 text-center">Suite du chapitre...</p>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Running Footer */}
        <div
          className={`relative z-10 flex items-center justify-between gap-2 text-[10px] opacity-55 pt-2 border-t ${themeClasses.headerBorder} select-none tabular-nums min-w-0`}
        >
          <span className="truncate min-w-0 flex-1">{bookTitle}</span>
          <span className="shrink-0">
            {page.pageNumber} / {pages.length}
          </span>
        </div>
      </div>
    );
  };

  const flipLeafBg =
    useCustomDocumentTheme && docPalette.mode === 'color'
      ? docPalette.bgColor
      : useCustomDocumentTheme && docPalette.mode === 'image'
      ? '#fcfaf6'
      : theme === 'sepia' || theme === 'document'
      ? '#f7edd6'
      : theme === 'light'
      ? '#f8fafc'
      : theme === 'dark'
      ? '#162038'
      : '#111114';

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="w-full h-full flex items-center justify-center p-1 sm:p-4 select-none overflow-hidden relative"
      style={{ perspective: '1800px' }}
    >
      {isMobile ? (
        <div className="w-full max-w-md h-[min(82vh,680px)] relative" style={{ transformStyle: 'preserve-3d' }}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={spreadKey}
              initial={{
                opacity: 0.72,
                rotateY: turnDirection > 0 ? 22 : -22,
                x: turnDirection > 0 ? 34 : -34,
                scale: 0.985,
              }}
              animate={{
                opacity: 1,
                rotateY: 0,
                x: 0,
                scale: 1,
              }}
              exit={{
                opacity: 0,
                rotateY: turnDirection > 0 ? -24 : 24,
                x: turnDirection > 0 ? -28 : 28,
              }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              style={{
                transformOrigin: turnDirection > 0 ? 'left center' : 'right center',
                backfaceVisibility: 'hidden',
              }}
              className="w-full h-full rounded-2xl shadow-2xl relative"
            >
              {renderPageCard(activeMobilePage, 'single')}
            </motion.div>
          </AnimatePresence>
        </div>
      ) : (
        <div
          className="relative flex items-center justify-center w-full max-w-5xl h-[min(82vh,780px)] rounded-2xl shadow-[0_30px_70px_rgba(0,0,0,0.85)] bg-slate-950/40 p-2 border border-slate-800/80"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <div className="absolute inset-0 rounded-2xl border-4 border-amber-950/40 shadow-2xl pointer-events-none z-20" />
          <div className="absolute top-2 bottom-2 left-1/2 -translate-x-1/2 w-7 bg-gradient-to-r from-black/35 via-black/75 to-black/35 z-30 pointer-events-none rounded-sm shadow-2xl" />

          {/* Physical 3D turning leaf overlay sweeping across the central spine */}
          {flipCounter > 0 && (
            <motion.div
              key={`leaf-${flipCounter}`}
              initial={{
                rotateY: turnDirection > 0 ? 0 : 0,
                opacity: 0.92,
              }}
              animate={{
                rotateY: turnDirection > 0 ? -172 : 172,
                opacity: 0,
              }}
              transition={{ duration: 0.34, ease: [0.25, 0.9, 0.3, 1] }}
              style={{
                position: 'absolute',
                top: '8px',
                bottom: '8px',
                left: turnDirection > 0 ? '50%' : '8px',
                right: turnDirection > 0 ? '8px' : '50%',
                transformOrigin: turnDirection > 0 ? 'left center' : 'right center',
                transformStyle: 'preserve-3d',
                backgroundColor: flipLeafBg,
                boxShadow:
                  turnDirection > 0
                    ? '-14px 0 32px rgba(0,0,0,0.42)'
                    : '14px 0 32px rgba(0,0,0,0.42)',
              }}
              className="pointer-events-none z-40 rounded-lg border border-black/15"
            />
          )}

          <motion.div
            key={`left-${spreadKey}`}
            initial={{ opacity: turnDirection < 0 ? 0.65 : 0.94, rotateY: turnDirection < 0 ? -8 : 0 }}
            animate={{ opacity: 1, rotateY: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={handleTurnBackward}
            style={{ transformOrigin: 'right center' }}
            className="w-1/2 h-full rounded-l-xl overflow-hidden cursor-pointer relative"
            title="Page précédente"
          >
            {renderPageCard(leftPage, 'left')}
          </motion.div>

          <motion.div
            key={`right-${spreadKey}`}
            initial={{ opacity: turnDirection > 0 ? 0.65 : 0.94, rotateY: turnDirection > 0 ? 8 : 0 }}
            animate={{ opacity: 1, rotateY: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={handleTurnForward}
            style={{ transformOrigin: 'left center' }}
            className="w-1/2 h-full rounded-r-xl overflow-hidden cursor-pointer relative"
            title="Page suivante"
          >
            {renderPageCard(rightPage, 'right')}
          </motion.div>
        </div>
      )}
    </div>
  );
};
