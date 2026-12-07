import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type {
  BookPageSlice,
  ReaderSettings,
  ReadingLineMark,
} from '../types/book';
import { THEME_PALETTES } from '../lib/themes';

interface BookPageSurfaceProps {
  side: 'left' | 'right' | 'single';
  pageIndex: number;
  totalPages: number;
  bookTitle: string;
  slice?: BookPageSlice;
  pdfImageUrl?: string;
  pdfError?: string | null;
  isPdf?: boolean;
  isBookmarked?: boolean;
  isCompactHeight?: boolean;
  isMobileLayout?: boolean;
  isFullscreen?: boolean;
  isRotated?: boolean;
  lineMark?: ReadingLineMark;
  isMarkingLine?: boolean;
  onPlaceLineMark?: (mark: ReadingLineMark) => void;
  onClearLineMark?: () => void;
  settings: ReaderSettings;
  isEndpaper?: boolean;
}

interface CaretPositionCompat {
  offsetNode: Node;
  offset: number;
}

function getCaretFromPoint(
  clientX: number,
  clientY: number,
): CaretPositionCompat | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => CaretPositionCompat | null;
  };
  if (typeof document.caretRangeFromPoint === 'function') {
    const range = document.caretRangeFromPoint(clientX, clientY);
    if (range) {
      return { offsetNode: range.startContainer, offset: range.startOffset };
    }
  }
  if (typeof doc.caretPositionFromPoint === 'function') {
    return doc.caretPositionFromPoint(clientX, clientY);
  }
  return null;
}

function getLocalTextOffset(
  blockEl: Element,
  targetNode: Node,
  nodeOffset: number,
): number {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current = walker.nextNode();
  while (current) {
    if (current === targetNode) {
      return total + nodeOffset;
    }
    total += current.textContent?.length ?? 0;
    current = walker.nextNode();
  }
  return 0;
}

function findTextNodeAtOffset(
  blockEl: Element,
  localOffset: number,
): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, localOffset);
  let lastText: Text | null = null;
  let current = walker.nextNode();

  while (current) {
    const textNode = current as Text;
    const len = textNode.length;
    if (len > 0) {
      lastText = textNode;
      if (remaining < len) {
        return { node: textNode, offset: remaining };
      }
    }
    remaining -= len;
    current = walker.nextNode();
  }

  if (lastText && lastText.length > 0) {
    return { node: lastText, offset: lastText.length - 1 };
  }
  return null;
}

function buildLineExcerpt(text: string, localOffset: number): string {
  const clean = text.trim();
  if (clean.length <= 64) return clean;
  const start = Math.max(0, localOffset - 16);
  let sliceStart = start;
  if (sliceStart > 0) {
    const nextSpace = clean.indexOf(' ', sliceStart);
    if (nextSpace > 0 && nextSpace - sliceStart < 14) {
      sliceStart = nextSpace + 1;
    }
  }
  const snippet = clean.slice(sliceStart, sliceStart + 60).trim();
  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceStart + 60 < clean.length ? '…' : '';
  return `${prefix}${snippet}${suffix}`;
}

