import { Book, PdfLanguageCode } from '../types/book';
import { PreparedDownload, triggerReliableFileDownload } from './fileDownload';
import { sanitizeChapterTitle } from '../engine/editorialPlanner';
import { PDF_LANGUAGE_OPTIONS, PDF_UI_STRINGS, detectLanguageCode } from './offlineTranslator';
import { buildBookStoreCtaParagraphs } from './storeCta';
import { buildPurchaseThankYouSection } from './bookExtras';
import { getDocumentThemePalette } from './documentBackground';
import { exportBookToEpub3 } from './epubExport';

export type TextExportResult = PreparedDownload;

function resolveAuthorLabel(book: Book): string {
  const clean = (book.authorName || '').trim();
  return clean || '';
}

function stripLeadingHeadingMarker(line: string): string {
  return line.replace(/^#{1,4}\s+/, '').trim();
}

function formatChapterHeading(langCode: PdfLanguageCode, chapterNum: number, title: string, upper = false): string {
  const ui = PDF_UI_STRINGS[langCode];
  const clean = sanitizeChapterTitle(title);
  const label =
    langCode === 'zh'
      ? `第${chapterNum}${ui.chapterWord} — ${clean}`
      : `${ui.chapterWord} ${chapterNum} — ${clean}`;
  return upper ? label.toUpperCase() : label;
}

function formatChapterParagraphsForTxt(paragraphs: string[]): string {
  return (paragraphs || [])
    .map((p) => {
      const cleanLines = p.split('\n').map((line) => {
        const trimmed = line.trim();
        if (/^#{1,4}\s+/.test(trimmed)) {
          return `\n${stripLeadingHeadingMarker(trimmed).toUpperCase()}`;
        }
        return line.replace(/\*\*/g, '');
      });
      return cleanLines.join('\n').trim();
    })
    .filter(Boolean)
    .join('\n\n');
}

function formatParagraphToHtml(paragraph: string, isVerbatim: boolean): string {
  if (isVerbatim) {
    return `<p class="verbatim-para">${escapeHtml(paragraph)}</p>`;
  }

  const lines = paragraph.split('\n');
  const htmlParts: string[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      htmlParts.push(`<ul>${listItems.map((li) => `<li>${li}</li>`).join('')}</ul>`);
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (/^#{1,4}\s+/.test(trimmed)) {
      flushList();
      htmlParts.push(`<h3>${formatInlineBoldHtml(stripLeadingHeadingMarker(trimmed))}</h3>`);
    } else if (/^[-•*]\s+/.test(trimmed)) {
      const itemText = trimmed.replace(/^[-•*]\s+/, '').trim();
      listItems.push(formatInlineBoldHtml(itemText));
    } else {
      flushList();
      htmlParts.push(`<p>${formatInlineBoldHtml(trimmed)}</p>`);
    }
  }
  flushList();
  return htmlParts.join('\n');
}

function formatInlineBoldHtml(str: string): string {
  const escaped = escapeHtml(str);
  return escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export async function downloadTextFile(book: Book): Promise<TextExportResult> {
  const isVerbatim = !!book.isVerbatimUserText;
  const author = resolveAuthorLabel(book);
  const year = new Date(book.createdAt || Date.now()).getFullYear();
  const langCode = detectLanguageCode(book.language);
  const ui = PDF_UI_STRINGS[langCode];
  const thankYou = buildPurchaseThankYouSection(book, langCode);
  const storeCta = buildBookStoreCtaParagraphs(book, langCode);

  let content = `${isVerbatim ? book.title : book.title.toUpperCase()}\n`;
  if (book.subtitle) content += `${book.subtitle}\n`;
  if (author) content += `${ui.byPrefix} ${author}\n`;
  content += `© ${year}${author ? ` ${author}` : ''} — ${ui.allRightsReserved}\n\n`;
  content += `====================================================\n\n`;

  if (!isVerbatim && book.description) {
    content += `${ui.presentationTitle.toUpperCase()}\n${book.description.replace(/\*\*/g, '')}\n\n`;
  }

  if (!isVerbatim && book.generalIntroduction?.trim()) {
    content += `${ui.forewordTitle.toUpperCase()}\n\n${formatChapterParagraphsForTxt([book.generalIntroduction])}\n\n`;
    content += `====================================================\n\n`;
  }

  if (!isVerbatim && book.characters && book.characters.length > 0 && book.specification?.bookCategory === 'fiction_novel') {
    content += `${ui.charactersTitle.toUpperCase()}\n\n`;
    book.characters.forEach((char) => {
      content += `• ${char.name} (${char.role}${char.age ? `, ${char.age}` : ''})\n`;
      if (char.appearance) content += `  ${char.appearance}\n`;
    });
    content += `\n====================================================\n\n`;
  }

  if (book.chapters.length > 1 || !isVerbatim) {
    content += `${ui.tocTitle.toUpperCase()}\n\n`;
    book.chapters.forEach((ch) => {
      content += isVerbatim ? `${ch.title}\n` : `${formatChapterHeading(langCode, ch.number, ch.title, false)}\n`;
    });
    content += `\n====================================================\n\n`;
  }

  book.chapters.forEach((ch) => {
    if (!isVerbatim) {
      content += `${formatChapterHeading(langCode, ch.number, ch.title, true)}\n\n`;
    } else if (book.chapters.length > 1 || ch.title !== book.title) {
      content += `${ch.title}\n\n`;
    }
    if (ch.epigraph) content += `« ${ch.epigraph.replace(/^[«"]|[»"]$/g, '').trim()} »\n\n`;
    content += `${formatChapterParagraphsForTxt(ch.paragraphs || [])}\n\n`;
    if (!isVerbatim || book.chapters.length > 1) {
      content += `----------------------------------------------------\n\n`;
    }
  });

  if (!isVerbatim && book.generalConclusion?.trim()) {
    content += `${ui.synthesisTitle.toUpperCase()}\n\n${formatChapterParagraphsForTxt([book.generalConclusion])}\n\n`;
  }

  if (!isVerbatim && book.glossary && book.glossary.length > 0) {
    content += `${ui.glossaryTitle.toUpperCase()}\n\n`;
    for (const g of book.glossary) {
      content += `• ${g.term} : ${g.definition}\n`;
    }
    content += `\n`;
  }

  if (!isVerbatim && book.bibliography && book.bibliography.length > 0) {
    content += `${ui.bibliographyFullTitle.toUpperCase()}\n\n`;
    for (const ref of book.bibliography) {
      content += `- ${ref}\n`;
    }
    content += `\n`;
  }

  content += `${thankYou.sectionTitle.toUpperCase()}\n\n${thankYou.headline}\n\n${thankYou.paragraphs.join('\n\n')}\n\n${thankYou.signature}\n\n`;

  if (storeCta) {
    content += `${storeCta.sectionTitle.toUpperCase()}\n\n${storeCta.headline}\n\n${storeCta.paragraphs.join('\n\n')}\n\n`;
  }

  const mimeType = 'text/plain;charset=utf-8';
  const blob = new Blob([content], { type: mimeType });
  const filename = `${(book.title || 'book').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()}_${langCode}.txt`;
  return triggerReliableFileDownload(blob, filename, mimeType);
}

export async function downloadJsonBackup(book: Book): Promise<TextExportResult> {
  const cleanSnapshot = {
    ...book,
    id: undefined,
  };
  const jsonStr = JSON.stringify(cleanSnapshot, null, 2);
  const mimeType = 'application/json';
  const blob = new Blob([jsonStr], { type: mimeType });
  const filename = `${(book.title || 'ouvrage').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()}_manuscrit.json`;
  return triggerReliableFileDownload(blob, filename, mimeType);
}

export async function downloadEpubBook(book: Book): Promise<TextExportResult> {
  return exportBookToEpub3(book);
}

export async function downloadHtmlBook(book: Book): Promise<TextExportResult> {
  const isVerbatim = !!book.isVerbatimUserText;
  const author = resolveAuthorLabel(book);
  const year = new Date(book.createdAt || Date.now()).getFullYear();
  const langCode = detectLanguageCode(book.language);
  const ui = PDF_UI_STRINGS[langCode];
  const isRtl = langCode === 'ar';
  const langDisplay = PDF_LANGUAGE_OPTIONS.find((l) => l.code === langCode)?.nativeName || book.language;
  const thankYou = buildPurchaseThankYouSection(book, langCode);
  const storeCta = buildBookStoreCtaParagraphs(book, langCode);
  const docPalette = getDocumentThemePalette(book);
  const hasBgImage = docPalette.mode === 'image' && Boolean(docPalette.bgImage);
  const bodyBackgroundCss = hasBgImage
    ? `background-color: #fcfaf6; background-image: linear-gradient(rgba(252,250,246,0.82), rgba(252,250,246,0.82)), url("${docPalette.bgImage}"); background-size: cover; background-attachment: fixed; background-position: center;`
    : `background: ${docPalette.bgColor};`;
  const boxSurface = docPalette.isDark ? 'rgba(30, 41, 59, 0.85)' : '#f6f2e9';
  const cardSurface = docPalette.isDark ? 'rgba(30, 41, 59, 0.9)' : '#f3eee4';
  const ctaSurface = docPalette.isDark ? 'rgba(41, 37, 36, 0.92)' : '#fef9ee';

  const html = `<!DOCTYPE html>
<html lang="${langCode}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(book.title)}</title>
  ${author ? `<meta name="author" content="${escapeHtml(author)}">` : ''}
  <style>
    body { font-family: ${isRtl ? "'Amiri', 'Noto Naskh Arabic', 'Tahoma', sans-serif" : langCode === 'zh' ? "'Noto Serif SC', 'PingFang SC', 'Microsoft YaHei', sans-serif" : "'Georgia', 'Times New Roman', serif"}; line-height: 1.78; max-width: 740px; margin: 44px auto; padding: 28px; color: ${docPalette.textHex}; ${bodyBackgroundCss} direction: ${isRtl ? 'rtl' : 'ltr'}; }
    h1, h2 { font-family: inherit; color: ${docPalette.headingHex}; }
    h1 { text-align: center; font-size: 2.1em; margin-bottom: 0.25em; }
    h2.subtitle { text-align: center; font-weight: 400; font-style: italic; font-size: 1.15em; color: ${docPalette.mutedHex}; margin-top: 0; }
    .byline { text-align: center; font-size: 1.02em; color: ${docPalette.headingHex}; letter-spacing: 0.04em; margin: 14px 0 8px; font-weight: 600; }
    .copyright-page { margin: 28px auto; padding: 18px 0; border-top: 1px solid ${docPalette.borderHex}; border-bottom: 1px solid ${docPalette.borderHex}; text-align: center; font-size: 0.88em; color: ${docPalette.mutedHex}; }
    h2.chapter-title { text-align: ${isRtl ? 'right' : 'left'}; font-size: 1.55em; border-bottom: 1px solid ${docPalette.borderHex}; padding-bottom: 8px; margin-top: 2.4em; }
    h3 { font-size: 1.12em; color: ${docPalette.headingHex}; margin-top: 1.5em; margin-bottom: 0.45em; }
    p { text-align: justify; margin: 0.85em 0; }
    ul { margin: 0.6em 0 1em ${isRtl ? '0' : '1.2em'}; ${isRtl ? 'margin-right: 1.2em;' : ''} }
    li { margin: 0.35em 0; }
    .cover-img { max-width: 100%; height: auto; border-radius: 10px; display: block; margin: 22px auto; box-shadow: 0 10px 30px rgba(0,0,0,0.16); }
    .scene-img { max-width: 100%; border-radius: 8px; margin: 20px auto; display: block; }
    .epigraph { font-style: italic; color: ${docPalette.mutedHex}; ${isRtl ? 'border-right: 3px solid #c5b48c; padding-right: 14px;' : 'border-left: 3px solid #c5b48c; padding-left: 14px;'} margin: 1.2em 0 1.6em; }
    .caption { font-size: 0.85em; text-align: center; color: ${docPalette.mutedHex}; font-style: italic; margin-top: -10px; margin-bottom: 20px; }
    .toc-box { background: ${boxSurface}; padding: 20px 26px; border-radius: 8px; margin: 28px 0; border: 1px solid ${docPalette.borderHex}; }
    .toc-box ol { margin: 0.5em 0 0 ${isRtl ? '0' : '1.2em'}; ${isRtl ? 'margin-right: 1.2em;' : ''} }
    .toc-box li { margin: 0.3em 0; }
    .toc-box a { color: ${docPalette.headingHex}; text-decoration: none; }
    .char-card { background: ${cardSurface}; padding: 14px 18px; border-radius: 8px; margin-bottom: 12px; }
    .store-cta-box { background: ${ctaSurface}; border: 1px solid #e6c67c; padding: 22px 24px; border-radius: 10px; margin-top: 2.5em; }
    .store-cta-btn { display: inline-block; margin-top: 12px; padding: 10px 18px; background: #d97706; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; }
    .verbatim-para { white-space: pre-wrap; text-align: ${isRtl ? 'right' : 'left'}; }
    .footer { text-align: center; margin-top: 56px; font-size: 0.82em; color: ${docPalette.mutedHex}; border-top: 1px solid ${docPalette.borderHex}; padding-top: 20px; }
  </style>
</head>
<body>
  <h1>${escapeHtml(book.title)}</h1>
  ${book.subtitle ? `<h2 class="subtitle">${escapeHtml(book.subtitle)}</h2>` : ''}
  ${author ? `<p class="byline">${escapeHtml(author)}</p>` : ''}
  ${book.coverImage ? `<img src="${book.coverImage}" class="cover-img" alt="${escapeHtml(book.title)}" />` : ''}

  <div class="copyright-page">
    © ${year}${author ? ` ${escapeHtml(author)}` : ''} — ${escapeHtml(ui.allRightsReserved)}.<br>
    ${langDisplay ? `${escapeHtml(ui.editionInLangPrefix)} ${escapeHtml(langDisplay)}` : escapeHtml(ui.firstEditionLabel)}
  </div>

  ${!isVerbatim && book.chapters.length > 1 ? `
  <nav class="toc-box">
    <h3>${escapeHtml(ui.tocTitle)}</h3>
    <ol>
      ${book.generalIntroduction?.trim() ? `<li><a href="#avant-propos">${escapeHtml(ui.forewordTitle)}</a></li>` : ''}
      ${book.chapters.map((ch) => `<li><a href="#chap-${ch.number}">${escapeHtml(sanitizeChapterTitle(ch.title))}</a></li>`).join('\n      ')}
      ${book.generalConclusion?.trim() ? `<li><a href="#conclusion">${escapeHtml(ui.synthesisTitle)}</a></li>` : ''}
      ${book.glossary && book.glossary.length > 0 ? `<li><a href="#glossaire">${escapeHtml(ui.glossaryTitle)}</a></li>` : ''}
      ${book.bibliography && book.bibliography.length > 0 ? `<li><a href="#bibliographie">${escapeHtml(ui.bibliographyFullTitle)}</a></li>` : ''}
      <li><a href="#merci">${escapeHtml(thankYou.sectionTitle)}</a></li>
      ${storeCta ? `<li><a href="#store-cta">${escapeHtml(storeCta.sectionTitle)}</a></li>` : ''}
    </ol>
  </nav>
  ` : ''}

  ${!isVerbatim && book.generalIntroduction?.trim() ? `
  <section id="avant-propos">
    <h2 class="chapter-title">${escapeHtml(ui.forewordTitle)}</h2>
    ${formatParagraphToHtml(book.generalIntroduction, false)}
  </section>
  ` : ''}

  ${!isVerbatim && (book.characters || []).length > 0 && book.specification?.bookCategory === 'fiction_novel' ? `
  <section>
    <h2 class="chapter-title">${escapeHtml(ui.charactersTitle)}</h2>
    ${(book.characters || []).map((c) => `
      <div class="char-card">
        <strong>${escapeHtml(c.name)}</strong> (${escapeHtml(c.role)}${c.age ? `, ${escapeHtml(c.age)}` : ''})<br>
        ${escapeHtml(c.appearance)}
      </div>
    `).join('')}
  </section>
  ` : ''}

  ${book.chapters.map((ch) => {
    const cleanTitle = sanitizeChapterTitle(ch.title);
    return `
    <article id="chap-${ch.number}">
      ${isVerbatim ? (book.chapters.length > 1 || ch.title !== book.title ? `<h2 class="chapter-title">${escapeHtml(ch.title)}</h2>` : '') : `<h2 class="chapter-title">${escapeHtml(formatChapterHeading(langCode, ch.number, ch.title, false))}</h2>`}
      ${ch.epigraph ? `<p class="epigraph">${escapeHtml(ch.epigraph)}</p>` : ''}
      ${(ch.paragraphs || []).map((p, idx) => {
        const scene = book.enableImages
          ? (ch.scenes || []).find((s) => s.paragraphIndex === idx && s.imageUrl)
          : undefined;
        return `
          ${formatParagraphToHtml(p, isVerbatim)}
          ${scene && scene.imageUrl ? `
            <img src="${scene.imageUrl}" class="scene-img" alt="${escapeHtml(scene.caption || cleanTitle)}" />
            ${scene.caption ? `<p class="caption">${escapeHtml(scene.caption)}</p>` : ''}
          ` : ''}
        `;
      }).join('')}
    </article>`;
  }).join('\n')}

  ${!isVerbatim && book.generalConclusion?.trim() ? `
  <section id="conclusion">
    <h2 class="chapter-title">${escapeHtml(ui.synthesisTitle)}</h2>
    ${formatParagraphToHtml(book.generalConclusion, false)}
  </section>
  ` : ''}

  ${!isVerbatim && book.glossary && book.glossary.length > 0 ? `
  <section id="glossaire">
    <h2 class="chapter-title">${escapeHtml(ui.glossaryTitle)}</h2>
    <ul>
      ${book.glossary.map((g) => `<li><strong>${escapeHtml(g.term)}</strong> : ${escapeHtml(g.definition)}</li>`).join('\n      ')}
    </ul>
  </section>
  ` : ''}

  ${!isVerbatim && book.bibliography && book.bibliography.length > 0 ? `
  <section id="bibliographie">
    <h2 class="chapter-title">${escapeHtml(ui.bibliographyFullTitle)}</h2>
    <ul>
      ${book.bibliography.map((ref) => `<li>${escapeHtml(ref)}</li>`).join('\n      ')}
    </ul>
  </section>
  ` : ''}

  <section id="merci" class="store-cta-box" style="border-color: #fda4af;">
    <h2 class="chapter-title">${escapeHtml(thankYou.sectionTitle)}</h2>
    <h3>${escapeHtml(thankYou.headline)}</h3>
    ${thankYou.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n    ')}
    <p style="text-align: center; font-style: italic; margin-top: 1.4em; white-space: pre-line;">${escapeHtml(thankYou.signature)}</p>
  </section>

  ${storeCta ? `
  <section id="store-cta" class="store-cta-box">
    <h2 class="chapter-title">${escapeHtml(storeCta.sectionTitle)}</h2>
    <h3>${escapeHtml(storeCta.headline)}</h3>
    ${storeCta.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n    ')}
    ${storeCta.storeUrl ? `<p><a href="${escapeHtml(storeCta.storeUrl)}" class="store-cta-btn">${escapeHtml(storeCta.buttonLabel)}</a></p>` : ''}
  </section>
  ` : ''}

  <div class="footer">
    ${escapeHtml(book.title)}${author ? ` · ${escapeHtml(author)}` : ''} · © ${year} ${escapeHtml(ui.allRightsReserved)}.
  </div>
</body>
</html>`;

  const mimeType = 'text/html;charset=utf-8';
  const blob = new Blob([html], { type: mimeType });
  const filename = `${(book.title || 'book').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase()}_${langCode}.html`;
  return triggerReliableFileDownload(blob, filename, mimeType);
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
