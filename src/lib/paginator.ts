import type {
  BookPageSlice,
  ParsedBlock,
  ParsedChapter,
  ReaderFont,
} from '../types/book';

export interface PaginationOptions {
  contentWidth: number;
  contentHeight: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: ReaderFont;
}

export interface PaginationResult {
  pages: BookPageSlice[];
  chapterPageMap: Map<number, number>;
  totalChars: number;
}

function fontStackFor(fontFamily: ReaderFont): string {
  if (fontFamily === 'sans') {
    return 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  }
  if (fontFamily === 'mono') {
    return '"JetBrains Mono", "Cascadia Code", Consolas, monospace';
  }
  return '"Literata", "Palatino Linotype", Georgia, Cambria, serif';
}

let measureCanvas: HTMLCanvasElement | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
  }
  return measureCanvas.getContext('2d');
}

function wrapTextToLines(
  text: string,
  maxWidth: number,
  fontPx: number,
  fontWeight: string,
  fontStack: string,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const ctx = getMeasureContext();
  if (!ctx) {
    // Fallback heuristic for SSR/jsdom without canvas 2D
    const avgCharWidth = fontPx * 0.52;
    const charsPerLine = Math.max(18, Math.floor(maxWidth / avgCharWidth));
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= charsPerLine) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  ctx.font = `${fontWeight} ${fontPx}px ${fontStack}`;
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) {
        lines.push(currentLine);
      }
      currentLine = word;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
}

/**
 * Splits structured book chapters into fixed-dimension pages so every spread
 * renders cleanly with zero clipped lines and deterministic chapter offsets.
 */
export function paginateChapters(
  chapters: ParsedChapter[],
  options: PaginationOptions,
): PaginationResult {
  const { contentWidth, contentHeight, fontSize, lineHeight, fontFamily } =
    options;
  const fontStack = fontStackFor(fontFamily);
  const safeWidth = Math.max(200, contentWidth * 0.96);
  const safeHeight = Math.max(240, contentHeight - 8);
  const linePx = fontSize * lineHeight;
  const paraGap = Math.round(fontSize * 0.72);

  const pages: BookPageSlice[] = [];
  const chapterPageMap = new Map<number, number>();

  let currentBlocks: ParsedBlock[] = [];
  let usedHeight = 0;
  let currentChapterTitle = chapters[0]?.title ?? '';
  let charCursor = 0;
  let pageCharStart = 0;

  const commitPage = (nextChapterTitle?: string) => {
    if (currentBlocks.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        chapterTitle: currentChapterTitle,
        blocks: currentBlocks,
        charStart: pageCharStart,
        charEnd: charCursor,
      });
      currentBlocks = [];
      usedHeight = 0;
      pageCharStart = charCursor;
    }
    if (nextChapterTitle) {
      currentChapterTitle = nextChapterTitle;
    }
  };

  chapters.forEach((chapter, chapterIdx) => {
    // Start major chapters cleanly on a fresh page (except the very first)
    if (chapterIdx > 0 && currentBlocks.length > 0) {
      commitPage(chapter.title);
    } else {
      currentChapterTitle = chapter.title;
    }

    chapterPageMap.set(chapterIdx, pages.length);

    for (const block of chapter.blocks) {
      if (block.type === 'hr') {
        const hrHeight = 28;
        if (usedHeight + hrHeight > safeHeight && currentBlocks.length > 0) {
          commitPage();
        }
        currentBlocks.push(block);
        usedHeight += hrHeight;
        continue;
      }

      if (block.type === 'image') {
        const imgHeight = Math.min(240, Math.round(safeHeight * 0.55));
        if (usedHeight + imgHeight > safeHeight && currentBlocks.length > 0) {
          commitPage();
        }
        currentBlocks.push(block);
        usedHeight += imgHeight + paraGap;
        continue;
      }

      if (block.type === 'heading') {
        const headingFontPx =
          block.level === 1
            ? Math.round(fontSize * 1.45)
            : block.level === 2
              ? Math.round(fontSize * 1.22)
              : Math.round(fontSize * 1.08);
        const lines = wrapTextToLines(
          block.text,
          safeWidth,
          headingFontPx,
          '600',
          fontStack,
        );
        const headingHeight =
          lines.length * (headingFontPx * 1.32) + (block.level === 1 ? 26 : 16);

        if (
          usedHeight + headingHeight + linePx * 2 > safeHeight &&
          currentBlocks.length > 0
        ) {
          commitPage();
        }

        currentBlocks.push(block);
        usedHeight += headingHeight;
        charCursor += block.text.length;
        continue;
      }

      // Paragraph or blockquote — split seamlessly across pages at line boundaries
      const isQuote = block.type === 'blockquote';
      const effectiveWidth = isQuote ? safeWidth - 28 : safeWidth;
      const lines = wrapTextToLines(
        block.text,
        effectiveWidth,
        fontSize,
        '400',
        fontStack,
      );

      let lineIdx = 0;
      let isContinuation = false;

      while (lineIdx < lines.length) {
        const remainingHeight = safeHeight - usedHeight;
        const linesThatFit = Math.floor((remainingHeight - paraGap * 0.4) / linePx);

        if (linesThatFit < 2 && currentBlocks.length > 0) {
          commitPage();
          continue;
        }

        const takeCount = Math.max(1, Math.min(lines.length - lineIdx, linesThatFit || 1));
        const chunkText = lines.slice(lineIdx, lineIdx + takeCount).join(' ');

        if (isQuote) {
          currentBlocks.push({
            type: 'blockquote',
            text: chunkText,
          });
        } else {
          currentBlocks.push({
            type: 'paragraph',
            text: chunkText,
            isFirstInChapter:
              !isContinuation && block.type === 'paragraph' && block.isFirstInChapter,
          });
        }

        usedHeight += takeCount * linePx + (lineIdx + takeCount >= lines.length ? paraGap : 0);
        charCursor += chunkText.length;
        lineIdx += takeCount;
        isContinuation = true;

        if (lineIdx < lines.length) {
          commitPage();
        }
      }
    }
  });

  commitPage();

  if (pages.length === 0) {
    pages.push({
      pageNumber: 1,
      chapterTitle: chapters[0]?.title ?? 'Page 1',
      blocks: [{ type: 'paragraph', text: '' }],
      charStart: 0,
      charEnd: 0,
    });
  }

  return {
    pages,
    chapterPageMap,
    totalChars: Math.max(1, charCursor),
  };
}

/**
 * Given a saved progress ratio (0..1), finds the matching page index after re-pagination.
 */
export function findPageForProgressRatio(
  pages: BookPageSlice[],
  totalChars: number,
  ratio: number,
): number {
  if (pages.length <= 1 || ratio <= 0) return 0;
  if (ratio >= 0.995) return pages.length - 1;
  const targetChar = ratio * totalChars;
  const idx = pages.findIndex((p) => p.charEnd >= targetChar);
  return idx >= 0 ? idx : Math.max(0, pages.length - 1);
}