function resolveLineMarkFromClick(
  containerEl: HTMLElement,
  pageIndex: number,
  clientX: number,
  clientY: number,
  isRotated = false,
): ReadingLineMark | null {
  const blockEls = Array.from(
    containerEl.querySelectorAll<HTMLElement>('[data-block-char-start]'),
  );
  if (blockEls.length === 0) return null;

  let matchedBlock: HTMLElement | null = null;
  let localOffset = 0;

  const tryCaret = (x: number, y: number) => {
    const caret = getCaretFromPoint(x, y);
    if (!caret) return false;
    const el =
      caret.offsetNode.nodeType === Node.ELEMENT_NODE
        ? (caret.offsetNode as Element)
        : caret.offsetNode.parentElement;
    const block = el?.closest<HTMLElement>('[data-block-char-start]');
    if (!block || !containerEl.contains(block)) return false;
    matchedBlock = block;
    localOffset =
      caret.offsetNode.nodeType === Node.TEXT_NODE
        ? getLocalTextOffset(block, caret.offsetNode, caret.offset)
        : 0;
    return true;
  };

  if (!tryCaret(clientX, clientY)) {
    // Fallback when clicking in margin whitespace next to a short line
    let bestBlock = blockEls[0];
    let bestDist = Infinity;
    for (const el of blockEls) {
      const rect = el.getBoundingClientRect();
      const dist = isRotated
        ? clientX > rect.right
          ? clientX - rect.right
          : clientX < rect.left
            ? rect.left - clientX
            : 0
        : clientY < rect.top
          ? rect.top - clientY
          : clientY > rect.bottom
            ? clientY - rect.bottom
            : 0;
      if (dist < bestDist) {
        bestDist = dist;
        bestBlock = el;
      }
    }
    const rect = bestBlock.getBoundingClientRect();
    const clampedX = Math.min(
      rect.right - 4,
      Math.max(rect.left + 4, clientX),
    );
    const clampedY = Math.min(
      rect.bottom - 4,
      Math.max(rect.top + 4, clientY),
    );
    if (!tryCaret(clampedX, clampedY)) {
      matchedBlock = bestBlock;
      const relY = isRotated
        ? rect.width > 0
          ? Math.max(0, Math.min(1, (rect.right - clampedX) / rect.width))
          : 0
        : rect.height > 0
          ? Math.max(0, Math.min(1, (clampedY - rect.top) / rect.height))
          : 0;
      localOffset = Math.floor(
        relY * Math.max(0, (bestBlock.textContent?.length ?? 1) - 1),
      );
    }
  }

  if (!matchedBlock) return null;
  const targetBlock = matchedBlock as HTMLElement;
  const blockStart = Number(targetBlock.getAttribute('data-block-char-start'));
  const blockEnd = Number(targetBlock.getAttribute('data-block-char-end'));
  const blockText = targetBlock.textContent ?? '';
  if (!Number.isFinite(blockStart) || blockEnd <= blockStart) return null;

  const maxLocal = Math.max(0, blockEnd - blockStart - 1);
  const clampedLocal = Math.max(0, Math.min(localOffset, maxLocal));

  return {
    pageIndex,
    charOffset: blockStart + clampedLocal,
    excerpt: buildLineExcerpt(blockText, clampedLocal),
    updatedAt: Date.now(),
  };
}

function getContainedImageBox(img: HTMLImageElement, isRotated = false) {
  const rect = img.getBoundingClientRect();
  const localW = isRotated ? rect.height : rect.width;
  const localH = isRotated ? rect.width : rect.height;
  const nw = img.naturalWidth || localW;
  const nh = img.naturalHeight || localH;
  if (!nw || !nh || !localW || !localH) {
    return { top: 0, left: 0, width: localW, height: localH };
  }
  const scale = Math.min(localW / nw, localH / nh);
  const renderedW = nw * scale;
  const renderedH = nh * scale;
  return {
    left: (localW - renderedW) / 2,
    top: (localH - renderedH) / 2,
    width: renderedW,
    height: renderedH,
  };
}

function computeBlockOffsets(slice?: BookPageSlice) {
  if (!slice) return [];
  const offsets: Array<{ start: number; end: number }> = [];
  let cursor = slice.charStart;
  for (const block of slice.blocks) {
    const start = cursor;
    if (
      block.type === 'heading' ||
      block.type === 'paragraph' ||
      block.type === 'blockquote'
    ) {
      cursor += block.text.length;
    }
    offsets.push({ start, end: cursor });
  }
  return offsets;
}

