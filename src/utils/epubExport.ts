import JSZip from 'jszip';
import { Book, PdfLanguageCode } from '../types/book';
import { PreparedDownload, triggerReliableFileDownload } from './fileDownload';
import { sanitizeChapterTitle } from '../engine/editorialPlanner';
import { PDF_UI_STRINGS, detectLanguageCode } from './offlineTranslator';
import { buildBookStoreCtaParagraphs } from './storeCta';
import { buildPurchaseThankYouSection } from './bookExtras';
import { getDocumentThemePalette } from './documentBackground';

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripLeadingHeadingMarker(line: string): string {
  return line.replace(/^#{1,4}\s+/, '').trim();
}

function formatInlineBoldXhtml(str: string): string {
  const escaped = escapeXml(str);
  return escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function formatParagraphsToXhtml(paragraphs: string[], isVerbatim: boolean): string {
  const parts: string[] = [];

  for (const para of paragraphs || []) {
    if (!para) continue;
    if (isVerbatim) {
      parts.push(`<p class="verbatim">${escapeXml(para).replace(/\n/g, '<br/>')}</p>`);
      continue;
    }

    const lines = para.split('\n');
    let listItems: string[] = [];
    const flushList = () => {
      if (listItems.length > 0) {
        parts.push(`<ul>${listItems.map((li) => `<li>${li}</li>`).join('')}</ul>`);
        listItems = [];
      }
    };

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      if (/^#{1,4}\s+/.test(trimmed)) {
        flushList();
        parts.push(`<h3>${formatInlineBoldXhtml(stripLeadingHeadingMarker(trimmed))}</h3>`);
      } else if (/^[-•*]\s+/.test(trimmed)) {
        listItems.push(formatInlineBoldXhtml(trimmed.replace(/^[-•*]\s+/, '').trim()));
      } else {
        flushList();
        parts.push(`<p>${formatInlineBoldXhtml(trimmed)}</p>`);
      }
    }
    flushList();
  }

  return parts.join('\n');
}

function parseDataUrlImage(dataUrl?: string): {
  bytes: Uint8Array;
  ext: string;
  mimeType: string;
} | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return null;
  }
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,(.+)$/i);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : mimeType === 'image/gif'
      ? 'gif'
      : 'jpg';
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, ext, mimeType };
  } catch {
    return null;
  }
}

function formatChapterHeading(
  langCode: PdfLanguageCode,
  chapterNum: number,
  title: string
): string {
  const ui = PDF_UI_STRINGS[langCode];
  const clean = sanitizeChapterTitle(title);
  return langCode === 'zh'
    ? `第${chapterNum}${ui.chapterWord} — ${clean}`
    : `${ui.chapterWord} ${chapterNum} — ${clean}`;
}

