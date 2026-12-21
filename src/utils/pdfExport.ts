import { jsPDF } from 'jspdf';
import { Book, PdfLanguageCode, PdfLanguageSelection, QualityAuditReport } from '../types/book';
import { sanitizeFrenchGrammarAndTypography } from '../engine/frenchEditorialGuard';
import {
  containsNonWinAnsiMathOrUnicode,
  normalizeMathAndChemistryNotation,
  sanitizeMathToWinAnsiFallback,
} from '../engine/formulaNotationEngine';
import { auditBookQuality } from '../engine/qualityAuditor';
import {
  PDF_LANGUAGE_OPTIONS,
  PDF_UI_STRINGS,
  PdfUiLocaleStrings,
  detectLanguageCode,
  resolveTranslatedBookForPdf,
} from './offlineTranslator';
import { PreparedDownload, triggerReliableFileDownload } from './fileDownload';
import { buildBookStoreCtaParagraphs } from './storeCta';
import { buildPurchaseThankYouSection } from './bookExtras';
import { DocumentThemePalette, getDocumentThemePalette } from './documentBackground';

export class PdfExportBlockedError extends Error {
  criticalErrors: string[];
  auditReport: QualityAuditReport;

  constructor(auditReport: QualityAuditReport) {
    const errors =
      auditReport.criticalErrors && auditReport.criticalErrors.length > 0
        ? auditReport.criticalErrors
        : auditReport.unresolvedIssues;
    super(
      `Export PDF bloqué (${auditReport.score}/100) : ${errors.slice(0, 3).join(' | ')}`
    );
    this.name = 'PdfExportBlockedError';
    this.criticalErrors = errors;
    this.auditReport = auditReport;
  }
}

export interface ExportPdfOptions {
  language?: PdfLanguageSelection;
  preferAiOnline?: boolean;
  bypassAuditBlock?: boolean;
  onUpdateBook?: (updatedBook: Book) => void;
}

export type PdfExportResult = PreparedDownload;

function stripLocalizedChapterPrefix(title: string): string {
  return (title || '')
    .replace(/^(?:Chapitre|Chapter|Capítulo|الفصل)\s*\d+\s*[:—\-–.]\s*/i, '')
    .replace(/^第\s*\d+\s*章\s*[:—\-–：.]?\s*/i, '')
    .trim();
}

/**
 * Sanitizes Latin text before sending to jsPDF's built-in Type 1 standard fonts (times/helvetica).
 * Converts LaTeX/Unicode scientific symbols cleanly into WinAnsi-safe representation
 * and strips high non-Latin-1 scripts so mojibake never appears.
 */
