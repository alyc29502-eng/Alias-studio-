import { Book, BookPage, Chapter, TextDensity } from '../types/book';
import { buildBookStoreCtaParagraphs } from './storeCta';
import { buildPurchaseThankYouSection } from './bookExtras';

export function getWordLimitForDensity(
  density: TextDensity = 'moyenne',
  customWords?: number,
  hasImage: boolean = false
): number {
  let baseLimit = 275;
  switch (density) {
    case 'courte':
      baseLimit = 200;
      break;
    case 'moyenne':
      baseLimit = 275;
      break;
    case 'bien_remplie':
      baseLimit = 330;
      break;
    case 'personnalisee':
      baseLimit = Math.max(120, Math.min(800, customWords || 280));
      break;
  }
  return hasImage ? Math.round(baseLimit * 0.54) : baseLimit;
}

function countWordsInText(text: string): number {
  const trimmed = (text || '').trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function splitSentencesCleanly(text: string): string[] {
  const trimmed = (text || '').trim();
  if (!trimmed) return [];
  // Split at sentence endings while avoiding breaking common French/Latin abbreviations and decimals
  const protectedText = trimmed
    .replace(/\b(ex|fig|chap|vol|env|env\.|etc|cf|art|al|p|pp|n°|M|Mme|Mlle|Dr|Pr|Prof|St)\.\s+/gi, '$1__DOT__ ')
    .replace(/(\d+)\.(\d+)/g, '$1__DEC__$2');

  const rawParts =
    protectedText.match(/[^.!?…»”]+(?:[.!?…»”]+|$)/g) || [protectedText];
  const cleaned = rawParts
    .map((s) => s.replace(/__DOT__/g, '.').replace(/__DEC__/g, '.').trim())
    .filter(Boolean);

  return cleaned.length > 0 ? cleaned : [trimmed];
}

interface FlowToken {
  origParaIndex: number;
  heading?: string;
  bodyLines: string[];
  kind: 'prose' | 'bullets' | 'atomic';
  rawText: string;
}

function expandParagraphToFlowTokens(paragraph: string, origParaIndex: number, isVerbatim: boolean): FlowToken[] {
  const trimmed = (paragraph || '').trim();
  if (!trimmed) return [];

  if (isVerbatim) {
    return [
      {
        origParaIndex,
        bodyLines: [trimmed],
        kind: 'prose',
        rawText: trimmed,
      },
    ];
  }

  const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  let pendingHeading: string | undefined;
  const tokens: FlowToken[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    const raw = pendingHeading ? `${pendingHeading}\n${bulletBuffer.join('\n')}` : bulletBuffer.join('\n');
    tokens.push({
      origParaIndex,
      heading: pendingHeading,
      bodyLines: [...bulletBuffer],
      kind: 'bullets',
      rawText: raw,
    });
    pendingHeading = undefined;
    bulletBuffer = [];
  };

  for (const line of lines) {
    if (/^#{1,4}\s+/.test(line)) {
      flushBullets();
      pendingHeading = line;
      continue;
    }

    if (/^[\-\*]\s+/.test(line)) {
      bulletBuffer.push(line);
      continue;
    }

    flushBullets();

    const isArabic = /[\u0600-\u06FF]/.test(line);
    const isFormula =
      line.length <= 120 &&
      /[=≈→⇌√ΔΣωλνπΩ₀-₉⁻⁺]/.test(line) &&
      (/[A-Za-zα-ωΑ-ΩΔΣΩ]\s*[=≈→⇌]\s*/.test(line) || /[₀-₉⁰-⁹⁻⁺]/.test(line)) &&
      line.split(/\s+/).length <= 14;

    const raw = pendingHeading ? `${pendingHeading}\n${line}` : line;
    tokens.push({
      origParaIndex,
      heading: pendingHeading,
      bodyLines: [line],
      kind: isArabic || isFormula ? 'atomic' : 'prose',
      rawText: raw,
    });
    pendingHeading = undefined;
  }

  flushBullets();

  if (pendingHeading) {
    tokens.push({
      origParaIndex,
      heading: pendingHeading,
      bodyLines: [],
      kind: 'atomic',
      rawText: pendingHeading,
    });
  }

  return tokens;
}

function trySplitFlowTokenToFit(
  token: FlowToken,
  maxWordsFit: number
): { headText: string; tailToken: FlowToken } | null {
  if (token.kind === 'atomic' || token.bodyLines.length === 0) return null;

  const headingWords = token.heading ? countWordsInText(token.heading) : 0;

  if (token.kind === 'bullets') {
    if (token.bodyLines.length < 3) return null;
    const headBullets: string[] = [];
    let used = headingWords;
    for (let i = 0; i < token.bodyLines.length; i++) {
      const bw = countWordsInText(token.bodyLines[i]);
      if (used + bw <= maxWordsFit + 12 || headBullets.length === 0) {
        headBullets.push(token.bodyLines[i]);
        used += bw;
      } else {
        break;
      }
    }
    const minHead = token.heading ? 2 : 1;
    if (headBullets.length < minHead || token.bodyLines.length - headBullets.length < 2) {
      return null;
    }
    const tailBullets = token.bodyLines.slice(headBullets.length);
    const headText = token.heading ? `${token.heading}\n${headBullets.join('\n')}` : headBullets.join('\n');
    return {
      headText,
      tailToken: {
        origParaIndex: token.origParaIndex,
        bodyLines: tailBullets,
        kind: 'bullets',
        rawText: tailBullets.join('\n'),
      },
    };
  }

  const bodyText = token.bodyLines.join(' ');
  const sentences = splitSentencesCleanly(bodyText);
  if (sentences.length < 3) return null;

  const headSentences: string[] = [];
  let used = headingWords;
  for (let i = 0; i < sentences.length; i++) {
    const sw = countWordsInText(sentences[i]);
    if (used + sw <= maxWordsFit + 14 || headSentences.length === 0) {
      headSentences.push(sentences[i]);
      used += sw;
    } else {
      break;
    }
  }

  const headBodyWords = used - headingWords;
  const tailSentences = sentences.slice(headSentences.length);
  const tailWords = countWordsInText(tailSentences.join(' '));

  // Enforce orphan/widow guard: no tiny headings or 1-line dangling fragments
  const minHeadBodyWords = token.heading ? 38 : 30;
  if (headSentences.length < 2 || headBodyWords < minHeadBodyWords || tailSentences.length < 1 || tailWords < 26) {
    return null;
  }

  const headBodyStr = headSentences.join(' ');
  const tailBodyStr = tailSentences.join(' ');
  const headText = token.heading ? `${token.heading}\n${headBodyStr}` : headBodyStr;
  return {
    headText,
    tailToken: {
      origParaIndex: token.origParaIndex,
      bodyLines: [tailBodyStr],
      kind: 'prose',
      rawText: tailBodyStr,
    },
  };
}

export function compileBookToPages(book: Book): BookPage[] {
  const pages: BookPage[] = [];
  let currentPageNumber = 1;
  const isVerbatim = !!book.isVerbatimUserText;

  // 1. FRONT COVER
  pages.push({
    pageNumber: currentPageNumber++,
    type: 'cover',
    image: book.coverImage ? { url: book.coverImage } : undefined,
    side: 'right',
  });

  const cleanAuthor = (book.authorName || '').trim();
  const copyrightYear = new Date(book.createdAt || Date.now()).getFullYear();

  // 2. INSIDE COVER / COPYRIGHT & EDITION PAGE
  pages.push({
    pageNumber: currentPageNumber++,
    type: 'title',
    text: isVerbatim
      ? [
          `${book.title}`,
          cleanAuthor ? `Par ${cleanAuthor}` : '',
          `Manuscrit composé & mis en pages par ${book.publisherName || 'ALIAS'}`,
          `© ${copyrightYear}${cleanAuthor ? ` ${cleanAuthor}` : ''} — Tous droits réservés.`,
          `Édition ${book.publisherName || 'ALIAS'} intégrale fidèle au texte original • ${book.language}`,
        ].filter(Boolean)
      : ([
          `${book.title}`,
          cleanAuthor ? `Par ${cleanAuthor}` : '',
          `© ${copyrightYear}${cleanAuthor ? ` ${cleanAuthor}` : ''} — Tous droits réservés.`,
          `Première édition numérique • ${book.language}`,
          book.targetAudience && !['tous publics', 'grand public'].includes(book.targetAudience.toLowerCase())
            ? `Public : ${book.targetAudience}`
            : '',
        ].filter(Boolean) as string[]),
    side: 'left',
  });

  // 3. TITLE PAGE
  pages.push({
    pageNumber: currentPageNumber++,
    type: 'title',
    chapterTitle: book.title,
    text: isVerbatim
      ? [
          book.subtitle || '',
          cleanAuthor ? `Par ${cleanAuthor}` : '',
          `Édition ${book.publisherName || 'ALIAS'} • Texte intégral • ${book.language}`
        ].filter(Boolean)
      : [
          book.subtitle || '',
          cleanAuthor ? `Par ${cleanAuthor}` : '',
          `${book.title} • ${book.language}`
        ].filter(Boolean),
    side: 'right',
  });

  function formatDisplayChapterTitle(chNumber: number, rawTitle: string): string {
    if (isVerbatim) {
      return rawTitle || `Section ${chNumber}`;
    }
    const clean = (rawTitle || '').replace(/^Chapitre\s*\d+\s*[:—\-]\s*/i, '').trim();
    return `Chapitre ${chNumber} : ${clean}`;
  }

  // 4. TABLE DES MATIÈRES (TOC)
  pages.push({
    pageNumber: currentPageNumber++,
    type: 'toc',
    chapterTitle: 'Table des Matières',
    text: book.chapters.map((ch) => formatDisplayChapterTitle(ch.number, ch.title)),
    side: 'left',
  });

  // 5. GALERIE DES PERSONNAGES (Affiché uniquement pour la fiction avec personnages réels)
  if (!isVerbatim && book.characters && book.characters.length > 0) {
    pages.push({
      pageNumber: currentPageNumber++,
      type: 'character_gallery',
      chapterTitle: 'Galerie des Personnages',
      text: book.characters.map((char) =>
        `• ${char.name} (${char.role}${char.age ? `, ${char.age}` : ''}) : ${char.appearance}. Vêtements : ${char.clothing}. Signe : ${char.distinctiveFeatures}.`
      ),
      side: 'right',
    });
  }

  const density = book.textDensity || 'moyenne';
  const customWords = book.wordsPerPage;
  const imagesEnabled = !!book.enableImages;

  const paginateMatterSection = (
    matterType: 'intro' | 'conclusion' | 'glossary' | 'bibliography',
    matterTitle: string,
    blocks: string[]
  ) => {
    const tokens = blocks
      .map((b, i) => expandParagraphToFlowTokens(b, i, false))
      .flat();
    if (tokens.length === 0) return;

    const queue = [...tokens];
    const matterChunks: string[][] = [];
    while (queue.length > 0) {
      const rawBudget = getWordLimitForDensity(density, customWords, false);
      const budget = matterChunks.length === 0 ? Math.max(160, Math.round(rawBudget * 0.88)) : rawBudget;
      const chunk: string[] = [];
      let words = 0;

      while (queue.length > 0) {
        const nextTok = queue[0];
        const w = countWordsInText(nextTok.rawText);
        if (chunk.length === 0 || words + w <= budget + 10) {
          chunk.push(nextTok.rawText);
          words += w;
          queue.shift();
        } else {
          const remaining = budget - words;
          if (remaining >= 45) {
            const split = trySplitFlowTokenToFit(nextTok, remaining);
            if (split) {
              chunk.push(split.headText);
              queue.shift();
              queue.unshift(split.tailToken);
            }
          }
          break;
        }
      }
      matterChunks.push(chunk);
    }

    matterChunks.forEach((chunk) => {
      pages.push({
        pageNumber: currentPageNumber++,
        type: matterType,
        chapterTitle: matterTitle,
        text: chunk,
        side: currentPageNumber % 2 === 0 ? 'left' : 'right',
      });
    });
  };

  if (!isVerbatim && book.generalIntroduction?.trim()) {
    paginateMatterSection(
      'intro',
      'Introduction générale',
      book.generalIntroduction.split(/\n{2,}/)
    );
  }

  // 6. CONTENT PAGES (DENSE FLOW PAGINATION — ZERO WASTED SPACE OR FABRICATED FILLER)
  const chapters = book.chapters || [];
  const numChapters = chapters.length;

  if (numChapters === 0) {
    return pages;
  }

  let contentPageOrdinal = 1;

  chapters.forEach((chapter, chapIdx) => {
    const paragraphs = chapter.paragraphs || [];
    const scenes = imagesEnabled ? chapter.scenes || [] : [];
    const displayTitle = formatDisplayChapterTitle(chapter.number, chapter.title);

    if (paragraphs.length === 0) {
      contentPageOrdinal++;
      pages.push({
        pageNumber: currentPageNumber++,
        type: 'chapter_title',
        chapterIndex: chapIdx,
        chapterTitle: displayTitle,
        text: !isVerbatim && chapter.epigraph ? [chapter.epigraph] : [],
        side: currentPageNumber % 2 === 0 ? 'left' : 'right',
      });
      return;
    }

    const tokens = paragraphs
      .map((p, idx) => expandParagraphToFlowTokens(p, idx, isVerbatim))
      .flat();
    const queue = [...tokens];
    const usedSceneIds = new Set<string>();
    const rawChunks: Array<{ startIdx: number; endIdx: number; text: string[]; scene?: any }> = [];

    while (queue.length > 0) {
      const startIdx = queue[0].origParaIndex;
      const isOpeningPage = rawChunks.length === 0;
      const currentOrdinal = contentPageOrdinal;
      const hasOrdinalTargets = scenes.some((s) => typeof s.targetPageOrdinal === 'number');
      const candidateScene =
        scenes.find(
          (s) =>
            s.imageUrl &&
            !usedSceneIds.has(s.id) &&
            typeof s.targetPageOrdinal === 'number' &&
            s.targetPageOrdinal === currentOrdinal
        ) ||
        (!hasOrdinalTargets
          ? scenes.find(
              (s) =>
                s.imageUrl &&
                !usedSceneIds.has(s.id) &&
                (s.paragraphIndex === startIdx || (isOpeningPage && s.paragraphIndex <= startIdx))
            )
          : undefined);
      const hasImg = !!candidateScene;
      const rawBudget = getWordLimitForDensity(density, customWords, hasImg);
      const wordBudget = isOpeningPage ? Math.max(150, Math.round(rawBudget * 0.86)) : rawBudget;

      const pageTexts: string[] = [];
      let accumulatedWords = 0;
      let maxParaIdxUsed = startIdx;

      while (queue.length > 0) {
        const nextTok = queue[0];
        const tokWords = countWordsInText(nextTok.rawText);

        if (pageTexts.length === 0 && tokWords > wordBudget + 25) {
          const splitBig = trySplitFlowTokenToFit(nextTok, wordBudget);
          if (splitBig) {
            pageTexts.push(splitBig.headText);
            maxParaIdxUsed = Math.max(maxParaIdxUsed, nextTok.origParaIndex);
            queue.shift();
            queue.unshift(splitBig.tailToken);
            break;
          }
        }

        if (pageTexts.length === 0 || accumulatedWords + tokWords <= wordBudget + 10) {
          pageTexts.push(nextTok.rawText);
          accumulatedWords += tokWords;
          maxParaIdxUsed = Math.max(maxParaIdxUsed, nextTok.origParaIndex);
          queue.shift();
        } else {
          const remainingBudget = wordBudget - accumulatedWords;
          if (remainingBudget >= 42) {
            const splitRes = trySplitFlowTokenToFit(nextTok, remainingBudget);
            if (splitRes) {
              pageTexts.push(splitRes.headText);
              maxParaIdxUsed = Math.max(maxParaIdxUsed, nextTok.origParaIndex);
              queue.shift();
              queue.unshift(splitRes.tailToken);
            }
          }
          break;
        }
      }

      const matchedScene =
        candidateScene ||
        (!hasOrdinalTargets
          ? scenes.find(
              (s) =>
                s.imageUrl &&
                !usedSceneIds.has(s.id) &&
                s.paragraphIndex >= startIdx &&
                s.paragraphIndex <= maxParaIdxUsed
            )
          : undefined);

      if (matchedScene) {
        usedSceneIds.add(matchedScene.id);
      }

      contentPageOrdinal++;
      rawChunks.push({
        startIdx,
        endIdx: maxParaIdxUsed,
        text: pageTexts,
        scene: matchedScene,
      });
    }

    // Rebalance sparse trailing chunk (< 58% of budget) so the final chapter page is never nearly blank
    if (!isVerbatim && rawChunks.length >= 2) {
      const lastChunk = rawChunks[rawChunks.length - 1];
      const prevChunk = rawChunks[rawChunks.length - 2];
      const countChunkWords = (arr: string[]) =>
        arr.reduce((sum, p) => sum + countWordsInText(p), 0);

      const baseBudget = getWordLimitForDensity(density, customWords, !!lastChunk.scene);
      const prevBudget = getWordLimitForDensity(density, customWords, !!prevChunk.scene);
      const minLastWords = Math.round(baseBudget * 0.58);
      const lastWords = countChunkWords(lastChunk.text);
      const prevWords = countChunkWords(prevChunk.text);

      if (lastWords < minLastWords && !lastChunk.scene) {
        if (prevWords + lastWords <= Math.round(prevBudget * 1.15)) {
          prevChunk.text.push(...lastChunk.text);
          prevChunk.endIdx = lastChunk.endIdx;
          rawChunks.pop();
        } else {
          while (
            countChunkWords(lastChunk.text) < minLastWords &&
            prevChunk.text.length >= 2
          ) {
            const candidate = prevChunk.text[prevChunk.text.length - 1];
            const candW = countWordsInText(candidate);
            if (countChunkWords(prevChunk.text) - candW < Math.round(prevBudget * 0.68)) {
              break;
            }
            prevChunk.text.pop();
            lastChunk.text.unshift(candidate);
          }

          // If prevChunk only had 1 large text block or still sparse, borrow trailing sentences cleanly
          if (countChunkWords(lastChunk.text) < minLastWords && prevChunk.text.length >= 1) {
            const tailBlock = prevChunk.text[prevChunk.text.length - 1];
            if (!/^[\-\*]\s+/m.test(tailBlock) && !/[\u0600-\u06FF]/.test(tailBlock)) {
              const lines = tailBlock.split('\n');
              const hasH = /^#{1,4}\s+/.test(lines[0]);
              const headingLine = hasH ? lines[0] : '';
              const bodyPart = (hasH ? lines.slice(1).join(' ') : tailBlock).trim();
              const sents = splitSentencesCleanly(bodyPart);
              if (sents.length >= 4) {
                let keepCount = sents.length;
                while (keepCount > 2) {
                  const movedStr = sents.slice(keepCount - 1).join(' ');
                  const keptStr = sents.slice(0, keepCount - 1).join(' ');
                  const keptWords = countWordsInText(headingLine) + countWordsInText(keptStr);
                  const newLastWords = countChunkWords(lastChunk.text) + countWordsInText(movedStr);
                  if (keptWords < Math.round(prevBudget * 0.68)) break;
                  keepCount--;
                  if (newLastWords >= minLastWords) break;
                }
                if (keepCount < sents.length) {
                  const keptStr = sents.slice(0, keepCount).join(' ');
                  const movedStr = sents.slice(keepCount).join(' ');
                  prevChunk.text[prevChunk.text.length - 1] = headingLine
                    ? `${headingLine}\n${keptStr}`
                    : keptStr;
                  lastChunk.text.unshift(movedStr);
                }
              }
            }
          }
        }
      }
    }

    rawChunks.forEach((chunk, chunkIdx) => {
      pages.push({
        pageNumber: currentPageNumber++,
        type: chunkIdx === 0 ? 'chapter_title' : 'content',
        chapterIndex: chapIdx,
        chapterTitle: displayTitle,
        paragraphIndex: chunk.startIdx,
        text: chunk.text,
        image:
          chunk.scene && chunk.scene.imageUrl
            ? {
                url: chunk.scene.imageUrl,
                caption: chunk.scene.caption || chunk.scene.actions,
                sceneNumber: chunk.scene.sceneNumber,
              }
            : undefined,
        side: currentPageNumber % 2 === 0 ? 'left' : 'right',
      });
    });
  });

  if (!isVerbatim) {
    if (book.generalConclusion?.trim()) {
      paginateMatterSection(
        'conclusion',
        'Conclusion générale',
        book.generalConclusion.split(/\n{2,}/)
      );
    }
    if (book.glossary && book.glossary.length > 0) {
      paginateMatterSection(
        'glossary',
        'Glossaire',
        book.glossary.map((g) => `**${g.term}** : ${g.definition}`)
      );
    }
    if (book.bibliography && book.bibliography.length > 0) {
      paginateMatterSection(
        'bibliography',
        'Bibliographie & Sources',
        book.bibliography.map((item) => `- ${item}`)
      );
    }
  }

  const thankYou = buildPurchaseThankYouSection(book);
  pages.push({
    pageNumber: currentPageNumber++,
    type: 'thank_you',
    chapterTitle: thankYou.sectionTitle,
    text: thankYou.paragraphs,
    thankYou: {
      headline: thankYou.headline,
      signature: thankYou.signature,
    },
    side: currentPageNumber % 2 === 0 ? 'left' : 'right',
  });

  const storeCta = buildBookStoreCtaParagraphs(book);
  if (storeCta) {
    pages.push({
      pageNumber: currentPageNumber++,
      type: 'store_promo',
      chapterTitle: storeCta.sectionTitle,
      text: storeCta.paragraphs,
      storeCta: {
        headline: storeCta.headline,
        buttonLabel: storeCta.buttonLabel,
        storeUrl: storeCta.storeUrl,
        storeLabel: storeCta.storeLabel,
      },
      side: currentPageNumber % 2 === 0 ? 'left' : 'right',
    });
  }

  return pages;
}