function wrapXhtml(params: {
  langCode: PdfLanguageCode;
  isRtl: boolean;
  title: string;
  body: string;
  bodyClass?: string;
}): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${params.langCode}" lang="${params.langCode}" dir="${params.isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(params.title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body${params.bodyClass ? ` class="${params.bodyClass}"` : ''}>
${params.body}
</body>
</html>`;
}

function sanitizeBookSlug(title: string): string {
  return (
    (title || 'ebook')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase()
      .slice(0, 64) || 'ebook'
  );
}

/**
 * Generates a real, standards-compliant EPUB 3 archive (.epub, application/epub+zip)
 * compatible with Amazon KDP, Kobo, Apple Books, Google Play Books, and Calibre.
 */
export async function exportBookToEpub3(book: Book): Promise<PreparedDownload> {
  const zip = new JSZip();
  const isVerbatim = Boolean(book.isVerbatimUserText);
  const langCode = detectLanguageCode(book.language);
  const ui = PDF_UI_STRINGS[langCode];
  const isRtl = langCode === 'ar';
  const author = (book.authorName || '').trim();
  const publisher = (book.publisherName || '').trim();
  const year = new Date(book.createdAt || Date.now()).getFullYear();
  const modifiedIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const bookUid = `urn:uuid:alias-${(book.id || Date.now().toString(36)).replace(/[^a-zA-Z0-9-]/g, '')}`;
  const docPalette = getDocumentThemePalette(book);
  const thankYou = buildPurchaseThankYouSection(book, langCode);
  const storeCta = buildBookStoreCtaParagraphs(book, langCode);

  // EPUB spec requires `mimetype` as the FIRST entry, completely uncompressed
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  const fontStack = isRtl
    ? "'Amiri', 'Noto Naskh Arabic', serif"
    : langCode === 'zh'
    ? "'Noto Serif SC', 'PingFang SC', serif"
    : "Georgia, 'Times New Roman', serif";

  const css = `
body {
  font-family: ${fontStack};
  line-height: 1.65;
  margin: 5%;
  color: ${docPalette.isDark ? '#f1f5f9' : '#1e293b'};
  background-color: ${docPalette.isDark ? '#0f172a' : '#ffffff'};
  direction: ${isRtl ? 'rtl' : 'ltr'};
}
h1, h2, h3 {
  font-weight: 700;
  line-height: 1.25;
  color: ${docPalette.isDark ? '#ffffff' : '#0f172a'};
}
h1 {
  text-align: center;
  font-size: 1.9em;
  margin: 1.2em 0 0.4em;
}
h2.subtitle {
  text-align: center;
  font-weight: 400;
  font-style: italic;
  font-size: 1.15em;
  margin: 0 0 1.2em;
  color: ${docPalette.isDark ? '#cbd5e1' : '#475569'};
}
h2.chapter-title {
  font-size: 1.45em;
  border-bottom: 1px solid ${docPalette.isDark ? '#334155' : '#cbd5e1'};
  padding-bottom: 0.3em;
  margin: 1.2em 0 0.9em;
}
h3 {
  font-size: 1.12em;
  margin: 1.2em 0 0.4em;
}
p {
  text-align: justify;
  margin: 0 0 0.85em;
}
p.verbatim {
  white-space: pre-wrap;
  text-align: ${isRtl ? 'right' : 'left'};
}
.byline {
  text-align: center;
  font-weight: 600;
  margin: 0.8em 0 1.4em;
}
.copyright-box {
  margin-top: 2.2em;
  padding-top: 1em;
  border-top: 1px solid ${docPalette.isDark ? '#334155' : '#cbd5e1'};
  text-align: center;
  font-size: 0.88em;
  color: ${docPalette.isDark ? '#94a3b8' : '#64748b'};
}
.epigraph {
  font-style: italic;
  margin: 0.9em 0 1.3em;
  padding-${isRtl ? 'right' : 'left'}: 0.9em;
  border-${isRtl ? 'right' : 'left'}: 3px solid #c5b48c;
  color: ${docPalette.isDark ? '#cbd5e1' : '#475569'};
}
ul, ol {
  margin: 0.6em 0 1em 1.2em;
  padding: 0;
}
li {
  margin: 0.3em 0;
}
.cover-page {
  margin: 0;
  padding: 0;
  text-align: center;
}
.cover-img {
  max-width: 100%;
  max-height: 98vh;
  height: auto;
  display: block;
  margin: 0 auto;
}
.scene-figure {
  margin: 1.2em 0;
  text-align: center;
  page-break-inside: avoid;
}
.scene-img {
  max-width: 100%;
  height: auto;
}
.scene-caption {
  font-size: 0.85em;
  font-style: italic;
  text-align: center;
  color: ${docPalette.isDark ? '#94a3b8' : '#64748b'};
  margin-top: 0.4em;
}
.char-card {
  margin: 0 0 0.9em;
  padding: 0.7em 0.9em;
  border: 1px solid ${docPalette.isDark ? '#334155' : '#e2e8f0'};
}
.thankyou-box, .cta-box {
  padding: 1.1em;
  margin: 1em 0;
  border: 1px solid ${docPalette.isDark ? '#475569' : '#cbd5e1'};
}
.thankyou-box {
  border-color: #fda4af;
}
.cta-box {
  border-color: #e6c67c;
}
.signature {
  text-align: center;
  font-style: italic;
  margin-top: 1.5em;
}
.cta-link {
  display: inline-block;
  margin-top: 0.8em;
  font-weight: 700;
  color: #b45309;
}
nav#toc ol {
  list-style-type: decimal;
}
nav#toc a {
  text-decoration: none;
  color: inherit;
}
`.trim();

  zip.file('OEBPS/style.css', css);

  interface ManifestItem {
    id: string;
    href: string;
    mediaType: string;
    properties?: string;
  }
  interface TocEntry {
    label: string;
    href: string;
  }

  const manifest: ManifestItem[] = [
    { id: 'style', href: 'style.css', mediaType: 'text/css' },
    { id: 'nav', href: 'nav.xhtml', mediaType: 'application/xhtml+xml', properties: 'nav' },
    { id: 'ncx', href: 'toc.ncx', mediaType: 'application/x-dtbncx+xml' },
  ];
  const spine: Array<{ idref: string; linear?: boolean }> = [];
  const tocEntries: TocEntry[] = [];

  // Optional embedded cover image
  let coverImageId: string | null = null;
  const parsedCover = parseDataUrlImage(book.coverImage);
  if (parsedCover) {
    coverImageId = 'cover-image';
    const coverHref = `images/cover.${parsedCover.ext}`;
    zip.file(`OEBPS/${coverHref}`, parsedCover.bytes);
    manifest.push({
      id: coverImageId,
      href: coverHref,
      mediaType: parsedCover.mimeType,
      properties: 'cover-image',
    });

    zip.file(
      'OEBPS/cover.xhtml',
      wrapXhtml({
        langCode,
        isRtl,
        title: book.title,
        bodyClass: 'cover-page',
        body: `<div class="cover-page"><img src="${coverHref}" alt="${escapeXml(book.title)}" class="cover-img"/></div>`,
      })
    );
    manifest.push({ id: 'cover', href: 'cover.xhtml', mediaType: 'application/xhtml+xml' });
    spine.push({ idref: 'cover', linear: false });
  }

  // Title & copyright page
  const titleBody = `
  <h1>${escapeXml(book.title)}</h1>
  ${book.subtitle ? `<h2 class="subtitle">${escapeXml(book.subtitle)}</h2>` : ''}
  ${author ? `<p class="byline">${escapeXml(ui.byPrefix)} ${escapeXml(author)}</p>` : ''}
  ${!isVerbatim && book.description ? `<p>${formatInlineBoldXhtml(book.description)}</p>` : ''}
  <div class="copyright-box">
    <p>© ${year}${author ? ` ${escapeXml(author)}` : ''} — ${escapeXml(ui.allRightsReserved)}.</p>
    ${publisher ? `<p>${escapeXml(publisher)}</p>` : ''}
  </div>`;
  zip.file(
    'OEBPS/titlepage.xhtml',
    wrapXhtml({ langCode, isRtl, title: book.title, body: titleBody })
  );
  manifest.push({ id: 'titlepage', href: 'titlepage.xhtml', mediaType: 'application/xhtml+xml' });
  spine.push({ idref: 'titlepage' });

  // General introduction
  if (!isVerbatim && book.generalIntroduction?.trim()) {
    const introBody = `
    <h2 class="chapter-title">${escapeXml(ui.forewordTitle)}</h2>
    ${formatParagraphsToXhtml(book.generalIntroduction.split(/\n{2,}/), false)}`;
    zip.file(
      'OEBPS/intro.xhtml',
      wrapXhtml({ langCode, isRtl, title: ui.forewordTitle, body: introBody })
    );
    manifest.push({ id: 'intro', href: 'intro.xhtml', mediaType: 'application/xhtml+xml' });
    spine.push({ idref: 'intro' });
    tocEntries.push({ label: ui.forewordTitle, href: 'intro.xhtml' });
  }

  // Characters gallery (fiction_novel)
  if (
    !isVerbatim &&
    book.characters &&
    book.characters.length > 0 &&
    book.specification?.bookCategory === 'fiction_novel'
  ) {
    const charBody = `
    <h2 class="chapter-title">${escapeXml(ui.charactersTitle)}</h2>
    ${book.characters
      .map(
        (c) => `
      <div class="char-card">
        <p><strong>${escapeXml(c.name)}</strong> (${escapeXml(c.role)}${c.age ? `, ${escapeXml(String(c.age))}` : ''})</p>
        ${c.appearance ? `<p>${escapeXml(c.appearance)}</p>` : ''}
      </div>`
      )
      .join('\n')}`;
    zip.file(
      'OEBPS/characters.xhtml',
      wrapXhtml({ langCode, isRtl, title: ui.charactersTitle, body: charBody })
    );
    manifest.push({
      id: 'characters',
      href: 'characters.xhtml',
      mediaType: 'application/xhtml+xml',
    });
    spine.push({ idref: 'characters' });
    tocEntries.push({ label: ui.charactersTitle, href: 'characters.xhtml' });
  }

  // Chapters
  let imageCounter = 0;
  for (let i = 0; i < (book.chapters || []).length; i++) {
    const ch = book.chapters[i];
    const chId = `chap-${String(i + 1).padStart(2, '0')}`;
    const chHref = `${chId}.xhtml`;
    const displayHeading = isVerbatim
      ? book.chapters.length > 1 || ch.title !== book.title
        ? ch.title
        : ''
      : formatChapterHeading(langCode, ch.number || i + 1, ch.title);
    const tocLabel = isVerbatim
      ? ch.title || `${ui.chapterWord} ${i + 1}`
      : formatChapterHeading(langCode, ch.number || i + 1, ch.title);

    const paragraphBlocks: string[] = [];
    const paras = ch.paragraphs || [];
    for (let pIdx = 0; pIdx < paras.length; pIdx++) {
      paragraphBlocks.push(formatParagraphsToXhtml([paras[pIdx]], isVerbatim));
      if (book.enableImages && Array.isArray(ch.scenes)) {
        const scene = ch.scenes.find((s) => s.paragraphIndex === pIdx && s.imageUrl);
        if (scene?.imageUrl) {
          const parsedImg = parseDataUrlImage(scene.imageUrl);
          if (parsedImg) {
            imageCounter += 1;
            const imgId = `img-${imageCounter}`;
            const imgHref = `images/${imgId}.${parsedImg.ext}`;
            zip.file(`OEBPS/${imgHref}`, parsedImg.bytes);
            manifest.push({
              id: imgId,
              href: imgHref,
              mediaType: parsedImg.mimeType,
            });
            paragraphBlocks.push(
              `<figure class="scene-figure"><img src="${imgHref}" alt="${escapeXml(
                scene.caption || tocLabel
              )}" class="scene-img"/>${
                scene.caption
                  ? `<figcaption class="scene-caption">${escapeXml(scene.caption)}</figcaption>`
                  : ''
              }</figure>`
            );
          }
        }
      }
    }

    const chBody = `
    ${displayHeading ? `<h2 class="chapter-title">${escapeXml(displayHeading)}</h2>` : ''}
    ${ch.epigraph ? `<p class="epigraph">${escapeXml(ch.epigraph)}</p>` : ''}
    ${paragraphBlocks.join('\n')}`;

    zip.file(
      `OEBPS/${chHref}`,
      wrapXhtml({ langCode, isRtl, title: tocLabel, body: chBody })
    );
    manifest.push({ id: chId, href: chHref, mediaType: 'application/xhtml+xml' });
    spine.push({ idref: chId });
    tocEntries.push({ label: tocLabel, href: chHref });
  }

  // Conclusion
  if (!isVerbatim && book.generalConclusion?.trim()) {
    const conclBody = `
    <h2 class="chapter-title">${escapeXml(ui.synthesisTitle)}</h2>
    ${formatParagraphsToXhtml(book.generalConclusion.split(/\n{2,}/), false)}`;
    zip.file(
      'OEBPS/conclusion.xhtml',
      wrapXhtml({ langCode, isRtl, title: ui.synthesisTitle, body: conclBody })
    );
    manifest.push({ id: 'conclusion', href: 'conclusion.xhtml', mediaType: 'application/xhtml+xml' });
    spine.push({ idref: 'conclusion' });
    tocEntries.push({ label: ui.synthesisTitle, href: 'conclusion.xhtml' });
  }

  // Glossary
  if (!isVerbatim && book.glossary && book.glossary.length > 0) {
    const glossaryBody = `
    <h2 class="chapter-title">${escapeXml(ui.glossaryTitle)}</h2>
    <ul>
      ${book.glossary
        .map((g) => `<li><strong>${escapeXml(g.term)}</strong> : ${escapeXml(g.definition)}</li>`)
        .join('\n      ')}
    </ul>`;
    zip.file(
      'OEBPS/glossary.xhtml',
      wrapXhtml({ langCode, isRtl, title: ui.glossaryTitle, body: glossaryBody })
    );
    manifest.push({ id: 'glossary', href: 'glossary.xhtml', mediaType: 'application/xhtml+xml' });
    spine.push({ idref: 'glossary' });
    tocEntries.push({ label: ui.glossaryTitle, href: 'glossary.xhtml' });
  }

  // Bibliography
  if (!isVerbatim && book.bibliography && book.bibliography.length > 0) {
    const biblioBody = `
    <h2 class="chapter-title">${escapeXml(ui.bibliographyFullTitle)}</h2>
    <ul>
      ${book.bibliography.map((ref) => `<li>${escapeXml(ref)}</li>`).join('\n      ')}
    </ul>`;
    zip.file(
      'OEBPS/bibliography.xhtml',
      wrapXhtml({ langCode, isRtl, title: ui.bibliographyFullTitle, body: biblioBody })
    );
    manifest.push({
      id: 'bibliography',
      href: 'bibliography.xhtml',
      mediaType: 'application/xhtml+xml',
    });
    spine.push({ idref: 'bibliography' });
    tocEntries.push({ label: ui.bibliographyFullTitle, href: 'bibliography.xhtml' });
  }

  // Always include "Merci pour votre achat" closing page
  const thankYouBody = `
  <section class="thankyou-box">
    <h2 class="chapter-title">${escapeXml(thankYou.sectionTitle)}</h2>
    <h3>${escapeXml(thankYou.headline)}</h3>
    ${thankYou.paragraphs.map((p) => `<p>${escapeXml(p)}</p>`).join('\n    ')}
    <p class="signature">${escapeXml(thankYou.signature).replace(/\n/g, '<br/>')}</p>
  </section>`;
  zip.file(
    'OEBPS/thankyou.xhtml',
    wrapXhtml({ langCode, isRtl, title: thankYou.sectionTitle, body: thankYouBody })
  );
  manifest.push({ id: 'thankyou', href: 'thankyou.xhtml', mediaType: 'application/xhtml+xml' });
  spine.push({ idref: 'thankyou' });
  tocEntries.push({ label: thankYou.sectionTitle, href: 'thankyou.xhtml' });

  // Optional store CTA page
  if (storeCta) {
    const ctaBody = `
    <section class="cta-box">
      <h2 class="chapter-title">${escapeXml(storeCta.sectionTitle)}</h2>
      <h3>${escapeXml(storeCta.headline)}</h3>
      ${storeCta.paragraphs.map((p) => `<p>${escapeXml(p)}</p>`).join('\n      ')}
      ${
        storeCta.storeUrl
          ? `<p style="text-align:center;"><a href="${escapeXml(storeCta.storeUrl)}" class="cta-link">${escapeXml(
              storeCta.buttonLabel
            )}</a></p>`
          : ''
      }
    </section>`;
    zip.file(
      'OEBPS/storecta.xhtml',
      wrapXhtml({ langCode, isRtl, title: storeCta.sectionTitle, body: ctaBody })
    );
    manifest.push({ id: 'storecta', href: 'storecta.xhtml', mediaType: 'application/xhtml+xml' });
    spine.push({ idref: 'storecta' });
    tocEntries.push({ label: storeCta.sectionTitle, href: 'storecta.xhtml' });
  }

  // EPUB 3 Navigation Document
  const navXhtml = wrapXhtml({
    langCode,
    isRtl,
    title: ui.tocTitle,
    body: `
  <nav epub:type="toc" id="toc">
    <h2 class="chapter-title">${escapeXml(ui.tocTitle)}</h2>
    <ol>
      ${tocEntries
        .map((e) => `<li><a href="${e.href}">${escapeXml(e.label)}</a></li>`)
        .join('\n      ')}
    </ol>
  </nav>`,
  });
  zip.file('OEBPS/nav.xhtml', navXhtml);

  // EPUB 2 NCX for backward compatibility (older Kindle/Kobo)
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(bookUid)}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle>
    <text>${escapeXml(book.title)}</text>
  </docTitle>
  <navMap>
    ${tocEntries
      .map(
        (e, idx) => `
    <navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}">
      <navLabel><text>${escapeXml(e.label)}</text></navLabel>
      <content src="${e.href}"/>
    </navPoint>`
      )
      .join('')}
  </navMap>
</ncx>`;
  zip.file('OEBPS/toc.ncx', ncx);

  // Package Document (content.opf)
  const manifestXml = manifest
    .map(
      (item) =>
        `    <item id="${item.id}" href="${item.href}" media-type="${item.mediaType}"${
          item.properties ? ` properties="${item.properties}"` : ''
        }/>`
    )
    .join('\n');

  const spineXml = spine
    .map(
      (s) =>
        `    <itemref idref="${s.idref}"${s.linear === false ? ' linear="no"' : ''}/>`
    )
    .join('\n');

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${langCode}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(bookUid)}</dc:identifier>
    <dc:title>${escapeXml(book.title)}</dc:title>
    <dc:language>${langCode}</dc:language>
    ${author ? `<dc:creator>${escapeXml(author)}</dc:creator>` : ''}
    ${publisher ? `<dc:publisher>${escapeXml(publisher)}</dc:publisher>` : ''}
    ${book.description ? `<dc:description>${escapeXml(book.description)}</dc:description>` : ''}
    <dc:date>${year}</dc:date>
    <meta property="dcterms:modified">${modifiedIso}</meta>
    ${coverImageId ? `<meta name="cover" content="${coverImageId}"/>` : ''}
  </metadata>
  <manifest>
${manifestXml}
  </manifest>
  <spine toc="ncx"${isRtl ? ' page-progression-direction="rtl"' : ''}>
${spineXml}
  </spine>
</package>`;
  zip.file('OEBPS/content.opf', opf);

  const mimeType = 'application/epub+zip';
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType,
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  const filename = `${sanitizeBookSlug(book.title)}_${langCode}.epub`;
  return triggerReliableFileDownload(blob, filename, mimeType);
}
