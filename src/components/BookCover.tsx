import type { BookRecord } from '../types/book';

interface BookCoverProps {
  book: BookRecord;
  size?: 'sm' | 'md' | 'lg';
}

export function BookCover({ book, size = 'md' }: BookCoverProps) {
  const sizeClasses =
    size === 'lg'
      ? 'w-32 h-46 sm:w-36 sm:h-52'
      : size === 'sm'
        ? 'w-14 h-20'
        : 'w-full aspect-[2/3]';

  if (book.coverDataUrl) {
    return (
      <div
        className={`relative overflow-hidden rounded-r-xl rounded-l-[4px] shadow-lg ring-1 ring-slate-900/10 ${sizeClasses}`}
      >
        <img
          src={book.coverDataUrl}
          alt={book.title}
          className="h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/35 via-white/25 to-transparent"
        />
        <span className="absolute top-2 right-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-900 uppercase shadow-sm backdrop-blur-sm">
          {book.format}
        </span>
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: book.coverAccent,
        backgroundImage:
          'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 50%, rgba(0,0,0,0.22) 100%)',
      }}
      className={`relative flex flex-col justify-between overflow-hidden rounded-r-xl rounded-l-[4px] p-4 text-white shadow-lg ring-1 ring-black/10 ${sizeClasses}`}
    >
      {/* Spine crease & subtle bright frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-3.5 bg-gradient-to-r from-black/30 via-white/25 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2 rounded-lg border border-white/25"
      />

      <div className="relative z-10 flex items-center justify-between pl-1">
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[9px] font-bold tracking-[0.16em] text-white uppercase backdrop-blur-xs">
          {book.format}
        </span>
        {book.isSample && (
          <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[9px] font-bold text-slate-900 shadow-xs">
            Sample
          </span>
        )}
      </div>

      <div className="relative z-10 my-auto pl-1.5">
        <h3
          className={`font-book-serif leading-snug font-bold text-white drop-shadow-xs line-clamp-4 ${
            size === 'lg' ? 'text-base' : size === 'sm' ? 'text-[10px]' : 'text-lg'
          }`}
        >
          {book.title}
        </h3>
      </div>

      <div className="relative z-10 border-t border-white/25 pt-2 pl-1.5">
        <p className="truncate text-xs font-medium text-white/90">
          {book.author}
        </p>
      </div>
    </div>
  );
}
