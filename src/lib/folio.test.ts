import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  findPageForProgressRatio,
  paginateChapters,
} from './paginator';
import { parseEpubFile, parseTextBook } from './parsers';
import { createSampleBook } from './sampleBooks';
import {
  deleteBook,
  getBook,
  getBookContent,
  listBooks,
  saveBook,
  saveReadingProgress,
  toggleBookmark,
} from './storage';

describe('Book Parsers', () => {
  it('parses Markdown books into chapters and TOC entries', () => {
    const md = [
      '# The Starlight Almanac',
      '',
      'Opening paragraph under chapter one.',
      '',
      '## Chapter Two: Orbits',
      '',
      '> Gravity is patient.',
      '',
      'Final paragraph in chapter two.',
    ].join('\n');

    const { book, content } = parseTextBook(
      'starlight.md',
      md.length,
      md,
      'md',
    );

    expect(book.title).toBe('The Starlight Almanac');
    expect(book.format).toBe('md');
    expect(content.chapters).toHaveLength(2);
    expect(book.toc.map((t) => t.title)).toEqual([
      'The Starlight Almanac',
      'Chapter Two: Orbits',
    ]);
  });

  it('parses a valid EPUB archive from ZIP bytes', async () => {
    const zip = new JSZip();
    zip.file(
      'META-INF/container.xml',
      `<?xml version="1.0"?>
      <container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <rootfiles>
          <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
        </rootfiles>
      </container>`,
    );
    zip.file(
      'OEBPS/content.opf',
      `<?xml version="1.0" encoding="utf-8"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="2.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>Test EPUB Novel</dc:title>
          <dc:creator>Ada Lovelace</dc:creator>
        </metadata>
        <manifest>
          <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
        </manifest>
        <spine>
          <itemref idref="ch1"/>
        </spine>
      </package>`,
    );
    zip.file(
      'OEBPS/ch1.xhtml',
      `<html><body><h1>Prologue</h1><p>First sentence in the archive.</p></body></html>`,
    );

    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const { book, content } = await parseEpubFile(
      'novel.epub',
      buffer.byteLength,
      buffer,
    );

    expect(book.title).toBe('Test EPUB Novel');
    expect(book.author).toBe('Ada Lovelace');
    expect(content.chapters).toHaveLength(1);
    expect(content.chapters?.[0].title).toBe('Prologue');
  });
});

describe('Pagination & Resume Mapping', () => {
  it('paginates sample chapters across multiple pages and maps progress ratio accurately', () => {
    const { content } = createSampleBook();
    const result = paginateChapters(content.chapters ?? [], {
      contentWidth: 360,
      contentHeight: 440,
      fontSize: 17,
      lineHeight: 1.65,
      fontFamily: 'serif',
    });

    expect(result.pages.length).toBeGreaterThanOrEqual(4);
    expect(findPageForProgressRatio(result.pages, result.totalChars, 0)).toBe(0);

    const midPage = findPageForProgressRatio(
      result.pages,
      result.totalChars,
      0.5,
    );
    expect(midPage).toBeGreaterThan(0);
    expect(midPage).toBeLessThan(result.pages.length - 1);
  });
});

describe('IndexedDB Library Storage & Progress Persistence', () => {
  it('stores books, saves exact resume page, toggles bookmarks, and deletes cleanly', async () => {
    const sample = createSampleBook();
    await saveBook(sample.book, sample.content);

    const fetched = await getBook(sample.book.id);
    const fetchedContent = await getBookContent(sample.book.id);
    expect(fetched?.title).toBe("Alice's Adventures in Wonderland");
    expect(fetchedContent?.chapters?.length).toBe(3);

    const updated = await saveReadingProgress(sample.book.id, 6, 12, 0.55);
    expect(updated?.currentPage).toBe(6);
    expect(updated?.progressRatio).toBeCloseTo(0.55, 2);
    expect(updated?.lastOpenedAt).not.toBeNull();

    const bookmarked = await toggleBookmark(
      sample.book.id,
      6,
      'Chapter II (Page 7)',
      'Sample excerpt',
    );
    expect(bookmarked?.bookmarks).toHaveLength(1);
    expect(bookmarked?.bookmarks[0].pageIndex).toBe(6);

    const booksList = await listBooks();
    expect(booksList.some((b) => b.id === sample.book.id)).toBe(true);

    await deleteBook(sample.book.id);
    const afterDelete = await getBook(sample.book.id);
    expect(afterDelete).toBeUndefined();
  });
});