export function sanitizeForPdfText(
  text: string,
  preserveVerbatimSymbols: boolean = false,
  lang?: PdfLanguageCode
): string {
  if (!text) return '';
  let result = text;
  if (!preserveVerbatimSymbols) {
    result = normalizeMathAndChemistryNotation(result);
    if (!lang || lang === 'fr') {
      result = sanitizeFrenchGrammarAndTypography(result);
    }
    result = result.replace(/\*\*/g, '').replace(/^###\s*/, '');
  }
  result = sanitizeMathToWinAnsiFallback(result);
  const pbuHonorific = PDF_UI_STRINGS[lang || 'fr'].pbuHonorific;
  return result
    // Islamic honors
    .replace(/\uFDFA|ﷺ/g, pbuHonorific)
    .replace(/\u061B/g, ';')
    .replace(/\u061F/g, '?')
    .replace(/\u060C/g, ',')
    // Typographic quotes and dashes
    .replace(/[«»“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-')
    .replace(/…/g, '...')
    // Replace non-Latin-1 scripts in WinAnsi text blocks to prevent corruption
    .replace(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u4E00-\u9FFF\u3000-\u303F]+/g, ' ')
    // Normalize spaces
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Checks if a string contains any Arabic characters.
 */
export function containsArabic(text: string): boolean {
  if (!text) return false;
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
}

/**
 * Checks if a string contains CJK (Chinese) characters.
 */
export function containsCjk(text: string): boolean {
  if (!text) return false;
  return /[\u4E00-\u9FFF\u3400-\u4DBF\u3000-\u303F]/.test(text);
}

/**
 * Renders scientific/mathematical Unicode lines (subscripts H₂O, v₀, superscripts m·s⁻²,
 * Greek letters α, Δ, ω, λ, π, Ω, arrows →, ⇌, √, Σ, ≈) on a high-DPI Canvas strip
 * so Latin A5 PDFs display exact typographic notation without WinAnsi substitution.
 */
async function renderFormulaLineToImage(
  lineText: string,
  widthMm: number,
  isBullet: boolean
): Promise<{ dataUrl: string; heightMm: number } | null> {
  if (typeof document === 'undefined') return null;
  const clean = (lineText || '').replace(/\*\*/g, '').replace(/^###\s*/, '').trim();
  if (!clean) return null;

  try {
    const scale = 3;
    const pxPerMm = 3.78 * scale;
    const canvasWidth = Math.round(widthMm * pxPerMm);
    const padX = (isBullet ? 6 : 2) * pxPerMm;
    const maxW = canvasWidth - padX - 2 * pxPerMm;

    const canvas = document.createElement('canvas');
    const mCtx = canvas.getContext('2d');
    if (!mCtx) return null;

    const fontPx = 3.25 * pxPerMm;
    const lineHeightPx = 4.55 * pxPerMm;
    const fontStack = `${fontPx}px "Cambria Math", "STIX Two Math", "DejaVu Sans", "Segoe UI Symbol", "Liberation Serif", "Times New Roman", serif`;
    mCtx.font = fontStack;

    const words = clean.split(/\s+/);
    const wrapped: string[] = [];
    let cur = '';
    for (const w of words) {
      if (mCtx.measureText(w).width > maxW) {
        if (cur) {
          wrapped.push(cur);
          cur = '';
        }
        let chunk = '';
        for (const ch of Array.from(w)) {
          const next = chunk + ch;
          if (mCtx.measureText(next).width > maxW && chunk) {
            wrapped.push(chunk);
            chunk = ch;
          } else {
            chunk = next;
          }
        }
        cur = chunk;
        continue;
      }
      const cand = cur ? `${cur} ${w}` : w;
      if (mCtx.measureText(cand).width > maxW && cur) {
        wrapped.push(cur);
        cur = w;
      } else {
        cur = cand;
      }
    }
    if (cur) wrapped.push(cur);

    const isShortEquationBox =
      !isBullet &&
      wrapped.length <= 2 &&
      clean.length <= 95 &&
      /[=≈→⇌√ΔΣωλνπΩ]/.test(clean) &&
      clean.split(/\s+/).length <= 14;

    const padY = (isShortEquationBox ? 2.4 : 0.8) * pxPerMm;
    const canvasHeight = Math.max(
      Math.round(lineHeightPx + padY * 2),
      Math.round(wrapped.length * lineHeightPx + padY * 2)
    );
    const heightMm = canvasHeight / pxPerMm;

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (isShortEquationBox) {
      ctx.fillStyle = '#F3F5FA';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
      ctx.strokeStyle = '#C7D2FE';
      ctx.lineWidth = 1.2 * scale;
      ctx.strokeRect(0.6 * scale, 0.6 * scale, canvasWidth - 1.2 * scale, canvasHeight - 1.2 * scale);
    } else {
      ctx.fillStyle = '#FCFAF6';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    }

    ctx.font = fontStack;
    ctx.fillStyle = '#1E293B';
    ctx.textBaseline = 'top';

    if (isBullet) {
      ctx.textAlign = 'left';
      ctx.fillText('•', 1.4 * pxPerMm, padY);
    }

    let y = padY;
    for (const ln of wrapped) {
      if (isShortEquationBox) {
        ctx.textAlign = 'center';
        ctx.fillText(ln, canvasWidth / 2, y);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(ln, isBullet ? 5.0 * pxPerMm : 0.2 * pxPerMm, y);
      }
      y += lineHeightPx;
    }

    return {
      dataUrl: canvas.toDataURL('image/png'),
      heightMm,
    };
  } catch {
    return null;
  }
}

/**
 * Loads an image from a URL or DataURI into Base64 JPEG/PNG.
 */
async function loadImageAsBase64(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/jpeg') || url.startsWith('data:image/png')) {
    return url;
  }
  if (typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 3000);
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Renders authentic Arabic text into a high-resolution calligraphic card (300+ DPI)
 * using HTML5 Canvas. Native browser text engine handles full complex shaping,
 * RTL bidirectional flow, contextual glyph forms, and vocalization.
 */
export async function renderArabicCardToImage(
  arabicText: string,
  widthMm: number
): Promise<{ dataUrl: string; heightMm: number } | null> {
  if (typeof document === 'undefined') return null;
  const cleanArabic = (arabicText || '').replace(/^[«"]+|[»"]+$/g, '').trim();
  if (!cleanArabic) return null;

  try {
    const scale = 3;
    const pxPerMm = 3.78 * scale;
    const canvasWidth = Math.round(widthMm * pxPerMm);
    const paddingX = 16 * scale;
    const paddingY = 12 * scale;
    const maxTextWidth = canvasWidth - paddingX * 2;

    const measureCanvas = document.createElement('canvas');
    const mCtx = measureCanvas.getContext('2d');
    if (!mCtx) return null;

    const fontSize = 18 * scale;
    const lineHeight = fontSize * 1.65;
    const fontStack = `bold ${fontSize}px "Amiri", "Noto Naskh Arabic", "Traditional Arabic", "Scheherazade New", "Segoe UI", Arial, sans-serif`;
    mCtx.font = fontStack;
    mCtx.direction = 'rtl';

    const words = cleanArabic.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const metrics = mCtx.measureText(testLine);
      if (metrics.width > maxTextWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);

    const headerHeight = 16 * scale;
    const textBlockHeight = lines.length * lineHeight;
    const canvasHeight = Math.round(paddingY * 2 + headerHeight + textBlockHeight);
    const heightMm = Math.ceil(canvasHeight / pxPerMm);

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FBF8F2';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 1.6 * scale;
    ctx.strokeRect(5 * scale, 5 * scale, canvasWidth - 10 * scale, canvasHeight - 10 * scale);

    ctx.strokeStyle = '#E8D5A3';
    ctx.lineWidth = 0.8 * scale;
    ctx.strokeRect(8 * scale, 8 * scale, canvasWidth - 16 * scale, canvasHeight - 16 * scale);

    ctx.font = `600 ${10 * scale}px "Plus Jakarta Sans", "Amiri", sans-serif`;
    ctx.fillStyle = '#8C6D23';
    ctx.textAlign = 'center';
    ctx.fillText('—  النَّصُّ الشَّرِيفُ بِاللُّغَةِ العَرَبِيَّةِ الأَصِيلَةِ  —', canvasWidth / 2, paddingY + 9 * scale);

    ctx.font = fontStack;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#14281D';

    let lineY = paddingY + headerHeight + fontSize;
    for (const line of lines) {
      ctx.fillText(line, canvasWidth / 2, lineY);
      lineY += lineHeight;
    }

    return {
      dataUrl: canvas.toDataURL('image/png'),
      heightMm: Math.max(18, heightMm),
    };
  } catch {
    console.info('[ALIAS PDF Export] Arabic canvas rendering note, continuing safely.');
    return null;
  }
}

function formatBookTypeLabel(type: string, lang: PdfLanguageCode): string {
  const ui = PDF_UI_STRINGS[lang];
  return ui.bookTypes[type] || type;
}

function parseHexColor(hex?: string): { r: number; g: number; b: number } | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function shadeRgb(rgb: { r: number; g: number; b: number }, factor: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${clamp(rgb.r)}, ${clamp(rgb.g)}, ${clamp(rgb.b)})`;
}

async function renderProceduralCoverArtwork(book: Book): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const w = 740;
    const h = 1050;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const cat = book.specification?.bookCategory;
    const isIslamicOrSpiritual =
      cat === 'religious_hadith' ||
      cat === 'spiritual_humanities' ||
      /islam|coran|hadith|tawakkul|sabr|allah/i.test(`${book.title} ${book.description || ''}`);

    const userRgb = parseHexColor(book.coverColor || book.coverBrief?.palette_dominante?.[0]);

    const grad = ctx.createLinearGradient(0, 0, w, h);
    if (userRgb) {
      grad.addColorStop(0, shadeRgb(userRgb, 0.55));
      grad.addColorStop(0.5, shadeRgb(userRgb, 1.0));
      grad.addColorStop(1, shadeRgb(userRgb, 0.35));
    } else if (isIslamicOrSpiritual) {
      grad.addColorStop(0, '#071426');
      grad.addColorStop(0.55, '#0b2239');
      grad.addColorStop(1, '#06111c');
    } else if (book.type === 'motivation' || cat === 'practical_business') {
      grad.addColorStop(0, '#0b1024');
      grad.addColorStop(0.5, '#162044');
      grad.addColorStop(1, '#080c18');
    } else {
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.55, '#1e1b4b');
      grad.addColorStop(1, '#090d16');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const halo = ctx.createRadialGradient(w / 2, h * 0.62, 20, w / 2, h * 0.62, 420);
    halo.addColorStop(
      0,
      userRgb
        ? `rgba(${userRgb.r}, ${userRgb.g}, ${userRgb.b}, 0.35)`
        : isIslamicOrSpiritual
        ? 'rgba(212, 175, 55, 0.24)'
        : 'rgba(99, 102, 241, 0.25)'
    );
    halo.addColorStop(0.6, 'rgba(212, 175, 55, 0.08)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h * 0.64);
    ctx.strokeStyle = 'rgba(218, 175, 55, 0.35)';

    if (isIslamicOrSpiritual) {
      for (const r of [110, 170, 235]) {
        ctx.lineWidth = r === 170 ? 2 : 1.2;
        ctx.strokeRect(-r, -r, r * 2, r * 2);
        ctx.save();
        ctx.rotate(Math.PI / 4);
        ctx.strokeRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 265, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      for (let i = 1; i <= 5; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, i * 48, 0, Math.PI * 2);
        ctx.lineWidth = i === 3 ? 2 : 1;
        ctx.stroke();
      }
      for (let a = 0; a < 12; a++) {
        const ang = (a * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 48, Math.sin(ang) * 48);
        ctx.lineTo(Math.cos(ang) * 260, Math.sin(ang) * 260);
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(218, 175, 55, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, w - 52, h - 52);
    ctx.strokeStyle = 'rgba(218, 175, 55, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 36, w - 72, h - 72);

    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return null;
  }
}

// ============================================================================
// UNICODE / CANVAS HELPERS FOR ARABIC (RTL), CHINESE (CJK), & MULTILINGUAL UI
// ============================================================================

function getCanvasFontFamily(lang: PdfLanguageCode): string {
  if (lang === 'ar') {
    return '"Amiri", "Noto Naskh Arabic", "Cairo", "Traditional Arabic", "Segoe UI", Tahoma, Arial, sans-serif';
  }
  if (lang === 'zh') {
    return '"Noto Serif SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", "SimSun", Arial, sans-serif';
  }
  return '"Georgia", "Times New Roman", serif';
}

function tokenizeForWrapping(text: string, isCjk: boolean): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (!isCjk) {
    return clean.split(/\s+/);
  }
  // CJK-aware tokenization: keep Latin words/numbers together, split CJK ideographs individually
  const tokens: string[] = [];
  let buf = '';
  for (const ch of clean) {
    if (/\s/.test(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      continue;
    }
    if (/[\u4E00-\u9FFF\u3400-\u4DBF\u3000-\u303F\uFF00-\uFFEF]/.test(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      tokens.push(ch);
    } else {
      buf += ch;
    }
  }
  if (buf) tokens.push(buf);
  return tokens;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number,
  isCjk: boolean
): string[] {
  const tokens = tokenizeForWrapping(text, isCjk);
  if (tokens.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const tok of tokens) {
    const sep = isCjk
      ? current &&
        /^[A-Za-z0-9.,%+\-]$/.test(current[current.length - 1]) &&
        /^[A-Za-z0-9]/.test(tok[0])
        ? ' '
        : ''
      : current
      ? ' '
      : '';
    const candidate = current ? `${current}${sep}${tok}` : tok;
    if (ctx.measureText(candidate).width > maxWidthPx && current) {
      lines.push(current);
      current = tok;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function stripMarkdownMarkers(text: string): string {
  return (text || '')
    .replace(/\*\*/g, '')
    .replace(/^#{1,4}\s+/, '')
    .trim();
}

/**
 * Renders a crisp cover title cartouche on transparent/dark-translucent canvas
 * when cover title/subtitle contains Arabic or CJK characters.
 */
async function renderUnicodeCoverCartoucheToImage(
  title: string,
  subtitle: string | undefined,
  lang: PdfLanguageCode,
  widthMm: number,
  heightMm: number
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  try {
    const pxPerMm = 7;
    const w = Math.round(widthMm * pxPerMm);
    const h = Math.round(heightMm * pxPerMm);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = 'rgba(7, 11, 24, 0.68)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#DAA520';
    ctx.lineWidth = 1.6 * (pxPerMm / 4);
    ctx.strokeRect(2, 2, w - 4, h - 4);

    const fontStack = getCanvasFontFamily(lang);
    const isRtl = lang === 'ar';
    const isCjk = lang === 'zh';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';

    ctx.font = `bold ${6.2 * pxPerMm}px ${fontStack}`;
    ctx.fillStyle = '#FFFFFF';
    const tLines = wrapCanvasText(ctx, title, w - 16 * pxPerMm, isCjk);
    let y = subtitle ? h * 0.36 : h * 0.48;
    for (const ln of tLines.slice(0, 3)) {
      ctx.fillText(ln, w / 2, y);
      y += 7.4 * pxPerMm;
    }

    if (subtitle) {
      ctx.font = `italic ${3.6 * pxPerMm}px ${fontStack}`;
      ctx.fillStyle = '#E6D7A0';
      const sLines = wrapCanvasText(ctx, subtitle, w - 18 * pxPerMm, isCjk);
      y += 2 * pxPerMm;
      for (const ln of sLines.slice(0, 2)) {
        ctx.fillText(ln, w / 2, y);
        y += 4.8 * pxPerMm;
      }
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

interface EditionPageSpan {
  lang: PdfLanguageCode;
  startPage: number;
  endPage: number;
  pageCount: number;
  translatedTitle: string;
}

/**
 * Renders Page 2: Interactive 5-Language Selector Canvas with exact clickable hit-boxes
 * for Françaís, English, Español, العربية, and 中文 (100% offline inside the PDF).
 */
async function renderLanguageSelectorPage(
  doc: jsPDF,
  selectorPageNum: number,
  bookTitle: string,
  spans: EditionPageSpan[],
  pageWidth: number,
  pageHeight: number
): Promise<void> {
  doc.setPage(selectorPageNum);

  const cardLayouts: Array<{ xMm: number; yMm: number; wMm: number; hMm: number; span: EditionPageSpan }> = [];
  const marginMm = 14;
  const cardW = pageWidth - marginMm * 2;
  const cardH = 22.5;
  const startY = 58;
  const gapY = 4.2;

  spans.forEach((span, idx) => {
    cardLayouts.push({
      xMm: marginMm,
      yMm: startY + idx * (cardH + gapY),
      wMm: cardW,
      hMm: cardH,
      span,
    });
  });

  if (typeof document !== 'undefined') {
    const pxPerMm = 7.5;
    const w = Math.round(pageWidth * pxPerMm);
    const h = Math.round(pageHeight * pxPerMm);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      ctx.fillStyle = '#FCFAF6';
      ctx.fillRect(0, 0, w, h);

      // Subtle double framing
      ctx.strokeStyle = '#C8B48C';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(8 * pxPerMm, 8 * pxPerMm, w - 16 * pxPerMm, h - 16 * pxPerMm);

      // Title
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      ctx.font = `bold ${4.8 * pxPerMm}px "Georgia", "Times New Roman", serif`;
      ctx.fillText('EDITION MULTILINGUE — LANGUAGE MENU', w / 2, 23 * pxPerMm);

      ctx.fillStyle = '#334155';
      ctx.font = `italic ${3.2 * pxPerMm}px "Georgia", "Times New Roman", serif`;
      const subtitleText =
        'Français · English · Español · العربية · 中文';
      ctx.fillText(subtitleText, w / 2, 30 * pxPerMm);

      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 22 * pxPerMm, 34.5 * pxPerMm);
      ctx.lineTo(w / 2 + 22 * pxPerMm, 34.5 * pxPerMm);
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.font = `${2.9 * pxPerMm}px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif`;
      ctx.fillText(
        'Cliquez ou touchez une langue ci-dessous / Tap a language to jump directly',
        w / 2,
        42.5 * pxPerMm
      );

      ctx.fillStyle = '#64748B';
      ctx.font = `bold ${3.1 * pxPerMm}px "Georgia", serif`;
      const trimmedTitle = bookTitle.length > 44 ? `${bookTitle.slice(0, 42)}...` : bookTitle;
      ctx.fillText(trimmedTitle, w / 2, 50 * pxPerMm);

      // Draw 5 interactive cards
      for (const card of cardLayouts) {
        const meta = PDF_LANGUAGE_OPTIONS.find((l) => l.code === card.span.lang)!;
        const ui = PDF_UI_STRINGS[card.span.lang];
        const x = card.xMm * pxPerMm;
        const y = card.yMm * pxPerMm;
        const cw = card.wMm * pxPerMm;
        const ch = card.hMm * pxPerMm;

        // Card fill & border
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x, y, cw, ch);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, cw, ch);

        // Left gold/indigo accent stripe
        ctx.fillStyle = '#1E3A8A';
        ctx.fillRect(x, y, 2.4 * pxPerMm, ch);

        // Short lang badge
        const badgeX = x + 6 * pxPerMm;
        const badgeY = y + 5.2 * pxPerMm;
        const badgeSize = 12 * pxPerMm;
        ctx.fillStyle = '#EEF2FF';
        ctx.fillRect(badgeX, badgeY, badgeSize, badgeSize);
        ctx.strokeStyle = '#C7D2FE';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(badgeX, badgeY, badgeSize, badgeSize);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#1E3A8A';
        ctx.font = `bold ${4.0 * pxPerMm}px "Plus Jakarta Sans", Arial, sans-serif`;
        ctx.fillText(meta.shortTag, badgeX + badgeSize / 2, badgeY + 7.8 * pxPerMm);

        // Native language name + subtitle
        ctx.textAlign = 'left';
        ctx.fillStyle = '#0F172A';
        ctx.font = `bold ${4.4 * pxPerMm}px ${getCanvasFontFamily(card.span.lang)}`;
        ctx.fillText(meta.nativeName, x + 22 * pxPerMm, y + 9.4 * pxPerMm);

        ctx.fillStyle = '#64748B';
        ctx.font = `${2.7 * pxPerMm}px ${getCanvasFontFamily(card.span.lang)}`;
        const editionDesc = `${ui.editionWord} · ${ui.openEditionCta} ->`;
        ctx.fillText(editionDesc, x + 22 * pxPerMm, y + 16.5 * pxPerMm);

        // Page jump pill on right
        const pillW = 24 * pxPerMm;
        const pillH = 9.5 * pxPerMm;
        const pillX = x + cw - pillW - 4.5 * pxPerMm;
        const pillY = y + (ch - pillH) / 2;
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(pillX, pillY, pillW, pillH);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#F8FAFC';
        ctx.font = `bold ${3.0 * pxPerMm}px "Plus Jakarta Sans", Arial, sans-serif`;
        ctx.fillText(`${ui.pageAbbr} ${card.span.startPage}`, pillX + pillW / 2, pillY + 6.0 * pxPerMm);
      }

      // Offline assurance footer note
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748B';
      ctx.font = `${2.6 * pxPerMm}px "Plus Jakarta Sans", Arial, sans-serif`;
      ctx.fillText(
        'PDF autonome 5 langues — Fonctionne 100 % hors ligne · Offline Ready',
        w / 2,
        pageHeight * pxPerMm - 13 * pxPerMm
      );

      const pageImg = canvas.toDataURL('image/jpeg', 0.9);
      doc.addImage(pageImg, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
    }
  } else {
    // Non-DOM fallback (unit test environments)
    doc.setFillColor(252, 250, 246);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('MULTILINGUAL EDITION — CHOOSE LANGUAGE', pageWidth / 2, 28, { align: 'center' });
    cardLayouts.forEach((card) => {
      const meta = PDF_LANGUAGE_OPTIONS.find((l) => l.code === card.span.lang)!;
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      doc.text(`${meta.shortTag} - ${meta.frenchName} -> p. ${card.span.startPage}`, card.xMm + 4, card.yMm + 12);
    });
  }

  // Overlay native interactive clickable PDF link annotations over all 5 cards
  for (const card of cardLayouts) {
    try {
      if (typeof (doc as any).link === 'function') {
        (doc as any).link(card.xMm, card.yMm, card.wMm, card.hMm, {
          pageNumber: card.span.startPage,
        });
      }
    } catch {
      // Ignore if link unsupported in mock
    }
  }
}

async function createWashedPdfBackgroundDataUrl(rawUrl?: string): Promise<string | null> {
  if (!rawUrl || typeof document === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = rawUrl;
    });
    if (!img) return null;
    const w = 740;
    const h = 1050;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FCFAF6';
    ctx.fillRect(0, 0, w, h);
    const scale = Math.max(w / Math.max(1, img.width), h / Math.max(1, img.height));
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.fillStyle = 'rgba(252, 250, 246, 0.80)';
    ctx.fillRect(0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return null;
  }
}

function paintLatinPageBackground(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  palette?: DocumentThemePalette,
  washedBgDataUrl?: string | null
): void {
  const bgRgb = palette?.bgRgb || [252, 250, 246];
  doc.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
  doc.rect(0, 0, pageWidth, pageHeight, 'F');
  if (washedBgDataUrl) {
    try {
      doc.addImage(washedBgDataUrl, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
    } catch {
      // Keep solid fallback if image fails
    }
  }
}

// ============================================================================
// UNICODE CANVAS EDITION RENDERER (Arabic RTL & Chinese CJK)
// Renders Title Page, TOC, Character Gallery, and Balanced Chapters cleanly
// onto A5 Canvas Pages with zero mojibake + embedded chapter illustrations.
// ============================================================================

async function renderUnicodeCanvasEdition(
  doc: jsPDF,
  book: Book,
  lang: PdfLanguageCode,
  ui: PdfUiLocaleStrings,
  pageWidth: number,
  pageHeight: number,
  options: {
    selectorPageNum?: number;
    onProgress?: (msg: string) => void;
    docPalette?: DocumentThemePalette;
    washedBgDataUrl?: string | null;
  }
): Promise<EditionPageSpan> {
  const isRtl = lang === 'ar';
  const isCjk = lang === 'zh';
  const fontStack = getCanvasFontFamily(lang);
  const pxPerMm = 7.5; // ~190 DPI crisp A5 canvas (~1110 x 1575 px)
  const cw = Math.round(pageWidth * pxPerMm);
  const chPx = Math.round(pageHeight * pxPerMm);

  const palette = options.docPalette || getDocumentThemePalette(book);
  const washedBgImg: HTMLImageElement | null =
    options.washedBgDataUrl && typeof Image !== 'undefined'
      ? await new Promise<HTMLImageElement | null>((resolve) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => resolve(null);
          el.src = options.washedBgDataUrl!;
        })
      : null;

  const marginMm = 14.5;
  const contentWidthMm = pageWidth - marginMm * 2;
  const contentWidthPx = contentWidthMm * pxPerMm;
  const xLeftPx = marginMm * pxPerMm;
  const xRightPx = (pageWidth - marginMm) * pxPerMm;
  const xTextStartPx = isRtl ? xRightPx : xLeftPx;

  const createCanvasPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = chPx;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = palette.bgColor || '#FCFAF6';
    ctx.fillRect(0, 0, cw, chPx);
    if (washedBgImg) {
      ctx.drawImage(washedBgImg, 0, 0, cw, chPx);
    }
    return { canvas, ctx };
  };

  // 1. Edition Interior Title Page
  doc.addPage('a5', 'portrait');
  const startPage = doc.getNumberOfPages();

  {
    const { canvas, ctx } = createCanvasPage();
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';

    ctx.fillStyle = palette.headingHex;
    ctx.font = `bold ${6.2 * pxPerMm}px ${fontStack}`;
    const titleLines = wrapCanvasText(ctx, book.title || '', contentWidthPx, isCjk);
    let ty = 44 * pxPerMm;
    for (const ln of titleLines.slice(0, 4)) {
      ctx.fillText(ln, cw / 2, ty);
      ty += 7.6 * pxPerMm;
    }

    if (book.subtitle) {
      ctx.fillStyle = palette.mutedHex;
      ctx.font = `italic ${3.7 * pxPerMm}px ${fontStack}`;
      const subLines = wrapCanvasText(ctx, book.subtitle, contentWidthPx, isCjk);
      ty += 2 * pxPerMm;
      for (const ln of subLines.slice(0, 3)) {
        ctx.fillText(ln, cw / 2, ty);
        ty += 5.0 * pxPerMm;
      }
    }

    ctx.strokeStyle = palette.isDark ? '#818CF8' : '#C8B48C';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cw / 2 - 25 * pxPerMm, Math.max(72 * pxPerMm, ty + 4 * pxPerMm));
    ctx.lineTo(cw / 2 + 25 * pxPerMm, Math.max(72 * pxPerMm, ty + 4 * pxPerMm));
    ctx.stroke();

    let metaY = Math.max(86 * pxPerMm, ty + 16 * pxPerMm);
    const cleanAuthor = (book.authorName || '').trim();
    const copyYear = new Date(book.createdAt || Date.now()).getFullYear();
    if (cleanAuthor) {
      ctx.fillStyle = palette.headingHex;
      ctx.font = `bold ${3.8 * pxPerMm}px ${fontStack}`;
      ctx.fillText(cleanAuthor, cw / 2, metaY);
      metaY += 9 * pxPerMm;
    }
    ctx.fillStyle = palette.mutedHex;
    ctx.font = `${3.2 * pxPerMm}px ${fontStack}`;
    ctx.fillText(`${ui.collectionLabel} : ${formatBookTypeLabel(book.type, lang)}`, cw / 2, metaY);
    metaY += 7 * pxPerMm;
    ctx.fillText(`${ui.languageLabel} : ${PDF_LANGUAGE_OPTIONS.find((l) => l.code === lang)?.nativeName || book.language}`, cw / 2, metaY);

    if (book.description) {
      metaY += 14 * pxPerMm;
      ctx.fillStyle = palette.mutedHex;
      ctx.font = `italic ${3.0 * pxPerMm}px ${fontStack}`;
      const descLines = wrapCanvasText(ctx, book.description, contentWidthPx - 10 * pxPerMm, isCjk);
      for (const ln of descLines.slice(0, 6)) {
        ctx.fillText(ln, cw / 2, metaY);
        metaY += 4.6 * pxPerMm;
      }
    }

    if (options.selectorPageNum) {
      const btnW = 72 * pxPerMm;
      const btnH = 10 * pxPerMm;
      const btnX = (cw - btnW) / 2;
      const btnY = (pageHeight - 24) * pxPerMm;
      ctx.fillStyle = '#EEF2FF';
      ctx.fillRect(btnX, btnY, btnW, btnH);
      ctx.strokeStyle = '#6366F1';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(btnX, btnY, btnW, btnH);
      ctx.fillStyle = '#1E3A8A';
      ctx.font = `bold ${2.8 * pxPerMm}px ${fontStack}`;
      ctx.fillText(`◀ ${ui.backToLanguageMenu}`, cw / 2, btnY + 6.4 * pxPerMm);
    }

    ctx.fillStyle = '#8C96A5';
    ctx.font = `italic ${2.5 * pxPerMm}px ${fontStack}`;
    const publisherCredit =
      book.isVerbatimUserText || book.publisherName === 'ALIAS'
        ? `${ui.editionPrefix} ${book.publisherName || 'ALIAS'} — ${ui.digitalEditionLabel}`
        : ui.digitalEditionLabel;
    ctx.fillText(`© ${copyYear}${cleanAuthor ? ` ${cleanAuthor}` : ''} — ${publisherCredit}`, cw / 2, 198 * pxPerMm);

    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
    if (options.selectorPageNum && typeof (doc as any).link === 'function') {
      (doc as any).link((pageWidth - 72) / 2, pageHeight - 24, 72, 10, {
        pageNumber: options.selectorPageNum,
      });
    }
  }

  // 2. Reserve TOC Pages
  const chapters = book.chapters || [];
  const storeCta = buildBookStoreCtaParagraphs(book, lang);
  const tocLinesPerPage = 20;
  const extraTocCount =
    (!book.isVerbatimUserText
      ? (book.generalIntroduction?.trim() ? 1 : 0) +
        (book.generalConclusion?.trim() ? 1 : 0) +
        (book.glossary?.length ? 1 : 0) +
        (book.bibliography?.length ? 1 : 0)
      : 0) + 1 + (storeCta ? 1 : 0);
  const tocPageCount = Math.max(1, Math.ceil((chapters.length + extraTocCount) / tocLinesPerPage));
  const tocPageIndices: number[] = [];
  for (let i = 0; i < tocPageCount; i++) {
    doc.addPage('a5', 'portrait');
    tocPageIndices.push(doc.getNumberOfPages());
  }

  // 3. Optional Character Gallery (fiction_novel only)
  if (book.characters && book.characters.length > 0 && book.specification?.bookCategory === 'fiction_novel') {
    doc.addPage('a5', 'portrait');
    const { canvas, ctx } = createCanvasPage();
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.headingHex;
    ctx.font = `bold ${4.8 * pxPerMm}px ${fontStack}`;
    ctx.fillText(ui.characterGalleryTitle, cw / 2, 28 * pxPerMm);

    let y = 44 * pxPerMm;
    ctx.textAlign = isRtl ? 'right' : 'left';
    for (const c of book.characters.slice(0, 6)) {
      ctx.fillStyle = palette.headingHex;
      ctx.font = `bold ${3.6 * pxPerMm}px ${fontStack}`;
      ctx.fillText(`${c.name} (${c.role})`, xTextStartPx, y);
      y += 5.5 * pxPerMm;
      ctx.fillStyle = palette.textHex;
      ctx.font = `${2.9 * pxPerMm}px ${fontStack}`;
      const info = `${ui.appearanceLabel}: ${c.appearance} | ${ui.clothingLabel}: ${c.clothing}`;
      const iLines = wrapCanvasText(ctx, info, contentWidthPx, isCjk);
      for (const ln of iLines.slice(0, 3)) {
        ctx.fillText(ln, xTextStartPx, y);
        y += 4.3 * pxPerMm;
      }
      y += 4 * pxPerMm;
    }
    doc.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
  }

  // 4. Optional General Introduction + Chapters + Conclusion / Glossary / Bibliography (Unicode Canvas)
  const chapterPageMap: Record<number, number> = {};
  const extraTocEntries: Array<{ label: string; page: number }> = [];
  const bodyFontSizePx = (isCjk ? 3.3 : 3.45) * pxPerMm;
  const lineHpx = (isCjk ? 5.1 : 5.3) * pxPerMm;
  const headFontSizePx = (isCjk ? 3.7 : 3.9) * pxPerMm;
  const headLineHpx = 5.4 * pxPerMm;
  const topYpx = 21 * pxPerMm;
  const bottomLimitPx = (pageHeight - 16) * pxPerMm;

  const renderCanvasMatterSection = (sectionTitle: string, paragraphs: string[]) => {
    const cleanPars = paragraphs.map((p) => stripMarkdownMarkers(p)).filter(Boolean);
    if (cleanPars.length === 0) return;

    let curPage = createCanvasPage();
    let isFirstMatterPage = true;
    curPage.ctx.direction = isRtl ? 'rtl' : 'ltr';
    curPage.ctx.textAlign = 'center';
    curPage.ctx.fillStyle = palette.headingHex;
    curPage.ctx.font = `bold ${4.4 * pxPerMm}px ${fontStack}`;
    curPage.ctx.fillText(sectionTitle, cw / 2, 27 * pxPerMm);
    curPage.ctx.strokeStyle = palette.isDark ? '#818CF8' : '#D2C3A0';
    curPage.ctx.lineWidth = 1.5;
    curPage.ctx.beginPath();
    curPage.ctx.moveTo(cw / 2 - 18 * pxPerMm, 31.5 * pxPerMm);
    curPage.ctx.lineTo(cw / 2 + 18 * pxPerMm, 31.5 * pxPerMm);
    curPage.ctx.stroke();

    let curYpx = 40 * pxPerMm;

    const commitMatterPage = () => {
      doc.addPage('a5', 'portrait');
      const pNo = doc.getNumberOfPages();
      if (isFirstMatterPage) {
        extraTocEntries.push({ label: sectionTitle, page: pNo });
        isFirstMatterPage = false;
      }
      curPage.ctx.save();
      curPage.ctx.direction = 'ltr';
      curPage.ctx.textAlign = 'center';
      curPage.ctx.fillStyle = palette.mutedHex;
      curPage.ctx.font = `${2.7 * pxPerMm}px "Times New Roman", serif`;
      curPage.ctx.fillText(`— ${pNo} —`, cw / 2, (pageHeight - 8.5) * pxPerMm);
      curPage.ctx.restore();
      doc.addImage(curPage.canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
    };

    for (const para of cleanPars) {
      curPage.ctx.font = `${bodyFontSizePx}px ${fontStack}`;
      const lines = wrapCanvasText(curPage.ctx, para, contentWidthPx, isCjk);
      for (const ln of lines) {
        if (curYpx + lineHpx > bottomLimitPx) {
          commitMatterPage();
          curPage = createCanvasPage();
          curYpx = topYpx;
          curPage.ctx.font = `${bodyFontSizePx}px ${fontStack}`;
        }
        curPage.ctx.direction = isRtl ? 'rtl' : 'ltr';
        curPage.ctx.textAlign = isRtl ? 'right' : 'left';
        curPage.ctx.fillStyle = palette.textHex;
        curPage.ctx.fillText(ln, xTextStartPx, curYpx);
        curYpx += lineHpx;
      }
      curYpx += 3 * pxPerMm;
    }
    commitMatterPage();
  };

  if (!book.isVerbatimUserText && book.generalIntroduction?.trim()) {
    renderCanvasMatterSection(
      ui.generalIntroTitle,
      book.generalIntroduction.split(/\n{2,}/)
    );
  }

  for (let cIdx = 0; cIdx < chapters.length; cIdx++) {
    const chapter = chapters[cIdx];
    options.onProgress?.(`[${PDF_LANGUAGE_OPTIONS.find((l) => l.code === lang)?.shortTag}] ${ui.chapterWord} ${chapter.number}/${chapters.length}...`);

    // Build sequential render items (heading, para, bullet, image)
    type CanvasRenderBlock =
      | { kind: 'image'; base64: string; caption?: string }
      | { kind: 'heading'; text: string; isAction: boolean }
      | { kind: 'para'; text: string }
      | { kind: 'bullet'; text: string };

    const blocks: CanvasRenderBlock[] = [];
    const paragraphs = chapter.paragraphs || [];
    const scenes = chapter.scenes || [];

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const matchingScenes = book.enableImages
        ? scenes.filter((s) => s.paragraphIndex === pIdx && s.imageUrl)
        : [];
      for (const matchingScene of matchingScenes) {
        if (matchingScene.imageUrl) {
          const imgB64 = await loadImageAsBase64(matchingScene.imageUrl);
          if (imgB64) {
            blocks.push({ kind: 'image', base64: imgB64, caption: matchingScene.caption });
          }
        }
      }
      const lines = paragraphs[pIdx].split(/\n+/).map((l) => l.trim()).filter(Boolean);
      for (const ln of lines) {
        if (!book.isVerbatimUserText && /^#{1,4}\s+/.test(ln)) {
          const cleanH = stripMarkdownMarkers(ln);
          if (cleanH) {
            const isAction = /actions?|plan|steps|خطوات|خطة|行动|指标/i.test(cleanH);
            blocks.push({ kind: 'heading', text: cleanH, isAction });
          }
        } else if (!book.isVerbatimUserText && /^[-*]\s+/.test(ln)) {
          const cleanB = stripMarkdownMarkers(ln.replace(/^[-*]\s+/, ''));
          if (cleanB) blocks.push({ kind: 'bullet', text: cleanB });
        } else {
          const cleanP = stripMarkdownMarkers(ln);
          if (cleanP) blocks.push({ kind: 'para', text: cleanP });
        }
      }
    }

    // Render across canvas pages cleanly
    let curPage = createCanvasPage();
    let curYpx = 0;
    const pendingImages: Array<{ base64: string; yMm: number; hMm: number }> = [];

    const drawRunningChrome = (ctx: CanvasRenderingContext2D, isFirst: boolean) => {
      ctx.save();
      ctx.direction = isRtl ? 'rtl' : 'ltr';
      if (!isFirst) {
        ctx.fillStyle = palette.mutedHex;
        ctx.font = `italic ${2.6 * pxPerMm}px ${fontStack}`;
        ctx.textAlign = isRtl ? 'right' : 'left';
        const shortBookT = (book.title || '').slice(0, 30);
        ctx.fillText(shortBookT, isRtl ? xRightPx : xLeftPx, 12 * pxPerMm);
        ctx.textAlign = isRtl ? 'left' : 'right';
        ctx.fillText(formatBookTypeLabel(book.type, lang), isRtl ? xLeftPx : xRightPx, 12 * pxPerMm);
        ctx.strokeStyle = palette.borderHex;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(xLeftPx, 14 * pxPerMm);
        ctx.lineTo(xRightPx, 14 * pxPerMm);
        ctx.stroke();
      }
      ctx.restore();
    };

    const flushCanvasPage = (isFirstOfChapter: boolean) => {
      doc.addPage('a5', 'portrait');
      const pageNum = doc.getNumberOfPages();
      if (isFirstOfChapter) {
        chapterPageMap[chapter.number] = pageNum;
      }
      // Draw subtle page number at bottom directly on canvas before committing
      curPage.ctx.save();
      curPage.ctx.direction = 'ltr';
      curPage.ctx.textAlign = 'center';
      curPage.ctx.fillStyle = palette.mutedHex;
      curPage.ctx.font = `${2.7 * pxPerMm}px "Times New Roman", serif`;
      curPage.ctx.fillText(`— ${pageNum} —`, cw / 2, (pageHeight - 8.5) * pxPerMm);
      curPage.ctx.restore();

      doc.addImage(
        curPage.canvas.toDataURL('image/jpeg', 0.88),
        'JPEG',
        0,
        0,
        pageWidth,
        pageHeight,
        undefined,
        'FAST'
      );

      for (const imgItem of pendingImages) {
        const fmt = imgItem.base64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc.addImage(imgItem.base64, fmt, marginMm, imgItem.yMm, contentWidthMm, imgItem.hMm, undefined, 'FAST');
      }
      pendingImages.length = 0;
    };

    // Draw chapter header on first page
    let isFirstChapterPage = true;
    drawRunningChrome(curPage.ctx, true);
    curPage.ctx.direction = isRtl ? 'rtl' : 'ltr';
    curPage.ctx.textAlign = 'center';

    const cleanTitle = stripLocalizedChapterPrefix(chapter.title || '');
    const headerTitle = isCjk
      ? `第 ${chapter.number} ${ui.chapterWord}`
      : `${ui.chapterWord} ${chapter.number}`;

    curPage.ctx.fillStyle = palette.headingHex;
    curPage.ctx.font = `bold ${4.6 * pxPerMm}px ${fontStack}`;
    curPage.ctx.fillText(headerTitle, cw / 2, 26 * pxPerMm);

    curPage.ctx.fillStyle = palette.mutedHex;
    curPage.ctx.font = `italic ${3.7 * pxPerMm}px ${fontStack}`;
    const chTitleLines = wrapCanvasText(curPage.ctx, cleanTitle, contentWidthPx, isCjk);
    let hdrY = 33 * pxPerMm;
    for (const ln of chTitleLines.slice(0, 2)) {
      curPage.ctx.fillText(ln, cw / 2, hdrY);
      hdrY += 5.0 * pxPerMm;
    }

    curPage.ctx.strokeStyle = palette.isDark ? '#818CF8' : '#D2C3A0';
    curPage.ctx.lineWidth = 1.6;
    curPage.ctx.beginPath();
    curPage.ctx.moveTo(cw / 2 - 18 * pxPerMm, hdrY);
    curPage.ctx.lineTo(cw / 2 + 18 * pxPerMm, hdrY);
    curPage.ctx.stroke();

    curYpx = hdrY + 6 * pxPerMm;
    if (chapter.epigraph) {
      curPage.ctx.fillStyle = palette.mutedHex;
      curPage.ctx.font = `italic ${2.9 * pxPerMm}px ${fontStack}`;
      const epiLines = wrapCanvasText(curPage.ctx, chapter.epigraph, contentWidthPx - 10 * pxPerMm, isCjk);
      for (const ln of epiLines.slice(0, 2)) {
        curPage.ctx.fillText(ln, cw / 2, curYpx);
        curYpx += 4.3 * pxPerMm;
      }
      curYpx += 4 * pxPerMm;
    }

    const nextPage = () => {
      flushCanvasPage(isFirstChapterPage);
      isFirstChapterPage = false;
      curPage = createCanvasPage();
      drawRunningChrome(curPage.ctx, false);
      curYpx = topYpx;
    };

    for (const blk of blocks) {
      if (blk.kind === 'image') {
        const imgHmm = 50;
        const blockHpx = (imgHmm + (blk.caption ? 10 : 4)) * pxPerMm;
        if (curYpx + blockHpx > bottomLimitPx) {
          nextPage();
        }
        pendingImages.push({ base64: blk.base64, yMm: curYpx / pxPerMm, hMm: imgHmm });
        curYpx += (imgHmm + 4) * pxPerMm;
        if (blk.caption) {
          curPage.ctx.save();
          curPage.ctx.direction = isRtl ? 'rtl' : 'ltr';
          curPage.ctx.textAlign = 'center';
          curPage.ctx.fillStyle = palette.mutedHex;
          curPage.ctx.font = `italic ${2.6 * pxPerMm}px ${fontStack}`;
          curPage.ctx.fillText(blk.caption.slice(0, 70), cw / 2, curYpx);
          curPage.ctx.restore();
          curYpx += 6 * pxPerMm;
        }
        continue;
      }

      if (blk.kind === 'heading') {
        curPage.ctx.font = `bold ${headFontSizePx}px ${fontStack}`;
        const lines = wrapCanvasText(curPage.ctx, blk.text, contentWidthPx, isCjk);
        const hPx = lines.length * headLineHpx + 6 * pxPerMm;
        const minFollowBodyPx = 2.5 * lineHpx;
        if (curYpx + hPx + minFollowBodyPx > bottomLimitPx) {
          nextPage();
          curPage.ctx.font = `bold ${headFontSizePx}px ${fontStack}`;
        }
        curYpx += 2.5 * pxPerMm;
        curPage.ctx.direction = isRtl ? 'rtl' : 'ltr';
        curPage.ctx.textAlign = isRtl ? 'right' : 'left';
        curPage.ctx.fillStyle = blk.isAction
          ? palette.isDark
            ? '#FBBF24'
            : '#785218'
          : palette.headingHex;
        for (const ln of lines) {
          curPage.ctx.fillText(ln, xTextStartPx, curYpx);
          curYpx += headLineHpx;
        }
        curYpx += 1.6 * pxPerMm;
        continue;
      }

      const isBullet = blk.kind === 'bullet';
      curPage.ctx.font = `${bodyFontSizePx}px ${fontStack}`;
      const maxW = isBullet ? contentWidthPx - 5 * pxPerMm : contentWidthPx;
      const lines = wrapCanvasText(curPage.ctx, blk.text, maxW, isCjk);

      for (let i = 0; i < lines.length; i++) {
        if (curYpx + lineHpx > bottomLimitPx) {
          nextPage();
          curPage.ctx.font = `${bodyFontSizePx}px ${fontStack}`;
        }
        curPage.ctx.direction = isRtl ? 'rtl' : 'ltr';
        curPage.ctx.textAlign = isRtl ? 'right' : 'left';
        curPage.ctx.fillStyle = palette.textHex;
        if (isBullet && i === 0) {
          curPage.ctx.fillText('•', xTextStartPx, curYpx);
        }
        const textX = isBullet
          ? isRtl
            ? xTextStartPx - 4.5 * pxPerMm
            : xTextStartPx + 4.5 * pxPerMm
          : xTextStartPx;
        curPage.ctx.fillText(lines[i], textX, curYpx);
        curYpx += lineHpx;
      }
      curYpx += (isBullet ? 1.8 : 3.2) * pxPerMm;
    }

    flushCanvasPage(isFirstChapterPage);
  }

  if (!book.isVerbatimUserText) {
    if (book.generalConclusion?.trim()) {
      renderCanvasMatterSection(
        ui.generalConclusionTitle,
        book.generalConclusion.split(/\n{2,}/)
      );
    }
    if (book.glossary && book.glossary.length > 0) {
      renderCanvasMatterSection(
        ui.glossaryTitle,
        book.glossary.map((g) => `${g.term} : ${g.definition}`)
      );
    }
    if (book.bibliography && book.bibliography.length > 0) {
      renderCanvasMatterSection(ui.bibliographyTitle, book.bibliography);
    }
  }

  const unicodeThankYou = buildPurchaseThankYouSection(book, lang);
  renderCanvasMatterSection(unicodeThankYou.sectionTitle, [
    unicodeThankYou.headline,
    ...unicodeThankYou.paragraphs,
    unicodeThankYou.signature,
  ]);

  if (storeCta) {
    renderCanvasMatterSection(storeCta.sectionTitle, [storeCta.headline, ...storeCta.paragraphs]);
    if (storeCta.storeUrl && typeof (doc as any).link === 'function') {
      (doc as any).link(16, 150, pageWidth - 32, 24, { url: storeCta.storeUrl });
    }
  }

  const endPage = doc.getNumberOfPages();

  // 5. Populate Reserved TOC Pages in RTL / CJK
  const unicodeTocRows: Array<{ label: string; page: number }> = [];
  for (const entry of extraTocEntries) {
    if (entry.label === ui.generalIntroTitle) {
      unicodeTocRows.push(entry);
    }
  }
  for (const c of chapters) {
    const targetPage = chapterPageMap[c.number] || startPage + tocPageCount;
    const cleanChT = stripLocalizedChapterPrefix(c.title || '');
    const label = isCjk ? `第${c.number}章 : ${cleanChT}` : `${ui.chapterWord} ${c.number} : ${cleanChT}`;
    unicodeTocRows.push({ label, page: targetPage });
  }
  for (const entry of extraTocEntries) {
    if (entry.label !== ui.generalIntroTitle) {
      unicodeTocRows.push(entry);
    }
  }

  for (let tIdx = 0; tIdx < tocPageIndices.length; tIdx++) {
    const pageNo = tocPageIndices[tIdx];
    doc.setPage(pageNo);
    const { canvas, ctx } = createCanvasPage();
    ctx.direction = isRtl ? 'rtl' : 'ltr';

    if (tIdx === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = palette.headingHex;
      ctx.font = `bold ${4.8 * pxPerMm}px ${fontStack}`;
      ctx.fillText(ui.tocTitle, cw / 2, 29 * pxPerMm);
      ctx.strokeStyle = palette.isDark ? '#818CF8' : '#C8B48C';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cw / 2 - 20 * pxPerMm, 33.5 * pxPerMm);
      ctx.lineTo(cw / 2 + 20 * pxPerMm, 33.5 * pxPerMm);
      ctx.stroke();
    }

    let ty = (tIdx === 0 ? 47 : 26) * pxPerMm;
    const slice = unicodeTocRows.slice(tIdx * tocLinesPerPage, (tIdx + 1) * tocLinesPerPage);

    for (const row of slice) {
      const targetPage = row.page;
      const label = row.label;

      ctx.fillStyle = palette.headingHex;
      ctx.font = `bold ${3.2 * pxPerMm}px ${fontStack}`;
      ctx.textAlign = isRtl ? 'right' : 'left';
      const maxLabelPx = contentWidthPx - 16 * pxPerMm;
      const trimmedLabel =
        ctx.measureText(label).width > maxLabelPx ? `${label.slice(0, 38)}...` : label;
      ctx.fillText(trimmedLabel, xTextStartPx, ty);

      ctx.textAlign = isRtl ? 'left' : 'right';
      ctx.fillStyle = palette.mutedHex;
      ctx.fillText(`${targetPage}`, isRtl ? xLeftPx : xRightPx, ty);

      if (typeof (doc as any).link === 'function') {
        (doc as any).link(marginMm, ty / pxPerMm - 4, contentWidthMm, 6, {
          pageNumber: targetPage,
        });
      }
      ty += 7.2 * pxPerMm;
    }

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.mutedHex;
    ctx.font = `${2.7 * pxPerMm}px "Times New Roman", serif`;
    ctx.fillText(`— ${pageNo} —`, cw / 2, (pageHeight - 8.5) * pxPerMm);

    doc.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
  }

  return {
    lang,
    startPage,
    endPage,
    pageCount: endPage - startPage + 1,
    translatedTitle: book.title || '',
  };
}

// ============================================================================
// LATIN EDITION RENDERER (Français, English, Español) VIA jsPDF NATIVE TIMES
// ============================================================================

async function renderLatinEditionIntoDoc(
  doc: jsPDF,
  book: Book,
  lang: PdfLanguageCode,
  ui: PdfUiLocaleStrings,
  pageWidth: number,
  pageHeight: number,
  options: {
    selectorPageNum?: number;
    onProgress?: (msg: string) => void;
    docPalette?: DocumentThemePalette;
    washedBgDataUrl?: string | null;
  }
): Promise<EditionPageSpan> {
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const chapters = book.chapters || [];
  const palette = options.docPalette || getDocumentThemePalette(book);
  const washedBgDataUrl = options.washedBgDataUrl || null;
  const textRgb = palette.textRgb;
  const headingRgb = palette.headingRgb;
  const mutedRgb = palette.mutedRgb;
  const borderRgb = palette.borderRgb;

  // 1. Interior Title Page
  doc.addPage('a5', 'portrait');
  const startPage = doc.getNumberOfPages();
  paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);

  doc.setFont('times', 'bold');
  doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
  doc.setFontSize(17.5);
  const titleLines = doc.splitTextToSize(sanitizeForPdfText(book.title, false, lang), contentWidth);
  doc.text(titleLines, pageWidth / 2, 46, { align: 'center' });

  let nextY = 46 + titleLines.length * 7;
  if (book.subtitle) {
    doc.setFont('times', 'italic');
    doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
    doc.setFontSize(10.5);
    const subL = doc.splitTextToSize(sanitizeForPdfText(book.subtitle, false, lang), contentWidth);
    doc.text(subL, pageWidth / 2, nextY + 2, { align: 'center' });
    nextY += subL.length * 5 + 4;
  }

  const ruleY = Math.max(72, nextY + 6);
  doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
  doc.setLineWidth(0.4);
  doc.line(pageWidth / 2 - 25, ruleY, pageWidth / 2 + 25, ruleY);

  const cleanAuthor = sanitizeForPdfText((book.authorName || '').trim(), false, lang);
  const copyYear = new Date(book.createdAt || Date.now()).getFullYear();
  let metaCursorY = ruleY + 12;
  if (cleanAuthor) {
    doc.setFont('times', 'bold');
    doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
    doc.setFontSize(10.5);
    doc.text(cleanAuthor, pageWidth / 2, metaCursorY, { align: 'center' });
    metaCursorY += 9;
  }

  doc.setFont('times', 'normal');
  doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
  doc.setFontSize(9);
  doc.text(`${sanitizeForPdfText(ui.collectionLabel, false, lang)} : ${sanitizeForPdfText(formatBookTypeLabel(book.type, lang), false, lang)}`, pageWidth / 2, metaCursorY, { align: 'center' });
  const langNative = PDF_LANGUAGE_OPTIONS.find((l) => l.code === lang)?.nativeName || book.language;
  const audienceLine =
    book.targetAudience && !['tous publics', 'general', 'general audience', 'todo público'].includes(book.targetAudience.toLowerCase())
      ? `${sanitizeForPdfText(ui.languageLabel, false, lang)} : ${sanitizeForPdfText(langNative, false, lang)} | ${sanitizeForPdfText(ui.audienceLabel, false, lang)} : ${sanitizeForPdfText(book.targetAudience, false, lang)}`
      : `${sanitizeForPdfText(ui.languageLabel, false, lang)} : ${sanitizeForPdfText(langNative, false, lang)}`;
  doc.text(audienceLine, pageWidth / 2, metaCursorY + 6.5, { align: 'center' });

  if (book.description) {
    doc.setFont('times', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
    const descLines = doc.splitTextToSize(sanitizeForPdfText(book.description, false, lang), contentWidth - 10);
    doc.text(descLines.slice(0, 7), pageWidth / 2, metaCursorY + 17, { align: 'center' });
  }

  if (options.selectorPageNum) {
    const btnW = 72;
    const btnH = 8.5;
    const btnX = (pageWidth - btnW) / 2;
    const btnY = pageHeight - 28;
    doc.setFillColor(238, 242, 255);
    doc.setDrawColor(99, 102, 241);
    doc.setLineWidth(0.35);
    doc.rect(btnX, btnY, btnW, btnH, 'FD');
    doc.setFont('times', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(30, 58, 138);
    doc.text(`< ${sanitizeForPdfText(ui.backToLanguageMenu, false, lang)}`, pageWidth / 2, btnY + 5.6, { align: 'center' });
    if (typeof (doc as any).link === 'function') {
      (doc as any).link(btnX, btnY, btnW, btnH, { pageNumber: options.selectorPageNum });
    }
  }

  doc.setFont('times', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
  const latinPublisherCredit =
    book.isVerbatimUserText || book.publisherName === 'ALIAS'
      ? `${sanitizeForPdfText(ui.editionPrefix, false, lang)} ${book.publisherName || 'ALIAS'} - ${sanitizeForPdfText(ui.digitalEditionLabel, false, lang)}`
      : sanitizeForPdfText(ui.digitalEditionLabel, false, lang);
  doc.text(
    `© ${copyYear}${cleanAuthor ? ` ${cleanAuthor}` : ''} - ${latinPublisherCredit}`,
    pageWidth / 2,
    pageHeight - 13,
    { align: 'center' }
  );

  // 2. Reserve TOC Pages
  const latinStoreCta = buildBookStoreCtaParagraphs(book, lang);
  const tocLinesPerPage = 15;
  const extraLatinTocCount =
    (!book.isVerbatimUserText
      ? (book.generalIntroduction?.trim() ? 1 : 0) +
        (book.generalConclusion?.trim() ? 1 : 0) +
        (book.glossary?.length ? 1 : 0) +
        (book.bibliography?.length ? 1 : 0)
      : 0) + 1 + (latinStoreCta ? 1 : 0);
  const tocPageCount = Math.max(1, Math.ceil((chapters.length + extraLatinTocCount) / tocLinesPerPage));
  const tocPageIndices: number[] = [];
  for (let i = 0; i < tocPageCount; i++) {
    doc.addPage('a5', 'portrait');
    tocPageIndices.push(doc.getNumberOfPages());
  }

  // 3. Optional Character Gallery (fiction_novel)
  if (book.characters && book.characters.length > 0 && book.specification?.bookCategory === 'fiction_novel') {
    options.onProgress?.('Intégration de la galerie des personnages...');
    doc.addPage('a5', 'portrait');
    paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);

    doc.setFont('times', 'bold');
    doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
    doc.setFontSize(14);
    doc.text(sanitizeForPdfText(ui.characterGalleryTitle, false, lang), pageWidth / 2, 30, { align: 'center' });
    doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
    doc.line(pageWidth / 2 - 25, 34, pageWidth / 2 + 25, 34);

    let charY = 46;
    for (const char of book.characters) {
      if (charY > 170) {
        doc.addPage('a5', 'portrait');
        paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
        charY = 30;
      }

      doc.setFont('times', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
      doc.text(`${sanitizeForPdfText(char.name, false, lang)} (${sanitizeForPdfText(char.role, false, lang)})`, margin, charY);

      doc.setFont('times', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
      doc.text(`${sanitizeForPdfText(ui.ageLabel, false, lang)} : ${sanitizeForPdfText(char.age, false, lang)}`, margin, charY + 5);

      doc.setFont('times', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
      const descText = `${sanitizeForPdfText(ui.appearanceLabel, false, lang)} : ${sanitizeForPdfText(char.appearance, false, lang)} | ${sanitizeForPdfText(ui.clothingLabel, false, lang)} : ${sanitizeForPdfText(char.clothing, false, lang)} | ${sanitizeForPdfText(ui.featureLabel, false, lang)} : ${sanitizeForPdfText(char.distinctiveFeatures, false, lang)}`;
      const descLines = doc.splitTextToSize(descText, contentWidth);
      doc.text(descLines, margin, charY + 10);

      charY += 15 + descLines.length * 4;
    }
  }

  const tocEntriesExtra: Array<{ label: string; page: number }> = [];

  const renderLatinMatterSection = async (sectionTitle: string, rawBlocks: string[]) => {
    const cleanBlocks = rawBlocks.map((b) => b.trim()).filter(Boolean);
    if (cleanBlocks.length === 0) return;

    addContentPageWithBorders(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
    const firstSectionPage = doc.getNumberOfPages();
    tocEntriesExtra.push({ label: sectionTitle, page: firstSectionPage });

    doc.setFont('times', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
    doc.text(sanitizeForPdfText(sectionTitle, false, lang), pageWidth / 2, 27, { align: 'center' });
    doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
    doc.setLineWidth(0.4);
    doc.line(pageWidth / 2 - 20, 31.5, pageWidth / 2 + 20, 31.5);

    let curY = 40;
    const bodyFont = 9.4;
    const lineH = 4.55;
    const bottomLim = pageHeight - 16;

    for (const blk of cleanBlocks) {
      const lines = blk.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      for (const rawLine of lines) {
        const normalizedLine = normalizeMathAndChemistryNotation(rawLine);
        const isBullet = /^[-*]\s+/.test(normalizedLine);
        const plainBody = normalizedLine.replace(/^[-*]\s+/, '').replace(/\*\*/g, '');

        if (containsNonWinAnsiMathOrUnicode(plainBody) && typeof document !== 'undefined') {
          const formulaCard = await renderFormulaLineToImage(plainBody, contentWidth, isBullet);
          if (formulaCard) {
            if (curY + formulaCard.heightMm > bottomLim) {
              addContentPageWithBorders(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
              curY = 22;
            }
            doc.addImage(formulaCard.dataUrl, 'PNG', margin, curY, contentWidth, formulaCard.heightMm, undefined, 'FAST');
            curY += formulaCard.heightMm + 2.2;
            continue;
          }
        }

        doc.setFont('times', 'normal');
        doc.setFontSize(bodyFont);
        doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
        const safeText = sanitizeForPdfText(plainBody, false, lang);
        const wrapped = doc.splitTextToSize(safeText, isBullet ? contentWidth - 5 : contentWidth) as string[];
        if (wrapped.length === 0) continue;

        if (curY + wrapped.length * lineH > bottomLim) {
          const linesFit = Math.floor((bottomLim - curY) / lineH);
          if (!isBullet && linesFit >= 2 && wrapped.length - linesFit >= 2) {
            doc.text(wrapped.slice(0, linesFit), margin, curY);
            addContentPageWithBorders(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
            curY = 22;
            doc.setFont('times', 'normal');
            doc.setFontSize(bodyFont);
            doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
            const remLines = wrapped.slice(linesFit);
            doc.text(remLines, margin, curY);
            curY += remLines.length * lineH + 2.6;
            continue;
          }
          addContentPageWithBorders(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
          curY = 22;
        }
        if (isBullet) {
          doc.text('-', margin + 1.2, curY);
          doc.text(wrapped, margin + 4.8, curY);
        } else {
          doc.text(wrapped, margin, curY);
        }
        curY += wrapped.length * lineH + 2.6;
      }
      curY += 0.8;
    }
  };

  if (!book.isVerbatimUserText && book.generalIntroduction?.trim()) {
    await renderLatinMatterSection(
      ui.generalIntroTitle,
      book.generalIntroduction.split(/\n{2,}/)
    );
  }

  // 4. Chapters with Balanced Pagination
  const chapterPageMap: { [chapNumber: number]: number } = {};
  const firstChapterPageCandidates: number[] = [];

  type TypographyProfile = {
    margin: number;
    fontSize: number;
    lineHeight: number;
    paraGap: number;
    bulletGap: number;
    subBefore: number;
    subAfter: number;
    subFontSize: number;
    subLineHeight: number;
    bottomY: number;
    firstPageBodyStartOffset: number;
    contTopY: number;
    imgHeight: number;
  };

  const STANDARD_PROFILE: TypographyProfile = {
    margin: 14.2,
    fontSize: 9.25,
    lineHeight: 4.35,
    paraGap: 2.65,
    bulletGap: 1.55,
    subBefore: 3.3,
    subAfter: 1.8,
    subFontSize: 10.2,
    subLineHeight: 4.85,
    bottomY: pageHeight - 15.5,
    firstPageBodyStartOffset: 43.5,
    contTopY: 21.5,
    imgHeight: 50,
  };

  const COMMERCIAL_TIGHT_PROFILE: TypographyProfile = {
    margin: 13.5,
    fontSize: 8.95,
    lineHeight: 4.12,
    paraGap: 2.15,
    bulletGap: 1.3,
    subBefore: 2.8,
    subAfter: 1.45,
    subFontSize: 9.9,
    subLineHeight: 4.6,
    bottomY: pageHeight - 14.5,
    firstPageBodyStartOffset: 41.5,
    contTopY: 20.5,
    imgHeight: 46,
  };

  const COMMERCIAL_COMFY_PROFILE: TypographyProfile = {
    margin: 14.5,
    fontSize: 9.45,
    lineHeight: 4.55,
    paraGap: 3.0,
    bulletGap: 1.75,
    subBefore: 3.6,
    subAfter: 2.0,
    subFontSize: 10.35,
    subLineHeight: 5.0,
    bottomY: pageHeight - 16,
    firstPageBodyStartOffset: 44.5,
    contTopY: 22,
    imgHeight: 52,
  };

  type SectionFlowItem = { type: 'para' | 'bullet'; text: string; preLines?: string[] };

  type ChapterUnit =
    | { kind: 'image'; base64: string; caption?: string; chapNum: number; sceneNum: number }
    | { kind: 'arabic'; dataUrl: string; cardHeightMm: number; prefixText?: string; suffixText?: string }
    | { kind: 'formula'; dataUrl: string; cardHeightMm: number; isBullet: boolean }
    | { kind: 'section'; heading?: string; isActionCallout: boolean; items: SectionFlowItem[] };

  const measureUnitHeight = (unit: ChapterUnit, profile: TypographyProfile, isFirstOnPage: boolean): number => {
    const cWidth = pageWidth - profile.margin * 2;
    if (unit.kind === 'image') {
      return profile.imgHeight + (unit.caption ? 10 : 4);
    }
    if (unit.kind === 'formula') {
      return unit.cardHeightMm + (unit.isBullet ? profile.bulletGap : profile.paraGap);
    }
    if (unit.kind === 'arabic') {
      let h = 0;
      if (unit.prefixText) {
        doc.setFont('times', 'normal');
        doc.setFontSize(profile.fontSize);
        const lines = doc.splitTextToSize(unit.prefixText, cWidth);
        h += lines.length * profile.lineHeight + 3;
      }
      h += unit.cardHeightMm + 4;
      if (unit.suffixText) {
        doc.setFont('times', 'normal');
        doc.setFontSize(profile.fontSize);
        const lines = doc.splitTextToSize(unit.suffixText, cWidth);
        h += lines.length * profile.lineHeight + profile.paraGap;
      }
      return h;
    }

    let h = 0;
    const innerWidth = unit.isActionCallout ? cWidth - 8 : cWidth;
    if (unit.heading) {
      doc.setFont('times', 'bold');
      doc.setFontSize(profile.subFontSize);
      const hLines = doc.splitTextToSize(unit.heading, innerWidth);
      h += (isFirstOnPage ? 0 : profile.subBefore) + hLines.length * profile.subLineHeight + profile.subAfter;
    }
    doc.setFont('times', 'normal');
    doc.setFontSize(profile.fontSize);
    unit.items.forEach((it, idx) => {
      const w = it.type === 'bullet' ? innerWidth - 5 : innerWidth;
      const lines = it.preLines ?? doc.splitTextToSize(it.text, w);
      const isLast = idx === unit.items.length - 1;
      h += lines.length * profile.lineHeight + (it.type === 'bullet' ? (isLast ? profile.paraGap : profile.bulletGap) : profile.paraGap);
    });
    if (unit.isActionCallout) {
      h += 4.5;
    }
    return h;
  };

  const unpackSectionsForFlow = (unit: ChapterUnit, profile: TypographyProfile): ChapterUnit[] => {
    if (unit.kind !== 'section' || unit.items.length <= 1) return [unit];
    const maxUsablePageH = profile.bottomY - profile.contTopY - 4;
    if (unit.isActionCallout && unit.items.length <= 5 && measureUnitHeight(unit, profile, true) <= maxUsablePageH) {
      return [unit];
    }
    return unit.items.map((item, idx) => ({
      kind: 'section',
      heading: idx === 0 ? unit.heading : undefined,
      isActionCallout: unit.isActionCallout,
      items: [item],
    }));
  };

  const trySplitSectionPara = (
    unit: Extract<ChapterUnit, { kind: 'section' }>,
    profile: TypographyProfile,
    availH: number,
    isFirstOnPage: boolean,
    requireTailMinimum: boolean = true
  ): { head: ChapterUnit; tail: ChapterUnit } | null => {
    if (unit.items.length !== 1 || unit.items[0].type !== 'para') return null;

    const cWidth = pageWidth - profile.margin * 2;
    const innerWidth = unit.isActionCallout ? cWidth - 8 : cWidth;

    let headingH = 0;
    if (unit.heading) {
      doc.setFont('times', 'bold');
      doc.setFontSize(profile.subFontSize);
      const hLines = doc.splitTextToSize(unit.heading, innerWidth);
      headingH = (isFirstOnPage ? 0 : profile.subBefore) + hLines.length * profile.subLineHeight + profile.subAfter;
    }

    doc.setFont('times', 'normal');
    doc.setFontSize(profile.fontSize);
    const wrapped = unit.items[0].preLines ?? (doc.splitTextToSize(unit.items[0].text, innerWidth) as string[]);
    if (wrapped.length < 4) return null;

    const calloutPad = unit.isActionCallout ? 4.5 : 0;
    const usableForLines = availH - headingH - calloutPad - profile.paraGap;
    const linesFit = Math.floor(usableForLines / profile.lineHeight);
    const minTailLines = requireTailMinimum ? 2 : 1;

    if (linesFit < 2 || wrapped.length - linesFit < minTailLines) {
      return null;
    }

    const head: ChapterUnit = {
      kind: 'section',
      heading: unit.heading,
      isActionCallout: unit.isActionCallout,
      items: [{ type: 'para', text: unit.items[0].text, preLines: wrapped.slice(0, linesFit) }],
    };
    const tail: ChapterUnit = {
      kind: 'section',
      heading: undefined,
      isActionCallout: unit.isActionCallout,
      items: [{ type: 'para', text: unit.items[0].text, preLines: wrapped.slice(linesFit) }],
    };

    if (measureUnitHeight(head, profile, isFirstOnPage) > availH + 0.05) {
      return null;
    }
    return { head, tail };
  };

  const paginateUnits = (rawUnits: ChapterUnit[], profile: TypographyProfile, firstPageStartY: number) => {
    const queue = rawUnits.flatMap((u) => unpackSectionsForFlow(u, profile));
    const pages: Array<{ units: ChapterUnit[]; startY: number; usedHeight: number }> = [];
    let currentUnits: ChapterUnit[] = [];
    let curY = firstPageStartY;
    let currentStartY = firstPageStartY;

    while (queue.length > 0) {
      const unit = queue.shift()!;
      const isFirstOnPage = currentUnits.length === 0;
      const unitH = measureUnitHeight(unit, profile, isFirstOnPage);
      const availH = profile.bottomY - curY;

      if (!isFirstOnPage && curY + unitH > profile.bottomY) {
        if (unit.kind === 'section') {
          const splitRes = trySplitSectionPara(unit, profile, availH, false, true);
          if (splitRes) {
            currentUnits.push(splitRes.head);
            curY += measureUnitHeight(splitRes.head, profile, false);
            pages.push({
              units: currentUnits,
              startY: currentStartY,
              usedHeight: curY - currentStartY,
            });
            currentUnits = [];
            currentStartY = profile.contTopY;
            curY = profile.contTopY;
            queue.unshift(splitRes.tail);
            continue;
          }
        }

        pages.push({
          units: currentUnits,
          startY: currentStartY,
          usedHeight: curY - currentStartY,
        });
        currentUnits = [];
        currentStartY = profile.contTopY;
        curY = profile.contTopY;
        queue.unshift(unit);
        continue;
      }

      if (isFirstOnPage && curY + unitH > profile.bottomY && unit.kind === 'section') {
        const splitRes = trySplitSectionPara(unit, profile, availH, true, false);
        if (splitRes) {
          currentUnits.push(splitRes.head);
          curY += measureUnitHeight(splitRes.head, profile, true);
          pages.push({
            units: currentUnits,
            startY: currentStartY,
            usedHeight: curY - currentStartY,
          });
          currentUnits = [];
          currentStartY = profile.contTopY;
          curY = profile.contTopY;
          queue.unshift(splitRes.tail);
          continue;
        }
      }

      currentUnits.push(unit);
      curY += measureUnitHeight(unit, profile, isFirstOnPage);
    }

    if (currentUnits.length > 0 || pages.length === 0) {
      pages.push({
        units: currentUnits,
        startY: currentStartY,
        usedHeight: curY - currentStartY,
      });
    }

    if (pages.length >= 2) {
      const lastIdx = pages.length - 1;
      const prevIdx = pages.length - 2;
      const lastCap = profile.bottomY - pages[lastIdx].startY;
      const prevCap = profile.bottomY - pages[prevIdx].startY;
      while (pages[lastIdx].usedHeight < lastCap * 0.48 && pages[prevIdx].units.length > 1) {
        const candidate = pages[prevIdx].units[pages[prevIdx].units.length - 1];
        const candidateH = measureUnitHeight(candidate, profile, false);
        if (pages[lastIdx].usedHeight + candidateH > lastCap) {
          break;
        }
        const prevRemainingUnits = pages[prevIdx].units.slice(0, -1);
        const prevNewHeight = prevRemainingUnits.reduce(
          (acc, u, idx) => acc + measureUnitHeight(u, profile, idx === 0),
          0
        );
        if (prevNewHeight < prevCap * 0.62) {
          break;
        }
        pages[prevIdx].units.pop();
        pages[lastIdx].units.unshift(candidate);
        pages[prevIdx].usedHeight = prevNewHeight;
        pages[lastIdx].usedHeight = pages[lastIdx].units.reduce(
          (acc, u, idx) => acc + measureUnitHeight(u, profile, idx === 0),
          0
        );
      }
    }

    return pages;
  };

  for (let cIdx = 0; cIdx < chapters.length; cIdx++) {
    const chapter = chapters[cIdx];
    options.onProgress?.(`[${PDF_LANGUAGE_OPTIONS.find((l) => l.code === lang)?.shortTag}] ${ui.chapterWord} ${chapter.number}/${chapters.length}...`);

    const rawUnits: ChapterUnit[] = [];
    const paragraphs = chapter.paragraphs || [];
    const scenes = chapter.scenes || [];
    let currentSection: Extract<ChapterUnit, { kind: 'section' }> | null = null;

    const flushCurrentSection = () => {
      if (currentSection && (currentSection.heading || currentSection.items.length > 0)) {
        rawUnits.push(currentSection);
      }
      currentSection = null;
    };

    for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const paragraph = paragraphs[pIdx];

      const matchingScenes = book.enableImages
        ? scenes.filter((s) => s.paragraphIndex === pIdx && s.imageUrl)
        : [];
      for (const matchingScene of matchingScenes) {
        if (matchingScene.imageUrl) {
          try {
            const sceneBase64 = await loadImageAsBase64(matchingScene.imageUrl);
            if (sceneBase64) {
              flushCurrentSection();
              rawUnits.push({
                kind: 'image',
                base64: sceneBase64,
                caption: matchingScene.caption ? sanitizeForPdfText(matchingScene.caption, false, lang) : undefined,
                chapNum: chapter.number,
                sceneNum: matchingScene.sceneNumber,
              });
            }
          } catch {
            // Move forward
          }
        }
      }

      const rawLines = paragraph.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      for (const line of rawLines) {
        if (containsArabic(line)) {
          const match = line.match(/(«[\u0600-\u06FF\s،؛ـ؟.:ﷺ]*»|[\u0600-\u06FF\s،؛ـ؟.:ﷺ]{8,})/);
          if (match && match[0]) {
            const rawArabic = match[0];
            const beforeArabic = line.slice(0, match.index).trim();
            const afterArabic = line.slice((match.index || 0) + rawArabic.length).trim();
            const arabicCard = await renderArabicCardToImage(rawArabic, pageWidth - STANDARD_PROFILE.margin * 2);
            if (arabicCard) {
              flushCurrentSection();
              rawUnits.push({
                kind: 'arabic',
                dataUrl: arabicCard.dataUrl,
                cardHeightMm: arabicCard.heightMm,
                prefixText: beforeArabic ? sanitizeForPdfText(beforeArabic, false, lang) : undefined,
                suffixText: afterArabic ? sanitizeForPdfText(afterArabic, false, lang) : undefined,
              });
              continue;
            }
          }
        }

        const normalizedLine = book.isVerbatimUserText ? line : normalizeMathAndChemistryNotation(line);

        if (!book.isVerbatimUserText && /^#{1,4}\s+/.test(normalizedLine)) {
          const cleanHeading = sanitizeForPdfText(normalizedLine.replace(/^#{1,4}\s+/, ''), false, lang);
          if (cleanHeading) {
            flushCurrentSection();
            const isActionCallout = /actions?\s+pratiques?|practical\s+actions?|acciones?\s+pr[aá]cticas?|plan\s+d['’]action|action\s+plan|indicateurs|tracking\s+kpis|rep[èe]res|takeaways/i.test(cleanHeading);
            currentSection = {
              kind: 'section',
              heading: cleanHeading,
              isActionCallout,
              items: [],
            };
          }
          continue;
        }

        const isBulletLine = !book.isVerbatimUserText && /^[\-\*]\s+/.test(normalizedLine);
        const bodyRaw = isBulletLine ? normalizedLine.replace(/^[\-\*]\s+/, '') : normalizedLine;

        if (!book.isVerbatimUserText && containsNonWinAnsiMathOrUnicode(bodyRaw) && typeof document !== 'undefined') {
          const fWidth = pageWidth - STANDARD_PROFILE.margin * 2;
          const formulaCard = await renderFormulaLineToImage(bodyRaw, fWidth, isBulletLine);
          if (formulaCard) {
            flushCurrentSection();
            rawUnits.push({
              kind: 'formula',
              dataUrl: formulaCard.dataUrl,
              cardHeightMm: formulaCard.heightMm,
              isBullet: isBulletLine,
            });
            continue;
          }
        }

        if (isBulletLine) {
          const cleanBullet = sanitizeForPdfText(bodyRaw, false, lang);
          if (cleanBullet) {
            if (!currentSection) {
              currentSection = { kind: 'section', isActionCallout: false, items: [] };
            }
            currentSection.items.push({ type: 'bullet', text: cleanBullet });
          }
          continue;
        }

        const cleanPara = sanitizeForPdfText(bodyRaw, !!book.isVerbatimUserText, lang);
        if (cleanPara) {
          if (!currentSection) {
            currentSection = { kind: 'section', isActionCallout: false, items: [] };
          }
          currentSection.items.push({ type: 'para', text: cleanPara });
          if (!currentSection.isActionCallout && !currentSection.heading) {
            flushCurrentSection();
          }
        }
      }

      if (currentSection && !currentSection.isActionCallout) {
        flushCurrentSection();
      }
    }
    flushCurrentSection();

    const computeHeaderAndEpigraphHeight = (profile: TypographyProfile): { epigraphLines: string[]; bodyStartY: number; headerRuleY: number } => {
      const cWidth = pageWidth - profile.margin * 2;
      let startY = profile.firstPageBodyStartOffset;
      let headerRuleY = 40;
      if (book.isVerbatimUserText) {
        doc.setFont('times', 'bold');
        doc.setFontSize(13);
        const vHeader = sanitizeForPdfText(chapter.title || `${ui.sectionWord} ${chapter.number}`, true, lang);
        const hLines = doc.splitTextToSize(vHeader, cWidth);
        headerRuleY = 28 + hLines.length * 5.2 + 2;
        startY = headerRuleY + 7;
      } else {
        const cleanChTitle = stripLocalizedChapterPrefix(chapter.title || '');
        doc.setFont('times', 'italic');
        doc.setFontSize(10.5);
        const cleanHeaderTitle = sanitizeForPdfText(cleanChTitle, false, lang);
        const subTitleLines = doc.splitTextToSize(cleanHeaderTitle, cWidth);
        headerRuleY = 34 + subTitleLines.length * 4.5 + 2;
        startY = headerRuleY + 6;
      }

      let epigraphLines: string[] = [];
      if (chapter.epigraph) {
        doc.setFont('times', 'italic');
        doc.setFontSize(8.4);
        epigraphLines = doc.splitTextToSize(sanitizeForPdfText(chapter.epigraph, false, lang), cWidth - 10);
        startY += epigraphLines.length * 4.4 + 5;
      }

      return { epigraphLines, bodyStartY: startY, headerRuleY };
    };

    const getLastFillRatio = (plan: Array<{ startY: number; usedHeight: number }>, profile: TypographyProfile) => {
      if (plan.length === 0) return 0;
      const last = plan[plan.length - 1];
      const cap = Math.max(20, profile.bottomY - last.startY);
      return last.usedHeight / cap;
    };

    let activeProfile = STANDARD_PROFILE;
    let headerMetrics = computeHeaderAndEpigraphHeight(activeProfile);
    let plannedPages = paginateUnits(rawUnits, activeProfile, headerMetrics.bodyStartY);

    if (plannedPages.length >= 2 && getLastFillRatio(plannedPages, activeProfile) < 0.45) {
      const tightMetrics = computeHeaderAndEpigraphHeight(COMMERCIAL_TIGHT_PROFILE);
      const tightPlan = paginateUnits(rawUnits, COMMERCIAL_TIGHT_PROFILE, tightMetrics.bodyStartY);
      const tightFill = getLastFillRatio(tightPlan, COMMERCIAL_TIGHT_PROFILE);

      const comfyMetrics = computeHeaderAndEpigraphHeight(COMMERCIAL_COMFY_PROFILE);
      const comfyPlan = paginateUnits(rawUnits, COMMERCIAL_COMFY_PROFILE, comfyMetrics.bodyStartY);
      const comfyFill = getLastFillRatio(comfyPlan, COMMERCIAL_COMFY_PROFILE);

      const stdFill = getLastFillRatio(plannedPages, activeProfile);

      if (tightPlan.length < plannedPages.length && tightFill >= 0.72) {
        activeProfile = COMMERCIAL_TIGHT_PROFILE;
        headerMetrics = tightMetrics;
        plannedPages = tightPlan;
      } else if (comfyFill > stdFill && comfyFill >= 0.48) {
        activeProfile = COMMERCIAL_COMFY_PROFILE;
        headerMetrics = comfyMetrics;
        plannedPages = comfyPlan;
      } else if (tightFill > stdFill) {
        activeProfile = COMMERCIAL_TIGHT_PROFILE;
        headerMetrics = tightMetrics;
        plannedPages = tightPlan;
      }
    }

    const cWidth = pageWidth - activeProfile.margin * 2;
    const chMargin = activeProfile.margin;

    for (let pageIdx = 0; pageIdx < plannedPages.length; pageIdx++) {
      const planPage = plannedPages[pageIdx];
      addContentPageWithBorders(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
      const currentPageNum = doc.getNumberOfPages();

      if (pageIdx === 0) {
        chapterPageMap[chapter.number] = currentPageNum;
        firstChapterPageCandidates.push(currentPageNum);

        if (book.isVerbatimUserText) {
          doc.setFont('times', 'bold');
          doc.setFontSize(13);
          doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
          const vHeader = sanitizeForPdfText(chapter.title || `${ui.sectionWord} ${chapter.number}`, true, lang);
          const hLines = doc.splitTextToSize(vHeader, cWidth);
          doc.text(hLines, pageWidth / 2, 28, { align: 'center' });
          doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
          doc.setLineWidth(0.4);
          doc.line(pageWidth / 2 - 18, headerMetrics.headerRuleY, pageWidth / 2 + 18, headerMetrics.headerRuleY);
        } else {
          doc.setFont('times', 'bold');
          doc.setFontSize(13.5);
          doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
          doc.text(`${sanitizeForPdfText(ui.chapterWord, false, lang)} ${chapter.number}`, pageWidth / 2, 27, { align: 'center' });

          const cleanChTitle = stripLocalizedChapterPrefix(chapter.title || '');
          doc.setFont('times', 'italic');
          doc.setFontSize(10.5);
          doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
          const subTitleLines = doc.splitTextToSize(sanitizeForPdfText(cleanChTitle, false, lang), cWidth);
          doc.text(subTitleLines, pageWidth / 2, 34, { align: 'center' });

          doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
          doc.setLineWidth(0.4);
          doc.line(pageWidth / 2 - 18, headerMetrics.headerRuleY, pageWidth / 2 + 18, headerMetrics.headerRuleY);
        }

        if (headerMetrics.epigraphLines.length > 0) {
          doc.setFont('times', 'italic');
          doc.setFontSize(8.4);
          doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
          doc.text(headerMetrics.epigraphLines, pageWidth / 2, headerMetrics.headerRuleY + 5, { align: 'center' });
        }
      }

      let curY = planPage.startY;
      for (let uIdx = 0; uIdx < planPage.units.length; uIdx++) {
        const unit = planPage.units[uIdx];
        const isFirstOnPage = uIdx === 0;

        if (unit.kind === 'image') {
          const imgFmt = unit.base64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
          doc.addImage(unit.base64, imgFmt, chMargin, curY, cWidth, activeProfile.imgHeight, undefined, 'FAST');
          curY += activeProfile.imgHeight + 3.5;
          if (unit.caption) {
            doc.setFont('times', 'italic');
            doc.setFontSize(7.5);
            doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
            doc.text(`${sanitizeForPdfText(ui.figWord, false, lang)} ${unit.chapNum}.${unit.sceneNum} : ${unit.caption}`, pageWidth / 2, curY, { align: 'center' });
            curY += 6.5;
          }
          continue;
        }

        if (unit.kind === 'formula') {
          doc.addImage(unit.dataUrl, 'PNG', chMargin, curY, cWidth, unit.cardHeightMm, undefined, 'FAST');
          curY += unit.cardHeightMm + (unit.isBullet ? activeProfile.bulletGap : activeProfile.paraGap);
          continue;
        }

        if (unit.kind === 'arabic') {
          if (unit.prefixText) {
            doc.setFont('times', 'normal');
            doc.setFontSize(activeProfile.fontSize);
            doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
            const lines = doc.splitTextToSize(unit.prefixText, cWidth);
            doc.text(lines, chMargin, curY);
            curY += lines.length * activeProfile.lineHeight + 3;
          }
          doc.addImage(unit.dataUrl, 'PNG', chMargin, curY, cWidth, unit.cardHeightMm, undefined, 'FAST');
          curY += unit.cardHeightMm + 4;
          if (unit.suffixText) {
            doc.setFont('times', 'normal');
            doc.setFontSize(activeProfile.fontSize);
            doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
            const lines = doc.splitTextToSize(unit.suffixText, cWidth);
            doc.text(lines, chMargin, curY);
            curY += lines.length * activeProfile.lineHeight + activeProfile.paraGap;
          }
          continue;
        }

        const unitHeight = measureUnitHeight(unit, activeProfile, isFirstOnPage);
        if (unit.isActionCallout) {
          const headingOffset = isFirstOnPage || !unit.heading ? 0 : activeProfile.subBefore;
          const boxTop = curY + headingOffset - 3;
          const boxH = Math.max(8, unitHeight - headingOffset - 1.5);
          const cBg = palette.isDark ? palette.calloutBgRgb : [245, 241, 232];
          doc.setFillColor(cBg[0], cBg[1], cBg[2]);
          doc.rect(chMargin, boxTop, cWidth, boxH, 'F');
          doc.setFillColor(186, 148, 72);
          doc.rect(chMargin, boxTop, 1.1, boxH, 'F');
        }

        const innerX = unit.isActionCallout ? chMargin + 4.5 : chMargin;
        const innerWidth = unit.isActionCallout ? cWidth - 8 : cWidth;

        if (unit.heading) {
          if (!isFirstOnPage) curY += activeProfile.subBefore;
          doc.setFont('times', 'bold');
          doc.setFontSize(activeProfile.subFontSize);
          if (unit.isActionCallout) {
            doc.setTextColor(palette.isDark ? 251 : 120, palette.isDark ? 191 : 82, palette.isDark ? 36 : 24);
          } else {
            doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
          }
          const hLines = doc.splitTextToSize(unit.heading, innerWidth);
          doc.text(hLines, innerX, curY);
          curY += hLines.length * activeProfile.subLineHeight + activeProfile.subAfter;
        }

        doc.setFont('times', 'normal');
        doc.setFontSize(activeProfile.fontSize);
        doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);

        unit.items.forEach((it, idx) => {
          const isLast = idx === unit.items.length - 1;
          if (it.type === 'bullet') {
            const bLines = it.preLines ?? doc.splitTextToSize(it.text, innerWidth - 5);
            doc.text('-', innerX + 1.2, curY);
            doc.text(bLines, innerX + 4.8, curY);
            curY += bLines.length * activeProfile.lineHeight + (isLast ? activeProfile.paraGap : activeProfile.bulletGap);
          } else {
            const pLines = it.preLines ?? doc.splitTextToSize(it.text, innerWidth);
            doc.text(pLines, innerX, curY);
            curY += pLines.length * activeProfile.lineHeight + activeProfile.paraGap;
          }
        });

        if (unit.isActionCallout) {
          curY += 3;
        }
      }
    }
  }

  if (!book.isVerbatimUserText) {
    if (book.generalConclusion?.trim()) {
      await renderLatinMatterSection(
        ui.generalConclusionTitle,
        book.generalConclusion.split(/\n{2,}/)
      );
    }
    if (book.glossary && book.glossary.length > 0) {
      await renderLatinMatterSection(
        ui.glossaryTitle,
        book.glossary.map((g) => `- ${g.term} : ${g.definition}`)
      );
    }
    if (book.bibliography && book.bibliography.length > 0) {
      await renderLatinMatterSection(
        ui.bibliographyTitle,
        book.bibliography.map((item) => `- ${item}`)
      );
    }
  }

  const latinThankYou = buildPurchaseThankYouSection(book, lang);
  {
    doc.addPage('a5', 'portrait');
    const thankYouPageNo = doc.getNumberOfPages();
    tocEntriesExtra.push({ label: latinThankYou.sectionTitle, page: thankYouPageNo });

    paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
    doc.setDrawColor(225, 29, 72);
    doc.setLineWidth(0.4);
    doc.rect(margin - 2, margin - 2, contentWidth + 4, pageHeight - (margin - 2) * 2);

    doc.setFont('times', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
    const tyHeadingLines = doc.splitTextToSize(
      sanitizeForPdfText(latinThankYou.sectionTitle, false, lang),
      contentWidth - 10
    );
    doc.text(tyHeadingLines, pageWidth / 2, 44, { align: 'center' });

    doc.setFont('times', 'italic');
    doc.setFontSize(10.5);
    doc.setTextColor(palette.isDark ? 251 : 159, palette.isDark ? 113 : 18, palette.isDark ? 133 : 57);
    const tySubLines = doc.splitTextToSize(
      sanitizeForPdfText(latinThankYou.headline, false, lang),
      contentWidth - 12
    );
    doc.text(tySubLines, pageWidth / 2, 56, { align: 'center' });

    doc.setDrawColor(225, 29, 72);
    doc.setLineWidth(0.32);
    doc.line(pageWidth / 2 - 16, 64, pageWidth / 2 + 16, 64);

    let tyY = 76;
    doc.setFont('times', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
    for (const para of latinThankYou.paragraphs) {
      const pLines = doc.splitTextToSize(sanitizeForPdfText(para, false, lang), contentWidth - 14);
      doc.text(pLines, margin + 7, tyY);
      tyY += pLines.length * 5.3 + 5;
    }

    const sigLines = latinThankYou.signature.split('\n').map((s) => s.trim()).filter(Boolean);
    if (sigLines.length > 0) {
      tyY = Math.min(pageHeight - 36, Math.max(tyY + 8, 132));
      doc.setFont('times', 'italic');
      doc.setFontSize(10.5);
      doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
      for (const sLine of sigLines) {
        doc.text(sanitizeForPdfText(sLine, false, lang), pageWidth / 2, tyY, { align: 'center' });
        tyY += 5.5;
      }
    }
  }

  if (latinStoreCta) {
    doc.addPage('a5', 'portrait');
    const storePageNo = doc.getNumberOfPages();
    tocEntriesExtra.push({ label: latinStoreCta.sectionTitle, page: storePageNo });

    paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.45);
    doc.rect(margin - 2, margin - 2, contentWidth + 4, pageHeight - (margin - 2) * 2);

    doc.setFont('times', 'bold');
    doc.setFontSize(14.5);
    doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
    const headingLines = doc.splitTextToSize(sanitizeForPdfText(latinStoreCta.sectionTitle, false, lang), contentWidth - 10);
    doc.text(headingLines, pageWidth / 2, 42, { align: 'center' });

    doc.setFont('times', 'italic');
    doc.setFontSize(10.5);
    doc.setTextColor(palette.isDark ? 251 : 146, palette.isDark ? 191 : 64, palette.isDark ? 36 : 14);
    const subLines = doc.splitTextToSize(sanitizeForPdfText(latinStoreCta.headline, false, lang), contentWidth - 12);
    doc.text(subLines, pageWidth / 2, 54, { align: 'center' });

    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.35);
    doc.line(pageWidth / 2 - 16, 62, pageWidth / 2 + 16, 62);

    let y = 74;
    doc.setFont('times', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
    for (const para of latinStoreCta.paragraphs) {
      const pLines = doc.splitTextToSize(sanitizeForPdfText(para, false, lang), contentWidth - 12);
      doc.text(pLines, margin + 6, y);
      y += pLines.length * 5.2 + 5;
    }

    if (latinStoreCta.storeUrl) {
      const btnW = Math.min(contentWidth - 12, 92);
      const btnH = 12;
      const btnX = (pageWidth - btnW) / 2;
      const btnY = Math.min(pageHeight - 36, y + 6);
      doc.setFillColor(245, 158, 11);
      doc.setDrawColor(180, 83, 9);
      doc.setLineWidth(0.35);
      doc.rect(btnX, btnY, btnW, btnH, 'FD');

      doc.setFont('times', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeForPdfText(latinStoreCta.buttonLabel, false, lang), pageWidth / 2, btnY + 7.6, { align: 'center' });

      if (typeof (doc as any).link === 'function') {
        (doc as any).link(btnX, btnY, btnW, btnH, { url: latinStoreCta.storeUrl });
      }
    }
  }

  const endPage = doc.getNumberOfPages();

  // 5. Populate Reserved TOC Pages with real page numbers & clickable links
  const pageNumMargin = 16;
  const maxTitleWidth = contentWidth - pageNumMargin;

  const latinTocRows: Array<{ label: string; page: number }> = [];
  for (const entry of tocEntriesExtra) {
    if (entry.label === ui.generalIntroTitle) {
      latinTocRows.push({ label: sanitizeForPdfText(entry.label, false, lang), page: entry.page });
    }
  }
  for (const ch of chapters) {
    const cleanChTitle = sanitizeForPdfText(
      book.isVerbatimUserText
        ? (ch.title || `${ui.sectionWord} ${ch.number}`)
        : stripLocalizedChapterPrefix(ch.title || ''),
      !!book.isVerbatimUserText,
      lang
    );
    const chStartPage = chapterPageMap[ch.number] || startPage + tocPageCount + 1;
    const fullTitleText = book.isVerbatimUserText
      ? cleanChTitle
      : `${sanitizeForPdfText(ui.chapterWord, false, lang)} ${ch.number} : ${cleanChTitle}`;
    latinTocRows.push({ label: fullTitleText, page: chStartPage });
  }
  for (const entry of tocEntriesExtra) {
    if (entry.label !== ui.generalIntroTitle) {
      latinTocRows.push({ label: sanitizeForPdfText(entry.label, false, lang), page: entry.page });
    }
  }

  for (let tIdx = 0; tIdx < tocPageIndices.length; tIdx++) {
    const tocPageNo = tocPageIndices[tIdx];
    doc.setPage(tocPageNo);
    paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);

    let tocY = 26;
    if (tIdx === 0) {
      doc.setFont('times', 'bold');
      doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);
      doc.setFontSize(14);
      doc.text(sanitizeForPdfText(ui.tocTitle, false, lang), pageWidth / 2, 30, { align: 'center' });
      doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
      doc.line(pageWidth / 2 - 20, 34, pageWidth / 2 + 20, 34);
      tocY = 46;
    }

    const slice = latinTocRows.slice(tIdx * tocLinesPerPage, (tIdx + 1) * tocLinesPerPage);
    for (const row of slice) {
      if (tocY > pageHeight - 18) break;
      const chStartPage = row.page;

      doc.setFont('times', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(headingRgb[0], headingRgb[1], headingRgb[2]);

      const titleLines = doc.splitTextToSize(row.label, maxTitleWidth);

      const rowTopY = tocY - 4;
      for (let lIdx = 0; lIdx < titleLines.length - 1; lIdx++) {
        doc.text(titleLines[lIdx], margin, tocY);
        tocY += 4.6;
      }

      const lastLineText = titleLines[titleLines.length - 1];
      doc.text(lastLineText, margin, tocY);

      const pageStr = `${chStartPage}`;
      doc.text(pageStr, pageWidth - margin, tocY, { align: 'right' });

      doc.setFont('times', 'normal');
      doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
      const lastLineWidth = doc.getTextWidth(lastLineText);
      const pageNumWidth = doc.getTextWidth(pageStr);
      const leaderStartX = margin + lastLineWidth + 3;
      const leaderEndX = pageWidth - margin - pageNumWidth - 3;

      if (leaderEndX > leaderStartX) {
        let curDot = leaderStartX;
        while (curDot < leaderEndX) {
          doc.text('.', curDot, tocY);
          curDot += 3;
        }
      }

      if (typeof (doc as any).link === 'function') {
        (doc as any).link(margin, rowTopY, contentWidth, Math.max(6, tocY - rowTopY + 2), {
          pageNumber: chStartPage,
        });
      }

      tocY += 7.2;
    }
  }

  // 6. Localized Running Headers & Footers for this Latin Edition
  const bodyStartAfterTitle = startPage + 1;
  for (let p = bodyStartAfterTitle; p <= endPage; p++) {
    doc.setPage(p);
    if (!tocPageIndices.includes(p)) {
      doc.setFont('times', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
      doc.text(sanitizeForPdfText(book.title, false, lang).slice(0, 35), margin, 12);
      doc.text(sanitizeForPdfText(formatBookTypeLabel(book.type, lang), false, lang), pageWidth - margin, 12, { align: 'right' });
      doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
      doc.setLineWidth(0.2);
      doc.line(margin, 14, pageWidth - margin, 14);
    }

    doc.setFont('times', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);
    doc.text(`- ${p} -`, pageWidth / 2, pageHeight - 9, { align: 'center' });
  }

  return {
    lang,
    startPage,
    endPage,
    pageCount: endPage - startPage + 1,
    translatedTitle: book.title || '',
  };
}

/**
 * Master PDF Export Engine for ALIAS Books.
 * Formatted in professional A5 book standard (148 x 210 mm) with:
 * - Single-language export in FR / EN / ES / AR (RTL) / ZH (CJK) OR
 * - Interactive 5-language offline PDF ('multi') with clickable selector page & bookmarks.
 */
export async function exportBookToPdfWithResult(
  book: Book,
  onProgress?: (msg: string) => void,
  options?: ExportPdfOptions
): Promise<PdfExportResult> {
  onProgress?.('Vérification éditoriale pré-export et initialisation...');

  if (!book.isVerbatimUserText && !options?.bypassAuditBlock) {
    const preAudit = auditBookQuality(book);
    if (preAudit.exportBlocked || (preAudit.criticalErrors && preAudit.criticalErrors.length > 0)) {
      options?.onUpdateBook?.({
        ...book,
        qualityAudit: preAudit,
        updatedAt: new Date().toISOString(),
      });
      throw new PdfExportBlockedError(preAudit);
    }
  }

  const requestedSelection: PdfLanguageSelection =
    options?.language || detectLanguageCode(book.language);
  const isMulti = requestedSelection === 'multi';
  const coverLang: PdfLanguageCode = isMulti
    ? detectLanguageCode(book.language)
    : requestedSelection;

  // Prepare translated book copies BEFORE creating cover/pages
  const targetCodes: PdfLanguageCode[] = isMulti
    ? ['fr', 'en', 'es', 'ar', 'zh']
    : [requestedSelection];

  let workingBook = book;
  const translatedBooksMap: Partial<Record<PdfLanguageCode, Book>> = {};

  for (const code of targetCodes) {
    const res = await resolveTranslatedBookForPdf(workingBook, code, {
      preferAiOnline: options?.preferAiOnline,
      onUpdateBook: (updated) => {
        workingBook = updated;
        options?.onUpdateBook?.(updated);
      },
      onProgress,
    });
    translatedBooksMap[code] = res.translatedBook;
  }

  const coverBook = translatedBooksMap[coverLang] || book;
  const coverUi = PDF_UI_STRINGS[coverLang];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
  });
  try {
    const pdfAuthor =
      sanitizeForPdfText((book.authorName || '').trim(), false, coverLang) ||
      sanitizeForPdfText(coverUi.independentEditionFallback, false, coverLang);
    if (typeof (doc as any).setProperties === 'function') {
      (doc as any).setProperties({
        title: sanitizeForPdfText(coverBook.title || book.title || coverUi.bookLabel, false, coverLang),
        subject: sanitizeForPdfText(coverBook.subtitle || coverBook.description || book.description || '', false, coverLang),
        author: pdfAuthor,
        creator: sanitizeForPdfText(coverUi.digitalPublishingCreator, false, coverLang),
      });
    }
  } catch {
    // Ignore if metadata unsupported in mock
  }

  const pageWidth = 148;
  const pageHeight = 210;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  // ---------------------------------------------------------------------------
  // 1. PAGE DE COUVERTURE (Prestige Haute Définition)
  // ---------------------------------------------------------------------------
  onProgress?.('Composition de la couverture haute définition...');
  const coverRgb = parseHexColor(book.coverColor || book.coverBrief?.palette_dominante?.[0]);
  if (coverRgb) {
    doc.setFillColor(
      Math.round(coverRgb.r * 0.65),
      Math.round(coverRgb.g * 0.65),
      Math.round(coverRgb.b * 0.65)
    );
  } else {
    doc.setFillColor(10, 14, 26);
  }
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  let hasFullCoverImage = false;
  if (book.coverImage) {
    try {
      const coverBase64 = await loadImageAsBase64(book.coverImage);
      if (coverBase64) {
        const imgFmt = coverBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc.addImage(coverBase64, imgFmt, 0, 0, pageWidth, pageHeight, undefined, 'FAST');
        hasFullCoverImage = true;
      }
    } catch {
      // Ignore
    }
  }
  if (!hasFullCoverImage) {
    const proceduralCover = await renderProceduralCoverArtwork(coverBook);
    if (proceduralCover) {
      doc.addImage(proceduralCover, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
      hasFullCoverImage = true;
    }
  }

  const coverNeedsCanvasText =
    coverLang === 'ar' ||
    coverLang === 'zh' ||
    containsArabic(coverBook.title) ||
    containsCjk(coverBook.title);

  if (hasFullCoverImage) {
    if (book.coverMode !== 'import') {
      const zone = book.coverBrief?.zone_libre_pour_titre || 'haut';
      const boxMargin = 12;
      const boxW = pageWidth - boxMargin * 2;
      const boxH = coverBook.subtitle ? 58 : 46;

      let boxY = 22;
      if (zone === 'centre') {
        boxY = (pageHeight - boxH) / 2;
      } else if (zone === 'bas') {
        boxY = pageHeight - boxH - 22;
      }

      if (coverNeedsCanvasText) {
        const cartouche = await renderUnicodeCoverCartoucheToImage(
          coverBook.title,
          coverBook.subtitle,
          coverLang,
          boxW,
          boxH
        );
        if (cartouche) {
          doc.addImage(cartouche, 'PNG', boxMargin, boxY, boxW, boxH, undefined, 'FAST');
        }
      } else {
        const cleanMainTitle = sanitizeForPdfText(coverBook.title, false, coverLang).toUpperCase();
        const cleanSub = coverBook.subtitle ? sanitizeForPdfText(coverBook.subtitle, false, coverLang) : '';

        try {
          if (typeof (doc as any).saveGraphicsState === 'function' && typeof (doc as any).GState === 'function') {
            (doc as any).saveGraphicsState();
            (doc as any).setGState(new (doc as any).GState({ opacity: 0.55 }));
            doc.setFillColor(7, 11, 24);
            doc.rect(boxMargin, boxY, boxW, boxH, 'F');
            (doc as any).restoreGraphicsState();
          } else {
            doc.setFillColor(7, 11, 24);
            doc.rect(boxMargin, boxY, boxW, boxH, 'F');
          }
        } catch {
          doc.setFillColor(7, 11, 24);
          doc.rect(boxMargin, boxY, boxW, boxH, 'F');
        }

        doc.setDrawColor(218, 165, 32);
        doc.setLineWidth(0.4);
        doc.rect(boxMargin, boxY, boxW, boxH, 'S');

        doc.setFont('times', 'bold');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(16);
        const titleLines = doc.splitTextToSize(cleanMainTitle, boxW - 8);
        const textStartY = boxY + 16;
        doc.text(titleLines, pageWidth / 2, textStartY, { align: 'center' });

        if (cleanSub) {
          doc.setFont('times', 'italic');
          doc.setTextColor(230, 215, 160);
          doc.setFontSize(9.5);
          const subLines = doc.splitTextToSize(cleanSub, boxW - 10);
          doc.text(subLines, pageWidth / 2, textStartY + titleLines.length * 6 + 3, { align: 'center' });
        }
        const coverAuthor = (coverBook.authorName || '').trim();
        if (coverAuthor) {
          doc.setFont('times', 'bold');
          doc.setTextColor(245, 240, 225);
          doc.setFontSize(10);
          doc.text(sanitizeForPdfText(coverAuthor, false, coverLang).toUpperCase(), pageWidth / 2, boxY + boxH - 5, { align: 'center' });
        }
      }
    }
  } else {
    doc.setDrawColor(218, 165, 32);
    doc.setLineWidth(0.6);
    doc.rect(margin - 4, margin - 4, contentWidth + 8, pageHeight - (margin - 4) * 2);
    doc.setLineWidth(0.2);
    doc.rect(margin - 2, margin - 2, contentWidth + 4, pageHeight - (margin - 2) * 2);

    if (coverNeedsCanvasText) {
      const cartouche = await renderUnicodeCoverCartoucheToImage(
        coverBook.title,
        coverBook.subtitle,
        coverLang,
        contentWidth,
        62
      );
      if (cartouche) {
        doc.addImage(cartouche, 'PNG', margin, 68, contentWidth, 62, undefined, 'FAST');
      }
    } else {
      const cleanMainTitle = sanitizeForPdfText(coverBook.title, false, coverLang).toUpperCase();
      const cleanSub = coverBook.subtitle ? sanitizeForPdfText(coverBook.subtitle, false, coverLang) : '';
      doc.setFont('times', 'bold');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(17);
      const titleLines = doc.splitTextToSize(cleanMainTitle, contentWidth);
      doc.text(titleLines, pageWidth / 2, 78, { align: 'center' });

      if (cleanSub) {
        doc.setFont('times', 'italic');
        doc.setTextColor(220, 200, 140);
        doc.setFontSize(9.5);
        const subLines = doc.splitTextToSize(cleanSub, contentWidth);
        doc.text(subLines, pageWidth / 2, 94, { align: 'center' });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. INTERACTIVE LANGUAGE SELECTOR PAGE (Only when 'multi' is selected)
  // ---------------------------------------------------------------------------
  let selectorPageNum: number | undefined;
  if (isMulti) {
    doc.addPage('a5', 'portrait');
    selectorPageNum = doc.getNumberOfPages();
  }

  // ---------------------------------------------------------------------------
  // 3. RENDER EDITION(S)
  // ---------------------------------------------------------------------------
  const docPalette = getDocumentThemePalette(book);
  const washedBgDataUrl =
    docPalette.mode === 'image' && docPalette.bgImage
      ? await createWashedPdfBackgroundDataUrl(docPalette.bgImage)
      : null;

  const editionSpans: EditionPageSpan[] = [];

  for (const langCode of targetCodes) {
    const editionBook = translatedBooksMap[langCode] || book;
    const ui = PDF_UI_STRINGS[langCode];
    const useCanvasRenderer =
      langCode === 'ar' ||
      langCode === 'zh' ||
      (typeof document !== 'undefined' &&
        (containsArabic(editionBook.title) || containsCjk(editionBook.title)));

    const span = useCanvasRenderer && typeof document !== 'undefined'
      ? await renderUnicodeCanvasEdition(doc, editionBook, langCode, ui, pageWidth, pageHeight, {
          selectorPageNum,
          onProgress,
          docPalette,
          washedBgDataUrl,
        })
      : await renderLatinEditionIntoDoc(doc, editionBook, langCode, ui, pageWidth, pageHeight, {
          selectorPageNum,
          onProgress,
          docPalette,
          washedBgDataUrl,
        });

    editionSpans.push(span);

    // Add PDF Outline / Bookmark for instant navigation inside PDF readers offline
    try {
      if ((doc as any).outline && typeof (doc as any).outline.add === 'function') {
        const meta = PDF_LANGUAGE_OPTIONS.find((l) => l.code === langCode)!;
        (doc as any).outline.add(null, `${meta.nativeName} (${meta.shortTag})`, {
          pageNumber: span.startPage,
        });
      }
    } catch {
      // Ignore if outline unavailable
    }
  }

  // Populate Interactive Language Selector Page now that exact startPage numbers are known!
  if (isMulti && selectorPageNum) {
    onProgress?.('Création du sélecteur interactif 5 langues (hors ligne)...');
    await renderLanguageSelectorPage(
      doc,
      selectorPageNum,
      book.title || '',
      editionSpans,
      pageWidth,
      pageHeight
    );
    try {
      if ((doc as any).outline && typeof (doc as any).outline.add === 'function') {
        (doc as any).outline.add(null, 'Language Menu / Langues (FR · EN · ES · AR · ZH)', {
          pageNumber: selectorPageNum,
        });
      }
    } catch {
      // Ignore
    }
  }

  // ---------------------------------------------------------------------------
  // 4. CONTRÔLE DOCUMENT POST-GÉNÉRATION & TÉLÉCHARGEMENT DU FICHIER PDF FINAL
  // ---------------------------------------------------------------------------
  const totalRenderedPages = doc.getNumberOfPages();
  if (totalRenderedPages < 2 || editionSpans.some((sp) => sp.pageCount < 1 || sp.endPage > totalRenderedPages)) {
    throw new Error('Contrôle Document PDF échoué : structure ou pagination finale invalide.');
  }

  onProgress?.('Téléchargement du livre complet...');
  const langSuffix = isMulti ? 'multilingue_5_langues' : requestedSelection;
  const safeBase = (book.title || 'ouvrage').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const safeFilename = `${safeBase}_${langSuffix}.pdf`;

  const pdfBlob = doc.output('blob');
  return triggerReliableFileDownload(pdfBlob, safeFilename, 'application/pdf');
}

export async function exportBookToPdf(
  book: Book,
  onProgress?: (msg: string) => void,
  options?: ExportPdfOptions
): Promise<Blob> {
  const result = await exportBookToPdfWithResult(book, onProgress, options);
  return result.blob;
}

function addContentPageWithBorders(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  palette?: DocumentThemePalette,
  washedBgDataUrl?: string | null
): void {
  doc.addPage('a5', 'portrait');
  paintLatinPageBackground(doc, pageWidth, pageHeight, palette, washedBgDataUrl);
}
