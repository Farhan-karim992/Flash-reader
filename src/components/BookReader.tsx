import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize2,
  Minimize2,
  Moon,
  PenLine,
  RotateCw,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  BookContentRecord,
  BookRecord,
  ReaderFont,
  ReaderSettings,
  ReaderTheme,
  ReadingLineMark,
} from '../types/book';
import {
  findPageForProgressRatio,
  paginateChapters,
} from '../lib/paginator';
import { PdfBookSession } from '../lib/pdfRenderer';
import {
  saveLineMark,
  saveReadingProgress,
  toggleBookmark,
} from '../lib/storage';
import { DARK_UI_THEME, GREY_UI_THEME } from '../lib/themes';
import { BookSpread, type BookSpreadHandle } from './BookSpread';

interface BookReaderProps {
  book: BookRecord;
  content: BookContentRecord;
  settings: ReaderSettings;
  onUpdateSettings: (next: ReaderSettings) => void;
  onBookUpdated: (updated: BookRecord) => void;
  onBackToLibrary: () => void;
}

export function BookReader({
  book,
  content,
  settings,
  onUpdateSettings,
  onBookUpdated,
  onBackToLibrary,
}: BookReaderProps) {
  const [viewportSize, setViewportSize] = useState(() =>
    typeof window !== 'undefined'
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 800 },
  );
  const [contentBox, setContentBox] = useState({ width: 420, height: 540 });
  const [drawerOpen, setDrawerOpen] = useState<'toc' | 'bookmarks' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRotated, setIsRotated] = useState(false);
  const [isMarkingLine, setIsMarkingLine] = useState(false);

  // PDF session state
  const spreadRef = useRef<BookSpreadHandle>(null);
  const pdfSessionRef = useRef<PdfBookSession | null>(null);
  const [pdfReady, setPdfReady] = useState(false);
  const [pdfImages, setPdfImages] = useState<Record<number, string>>({});
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(book.totalPages);

  // Responsive viewport tracking & physical orientation sync
  useEffect(() => {
    const onResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      setViewportSize({ width, height });
      if (width > height) {
        setIsRotated(false);
      }
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const effectiveWidth = isRotated ? viewportSize.height : viewportSize.width;
  const effectiveHeight = isRotated ? viewportSize.width : viewportSize.height;
  const isCompactHeight = effectiveHeight <= 540;
  const isMobileLayout = effectiveWidth < 640 || isCompactHeight;

  const isDoublePage =
    settings.spreadMode === 'double'
      ? true
      : settings.spreadMode === 'single'
        ? false
        : effectiveWidth >= 860 && effectiveHeight >= 540;

  // Paginate reflowable chapters (EPUB / TXT / MD)
  const pagination = useMemo(() => {
    if (book.format === 'pdf' || !content.chapters) return null;
    return paginateChapters(content.chapters, {
      contentWidth: contentBox.width,
      contentHeight: contentBox.height,
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      fontFamily: settings.fontFamily,
    });
  }, [
    book.format,
    content.chapters,
    contentBox.width,
    contentBox.height,
    settings.fontSize,
    settings.lineHeight,
    settings.fontFamily,
  ]);

  const totalPages =
    book.format === 'pdf'
      ? pdfPageCount
      : (pagination?.pages.length ?? book.totalPages);

  const normalizePageIndex = useCallback(
    (rawPage: number) => {
      const clamped = Math.max(0, Math.min(rawPage, Math.max(0, totalPages - 1)));
      return isDoublePage ? clamped - (clamped % 2) : clamped;
    },
    [isDoublePage, totalPages],
  );

  // Position state preserves exact sentence ratio across font/window re-paginations
  const [position, setPosition] = useState<{
    page: number;
    ratio: number;
    paginationCount: number;
  }>(() => ({
    page:
      book.format !== 'pdf' && pagination && book.progressRatio > 0
        ? findPageForProgressRatio(
            pagination.pages,
            pagination.totalChars,
            book.progressRatio,
          )
        : book.currentPage,
    ratio: book.progressRatio,
    paginationCount: pagination?.pages.length ?? book.totalPages,
  }));

  const currentPage = useMemo(() => {
    const rawPage =
      book.format !== 'pdf' &&
      pagination &&
      position.paginationCount !== pagination.pages.length
        ? findPageForProgressRatio(
            pagination.pages,
            pagination.totalChars,
            position.ratio,
          )
        : position.page;
    return normalizePageIndex(rawPage);
  }, [book.format, normalizePageIndex, pagination, position]);

  // Load PDF session if PDF
  useEffect(() => {
    if (book.format !== 'pdf' || !content.buffer) return;
    const session = new PdfBookSession();
    pdfSessionRef.current = session;
    let active = true;

    void session
      .load(content.buffer)
      .then((count) => {
        if (!active) return;
        setPdfError(null);
        setPdfPageCount(count);
        setPdfReady(true);
      })
      .catch((err) => {
        if (!active) return;
        setPdfError(
          err instanceof Error ? err.message : 'Failed to load PDF document.',
        );
      });

    return () => {
      active = false;
      void session.destroy();
      pdfSessionRef.current = null;
    };
  }, [book.format, content.buffer]);

  // Render current spread & prefetch neighbors for PDFs
  useEffect(() => {
    if (book.format !== 'pdf' || !pdfReady || !pdfSessionRef.current) return;
    const session = pdfSessionRef.current;
    const targetIndices = [
      currentPage,
      currentPage + 1,
      currentPage + 2,
      currentPage + 3,
      currentPage - 2,
      currentPage - 1,
    ].filter((idx) => idx >= 0 && idx < totalPages);

    let cancelled = false;

    const loadVisible = async () => {
      const updates: Record<number, string> = {};
      for (const idx of targetIndices.slice(0, 2)) {
        try {
          const url = await session.renderPage(
            idx,
            contentBox.width + 48,
            contentBox.height + 64,
          );
          if (!cancelled && url) {
            updates[idx] = url;
          }
        } catch (err) {
          if (!cancelled) {
            setPdfError(
              err instanceof Error ? err.message : 'Failed to render PDF page.',
            );
          }
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setPdfImages((prev) => ({ ...prev, ...updates }));
      }

      // Prefetch adjacent spreads quietly
      for (const idx of targetIndices.slice(2)) {
        void session
          .renderPage(idx, contentBox.width + 48, contentBox.height + 64)
          .then((url) => {
            if (!cancelled && url) {
              setPdfImages((prev) =>
                prev[idx] === url ? prev : { ...prev, [idx]: url },
              );
            }
          })
          .catch(() => {});
      }
    };

    void loadVisible();
    return () => {
      cancelled = true;
    };
  }, [
    book.format,
    pdfReady,
    currentPage,
    totalPages,
    contentBox.width,
    contentBox.height,
  ]);

  // Persist reading progress whenever page changes
  const computeRatioForPage = useCallback(
    (pageIdx: number) => {
      if (pagination && pagination.pages[pageIdx]) {
        return pageIdx === 0
          ? 0
          : Math.min(
              1,
              pagination.pages[pageIdx].charStart / pagination.totalChars,
            );
      }
      return totalPages <= 1
        ? 1
        : Math.min(1, Math.max(0, pageIdx / Math.max(1, totalPages - 1)));
    },
    [pagination, totalPages],
  );

  const persistProgress = useCallback(
    async (pageIdx: number, ratioOverride?: number) => {
      const ratio = ratioOverride ?? computeRatioForPage(pageIdx);
      const updated = await saveReadingProgress(
        book.id,
        pageIdx,
        totalPages,
        ratio,
      );
      if (updated) {
        onBookUpdated(updated);
      }
    },
    [book.id, computeRatioForPage, onBookUpdated, totalPages],
  );

  // Mark opened immediately on mount
  useEffect(() => {
    void persistProgress(currentPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      const normalized = normalizePageIndex(nextPage);
      const ratio = computeRatioForPage(normalized);
      setPosition({
        page: normalized,
        ratio,
        paginationCount: pagination?.pages.length ?? totalPages,
      });
      void persistProgress(normalized, ratio);
    },
    [computeRatioForPage, normalizePageIndex, pagination, persistProgress, totalPages],
  );

  const handleMeasureContentBox = useCallback((w: number, h: number) => {
    setContentBox((prev) =>
      Math.abs(prev.width - w) > 8 || Math.abs(prev.height - h) > 8
        ? { width: w, height: h }
        : prev,
    );
  }, []);

  const bookmarkedPages = useMemo(
    () => new Set(book.bookmarks.map((b) => b.pageIndex)),
    [book.bookmarks],
  );

  const isSpreadBookmarked =
    bookmarkedPages.has(currentPage) ||
    (isDoublePage && bookmarkedPages.has(currentPage + 1));

  const handleToggleBookmark = async () => {
    const slice = pagination?.pages[currentPage];
    const label = slice?.chapterTitle
      ? `${slice.chapterTitle} (Page ${currentPage + 1})`
      : `Page ${currentPage + 1}`;
    const excerptBlock = slice?.blocks.find((b) => b.type === 'paragraph');
    const excerpt =
      excerptBlock && excerptBlock.type === 'paragraph'
        ? excerptBlock.text.slice(0, 110) + '...'
        : undefined;

    const updated = await toggleBookmark(book.id, currentPage, label, excerpt);
    if (updated) {
      onBookUpdated(updated);
    }
  };

  const handlePlaceLineMark = useCallback(
    async (mark: ReadingLineMark) => {
      setIsMarkingLine(false);
      const updated = await saveLineMark(book.id, mark);
      if (updated) {
        onBookUpdated(updated);
      }
    },
    [book.id, onBookUpdated],
  );

  const handleClearLineMark = useCallback(async () => {
    setIsMarkingLine(false);
    const updated = await saveLineMark(book.id, null);
    if (updated) {
      onBookUpdated(updated);
    }
  }, [book.id, onBookUpdated]);

  const lineMarkPage = useMemo(() => {
    if (!book.lineMark) return null;
    if (
      book.format !== 'pdf' &&
      pagination &&
      book.lineMark.charOffset !== undefined
    ) {
      const target = book.lineMark.charOffset;
      const idx = pagination.pages.findIndex(
        (p) => target >= p.charStart && target < p.charEnd,
      );
      if (idx >= 0) return idx;
    }
    return Math.max(0, Math.min(book.lineMark.pageIndex, Math.max(0, totalPages - 1)));
  }, [book.format, book.lineMark, pagination, totalPages]);

  const toggleRotate = async () => {
    setMenuOpen(false);
    const orientationApi = (
      screen as Screen & {
        orientation?: ScreenOrientation & {
          lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
          unlock?: () => void;
        };
      }
    ).orientation;

    if (isRotated) {
      setIsRotated(false);
      try {
        orientationApi?.unlock?.();
      } catch {
        // Ignore unlock errors
      }
      return;
    }

    const currentlyLandscape = viewportSize.width > viewportSize.height;
    if (orientationApi && typeof orientationApi.lock === 'function') {
      try {
        await orientationApi.lock(
          currentlyLandscape ? 'portrait' : 'landscape',
        );
        return;
      } catch {
        // Native orientation lock unsupported or requires fullscreen — fall back to 90deg stage rotation
      }
    }

    setIsRotated(true);
  };

  useEffect(() => {
    if (!isMarkingLine) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMarkingLine(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMarkingLine]);

  const toggleFullscreen = async () => {
    try {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void>;
      };
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };

      const activeFs = doc.fullscreenElement ?? doc.webkitFullscreenElement;
      if (!activeFs && !isFullscreen) {
        setMenuOpen(false);
        setDrawerOpen(null);
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
        setIsFullscreen(true);
      } else {
        if (activeFs) {
          if (doc.exitFullscreen) {
            await doc.exitFullscreen();
          } else if (doc.webkitExitFullscreen) {
            await doc.webkitExitFullscreen();
          }
        }
        setIsFullscreen(false);
      }
    } catch {
      // Fallback to distraction-free reading mode on browsers without Fullscreen API (e.g. iOS Safari)
      setMenuOpen(false);
      setDrawerOpen(null);
      setIsFullscreen((prev) => !prev);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      setIsFullscreen(Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const currentChapterTitle =
    pagination?.pages[currentPage]?.chapterTitle ?? book.title;

  const displayedEndPage = isDoublePage
    ? Math.min(totalPages, currentPage + 2)
    : currentPage + 1;
  const progressPct =
    totalPages <= 1
      ? 100
      : Math.min(
          100,
          Math.round(((displayedEndPage - 1) / Math.max(1, totalPages - 1)) * 100),
        );

  const step = isDoublePage ? 2 : 1;
  const isNight = settings.theme === 'night';
  const darkUi = settings.darkMode;
  const ui = darkUi ? DARK_UI_THEME : GREY_UI_THEME;
  const useDarkSurface = darkUi || isNight;
  const pillStyle = useDarkSurface
    ? undefined
    : {
        backgroundColor: ui.headerBg,
        borderColor: ui.borderColor,
      };
  const pillClass = useDarkSurface
    ? 'border-white/15 bg-stone-950/70 text-stone-200'
    : 'text-slate-900';

  return (
    <div
      style={
        isNight && !darkUi
          ? undefined
          : { background: ui.deskBg }
      }
      className={
        isRotated
          ? `safe-stage-rotated fixed top-1/2 left-1/2 h-[100vw] w-[100dvh] -translate-x-1/2 -translate-y-1/2 rotate-90 overflow-hidden ${
              useDarkSurface ? 'bg-[#14100d] text-stone-100' : 'text-slate-900'
            }`
          : `safe-stage relative h-dvh w-screen overflow-hidden ${
              useDarkSurface ? 'bg-[#14100d] text-stone-100' : 'text-slate-900'
            }`
      }
    >
      <div className="relative h-full w-full overflow-hidden">
        {/* Full-Screen Book Stage (100% of safe viewport) */}
        <main className="h-full w-full overflow-hidden">
          <BookSpread
            ref={spreadRef}
            bookTitle={book.title}
            coverAccent={book.coverAccent}
            currentPage={currentPage}
            totalPages={totalPages}
            isDoublePage={isDoublePage}
            isCompactHeight={isCompactHeight}
            isMobileLayout={isMobileLayout}
            isFullscreen={isFullscreen}
            isRotated={isRotated}
            isPdf={book.format === 'pdf'}
            slices={pagination?.pages}
            pdfImages={pdfImages}
            pdfError={pdfError}
            bookmarkedPages={bookmarkedPages}
            lineMark={book.lineMark}
            isMarkingLine={isMarkingLine}
            onPlaceLineMark={(mark) => void handlePlaceLineMark(mark)}
            onClearLineMark={() => void handleClearLineMark()}
            settings={settings}
            onPageChange={handlePageChange}
            onMeasureContentBox={handleMeasureContentBox}
          />
        </main>

        {/* Subtle Exit Fullscreen & Rotate pills for touch devices without Esc */}
        {isFullscreen && (
          <div className="absolute right-2.5 bottom-2.5 z-40 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void toggleRotate()}
              title={isRotated ? 'Return to portrait' : 'Rotate screen'}
              style={pillStyle}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full border p-2 text-xs font-semibold opacity-35 shadow-lg backdrop-blur-md transition hover:opacity-100 active:opacity-100 lg:hidden ${pillClass}`}
            >
              <RotateCw style={{ color: ui.accentText }} className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title="Exit Fullscreen"
              style={pillStyle}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold opacity-35 shadow-lg backdrop-blur-md transition hover:opacity-100 active:opacity-100 ${pillClass}`}
            >
              <Minimize2 style={{ color: ui.accentText }} className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        )}

        {/* Floating controls hidden completely in Fullscreen for distraction-free reading */}
        {!isFullscreen && (
          <>
            {/* Subtle Floating Top-Left Back Pill */}
            <button
              type="button"
              onClick={onBackToLibrary}
              title="Back to Library"
              style={pillStyle}
              className={`absolute z-40 inline-flex cursor-pointer items-center gap-1 rounded-full border font-semibold opacity-70 shadow-md backdrop-blur-md transition hover:opacity-100 ${
                isMobileLayout
                  ? 'top-1.5 left-2 px-2.5 py-1 text-[11px]'
                  : 'top-3 left-3 gap-1.5 px-3 py-1.5 text-xs shadow-lg'
              } ${pillClass}`}
            >
              <ArrowLeft style={{ color: ui.accentText }} className="h-3.5 w-3.5" />
              <span>Library</span>
            </button>

            {/* Bottom-Right Rotate + Fullscreen Controls */}
            <div
              className={`absolute z-40 flex items-center gap-1.5 ${
                isMobileLayout ? 'right-2 bottom-1.5' : 'right-3 bottom-3'
              }`}
            >
              <button
                type="button"
                onClick={() => void toggleRotate()}
                title={isRotated ? 'Rotate back' : 'Rotate reading view'}
                style={isRotated ? undefined : pillStyle}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border font-semibold shadow-md backdrop-blur-md transition lg:hidden ${
                  isMobileLayout ? 'p-1.5 text-[11px]' : 'px-2.5 py-1.5 text-xs'
                } ${
                  isRotated
                    ? 'border-amber-400 bg-amber-500 text-stone-950 opacity-95'
                    : `${pillClass} opacity-70 hover:opacity-100`
                }`}
              >
                <RotateCw
                  style={isRotated ? undefined : { color: ui.accentText }}
                  className="h-3.5 w-3.5"
                />
                {!isMobileLayout && (
                  <span>{isRotated ? 'Portrait' : 'Rotate'}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title="Enter Fullscreen (Press Esc anytime to exit)"
                style={pillStyle}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border font-semibold opacity-70 shadow-md backdrop-blur-md transition hover:opacity-100 ${
                  isMobileLayout
                    ? 'p-1.5 text-[11px]'
                    : 'px-3.5 py-1.5 text-xs shadow-lg'
                } ${pillClass}`}
              >
                <Maximize2 style={{ color: ui.accentText }} className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </button>
            </div>

            {/* Top-center prompt when choosing a reading line */}
            {isMarkingLine && (
              <div
                style={pillStyle}
                className={`absolute left-1/2 z-40 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-lg backdrop-blur-md sm:top-3 ${
                  isCompactHeight ? 'top-1.5' : 'top-11'
                } ${pillClass}`}
              >
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-amber-500" />
                <span className="truncate">Tap any line to mark your spot</span>
                <button
                  type="button"
                  onClick={() => setIsMarkingLine(false)}
                  className="shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-[11px] opacity-75 hover:bg-black/10 hover:opacity-100"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Subtle Floating Top-Right Reader Menu Pill */}
            <div
              className={`absolute z-40 flex items-center gap-1.5 ${
                isMobileLayout ? 'top-1.5 right-2' : 'top-3 right-3'
              }`}
            >
            {book.lineMark &&
              lineMarkPage !== null &&
              lineMarkPage !== currentPage &&
              !(isDoublePage && lineMarkPage === currentPage + 1) && (
                <button
                  type="button"
                  title="Jump to your marked reading line"
                  onClick={() => handlePageChange(lineMarkPage)}
                  style={pillStyle}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold opacity-85 shadow-lg backdrop-blur-md transition hover:opacity-100 ${pillClass}`}
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span className="hidden sm:inline">Line P. {lineMarkPage + 1}</span>
                </button>
              )}

            <button
              type="button"
              title={
                isMarkingLine
                  ? 'Cancel line marking'
                  : book.lineMark
                    ? 'Move reading line mark (or double-click any line)'
                    : 'Mark exact reading line (or double-click any line)'
              }
              onClick={() => setIsMarkingLine((prev) => !prev)}
              style={isMarkingLine ? undefined : pillStyle}
              className={`relative cursor-pointer rounded-full border shadow-md backdrop-blur-md transition ${
                isMobileLayout ? 'p-1.5' : 'p-2 shadow-lg'
              } ${
                isMarkingLine
                  ? 'border-amber-400 bg-amber-500 text-stone-950 opacity-100'
                  : `${pillClass} opacity-70 hover:opacity-100`
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              {book.lineMark && !isMarkingLine && (
                <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-amber-500" />
              )}
            </button>

            <button
              type="button"
              title={isSpreadBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
              onClick={handleToggleBookmark}
              style={isSpreadBookmarked ? undefined : pillStyle}
              className={`cursor-pointer rounded-full border shadow-md backdrop-blur-md transition ${
                isMobileLayout ? 'p-1.5' : 'p-2 shadow-lg'
              } ${
                isSpreadBookmarked
                  ? 'border-rose-400 bg-rose-500 text-white opacity-95'
                  : `${pillClass} opacity-70 hover:opacity-100`
              }`}
            >
              <Bookmark
                className="h-3.5 w-3.5"
                fill={isSpreadBookmarked ? 'currentColor' : 'none'}
              />
            </button>

            <button
              type="button"
              title="Reader controls, contents & typography"
              onClick={() => setMenuOpen((prev) => !prev)}
              style={pillStyle}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border font-semibold shadow-md backdrop-blur-md transition ${
                isMobileLayout
                  ? 'px-2.5 py-1 text-[11px]'
                  : 'gap-2 px-3 py-1.5 text-xs shadow-lg'
              } ${pillClass} ${
                menuOpen ? 'opacity-100 ring-2 ring-slate-900/30' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <span className="tabular-nums">
                {isDoublePage && currentPage + 1 < totalPages
                  ? `${currentPage + 1}–${displayedEndPage}/${totalPages}`
                  : `${currentPage + 1}/${totalPages}`}
              </span>
              <SlidersHorizontal
                style={{ color: ui.accentText }}
                className="h-3.5 w-3.5"
              />
            </button>
          </div>
        </>
      )}

      {/* Floating Reader Menu Popover */}
      {menuOpen && (
        <div
          style={
            darkUi
              ? undefined
              : {
                  backgroundColor: ui.cardBg,
                  borderColor: ui.borderColor,
                }
          }
          className={`custom-scrollbar absolute right-3 z-50 w-80 max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border p-4 text-sm shadow-2xl backdrop-blur-lg ${
            isCompactHeight
              ? 'top-11 max-h-[calc(100%-3.5rem)]'
              : 'top-14 max-h-[calc(100%-4.5rem)]'
          } ${
            darkUi
              ? 'border-stone-700/80 bg-stone-900/95 text-stone-100'
              : 'text-slate-900'
          }`}
        >
          <div className="mb-3 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                className={`font-book-serif truncate font-bold ${
                  darkUi ? 'text-amber-50' : 'text-slate-900'
                }`}
              >
                {book.title}
              </p>
              <p
                className={`truncate text-[11px] font-medium ${
                  darkUi ? 'text-stone-400' : 'text-slate-500'
                }`}
              >
                {currentChapterTitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className={`cursor-pointer rounded-lg p-1 ${
                darkUi
                  ? 'text-stone-400 hover:bg-stone-800 hover:text-white'
                  : 'text-slate-500 hover:bg-black/10 hover:text-slate-900'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Page Scrubber & Prev/Next */}
            <div
              style={
                darkUi
                  ? undefined
                  : {
                      backgroundColor: ui.surfaceBg,
                      borderColor: ui.borderColor,
                    }
              }
              className={`rounded-xl border p-3 ${
                darkUi ? 'border-stone-800 bg-stone-950/60' : ''
              }`}
            >
              <div
                className={`mb-2 flex items-center justify-between text-xs tabular-nums ${
                  darkUi ? 'text-stone-300' : 'text-slate-600'
                }`}
              >
                <span>
                  {isDoublePage && currentPage + 1 < totalPages
                    ? `Pages ${currentPage + 1}–${displayedEndPage} of ${totalPages}`
                    : `Page ${currentPage + 1} of ${totalPages}`}
                </span>
                <span style={{ color: ui.accentText }} className="font-bold">
                  {progressPct}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0, totalPages - 1)}
                step={step}
                value={currentPage}
                onChange={(e) => handlePageChange(Number(e.target.value))}
                aria-label="Reading progress slider"
                style={{ accentColor: ui.accentBg }}
                className={`h-1.5 w-full cursor-pointer appearance-none rounded-lg ${
                  darkUi ? 'bg-stone-700' : 'bg-slate-900/15'
                }`}
              />
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 0}
                  onClick={() => spreadRef.current?.turn('prev')}
                  className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-semibold shadow-2xs disabled:cursor-not-allowed disabled:opacity-40 ${
                    darkUi
                      ? 'border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700'
                      : 'border-slate-900/15 bg-white/75 text-slate-800 hover:bg-white'
                  }`}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={
                    isDoublePage
                      ? currentPage + 2 >= totalPages
                      : currentPage + 1 >= totalPages
                  }
                  onClick={() => spreadRef.current?.turn('next')}
                  style={{ backgroundColor: ui.accentBg }}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold text-white shadow-xs hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Contents & Bookmarks */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setDrawerOpen('toc');
                }}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold ${
                  darkUi
                    ? 'border-stone-700 bg-stone-800/80 text-stone-200 hover:bg-stone-800'
                    : 'border-slate-300 bg-white/60 text-slate-800 hover:bg-white'
                }`}
              >
                <List style={{ color: ui.accentText }} className="h-3.5 w-3.5" />
                Contents
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setDrawerOpen('bookmarks');
                }}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold ${
                  darkUi
                    ? 'border-stone-700 bg-stone-800/80 text-stone-200 hover:bg-stone-800'
                    : 'border-slate-300 bg-white/60 text-slate-800 hover:bg-white'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5 text-rose-500" />
                Bookmarks ({book.bookmarks.length})
              </button>
            </div>

            {/* Last-Read Line Marker Status */}
            <div
              style={
                darkUi
                  ? undefined
                  : {
                      backgroundColor: ui.surfaceBg,
                      borderColor: ui.borderColor,
                    }
              }
              className={`rounded-xl border p-2.5 text-xs ${
                darkUi ? 'border-stone-800 bg-stone-950/60' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <PenLine className="h-3.5 w-3.5 text-amber-500" />
                  <span>Reading Line Mark</span>
                </span>
                {book.lineMark && lineMarkPage !== null ? (
                  <span className="text-[11px] tabular-nums opacity-75">
                    P. {lineMarkPage + 1}
                  </span>
                ) : (
                  <span className="text-[11px] opacity-60">Not set</span>
                )}
              </div>
              {book.lineMark?.excerpt && (
                <p
                  className={`mt-1 line-clamp-1 text-[11px] italic ${
                    darkUi ? 'text-stone-400' : 'text-slate-600'
                  }`}
                >
                  “{book.lineMark.excerpt}”
                </p>
              )}
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setIsMarkingLine(true);
                  }}
                  className={`flex-1 cursor-pointer rounded-lg border py-1 text-[11px] font-semibold ${
                    darkUi
                      ? 'border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700'
                      : 'border-slate-300 bg-white/75 text-slate-800 hover:bg-white'
                  }`}
                >
                  {book.lineMark ? 'Move Mark' : 'Mark a Line'}
                </button>
                {book.lineMark && lineMarkPage !== null && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        handlePageChange(lineMarkPage);
                        setMenuOpen(false);
                      }}
                      className="cursor-pointer rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-stone-950 hover:bg-amber-400"
                    >
                      Go
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleClearLineMark()}
                      className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                        darkUi
                          ? 'border-stone-700 text-stone-400 hover:bg-stone-800 hover:text-stone-200'
                          : 'border-slate-300 text-slate-600 hover:bg-white'
                      }`}
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Paper Theme */}
            <div>
              <span
                className={`mb-1.5 block text-xs font-medium ${
                  darkUi ? 'text-stone-400' : 'text-slate-600'
                }`}
              >
                Paper Theme
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['paper', 'sepia', 'night'] as ReaderTheme[]).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, theme })
                    }
                    className={`cursor-pointer rounded-xl border py-1.5 text-xs font-semibold capitalize transition ${
                      settings.theme === theme
                        ? 'border-amber-500 ring-2 ring-amber-400'
                        : 'border-slate-400/40 hover:border-slate-500'
                    }`}
                    style={{
                      backgroundColor:
                        theme === 'paper'
                          ? '#F6F1E7'
                          : theme === 'sepia'
                            ? '#F2E5CE'
                            : '#1F2227',
                      color: theme === 'night' ? '#EAE4DA' : '#2A2018',
                    }}
                  >
                    {theme}
                  </button>
                ))}
              </div>
            </div>

            {/* Font Family & Size (reflowable books) */}
            {book.format !== 'pdf' && (
              <>
                <div>
                  <span
                    className={`mb-1.5 block text-xs font-medium ${
                      darkUi ? 'text-stone-400' : 'text-slate-600'
                    }`}
                  >
                    Typeface
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['serif', 'sans', 'mono'] as ReaderFont[]).map((font) => (
                      <button
                        key={font}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ ...settings, fontFamily: font })
                        }
                        className={`cursor-pointer rounded-xl border py-1.5 text-xs font-semibold capitalize transition ${
                          settings.fontFamily === font
                            ? darkUi
                              ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                              : 'border-orange-500 bg-orange-100 text-orange-900'
                            : darkUi
                              ? 'border-stone-700 bg-stone-800/70 text-stone-300 hover:border-stone-500'
                              : 'border-slate-300 bg-white/60 text-slate-700 hover:bg-white'
                        }`}
                      >
                        {font}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-medium ${
                      darkUi ? 'text-stone-400' : 'text-slate-600'
                    }`}
                  >
                    Font Size
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          fontSize: Math.max(13, settings.fontSize - 1),
                        })
                      }
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        darkUi
                          ? 'border-stone-700 bg-stone-800 hover:bg-stone-700'
                          : 'border-slate-300 bg-white/70 hover:bg-white'
                      }`}
                    >
                      A-
                    </button>
                    <span className="w-8 text-center text-xs font-semibold tabular-nums">
                      {settings.fontSize}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          fontSize: Math.min(32, settings.fontSize + 1),
                        })
                      }
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        darkUi
                          ? 'border-stone-700 bg-stone-800 hover:bg-stone-700'
                          : 'border-slate-300 bg-white/70 hover:bg-white'
                      }`}
                    >
                      A+
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Spread layout */}
            <div>
              <span
                className={`mb-1.5 block text-xs font-medium ${
                  darkUi ? 'text-stone-400' : 'text-slate-600'
                }`}
              >
                Page Layout
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['auto', 'double', 'single'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, spreadMode: mode })
                    }
                    className={`cursor-pointer rounded-xl border py-1.5 text-xs font-semibold capitalize transition ${
                      settings.spreadMode === mode
                        ? darkUi
                          ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                          : 'border-orange-500 bg-orange-100 text-orange-900'
                        : darkUi
                          ? 'border-stone-700 bg-stone-800/70 text-stone-300 hover:border-stone-500'
                          : 'border-slate-300 bg-white/60 text-slate-700 hover:bg-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Dark Mode, Sound, Rotate & Fullscreen */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, darkMode: !darkUi })
                }
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                  darkUi
                    ? 'border-stone-700/80 bg-stone-800/60 text-amber-300 hover:bg-stone-800'
                    : 'border-slate-300 bg-white/60 text-slate-800 hover:bg-white'
                }`}
              >
                <span>{darkUi ? 'Light' : 'Dark'}</span>
                {darkUi ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    pageTurnSound: !settings.pageTurnSound,
                  })
                }
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                  darkUi
                    ? 'border-stone-700/80 bg-stone-800/60 text-stone-200 hover:bg-stone-800'
                    : 'border-slate-300 bg-white/60 text-slate-800 hover:bg-white'
                }`}
              >
                <span>Sound</span>
                {settings.pageTurnSound ? (
                  <Volume2
                    style={{ color: ui.accentText }}
                    className="h-3.5 w-3.5"
                  />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 opacity-50" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void toggleRotate()}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                  isRotated
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : darkUi
                      ? 'border-stone-700/80 bg-stone-800/60 text-stone-200 hover:bg-stone-800'
                      : 'border-slate-300 bg-white/60 text-slate-800 hover:bg-white'
                }`}
              >
                <span>Rotate</span>
                <RotateCw
                  style={isRotated ? undefined : { color: ui.accentText }}
                  className="h-3.5 w-3.5"
                />
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                  darkUi
                    ? 'border-stone-700/80 bg-stone-800/60 text-stone-200 hover:bg-stone-800'
                    : 'border-slate-300 bg-white/60 text-slate-800 hover:bg-white'
                }`}
              >
                <span>Full</span>
                <Maximize2
                  style={{ color: ui.accentText }}
                  className="h-3.5 w-3.5"
                />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contents & Bookmarks Slide-over Drawer */}
      {drawerOpen && (
        <aside
          style={
            darkUi
              ? undefined
              : {
                  backgroundColor: ui.cardBg,
                  borderColor: ui.borderColor,
                }
          }
          className={`absolute inset-y-0 right-0 z-50 flex w-80 max-w-full flex-col border-l shadow-2xl backdrop-blur-lg ${
            darkUi
              ? 'border-stone-700/80 bg-stone-900/95 text-stone-100'
              : 'text-slate-900'
          }`}
        >
          <div
            className={`flex items-center justify-between border-b px-4 py-3 ${
              darkUi ? 'border-stone-800' : 'border-slate-300'
            }`}
          >
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen('toc')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  drawerOpen === 'toc'
                    ? darkUi
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-orange-100 text-orange-900'
                    : darkUi
                      ? 'text-stone-400 hover:text-stone-200'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Contents ({book.toc.length})
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen('bookmarks')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  drawerOpen === 'bookmarks'
                    ? darkUi
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-rose-100 text-rose-800'
                    : darkUi
                      ? 'text-stone-400 hover:text-stone-200'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bookmarks ({book.bookmarks.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(null)}
              className={`cursor-pointer rounded p-1 ${
                darkUi
                  ? 'text-stone-400 hover:bg-stone-800 hover:text-white'
                  : 'text-slate-500 hover:bg-black/10 hover:text-slate-900'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="custom-scrollbar flex-1 overflow-y-auto p-3">
            {drawerOpen === 'toc' ? (
              book.toc.length === 0 ? (
                <p
                  className={`p-4 text-center text-xs ${
                    darkUi ? 'text-stone-400' : 'text-slate-500'
                  }`}
                >
                  No chapters or outline entries found in this book.
                </p>
              ) : (
                <ul className="space-y-1">
                  {book.toc.map((entry, idx) => {
                    const targetPage =
                      entry.pageIndex !== undefined
                        ? entry.pageIndex
                        : entry.chapterIndex !== undefined && pagination
                          ? (pagination.chapterPageMap.get(entry.chapterIndex) ?? 0)
                          : 0;
                    return (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => {
                            handlePageChange(targetPage);
                            setDrawerOpen(null);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                            darkUi
                              ? 'text-stone-200 hover:bg-white/10'
                              : 'text-slate-800 hover:bg-white/70'
                          }`}
                        >
                          <span className="line-clamp-2">{entry.title}</span>
                          <span
                            className={`shrink-0 text-[11px] tabular-nums ${
                              darkUi ? 'text-stone-500' : 'text-slate-500'
                            }`}
                          >
                            {targetPage + 1}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : book.bookmarks.length === 0 ? (
              <div
                className={`p-6 text-center text-xs ${
                  darkUi ? 'text-stone-400' : 'text-slate-500'
                }`}
              >
                <Bookmark className="mx-auto mb-2 h-5 w-5 text-rose-400" />
                Click the bookmark icon in the top bar to save any page for
                quick return.
              </div>
            ) : (
              <ul className="space-y-2">
                {book.bookmarks.map((bm) => (
                  <li key={bm.id}>
                    <button
                      type="button"
                      onClick={() => {
                        handlePageChange(bm.pageIndex);
                        setDrawerOpen(null);
                      }}
                      className={`w-full cursor-pointer rounded-xl border p-3 text-left transition ${
                        darkUi
                          ? 'border-stone-800 bg-stone-800/50 hover:border-amber-500/40 hover:bg-stone-800'
                          : 'border-slate-300 bg-white/60 hover:bg-white'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between text-xs font-semibold ${
                          darkUi ? 'text-amber-200' : 'text-orange-700'
                        }`}
                      >
                        <span>{bm.label}</span>
                        <span
                          className={`text-[11px] ${
                            darkUi ? 'text-stone-400' : 'text-slate-500'
                          }`}
                        >
                          P. {bm.pageIndex + 1}
                        </span>
                      </div>
                      {bm.excerpt && (
                        <p
                          className={`mt-1 line-clamp-2 text-[11px] ${
                            darkUi ? 'text-stone-400' : 'text-slate-500'
                          }`}
                        >
                          {bm.excerpt}
                        </p>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      )}

      {/* No footer bar — full-screen reading */}
      </div>
    </div>
  );
}