export function BookPageSurface({
  side,
  pageIndex,
  totalPages,
  bookTitle,
  slice,
  pdfImageUrl,
  pdfError = null,
  isPdf = false,
  isBookmarked = false,
  isCompactHeight = false,
  isMobileLayout = false,
  isFullscreen = false,
  isRotated = false,
  lineMark,
  isMarkingLine = false,
  onPlaceLineMark,
  onClearLineMark,
  settings,
  isEndpaper = false,
}: BookPageSurfaceProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const pdfContainerRef = useRef<HTMLDivElement>(null);
  const pdfImgRef = useRef<HTMLImageElement>(null);
  const reflowMarkerRef = useRef<HTMLDivElement>(null);
  const reflowBadgeRef = useRef<HTMLDivElement>(null);
  const pdfMarkerRef = useRef<HTMLDivElement>(null);
  const pdfBadgeRef = useRef<HTMLDivElement>(null);
  const [hoverGuideY, setHoverGuideY] = useState<number | null>(null);

  const palette = THEME_PALETTES[settings.theme];
  const fontClass =
    settings.fontFamily === 'sans'
      ? 'font-book-sans'
      : settings.fontFamily === 'mono'
        ? 'font-book-mono'
        : 'font-book-serif';

  const blockOffsets = useMemo(() => computeBlockOffsets(slice), [slice]);

  const hasReflowLineMark = Boolean(
    !isPdf &&
      !isEndpaper &&
      slice &&
      lineMark &&
      ((lineMark.charOffset !== undefined &&
        lineMark.charOffset >= slice.charStart &&
        lineMark.charOffset < slice.charEnd) ||
        (lineMark.charOffset === undefined && lineMark.pageIndex === pageIndex)),
  );

  const hasPdfLineMark = Boolean(
    isPdf &&
      !isEndpaper &&
      pdfImageUrl &&
      lineMark &&
      lineMark.pageIndex === pageIndex &&
      lineMark.yRatio !== undefined,
  );

  // Position reflowable reading line marker directly via DOM measurements
  useLayoutEffect(() => {
    const containerEl = bodyRef.current;
    const markerEl = reflowMarkerRef.current;
    if (!hasReflowLineMark || !containerEl || !markerEl || !slice || !lineMark) {
      return;
    }

    const updatePosition = () => {
      const targetOffset = lineMark.charOffset ?? slice.charStart;
      const blockEls = Array.from(
        containerEl.querySelectorAll<HTMLElement>('[data-block-char-start]'),
      );
      const matched =
        blockEls.find((el) => {
          const start = Number(el.getAttribute('data-block-char-start'));
          const end = Number(el.getAttribute('data-block-char-end'));
          return targetOffset >= start && targetOffset < end;
        }) ?? blockEls[0];

      if (!matched) {
        markerEl.style.opacity = '0';
        return;
      }

      const start = Number(matched.getAttribute('data-block-char-start'));
      const localOffset = Math.max(0, targetOffset - start);
      const found = findTextNodeAtOffset(matched, localOffset);
      if (!found) {
        markerEl.style.opacity = '0';
        return;
      }

      let safeOffset = Math.min(
        found.offset,
        Math.max(0, found.node.length - 1),
      );
      const nodeText = found.node.textContent ?? '';
      if (/\s/.test(nodeText[safeOffset] ?? '') && safeOffset > 0) {
        safeOffset -= 1;
      }

      const range = document.createRange();
      range.setStart(found.node, safeOffset);
      range.setEnd(found.node, Math.min(found.node.length, safeOffset + 1));

      const containerRect = containerEl.getBoundingClientRect();
      const lineRect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      const lineHeight = isRotated ? lineRect.width : lineRect.height;
      if (!lineRect || lineHeight === 0) {
        markerEl.style.opacity = '0';
        return;
      }

      const topPx = isRotated
        ? containerRect.right - lineRect.right
        : lineRect.top - containerRect.top;
      markerEl.style.top = `${topPx}px`;
      markerEl.style.height = `${Math.max(18, lineHeight)}px`;
      markerEl.style.opacity = '1';

      if (reflowBadgeRef.current) {
        if (topPx < 22) {
          reflowBadgeRef.current.style.top = '100%';
          reflowBadgeRef.current.style.marginTop = '4px';
        } else {
          reflowBadgeRef.current.style.top = '-18px';
          reflowBadgeRef.current.style.marginTop = '0px';
        }
      }
    };

    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [
    hasReflowLineMark,
    isRotated,
    isCompactHeight,
    isMobileLayout,
    isFullscreen,
    lineMark,
    slice,
    settings.fontSize,
    settings.lineHeight,
    settings.fontFamily,
  ]);

  // Position PDF reading line marker relative to the rendered PDF page image
  useLayoutEffect(() => {
    const containerEl = pdfContainerRef.current;
    const imgEl = pdfImgRef.current;
    const markerEl = pdfMarkerRef.current;
    if (
      !hasPdfLineMark ||
      !containerEl ||
      !imgEl ||
      !markerEl ||
      lineMark?.yRatio === undefined
    ) {
      return;
    }

    const updatePosition = () => {
      const box = getContainedImageBox(imgEl, isRotated);
      const imgRect = imgEl.getBoundingClientRect();
      const containerRect = containerEl.getBoundingClientRect();
      const imgOffsetTop = isRotated
        ? containerRect.right - imgRect.right
        : imgRect.top - containerRect.top;
      const imgOffsetLeft = isRotated
        ? imgRect.top - containerRect.top
        : imgRect.left - containerRect.left;
      const y = imgOffsetTop + box.top + lineMark.yRatio! * box.height;
      markerEl.style.top = `${y}px`;
      markerEl.style.left = `${imgOffsetLeft + box.left}px`;
      markerEl.style.width = `${box.width}px`;
      markerEl.style.opacity = '1';

      if (pdfBadgeRef.current) {
        if (y < 24) {
          pdfBadgeRef.current.style.top = '6px';
        } else {
          pdfBadgeRef.current.style.top = '-22px';
        }
      }
    };

    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [hasPdfLineMark, isRotated, lineMark, pdfImageUrl]);

  const handlePlaceReflowMark = (clientX: number, clientY: number) => {
    if (!bodyRef.current || !onPlaceLineMark) return;
    const mark = resolveLineMarkFromClick(
      bodyRef.current,
      pageIndex,
      clientX,
      clientY,
      isRotated,
    );
    if (mark) {
      setHoverGuideY(null);
      onPlaceLineMark(mark);
    }
  };

  const handlePlacePdfMark = (clientX: number, clientY: number) => {
    const imgEl = pdfImgRef.current;
    if (!imgEl || !onPlaceLineMark) return;
    const imgRect = imgEl.getBoundingClientRect();
    const box = getContainedImageBox(imgEl, isRotated);
    if (box.height <= 0) return;
    const localYFromImgTop = isRotated
      ? imgRect.right - clientX
      : clientY - imgRect.top;
    const relY = (localYFromImgTop - box.top) / box.height;
    const clampedY = Math.max(0.02, Math.min(0.98, relY));
    setHoverGuideY(null);
    onPlaceLineMark({
      pageIndex,
      yRatio: clampedY,
      updatedAt: Date.now(),
    });
  };

  // Inner spine shading gradient so pages curve realistically into the binding
  const gutterGradient =
    side === 'left'
      ? `linear-gradient(to left, ${palette.spineShadow} 0%, rgba(0,0,0,0.03) 7%, transparent 18%)`
      : side === 'right'
        ? `linear-gradient(to right, ${palette.spineShadow} 0%, rgba(0,0,0,0.03) 7%, transparent 18%)`
        : 'none';

  if (isEndpaper || pageIndex < 0 || pageIndex >= totalPages) {
    return (
      <div
        style={{
          backgroundColor: palette.pageAltBg,
          color: palette.mutedText,
          backgroundImage: gutterGradient,
        }}
        className="paper-grain relative flex h-full w-full flex-col items-center justify-center p-8 select-none"
      >
        <div className="flex flex-col items-center gap-3 opacity-45">
          <div className="h-px w-16 bg-current" />
          <span className="font-book-serif text-xs tracking-[0.25em] uppercase">
            {pageIndex >= totalPages ? 'End of Book' : bookTitle}
          </span>
          <div className="h-px w-16 bg-current" />
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: palette.pageBg,
        color: palette.text,
        backgroundImage: gutterGradient,
      }}
      className={`paper-grain relative flex h-full w-full flex-col justify-between overflow-hidden ${
        isPdf
          ? isMobileLayout
            ? 'p-1'
            : 'px-1.5 py-1.5 sm:px-4 sm:py-3'
          : isMobileLayout
            ? `px-3.5 ${isFullscreen ? 'pt-2.5 pb-1.5' : 'pt-9 pb-2'}`
            : 'px-5 py-4 sm:px-12 sm:py-6 md:px-14'
      }`}
    >
      {/* Silk Bookmark Ribbon */}
      {isBookmarked && (
        <div
          aria-label="Bookmarked page"
          className={`pointer-events-none absolute top-0 z-20 flex flex-col items-center drop-shadow-md ${
            isMobileLayout ? 'right-4' : 'right-7'
          }`}
        >
          <div
            className={`${isMobileLayout ? 'h-7 w-3' : 'h-11 w-4'} bg-gradient-to-b from-red-700 via-red-600 to-red-700`}
            style={{
              clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)',
            }}
          />
        </div>
      )}

      {/* Running Header (hidden on compact mobile screens to maximize text area) */}
      {!isPdf && !isMobileLayout && (
        <div
          style={{ color: palette.mutedText }}
          className={`flex shrink-0 items-center justify-between tracking-wider uppercase select-none ${
            isCompactHeight ? 'mb-1 text-[10px]' : 'mb-3 text-xs'
          }`}
        >
          <span className="max-w-[75%] truncate">
            {side === 'left'
              ? bookTitle
              : slice?.chapterTitle || bookTitle}
          </span>
          <span className="opacity-70">{pageIndex + 1}</span>
        </div>
      )}

      {/* Main Page Body */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {isPdf ? (
          <div
            ref={pdfContainerRef}
            onPointerMove={(e) => {
              if (!isMarkingLine || !pdfContainerRef.current) return;
              const rect = pdfContainerRef.current.getBoundingClientRect();
              setHoverGuideY(
                isRotated ? rect.right - e.clientX : e.clientY - rect.top,
              );
            }}
            onPointerLeave={() => setHoverGuideY(null)}
            onClick={(e) => {
              if (!isMarkingLine || !pdfImageUrl) return;
              e.stopPropagation();
              handlePlacePdfMark(e.clientX, e.clientY);
            }}
            onDoubleClick={(e) => {
              if (!pdfImageUrl) return;
              e.stopPropagation();
              handlePlacePdfMark(e.clientX, e.clientY);
            }}
            className={`relative flex h-full w-full items-center justify-center ${
              isMarkingLine && pdfImageUrl ? 'cursor-crosshair' : ''
            }`}
          >
            {pdfImageUrl ? (
              <img
                ref={pdfImgRef}
                src={pdfImageUrl}
                alt={`Page ${pageIndex + 1}`}
                draggable={false}
                className="h-full w-full rounded-[2px] object-contain shadow-xs select-none"
              />
            ) : pdfError ? (
              <div
                style={{ color: palette.mutedText }}
                className="flex max-w-xs flex-col items-center gap-2 text-center text-xs"
              >
                <span className="font-semibold">Unable to render page {pageIndex + 1}</span>
                <span className="opacity-80">{pdfError}</span>
              </div>
            ) : (
              <div
                style={{ color: palette.mutedText }}
                className="flex flex-col items-center gap-2 text-xs"
              >
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                <span>Rendering page {pageIndex + 1}...</span>
              </div>
            )}

            {/* Hover placement guide in Mark Line mode */}
            {isMarkingLine && hoverGuideY !== null && pdfImageUrl && (
              <div
                aria-hidden="true"
                style={{ top: `${hoverGuideY}px` }}
                className="pointer-events-none absolute inset-x-2 z-20 -translate-y-1/2 border-t-2 border-dashed border-amber-500/80"
              />
            )}

            {/* Placed PDF Reading Line Marker */}
            {hasPdfLineMark && (
              <div
                ref={pdfMarkerRef}
                aria-label="Last-read line marker"
                style={{ opacity: 0 }}
                className="pointer-events-none absolute z-20 -translate-y-1/2 transition-opacity duration-150"
              >
                <div className="relative flex items-center">
                  <div className="h-[2.5px] w-full bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500/40 shadow-[0_0_8px_rgba(245,158,11,0.45)]" />
                  <div
                    ref={pdfBadgeRef}
                    style={{ top: '-22px' }}
                    className="pointer-events-auto absolute left-1 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-stone-950 shadow-md"
                  >
                    <span>Last read</span>
                    {onClearLineMark && (
                      <button
                        type="button"
                        title="Clear reading line mark"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearLineMark();
                        }}
                        className="ml-0.5 cursor-pointer rounded-full px-1.5 py-0.5 text-xs leading-none hover:bg-black/15"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            ref={bodyRef}
            onPointerMove={(e) => {
              if (!isMarkingLine || !bodyRef.current) return;
              const rect = bodyRef.current.getBoundingClientRect();
              setHoverGuideY(
                isRotated ? rect.right - e.clientX : e.clientY - rect.top,
              );
            }}
            onPointerLeave={() => setHoverGuideY(null)}
            onClick={(e) => {
              if (!isMarkingLine) return;
              e.stopPropagation();
              handlePlaceReflowMark(e.clientX, e.clientY);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              handlePlaceReflowMark(e.clientX, e.clientY);
            }}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
            }}
            className={`${fontClass} relative h-full overflow-hidden ${
              isMarkingLine ? 'cursor-crosshair select-none' : ''
            }`}
          >
            {/* Hover placement guide in Mark Line mode */}
            {isMarkingLine && hoverGuideY !== null && (
              <div
                aria-hidden="true"
                style={{ top: `${hoverGuideY}px` }}
                className="pointer-events-none absolute inset-x-0 z-20 -translate-y-1/2 border-t-2 border-dashed border-amber-500/80"
              />
            )}

            {/* Placed Reflowable Reading Line Marker */}
            {hasReflowLineMark && (
              <div
                ref={reflowMarkerRef}
                aria-label="Last-read line marker"
                style={{ opacity: 0 }}
                className="pointer-events-none absolute inset-x-0 z-20 transition-opacity duration-150"
              >
                <div
                  className="h-full w-full rounded-[3px]"
                  style={{
                    backgroundColor:
                      settings.theme === 'night'
                        ? 'rgba(251, 191, 36, 0.16)'
                        : 'rgba(245, 158, 11, 0.14)',
                    borderBottom: '2px solid rgba(245, 158, 11, 0.85)',
                  }}
                />
                <div
                  ref={reflowBadgeRef}
                  style={{ top: '-18px' }}
                  className="pointer-events-auto absolute right-0 inline-flex items-center gap-1 rounded-full bg-amber-500/95 px-2 py-0.5 text-[10px] font-bold text-stone-950 shadow-sm"
                >
                  <span>Last read</span>
                  {onClearLineMark && (
                    <button
                      type="button"
                      title="Clear reading line mark"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onClearLineMark();
                      }}
                      className="ml-0.5 cursor-pointer rounded-full px-1.5 py-0.5 text-xs leading-none hover:bg-black/15"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            )}

            {slice?.blocks.map((block, idx) => {
              const offsetRange = blockOffsets[idx];
              const dataAttrs = offsetRange
                ? {
                    'data-block-char-start': offsetRange.start,
                    'data-block-char-end': offsetRange.end,
                  }
                : {};

              if (block.type === 'heading') {
                const sizeStyle =
                  block.level === 1
                    ? { fontSize: `${Math.round(settings.fontSize * 1.42)}px` }
                    : block.level === 2
                      ? { fontSize: `${Math.round(settings.fontSize * 1.2)}px` }
                      : { fontSize: `${Math.round(settings.fontSize * 1.06)}px` };

                return (
                  <h2
                    key={idx}
                    {...dataAttrs}
                    style={{ ...sizeStyle, color: palette.heading }}
                    className={`relative z-10 font-semibold leading-snug tracking-tight ${
                      block.level === 1 ? 'mt-1 mb-4 text-center' : 'mt-2 mb-3'
                    }`}
                  >
                    {block.text}
                  </h2>
                );
              }

              if (block.type === 'blockquote') {
                return (
                  <blockquote
                    key={idx}
                    {...dataAttrs}
                    style={{
                      borderColor: palette.quoteBorder,
                      color: palette.quoteText,
                    }}
                    className="relative z-10 my-3 border-l-2 pl-4 italic"
                  >
                    {block.text}
                  </blockquote>
                );
              }

              if (block.type === 'hr') {
                return (
                  <div
                    key={idx}
                    style={{ color: palette.mutedText }}
                    className="relative z-10 my-4 text-center text-xs tracking-[0.5em] select-none"
                  >
                    ✦ ✦ ✦
                  </div>
                );
              }

              if (block.type === 'image') {
                return (
                  <div key={idx} className="relative z-10 my-3 flex justify-center">
                    <img
                      src={block.src}
                      alt={block.alt ?? 'Illustration'}
                      draggable={false}
                      className="max-h-56 rounded object-contain"
                    />
                  </div>
                );
              }

              return (
                <p
                  key={idx}
                  {...dataAttrs}
                  style={{
                    marginBottom: `${Math.round(settings.fontSize * 0.72)}px`,
                  }}
                  className={`relative z-10 text-justify hyphens-auto ${
                    block.isFirstInChapter
                      ? 'first-letter:float-left first-letter:mr-2 first-letter:text-[2.6em] first-letter:leading-[0.88] first-letter:font-semibold'
                      : ''
                  }`}
                >
                  {block.text}
                </p>
              );
            })}
          </div>
        )}
      </div>

      {/* Running Footer (only shown on mobile when fullscreen hides the top page pill) */}
      {(!isMobileLayout || isFullscreen) && (
        <div
          style={{ color: palette.mutedText }}
          className={`${
            isPdf || isMobileLayout ? 'mt-0.5 text-[10px]' : 'mt-3 text-xs'
          } flex shrink-0 items-center justify-center tabular-nums select-none`}
        >
          <span>{pageIndex + 1}</span>
        </div>
      )}
    </div>
  );
}
