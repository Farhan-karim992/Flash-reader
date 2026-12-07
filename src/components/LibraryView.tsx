import { useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Clock,
  Download,
  FileUp,
  Moon,
  Search,
  Share,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import type { BookRecord } from '../types/book';
import { usePwaInstall } from '../lib/pwa';
import { DARK_UI_THEME, GREY_UI_THEME } from '../lib/themes';
import { BookCover } from './BookCover';

interface LibraryViewProps {
  books: BookRecord[];
  isImporting: boolean;
  importError: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onDismissError: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onRestoreSample: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return 'Not opened yet';
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function progressPercentage(book: BookRecord): number {
  if (book.totalPages <= 1) return book.lastOpenedAt ? 100 : 0;
  if (book.progressRatio > 0) {
    return Math.min(100, Math.max(1, Math.round(book.progressRatio * 100)));
  }
  if (book.currentPage <= 0) return 0;
  return Math.min(
    100,
    Math.round((book.currentPage / Math.max(1, book.totalPages - 1)) * 100),
  );
}

export function LibraryView({
  books,
  isImporting,
  importError,
  darkMode,
  onToggleDarkMode,
  onDismissError,
  onUploadFiles,
  onOpenBook,
  onDeleteBook,
  onRestoreSample,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showIosTip, setShowIosTip] = useState(false);
  const {
    canInstall,
    isIosInstallable,
    isOnline,
    promptInstall,
  } = usePwaInstall();

  const theme = darkMode ? DARK_UI_THEME : GREY_UI_THEME;
  const recentBook = books.find((b) => b.lastOpenedAt !== null) ?? null;

  const filteredBooks = books.filter((book) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      book.title.toLowerCase().includes(q) ||
      book.author.toLowerCase().includes(q) ||
      book.format.toLowerCase().includes(q)
    );
  });

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      style={{ background: theme.canvasBg }}
      className={`relative min-h-screen overflow-x-hidden ${darkMode ? 'text-stone-100' : 'text-slate-900'
        }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".epub,.pdf,.txt,.md,.markdown"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-md ${darkMode ? 'bg-stone-950/80' : 'bg-slate-900/55'
            }`}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <div
            style={{
              backgroundColor: darkMode ? '#1c1917' : theme.cardBg,
              borderColor: darkMode ? '#f59e0b' : theme.accentBg,
            }}
            className="flex max-w-md flex-col items-center rounded-3xl border-2 border-dashed px-10 py-12 text-center shadow-2xl"
          >
            <div
              style={{ backgroundColor: theme.accentBg }}
              className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl text-white shadow-lg"
            >
              <FileUp className="h-8 w-8" />
            </div>
            <h2
              className={`font-book-serif text-2xl font-bold ${darkMode ? 'text-amber-50' : 'text-slate-900'
                }`}
            >
              Drop books onto your shelf
            </h2>
            <p
              className={`mt-2 text-sm ${darkMode ? 'text-stone-400' : 'text-slate-600'
                }`}
            >
              Supports EPUB, PDF, TXT, and Markdown files. Stored privately in
              your browser library.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <header
        style={{
          backgroundColor: theme.headerBg,
          borderColor: darkMode ? 'rgba(41, 37, 36, 0.85)' : theme.borderColor,
        }}
        className="sticky top-0 z-30 border-b backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-md ${darkMode
                ? 'bg-gradient-to-br from-amber-600 to-amber-800 shadow-amber-950/50'
                : 'bg-gradient-to-br from-orange-500 to-amber-500 shadow-orange-500/25'
                }`}
            >
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1
                  className={`font-book-serif text-xl font-bold tracking-tight ${darkMode ? 'text-amber-50' : 'text-slate-900'
                    }`}
                >
                  flash-Reader
                </h1>
                {!isOnline && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${darkMode
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-amber-200 text-amber-900'
                      }`}
                  >
                    <WifiOff className="h-3 w-3" />
                    Offline
                  </span>
                )}
              </div>
              <p
                className={`text-xs font-medium ${darkMode ? 'text-stone-400' : 'text-slate-600'
                  }`}
              >
                Personal Library
              </p>
            </div>
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5 sm:max-w-xl">
            <div className="relative min-w-[160px] flex-1">
              <Search
                className={`pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 ${darkMode ? 'text-stone-500' : 'text-slate-500'
                  }`}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, author, format..."
                style={
                  darkMode
                    ? undefined
                    : {
                      backgroundColor: theme.cardBg,
                      borderColor: theme.borderColor,
                    }
                }
                className={`w-full rounded-xl border py-2 pr-3 pl-9 text-sm focus:outline-none ${darkMode
                  ? 'border-stone-700/70 bg-stone-900/80 text-stone-100 placeholder:text-stone-500 focus:border-amber-500/70'
                  : 'text-slate-900 placeholder:text-slate-500 focus:ring-2 focus:ring-slate-900/20'
                  }`}
              />
            </div>

            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Switch to Grey mode' : 'Switch to Dark mode'}
              style={
                darkMode
                  ? undefined
                  : {
                    backgroundColor: theme.surfaceBg,
                    borderColor: theme.borderColor,
                  }
              }
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition ${darkMode
                ? 'border-stone-700 bg-stone-800/80 text-amber-300 hover:bg-stone-800'
                : 'text-slate-900 hover:opacity-90'
                }`}
            >
              {darkMode ? (
                <>
                  <Sun className="h-4 w-4" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-orange-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                style={
                  darkMode
                    ? undefined
                    : {
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition ${darkMode
                  ? 'border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'text-slate-900 hover:opacity-90'
                  }`}
              >
                <Download
                  style={darkMode ? undefined : { color: theme.accentText }}
                  className="h-4 w-4"
                />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}

            {isIosInstallable && (
              <button
                type="button"
                onClick={() => setShowIosTip((prev) => !prev)}
                style={
                  darkMode
                    ? undefined
                    : {
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition ${darkMode
                  ? 'border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'text-slate-900 hover:opacity-90'
                  }`}
              >
                <Download className="h-4 w-4" />
                <span>Install</span>
              </button>
            )}

            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              style={{ backgroundColor: theme.accentBg }}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:opacity-90 disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              <span>{isImporting ? 'Importing...' : 'Upload Book'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 py-8 sm:px-8">
        {/* iOS Safari Install Guide */}
        {showIosTip && (
          <div
            className={`mb-6 flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm shadow-sm ${darkMode
              ? 'border-amber-500/30 bg-amber-950/40 text-amber-100'
              : 'border-slate-700/20 bg-[#E5E9ED] text-slate-900'
              }`}
          >
            <span className="flex items-center gap-2">
              <Share
                style={{ color: theme.accentText }}
                className="h-4 w-4 shrink-0"
              />
              <span>
                To install flash-Reader on iPhone/iPad for offline reading, tap{' '}
                <strong>Share</strong> in Safari and select{' '}
                <strong>Add to Home Screen</strong>.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowIosTip(false)}
              className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold hover:bg-black/10"
            >
              Got it
            </button>
          </div>
        )}

        {/* Error alert */}
        {importError && (
          <div
            className={`mb-6 flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm shadow-sm ${darkMode
              ? 'border-red-500/30 bg-red-950/40 text-red-200'
              : 'border-rose-300 bg-rose-100 text-rose-900'
              }`}
          >
            <span>{importError}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold hover:bg-black/10"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Continue Reading Hero */}
        {recentBook && !searchQuery && (
          <section className="mb-10">
            <div
              style={{
                background: theme.heroBg,
                borderColor: theme.borderColor,
              }}
              className="relative overflow-hidden rounded-3xl border p-6 shadow-2xl sm:p-8"
            >
              <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={() => onOpenBook(recentBook.id)}
                  className="shrink-0 cursor-pointer transition-transform duration-300 hover:-translate-y-1.5"
                >
                  <BookCover book={recentBook} size="lg" />
                </button>

                <div className="flex-1 space-y-3">
                  <div
                    style={
                      darkMode
                        ? undefined
                        : {
                          backgroundColor: theme.surfaceBg,
                          color: theme.accentText,
                        }
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${darkMode ? 'bg-amber-500/15 text-amber-300' : ''
                      }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      Continue Reading • {formatRelativeTime(recentBook.lastOpenedAt)}
                    </span>
                  </div>

                  <div>
                    <h2
                      className={`font-book-serif text-2xl font-bold sm:text-3xl ${darkMode ? 'text-amber-50' : 'text-slate-900'
                        }`}
                    >
                      {recentBook.title}
                    </h2>
                    <p
                      className={`mt-1 text-sm font-medium ${darkMode ? 'text-stone-400' : 'text-slate-600'
                        }`}
                    >
                      by {recentBook.author}
                    </p>
                  </div>

                  <div className="max-w-md space-y-1.5 pt-1">
                    <div
                      className={`flex items-center justify-between text-xs ${darkMode ? 'text-stone-300' : 'text-slate-700'
                        }`}
                    >
                      <span>
                        Page {recentBook.currentPage + 1} of{' '}
                        {recentBook.totalPages}
                      </span>
                      <span
                        style={{ color: theme.accentText }}
                        className="font-bold"
                      >
                        {progressPercentage(recentBook)}% complete
                      </span>
                    </div>
                    <div
                      className={`h-2.5 overflow-hidden rounded-full ${darkMode ? 'bg-stone-800' : 'bg-slate-900/15'
                        }`}
                    >
                      <div
                        className={`h-full rounded-full transition-all ${darkMode
                          ? 'bg-gradient-to-r from-amber-600 to-amber-400'
                          : ''
                          }`}
                        style={{
                          width: `${progressPercentage(recentBook)}%`,
                          backgroundColor: darkMode ? undefined : theme.accentBg,
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => onOpenBook(recentBook.id)}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-md transition ${darkMode
                        ? 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                        : 'bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-600 hover:to-amber-600'
                        }`}
                    >
                      <BookOpen className="h-4 w-4" />
                      <span>Resume from Page {recentBook.currentPage + 1}</span>
                    </button>

                    {recentBook.bookmarks.length > 0 && (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${darkMode
                          ? 'border-stone-700/80 bg-stone-900/50 text-stone-300'
                          : 'border-slate-700/20 bg-[#D8DEE4] text-slate-800'
                          }`}
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 ${darkMode ? 'text-amber-400' : 'text-rose-600'
                            }`}
                        />
                        {recentBook.bookmarks.length} bookmark
                        {recentBook.bookmarks.length > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Library Header + Drop Hint */}
        <section>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2
                className={`font-book-serif text-2xl font-bold ${darkMode ? 'text-amber-50' : 'text-slate-900'
                  }`}
              >
                Your Bookshelf
              </h2>
            </div>

            {books.length > 0 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={
                  darkMode
                    ? undefined
                    : {
                      backgroundColor: theme.cardBg,
                      borderColor: theme.borderColor,
                    }
                }
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${darkMode
                  ? 'text-amber-400 hover:text-amber-300'
                  : 'border text-slate-800 shadow-sm hover:opacity-90'
                  }`}
              >
                + Add files or drag &amp; drop anywhere
              </button>
            )}
          </div>

          {/* Empty state */}
          {filteredBooks.length === 0 ? (
            <div
              style={
                darkMode
                  ? undefined
                  : {
                    backgroundColor: theme.cardBg,
                    borderColor: theme.borderColor,
                  }
              }
              className={`flex flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-16 text-center shadow-lg ${darkMode
                ? 'border-stone-700/80 bg-stone-900/40'
                : ''
                }`}
            >
              <div
                className={`mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${darkMode
                  ? 'bg-stone-800 text-amber-400'
                  : 'bg-[#D8DEE4] text-[#0369A1]'
                  }`}
              >
                <BookOpen className="h-8 w-8" />
              </div>
              <h3
                className={`font-book-serif text-xl font-bold ${darkMode ? 'text-amber-50' : 'text-slate-900'
                  }`}
              >
                {searchQuery
                  ? 'No matching books found'
                  : 'Your bookshelf is empty'}
              </h3>
              <p
                className={`mt-2 max-w-md text-sm ${darkMode ? 'text-stone-400' : 'text-slate-600'
                  }`}
              >
                {searchQuery
                  ? 'Try clearing your search filter or upload a new book.'
                  : 'Upload an EPUB, PDF, TXT, or Markdown book from your device. flash-Reader stores it locally and remembers the exact page you stopped on.'}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{ backgroundColor: theme.accentBg }}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:opacity-90"
                >
                  <Upload className="h-4 w-4" />
                  <span>Choose Book File</span>
                </button>
                {!searchQuery && (
                  <button
                    type="button"
                    onClick={onRestoreSample}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${darkMode
                      ? 'border-stone-700 bg-stone-800/80 text-stone-200 hover:bg-stone-800'
                      : 'border-slate-700/20 bg-[#D8DEE4] text-slate-800 hover:opacity-90'
                      }`}
                  >
                    <Sparkles
                      style={{ color: theme.accentText }}
                      className="h-4 w-4"
                    />
                    <span>Load Sample Classic</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredBooks.map((book) => {
                const pct = progressPercentage(book);
                const isConfirmingDelete = confirmDeleteId === book.id;
                return (
                  <div
                    key={book.id}
                    style={
                      darkMode
                        ? undefined
                        : {
                          backgroundColor: theme.cardBg,
                          borderColor: theme.borderColor,
                        }
                    }
                    className={`group flex flex-col rounded-2xl border p-3 shadow-md transition-all duration-200 hover:-translate-y-1 hover:shadow-xl ${darkMode
                      ? 'border-stone-800/80 bg-stone-900/45 hover:border-amber-500/35 hover:bg-stone-900/80'
                      : ''
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenBook(book.id)}
                      className="relative w-full cursor-pointer text-left transition-transform duration-300 group-hover:scale-[1.02]"
                    >
                      <BookCover book={book} />
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-r-xl bg-black/0 opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100">
                        <span
                          className={`rounded-full px-3.5 py-1.5 text-xs font-bold shadow-lg ${darkMode
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-orange-500 text-white'
                            }`}
                        >
                          {pct > 0 ? 'Resume' : 'Open Book'}
                        </span>
                      </div>
                    </button>

                    <div className="mt-3 flex flex-1 flex-col justify-between gap-2">
                      <div>
                        <h3
                          title={book.title}
                          className={`font-book-serif line-clamp-2 text-sm font-bold ${darkMode ? 'text-stone-100' : 'text-slate-900'
                            }`}
                        >
                          {book.title}
                        </h3>
                        <p
                          className={`mt-0.5 truncate text-xs ${darkMode ? 'text-stone-400' : 'text-slate-600'
                            }`}
                        >
                          {book.author}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div
                          className={`h-1.5 overflow-hidden rounded-full ${darkMode ? 'bg-stone-800' : 'bg-slate-900/15'
                            }`}
                        >
                          <div
                            className={`h-full rounded-full transition-all ${darkMode ? 'bg-amber-500' : ''
                              }`}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: darkMode ? undefined : theme.accentBg,
                            }}
                          />
                        </div>

                        <div
                          className={`flex items-center justify-between text-[11px] ${darkMode ? 'text-stone-400' : 'text-slate-600'
                            }`}
                        >
                          <span>
                            {pct > 0
                              ? `P. ${book.currentPage + 1}/${book.totalPages} (${pct}%)`
                              : `${book.totalPages} pages • ${formatBytes(book.fileSize)}`}
                          </span>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteBook(book.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="cursor-pointer rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-500"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="cursor-pointer rounded px-1 py-0.5 text-[10px] opacity-75 hover:opacity-100"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Remove from library"
                              onClick={() => setConfirmDeleteId(book.id)}
                              className={`cursor-pointer rounded p-1 opacity-75 transition group-hover:opacity-100 ${darkMode
                                ? 'text-stone-500 hover:bg-stone-800 hover:text-red-400'
                                : 'text-slate-500 hover:bg-rose-600/15 hover:text-rose-700'
                                }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
