import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type {
  BookPageSlice,
  ReaderSettings,
  ReadingLineMark,
} from '../types/book';
import { BookPageSurface } from './BookPageSurface';
import { THEME_PALETTES } from '../lib/themes';
import { playPageTurnSound } from '../lib/sound';

interface FlipState {
  direction: 'next' | 'prev';
  fromPage: number;
  toPage: number;
  progress: number; // 0 to 1
  isDragging: boolean;
}

export interface BookSpreadHandle {
  turn: (direction: 'next' | 'prev') => void;
}

interface BookSpreadProps {
  bookTitle: string;
  coverAccent: string;
  currentPage: number; // In double mode: even left page index; in single mode: page index
  totalPages: number;
  isDoublePage: boolean;
  isCompactHeight?: boolean;
  isMobileLayout?: boolean;
  isFullscreen?: boolean;
  isRotated?: boolean;
  isPdf: boolean;
  slices?: BookPageSlice[];
  pdfImages?: Record<number, string>;
  pdfError?: string | null;
  bookmarkedPages: Set<number>;
  lineMark?: ReadingLineMark;
  isMarkingLine?: boolean;
  onPlaceLineMark?: (mark: ReadingLineMark) => void;
  onClearLineMark?: () => void;
  settings: ReaderSettings;
  onPageChange: (nextPage: number) => void;
  onMeasureContentBox?: (width: number, height: number) => void;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const BookSpread = forwardRef<BookSpreadHandle, BookSpreadProps>(
  function BookSpread(
    {
      bookTitle,
      coverAccent,
      currentPage,
      totalPages,
      isDoublePage,
      isCompactHeight = false,
      isMobileLayout = false,
      isFullscreen = false,
      isRotated = false,
      isPdf,
      slices,
      pdfImages,
      pdfError,
      bookmarkedPages,
      lineMark,
      isMarkingLine = false,
      onPlaceLineMark,
      onClearLineMark,
      settings,
      onPageChange,
      onMeasureContentBox,
    },
    ref,
  ) {
  const step = isDoublePage ? 2 : 1;
  const [flip, setFlip] = useState<FlipState | null>(null);
  const animRef = useRef<number | null>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const measureBoxRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    direction: 'next' | 'prev';
    startX: number;
    lastX: number;
    moved: boolean;
  } | null>(null);

  const palette = THEME_PALETTES[settings.theme];

  // Observe rendered page content area so reflowable pagination matches screen size
  useEffect(() => {
    const el = measureBoxRef.current;
    if (!el || !onMeasureContentBox) return;

    const notify = () => {
      const localW = el.clientWidth;
      const localH = el.clientHeight;
      if (localW <= 0 || localH <= 0) return;
      // Match BookPageSurface padding + running header/footer
      const vw = window.innerWidth;
      const horizPad = isMobileLayout
        ? 28
        : vw >= 768
          ? 112
          : vw >= 640
            ? 96
            : 40;
      const vertPad = isMobileLayout
        ? isFullscreen
          ? 34
          : 46
        : vw >= 640
          ? 112
          : 84;
      const cw = Math.max(180, Math.floor(localW - horizPad));
      const ch = Math.max(200, Math.floor(localH - vertPad));
      onMeasureContentBox(cw, ch);
    };

    notify();
    const observer = new ResizeObserver(notify);
    observer.observe(el);
    return () => observer.disconnect();
  }, [
    onMeasureContentBox,
    isDoublePage,
    isCompactHeight,
    isMobileLayout,
    isFullscreen,
    isRotated,
  ]);

  const cancelAnimation = useCallback(() => {
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
  }, []);

  useEffect(() => cancelAnimation, [cancelAnimation]);

  const canGoPrev = currentPage > 0;
  const canGoNext = isDoublePage
    ? currentPage + 2 < totalPages
    : currentPage + 1 < totalPages;

  const animateFlip = useCallback(
    (
      direction: 'next' | 'prev',
      startProgress: number,
      targetProgress: number,
      fromPage: number,
      toPage: number,
      durationMs: number,
      onComplete?: () => void,
    ) => {
      cancelAnimation();
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / Math.max(80, durationMs));
        const eased = easeInOutCubic(t);
        const progress =
          startProgress + (targetProgress - startProgress) * eased;

        setFlip({
          direction,
          fromPage,
          toPage,
          progress,
          isDragging: false,
        });

        if (t < 1) {
          animRef.current = requestAnimationFrame(tick);
        } else {
          animRef.current = null;
          setFlip(null);
          onComplete?.();
        }
      };

      animRef.current = requestAnimationFrame(tick);
    },
    [cancelAnimation],
  );

  const triggerTurn = useCallback(
    (direction: 'next' | 'prev') => {
      if (flip && !flip.isDragging) return;
      if (direction === 'next' && !canGoNext) return;
      if (direction === 'prev' && !canGoPrev) return;

      const targetPage =
        direction === 'next'
          ? Math.min(totalPages - 1, currentPage + step)
          : Math.max(0, currentPage - step);

      if (settings.pageTurnSound) {
        playPageTurnSound();
      }

      animateFlip(direction, 0, 1, currentPage, targetPage, 580, () => {
        onPageChange(targetPage);
      });
    },
    [
      animateFlip,
      canGoNext,
      canGoPrev,
      currentPage,
      flip,
      onPageChange,
      settings.pageTurnSound,
      step,
      totalPages,
    ],
  );

  // Keyboard navigation
  useImperativeHandle(
    ref,
    () => ({
      turn: triggerTurn,
    }),
    [triggerTurn],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        triggerTurn('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        triggerTurn('prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerTurn]);

  // Interactive corner/edge drag-to-turn
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isMarkingLine) return;
    if (e.button !== 0) return;
    if (flip && !flip.isDragging) return;
    const rect = bookRef.current?.getBoundingClientRect();
    if (!rect) return;

    const localWidth = isRotated ? rect.height : rect.width;
    const localLeft = isRotated ? rect.top : rect.left;
    const pointerCoord = isRotated ? e.clientY : e.clientX;
    const relX = (pointerCoord - localLeft) / Math.max(1, localWidth);
    const direction: 'next' | 'prev' =
      isDoublePage ? (relX >= 0.5 ? 'next' : 'prev') : relX >= 0.35 ? 'next' : 'prev';

    if (direction === 'next' && !canGoNext) return;
    if (direction === 'prev' && !canGoPrev) return;

    dragRef.current = {
      active: true,
      direction,
      startX: pointerCoord,
      lastX: pointerCoord,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !drag.active) return;
    const rect = bookRef.current?.getBoundingClientRect();
    if (!rect) return;

    const pointerCoord = isRotated ? e.clientY : e.clientX;
    const dx = pointerCoord - drag.startX;
    drag.lastX = pointerCoord;
    if (Math.abs(dx) > 8) {
      drag.moved = true;
    }

    if (!drag.moved) return;

    // Clear accidental text selection during page drag
    window.getSelection()?.removeAllRanges();

    const localWidth = isRotated ? rect.height : rect.width;
    const halfWidth = isDoublePage ? localWidth * 0.5 : localWidth * 0.7;
    const rawProgress =
      drag.direction === 'next' ? -dx / halfWidth : dx / halfWidth;
    const clamped = Math.max(0.02, Math.min(0.98, rawProgress));
    const targetPage =
      drag.direction === 'next'
        ? Math.min(totalPages - 1, currentPage + step)
        : Math.max(0, currentPage - step);

    setFlip({
      direction: drag.direction,
      fromPage: currentPage,
      toPage: targetPage,
      progress: clamped,
      isDragging: true,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !drag.active) return;
    drag.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured
    }

    if (!drag.moved) {
      // Simple click — ignore if user highlighted text
      const selection = window.getSelection()?.toString() ?? '';
      if (selection.trim().length > 0) return;

      const rect = bookRef.current?.getBoundingClientRect();
      if (rect) {
        const localWidth = isRotated ? rect.height : rect.width;
        const localLeft = isRotated ? rect.top : rect.left;
        const pointerCoord = isRotated ? e.clientY : e.clientX;
        const relX = (pointerCoord - localLeft) / Math.max(1, localWidth);
        if (isDoublePage) {
          if (relX > 0.65 && canGoNext) triggerTurn('next');
          else if (relX < 0.35 && canGoPrev) triggerTurn('prev');
        } else {
          if (relX > 0.55 && canGoNext) triggerTurn('next');
          else if (relX < 0.3 && canGoPrev) triggerTurn('prev');
        }
      }
      return;
    }

    const currentProgress = flip?.progress ?? 0;
    const targetPage =
      drag.direction === 'next'
        ? Math.min(totalPages - 1, currentPage + step)
        : Math.max(0, currentPage - step);

    const commitThreshold = isDoublePage ? 0.28 : 0.18;
    if (currentProgress >= commitThreshold) {
      if (settings.pageTurnSound) {
        playPageTurnSound();
      }
      animateFlip(
        drag.direction,
        currentProgress,
        1,
        currentPage,
        targetPage,
        Math.round((1 - currentProgress) * 420),
        () => onPageChange(targetPage),
      );
    } else {
      animateFlip(
        drag.direction,
        currentProgress,
        0,
        currentPage,
        targetPage,
        Math.round(currentProgress * 320),
      );
    }
  };

  const renderPage = (idx: number, side: 'left' | 'right' | 'single') => (
    <BookPageSurface
      side={side}
      pageIndex={idx}
      totalPages={totalPages}
      bookTitle={bookTitle}
      slice={slices?.[idx]}
      pdfImageUrl={pdfImages?.[idx]}
      pdfError={pdfError}
      isPdf={isPdf}
      isBookmarked={bookmarkedPages.has(idx)}
      isCompactHeight={isCompactHeight}
      isMobileLayout={isMobileLayout}
      isFullscreen={isFullscreen}
      isRotated={isRotated}
      lineMark={lineMark}
      isMarkingLine={isMarkingLine}
      onPlaceLineMark={onPlaceLineMark}
      onClearLineMark={onClearLineMark}
      settings={settings}
      isEndpaper={idx < 0 || idx >= totalPages}
    />
  );

  // Page stack visual thickness (removed on mobile phones so reading text fills edge-to-edge)
  const leftRatio = totalPages > 1 ? currentPage / (totalPages - 1) : 0;
  const leftStackPx = isMobileLayout
    ? 0
    : isDoublePage
      ? Math.round(2 + leftRatio * 8)
      : 0;
  const rightStackPx = isMobileLayout
    ? 0
    : Math.round(2 + (1 - leftRatio) * 8);

  // Determine pages shown on base spread and turning leaf
  const baseLeftIndex =
    flip && flip.direction === 'prev' ? flip.toPage : currentPage;
  const baseRightIndex = isDoublePage
    ? flip && flip.direction === 'next'
      ? flip.toPage + 1
      : currentPage + 1
    : flip && flip.direction === 'next'
      ? flip.toPage
      : currentPage;

  const progress = flip?.progress ?? 0;
  const arcShadow = Math.sin(progress * Math.PI);

  return (
    <div
      className={`flex h-full w-full items-center justify-center ${
        isMobileLayout ? 'p-0' : 'p-0 sm:p-0.5'
      }`}
    >
      {/* Outer Hardcover Book Boards (edge-to-edge on phones) */}
      <div
        ref={bookRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={isMobileLayout ? undefined : { backgroundColor: coverAccent }}
        className={`book-stage relative h-full w-full touch-none select-none ${
          isMobileLayout
            ? 'rounded-none p-0'
            : 'p-1 shadow-[0_20px_50px_rgba(15,23,42,0.25)] ring-1 ring-black/15 sm:rounded-md sm:p-1.5'
        }`}
      >
        {/* Subtle leather cover texture */}
        {!isMobileLayout && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-br from-white/10 via-transparent to-black/35"
          />
        )}

        {/* Inner Page Block with stacked paper edges */}
        <div
          style={
            isMobileLayout
              ? undefined
              : {
                  borderLeftWidth: `${leftStackPx}px`,
                  borderRightWidth: `${rightStackPx}px`,
                  borderColor: palette.edgeColor,
                }
          }
          className={`preserve-3d relative flex h-full w-full overflow-hidden ${
            isMobileLayout
              ? 'rounded-none border-0'
              : 'rounded-[4px] border-y border-y-black/15 shadow-inner'
          }`}
        >
          {isDoublePage ? (
            <>
              {/* Base Left Page */}
              <div
                ref={measureBoxRef}
                className="relative h-full w-1/2 overflow-hidden"
              >
                {renderPage(baseLeftIndex, 'left')}

                {/* Cast shadow from flipping leaf landing on left page */}
                {flip && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-black transition-none"
                    style={{
                      opacity:
                        flip.direction === 'next'
                          ? Math.max(0, (progress - 0.35) * 0.28)
                          : (1 - progress) * 0.22,
                    }}
                  />
                )}

                {/* Subtle bottom-left page corner hover hint */}
                {canGoPrev && !flip && (
                  <button
                    type="button"
                    aria-label="Previous spread"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerTurn('prev');
                    }}
                    className="group/corner absolute bottom-0 left-0 z-20 h-14 w-14 cursor-pointer focus:outline-none"
                  >
                    <span
                      className="block h-full w-full opacity-0 transition-opacity duration-200 group-hover/corner:opacity-100"
                      style={{
                        background:
                          'linear-gradient(45deg, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0.04) 48%, transparent 52%)',
                      }}
                    />
                  </button>
                )}
              </div>

              {/* Base Right Page */}
              <div className="relative h-full w-1/2 overflow-hidden">
                {renderPage(baseRightIndex, 'right')}

                {/* Cast shadow from lifting leaf over right page */}
                {flip && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-black transition-none"
                    style={{
                      opacity:
                        flip.direction === 'next'
                          ? (1 - progress) * 0.26
                          : Math.max(0, (progress - 0.35) * 0.25),
                    }}
                  />
                )}

                {/* Subtle bottom-right page corner hover hint */}
                {canGoNext && !flip && (
                  <button
                    type="button"
                    aria-label="Next spread"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerTurn('next');
                    }}
                    className="group/corner absolute right-0 bottom-0 z-20 h-14 w-14 cursor-pointer focus:outline-none"
                  >
                    <span
                      className="block h-full w-full opacity-0 transition-opacity duration-200 group-hover/corner:opacity-100"
                      style={{
                        background:
                          'linear-gradient(315deg, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0.04) 48%, transparent 52%)',
                      }}
                    />
                  </button>
                )}
              </div>

              {/* Center Book Spine Shadow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 z-10 w-6 -translate-x-1/2 bg-gradient-to-r from-transparent via-black/18 to-transparent"
              />

              {/* 3D Turning Page Leaf */}
              {flip && (
                <div
                  className="preserve-3d pointer-events-none absolute inset-y-0 z-30 w-1/2"
                  style={
                    flip.direction === 'next'
                      ? {
                          left: '50%',
                          transformOrigin: 'left center',
                          transform: `rotateY(${-progress * 180}deg)`,
                          boxShadow: `${-12 * arcShadow}px 0 ${28 * arcShadow}px rgba(0,0,0,0.28)`,
                        }
                      : {
                          left: '0%',
                          transformOrigin: 'right center',
                          transform: `rotateY(${progress * 180}deg)`,
                          boxShadow: `${12 * arcShadow}px 0 ${28 * arcShadow}px rgba(0,0,0,0.28)`,
                        }
                  }
                >
                  {/* Front face of turning sheet */}
                  <div className="backface-hidden absolute inset-0 overflow-hidden">
                    {flip.direction === 'next'
                      ? renderPage(flip.fromPage + 1, 'right')
                      : renderPage(flip.fromPage, 'left')}
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          flip.direction === 'next'
                            ? `linear-gradient(to left, rgba(0,0,0,${progress * 0.25}), transparent 65%)`
                            : `linear-gradient(to right, rgba(0,0,0,${progress * 0.25}), transparent 65%)`,
                      }}
                    />
                  </div>

                  {/* Back face of turning sheet */}
                  <div
                    className="backface-hidden absolute inset-0 overflow-hidden"
                    style={{ transform: 'rotateY(180deg)' }}
                  >
                    {flip.direction === 'next'
                      ? renderPage(flip.toPage, 'left')
                      : renderPage(flip.toPage + 1, 'right')}
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          flip.direction === 'next'
                            ? `linear-gradient(to right, rgba(0,0,0,${(1 - progress) * 0.25}), transparent 65%)`
                            : `linear-gradient(to left, rgba(0,0,0,${(1 - progress) * 0.25}), transparent 65%)`,
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Single-page adaptive mode */
            <div ref={measureBoxRef} className="relative h-full w-full overflow-hidden">
              {renderPage(
                flip && flip.direction === 'next'
                  ? flip.toPage
                  : flip && flip.direction === 'prev'
                    ? flip.toPage
                    : currentPage,
                'single',
              )}

              {flip && (
                <div
                  className="preserve-3d pointer-events-none absolute inset-0 z-30"
                  style={{
                    transformOrigin: 'left center',
                    transform:
                      flip.direction === 'next'
                        ? `rotateY(${-progress * 115}deg)`
                        : `rotateY(${-(1 - progress) * 115}deg)`,
                    opacity:
                      flip.direction === 'next'
                        ? 1 - Math.max(0, (progress - 0.65) * 2.8)
                        : Math.min(1, progress * 2.2),
                  }}
                >
                  <div className="backface-hidden absolute inset-0 overflow-hidden shadow-2xl">
                    {renderPage(
                      flip.direction === 'next' ? flip.fromPage : flip.toPage,
                      'single',
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
