import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  findPageForProgressRatio,
  paginateChapters,
} from './paginator';
import { parseEpubFile, parseTextBook } from './parsers';
import { createPdfDocumentParams } from './pdfRenderer';
import { createSampleBook } from './sampleBooks';
import {
  deleteBook,
  getBook,
  getBookContent,
  listBooks,
  saveBook,
  saveLineMark,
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

  it('extracts text from XHTML EPUBs with self-closing tags, mixed text nodes, and prefixed OPF', async () => {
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
      <opf:package xmlns:opf="http://www.idpf.org/2007/opf" version="2.0">
        <opf:metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>Meditations</dc:title>
          <dc:creator>Marcus Aurelius</dc:creator>
        </opf:metadata>
        <opf:manifest>
          <opf:item id="ch1" href="Text/Book1.xhtml" media-type="application/xhtml+xml"/>
        </opf:manifest>
        <opf:spine>
          <opf:itemref idref="ch1"/>
        </opf:spine>
      </opf:package>`,
    );
    zip.file(
      'oebps/text/book1.xhtml',
      `<?xml version="1.0" encoding="utf-8"?>
      <html xmlns="http://www.w3.org/1999/xhtml">
        <head>
          <title/>
          <script type="text/javascript" src="unused.js"/>
        </head>
        <body>
          <div class="spacer"/>
          <h2>The First Book</h2>
          <a id="p1"/>From my grandfather <em>Verus</em> I learned good morals.<br/>
          <div><span class="num">II.</span> From the reputation of my father I learned modesty.</div>
        </body>
      </html>`,
    );

    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const { book, content } = await parseEpubFile(
      'meditations.epub',
      buffer.byteLength,
      buffer,
    );

    expect(book.title).toBe('Meditations');
    expect(book.author).toBe('Marcus Aurelius');
    expect(content.chapters).toHaveLength(1);

    const blocks = content.chapters?.[0].blocks ?? [];
    expect(blocks.map((b) => (b.type === 'paragraph' || b.type === 'heading' ? b.text : ''))).toEqual([
      'The First Book',
      'From my grandfather Verus I learned good morals.',
      'II. From the reputation of my father I learned modesty.',
    ]);
  });

  it('includes PDF.js cMap, standard font, wasm, and icc asset URLs over HTTP origins', () => {
    const params = createPdfDocumentParams(
      new ArrayBuffer(8),
      'http://localhost:5173/',
    );
    expect(params.cMapUrl).toBe('http://localhost:5173/pdfjs/cmaps/');
    expect(params.cMapPacked).toBe(true);
    expect(params.standardFontDataUrl).toBe(
      'http://localhost:5173/pdfjs/standard_fonts/',
    );
    expect(params.wasmUrl).toBe('http://localhost:5173/pdfjs/wasm/');
    expect(params.iccUrl).toBe('http://localhost:5173/pdfjs/iccs/');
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

    const withLineMark = await saveLineMark(sample.book.id, {
      pageIndex: 6,
      charOffset: 420,
      excerpt: 'Curiouser and curiouser!',
      updatedAt: Date.now(),
    });
    expect(withLineMark?.lineMark?.charOffset).toBe(420);
    expect(withLineMark?.lineMark?.excerpt).toBe('Curiouser and curiouser!');

    const clearedLineMark = await saveLineMark(sample.book.id, null);
    expect(clearedLineMark?.lineMark).toBeUndefined();

    await deleteBook(sample.book.id);
    const afterDelete = await getBook(sample.book.id);
    expect(afterDelete).toBeUndefined();
  });
});
