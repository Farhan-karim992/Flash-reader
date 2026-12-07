import type { BookPageSlice, ReaderSettings } from '../types/book';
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
  settings: ReaderSettings;
  isEndpaper?: boolean;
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
  settings,
  isEndpaper = false,
}: BookPageSurfaceProps) {
  const palette = THEME_PALETTES[settings.theme];
  const fontClass =
    settings.fontFamily === 'sans'
      ? 'font-book-sans'
      : settings.fontFamily === 'mono'
        ? 'font-book-mono'
        : 'font-book-serif';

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
          ? 'px-2 py-2 sm:px-4 sm:py-3'
          : 'px-7 py-5 sm:px-12 sm:py-6 md:px-14'
      }`}
    >
      {/* Silk Bookmark Ribbon */}
      {isBookmarked && (
        <div
          aria-label="Bookmarked page"
          className="pointer-events-none absolute top-0 right-7 z-20 flex flex-col items-center drop-shadow-md"
        >
          <div
            className="h-11 w-4 bg-gradient-to-b from-red-700 via-red-600 to-red-700"
            style={{
              clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)',
            }}
          />
        </div>
      )}

      {/* Running Header */}
      {!isPdf && (
        <div
          style={{ color: palette.mutedText }}
          className="mb-3 flex shrink-0 items-center justify-between text-xs tracking-wider uppercase select-none"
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
          <div className="flex h-full w-full items-center justify-center">
            {pdfImageUrl ? (
              <img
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
          </div>
        ) : (
          <div
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
            }}
            className={`${fontClass} h-full overflow-hidden`}
          >
            {slice?.blocks.map((block, idx) => {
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
                    style={{ ...sizeStyle, color: palette.heading }}
                    className={`font-semibold leading-snug tracking-tight ${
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
                    style={{
                      borderColor: palette.quoteBorder,
                      color: palette.quoteText,
                    }}
                    className="my-3 border-l-2 pl-4 italic"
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
                    className="my-4 text-center text-xs tracking-[0.5em] select-none"
                  >
                    ✦ ✦ ✦
                  </div>
                );
              }

              if (block.type === 'image') {
                return (
                  <div key={idx} className="my-3 flex justify-center">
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
                  style={{
                    marginBottom: `${Math.round(settings.fontSize * 0.72)}px`,
                  }}
                  className={`text-justify hyphens-auto ${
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

      {/* Running Footer */}
      <div
        style={{ color: palette.mutedText }}
        className={`${isPdf ? 'mt-1' : 'mt-3'} flex shrink-0 items-center justify-center text-xs tabular-nums select-none`}
      >
        <span>{pageIndex + 1}</span>
      </div>
    </div>
  );
}
