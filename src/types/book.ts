export type BookFormat = 'epub' | 'pdf' | 'txt' | 'md';

export type ReaderTheme = 'paper' | 'sepia' | 'night';

export type ReaderFont = 'serif' | 'sans' | 'mono';

export type SpreadMode = 'auto' | 'double' | 'single';

export interface BookmarkEntry {
  id: string;
  pageIndex: number;
  label: string;
  excerpt?: string;
  createdAt: number;
}

export interface ReadingLineMark {
  pageIndex: number;
  charOffset?: number;
  yRatio?: number;
  excerpt?: string;
  updatedAt: number;
}

export interface TocEntry {
  title: string;
  chapterIndex?: number;
  pageIndex?: number;
}

export type ParsedBlock =
  | {
      type: 'heading';
      level: 1 | 2 | 3;
      text: string;
      chapterIndex: number;
    }
  | {
      type: 'paragraph';
      text: string;
      isFirstInChapter?: boolean;
    }
  | {
      type: 'blockquote';
      text: string;
    }
  | {
      type: 'hr';
    }
  | {
      type: 'image';
      src: string;
      alt?: string;
    };

export interface ParsedChapter {
  title: string;
  blocks: ParsedBlock[];
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  fileName: string;
  fileSize: number;
  coverDataUrl?: string;
  coverAccent: string;
  addedAt: number;
  lastOpenedAt: number | null;
  totalPages: number;
  currentPage: number;
  progressRatio: number;
  bookmarks: BookmarkEntry[];
  lineMark?: ReadingLineMark;
  toc: TocEntry[];
  isSample?: boolean;
}

export interface BookContentRecord {
  id: string;
  format: BookFormat;
  buffer?: ArrayBuffer;
  chapters?: ParsedChapter[];
}

export interface ReaderSettings {
  darkMode: boolean;
  theme: ReaderTheme;
  fontFamily: ReaderFont;
  fontSize: number;
  lineHeight: number;
  pageTurnSound: boolean;
  spreadMode: SpreadMode;
}

export interface BookPageSlice {
  pageNumber: number; // 1-based for display
  chapterTitle: string;
  blocks: ParsedBlock[];
  charStart: number;
  charEnd: number;
}
