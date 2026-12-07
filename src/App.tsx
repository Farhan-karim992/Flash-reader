import { useCallback, useEffect, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import type {
  BookContentRecord,
  BookRecord,
  ReaderSettings,
} from './types/book';
import { parseUploadedBook } from './lib/parsers';
import { createSampleBook } from './lib/sampleBooks';
import {
  deleteBook,
  getBookContent,
  hasSeededSample,
  listBooks,
  loadReaderSettings,
  markSampleSeeded,
  saveBook,
  saveReaderSettings,
} from './lib/storage';
import { BookReader } from './components/BookReader';
import { LibraryView } from './components/LibraryView';
import { DARK_UI_THEME, GREY_UI_THEME } from './lib/themes';

function readHashBookId(): string | null {
  const hash = window.location.hash;
  if (hash.startsWith('#book=')) {
    return decodeURIComponent(hash.slice(6));
  }
  return null;
}

export function App() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [recentUpload, setRecentUpload] = useState<BookRecord | null>(null);

  const [activeBook, setActiveBook] = useState<{
    book: BookRecord;
    content: BookContentRecord;
  } | null>(null);

  const [settings, setSettings] = useState<ReaderSettings>(() =>
    loadReaderSettings(),
  );

  const handleOpenBook = useCallback(async (bookId: string) => {
    const [all, content] = await Promise.all([
      listBooks(),
      getBookContent(bookId),
    ]);
    const found = all.find((b) => b.id === bookId);
    if (!found || !content) {
      window.location.hash = '';
      setImportError('Book content could not be loaded from local storage.');
      return;
    }
    window.location.hash = `book=${encodeURIComponent(bookId)}`;
    setRecentUpload(null);
    setActiveBook({ book: found, content });
  }, []);

  // Initial load from IndexedDB + first-visit sample book seeding
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      try {
        let existing = await listBooks();
        if (existing.length === 0 && !hasSeededSample()) {
          const sample = createSampleBook();
          await saveBook(sample.book, sample.content);
          markSampleSeeded();
          existing = await listBooks();
        }
        if (!mounted) return;
        setBooks(existing);

        const hashId = readHashBookId();
        if (hashId) {
          await handleOpenBook(hashId);
        }
      } catch (err) {
        if (mounted) {
          setImportError(
            err instanceof Error
              ? err.message
              : 'Failed to load your local book library.',
          );
        }
      } finally {
        if (mounted) setIsLoadingLibrary(false);
      }
    };

    void init();

    const onHashChange = () => {
      const id = readHashBookId();
      if (!id) {
        setActiveBook(null);
      } else {
        void handleOpenBook(id);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      mounted = false;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [handleOpenBook]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setIsImporting(true);
    setImportError(null);

    try {
      let lastAdded: BookRecord | null = null;
      for (const file of files) {
        const parsed = await parseUploadedBook(file);
        await saveBook(parsed.book, parsed.content);
        lastAdded = parsed.book;
      }
      const updated = await listBooks();
      setBooks(updated);
      if (lastAdded) {
        setRecentUpload(lastAdded);
      }
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Could not import the selected book file.',
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    await deleteBook(bookId);
    const updated = await listBooks();
    setBooks(updated);
    if (recentUpload?.id === bookId) {
      setRecentUpload(null);
    }
  };

  const handleRestoreSample = async () => {
    const sample = createSampleBook();
    await saveBook(sample.book, sample.content);
    const updated = await listBooks();
    setBooks(updated);
  };

  const handleUpdateSettings = (next: ReaderSettings) => {
    setSettings(next);
    saveReaderSettings(next);
  };

  const handleBookUpdated = useCallback((updated: BookRecord) => {
    setBooks((prev) =>
      prev
        .map((b) => (b.id === updated.id ? updated : b))
        .sort(
          (a, b) =>
            (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt),
        ),
    );
    setActiveBook((prev) =>
      prev && prev.book.id === updated.id ? { ...prev, book: updated } : prev,
    );
  }, []);

  const handleBackToLibrary = async () => {
    window.location.hash = '';
    setActiveBook(null);
    const updated = await listBooks();
    setBooks(updated);
  };

  const appTheme = settings.darkMode ? DARK_UI_THEME : GREY_UI_THEME;

  if (isLoadingLibrary) {
    return (
      <div
        style={{ background: appTheme.canvasBg }}
        className={`flex min-h-dvh flex-col items-center justify-center gap-3 ${
          settings.darkMode ? 'text-stone-300' : 'text-slate-700'
        }`}
      >
        <BookOpen
          className={`h-9 w-9 animate-pulse ${
            settings.darkMode ? 'text-amber-400' : 'text-orange-500'
          }`}
        />
        <p className="font-book-serif text-sm font-medium">
          Opening your bookshelf...
        </p>
      </div>
    );
  }

  if (activeBook) {
    return (
      <BookReader
        key={activeBook.book.id}
        book={activeBook.book}
        content={activeBook.content}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onBookUpdated={handleBookUpdated}
        onBackToLibrary={handleBackToLibrary}
      />
    );
  }

  return (
    <>
      <LibraryView
        books={books}
        isImporting={isImporting}
        importError={importError}
        darkMode={settings.darkMode}
        onToggleDarkMode={() =>
          handleUpdateSettings({ ...settings, darkMode: !settings.darkMode })
        }
        onDismissError={() => setImportError(null)}
        onUploadFiles={handleUploadFiles}
        onOpenBook={handleOpenBook}
        onDeleteBook={handleDeleteBook}
        onRestoreSample={handleRestoreSample}
      />

      {/* Upload Confirmation Toast */}
      {recentUpload && (
        <div
          style={
            settings.darkMode
              ? undefined
              : {
                  backgroundColor: appTheme.cardBg,
                  borderColor: appTheme.borderColor,
                }
          }
          className={`fixed right-3 bottom-3 left-3 z-50 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-md sm:right-5 sm:bottom-5 sm:left-auto sm:gap-4 ${
            settings.darkMode
              ? 'border-amber-500/30 bg-stone-900/95 text-stone-100'
              : 'text-slate-900'
          }`}
        >
          <div className="min-w-0">
            <p
              style={{ color: appTheme.accentText }}
              className="text-xs font-semibold"
            >
              Added to your library
            </p>
            <p className="max-w-[220px] truncate font-book-serif font-bold">
              {recentUpload.title}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleOpenBook(recentUpload.id)}
            className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold shadow-sm transition ${
              settings.darkMode
                ? 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                : 'bg-orange-500 text-white hover:bg-orange-600'
            }`}
          >
            Open Book
          </button>
          <button
            type="button"
            onClick={() => setRecentUpload(null)}
            className={`cursor-pointer rounded p-1 ${
              settings.darkMode
                ? 'text-stone-400 hover:bg-stone-800 hover:text-white'
                : 'text-slate-500 hover:bg-black/10 hover:text-slate-900'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}

export default App;
