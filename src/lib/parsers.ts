import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  BookContentRecord,
  BookFormat,
  BookRecord,
  ParsedBlock,
  ParsedChapter,
  TocEntry,
} from '../types/book';
import { createPdfDocumentParams } from './pdfRenderer';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const COVER_ACCENTS = [
  '#FF5A36', // coral sunset
  '#2563EB', // electric cobalt
  '#059669', // emerald mint
  '#DB2777', // berry magenta
  '#7C3AED', // vivid violet
  '#EA580C', // tangerine amber
  '#0D9488', // ocean teal
  '#E11D48', // crimson rose
];

export function pickCoverAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return COVER_ACCENTS[Math.abs(hash) % COVER_ACCENTS.length];
}

export function detectFormat(fileName: string): BookFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  return null;
}

function cleanFileTitle(fileName: string): { title: string; author: string } {
  const base = fileName.replace(/\.(epub|pdf|txt|markdown|md)$/i, '').trim();
  const dashSplit = base.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    return {
      title: dashSplit[0].trim() || base,
      author: dashSplit.slice(1).join(' — ').trim() || 'Unknown Author',
    };
  }
  return {
    title: base.replace(/[_]+/g, ' ') || 'Untitled Book',
    author: 'Local Library',
  };
}

function resolveZipPath(baseDir: string, relativePath: string): string {
  const cleanRel = decodeURIComponent(relativePath.split('#')[0].split('?')[0]);
  if (cleanRel.startsWith('/')) {
    return cleanRel.slice(1);
  }
  const stack = baseDir ? baseDir.split('/').filter(Boolean) : [];
  for (const part of cleanRel.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

function mimeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function findZipFile(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const normalized = targetPath.replace(/\\/g, '/').replace(/^\.?\//, '');
  const exact = zip.file(normalized);
  if (exact) return exact;

  const lowerTarget = normalized.toLowerCase();
  for (const [entryPath, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const normalizedEntry = entryPath.replace(/\\/g, '/').replace(/^\.?\//, '');
    if (normalizedEntry.toLowerCase() === lowerTarget) {
      return entry;
    }
  }
  return null;
}

function findElementsByLocalName(
  root: Document | Element,
  localName: string,
): Element[] {
  const nsMatches = Array.from(root.getElementsByTagNameNS('*', localName));
  if (nsMatches.length > 0) return nsMatches;
  return Array.from(root.getElementsByTagName(localName));
}

function parseMarkupDocument(
  parser: DOMParser,
  rawMarkup: string,
  mediaType?: string,
): Document {
  const trimmed = rawMarkup.trimStart();
  const looksLikeXhtml =
    Boolean(mediaType && mediaType.toLowerCase().includes('xhtml')) ||
    trimmed.startsWith('<?xml') ||
    rawMarkup.includes('xmlns="http://www.w3.org/1999/xhtml"');

  if (looksLikeXhtml) {
    const xhtmlDoc = parser.parseFromString(rawMarkup, 'application/xhtml+xml');
    const hasParserError =
      xhtmlDoc.getElementsByTagName('parsererror').length > 0;
    if (!hasParserError && xhtmlDoc.documentElement) {
      return xhtmlDoc;
    }
  }

  return parser.parseFromString(rawMarkup, 'text/html');
}

async function extractImageDataUrl(
  zip: JSZip,
  path: string,
): Promise<string | undefined> {
  const entry = findZipFile(zip, path);
  if (!entry) return undefined;
  const buf = await entry.async('arraybuffer');
  const mime = mimeFromPath(path);
  const b64 = arrayBufferToBase64(buf);
  return `data:${mime};base64,${b64}`;
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

const IGNORED_HTML_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'head',
  'title',
  'meta',
  'link',
]);

const INLINE_HTML_TAGS = new Set([
  'span',
  'a',
  'em',
  'i',
  'strong',
  'b',
  'u',
  's',
  'small',
  'big',
  'sub',
  'sup',
  'abbr',
  'cite',
  'code',
  'dfn',
  'kbd',
  'mark',
  'q',
  'samp',
  'time',
  'var',
  'font',
  'ruby',
  'rt',
  'rp',
  'bdo',
  'bdi',
  'wbr',
  'ins',
  'del',
  'label',
]);

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const PARAGRAPH_TAGS = new Set(['p', 'li', 'pre', 'dt', 'dd', 'figcaption']);

function getElementTagName(node: Element): string {
  return (node.localName || node.tagName).toLowerCase();
}

function getImageSourceAttr(node: Element): string | null {
  return (
    node.getAttribute('src') ||
    node.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
    node.getAttribute('xlink:href') ||
    node.getAttribute('href')
  );
}

async function extractBlocksFromDocument(
  doc: Document,
  zip: JSZip,
  chapterDir: string,
  chapterIndex: number,
): Promise<ParsedBlock[]> {
  const blocks: ParsedBlock[] = [];
  const root =
    doc.body ?? findElementsByLocalName(doc, 'body')[0] ?? doc.documentElement;
  if (!root) return blocks;

  let firstParagraphSeen = false;

  const pushParagraph = (rawText: string) => {
    const text = normalizeWhitespace(rawText);
    if (!text) return;
    blocks.push({
      type: 'paragraph',
      text,
      isFirstInChapter: !firstParagraphSeen,
    });
    firstParagraphSeen = true;
  };

  const pushImageElement = async (imgNode: Element) => {
    const srcAttr = getImageSourceAttr(imgNode);
    if (!srcAttr) return;
    if (srcAttr.startsWith('data:')) {
      blocks.push({
        type: 'image',
        src: srcAttr,
        alt: imgNode.getAttribute('alt') ?? undefined,
      });
      return;
    }
    if (srcAttr.startsWith('http://') || srcAttr.startsWith('https://')) {
      return;
    }
    const resolved = resolveZipPath(chapterDir, srcAttr);
    const dataUrl = await extractImageDataUrl(zip, resolved);
    if (dataUrl) {
      blocks.push({
        type: 'image',
        src: dataUrl,
        alt: imgNode.getAttribute('alt') ?? undefined,
      });
    }
  };

  const extractImagesInside = async (node: Element) => {
    const imgs = [
      ...findElementsByLocalName(node, 'img'),
      ...findElementsByLocalName(node, 'image'),
    ];
    for (const img of imgs) {
      await pushImageElement(img);
    }
  };

  const hasNonInlineDescendant = (node: Element): boolean => {
    for (const child of Array.from(node.children)) {
      const childTag = getElementTagName(child);
      if (childTag === 'br' || !INLINE_HTML_TAGS.has(childTag)) {
        return true;
      }
      if (hasNonInlineDescendant(child)) {
        return true;
      }
    }
    return false;
  };

  async function walkContainer(node: Element): Promise<void> {
    let inlineParts: string[] = [];

    const flushInline = () => {
      if (inlineParts.length === 0) return;
      pushParagraph(inlineParts.join(''));
      inlineParts = [];
    };

    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        if (child.nodeValue) {
          inlineParts.push(child.nodeValue);
        }
        continue;
      }

      if (child.nodeType !== 1) continue;
      const childEl = child as Element;
      const childTag = getElementTagName(childEl);

      if (IGNORED_HTML_TAGS.has(childTag)) {
        continue;
      }

      if (childTag === 'br') {
        flushInline();
        continue;
      }

      if (INLINE_HTML_TAGS.has(childTag) && !hasNonInlineDescendant(childEl)) {
        if (childEl.textContent) {
          inlineParts.push(childEl.textContent);
        }
        continue;
      }

      if (INLINE_HTML_TAGS.has(childTag)) {
        // Inline wrapper containing <br>, <img>, or nested block tags
        flushInline();
        await walkContainer(childEl);
        continue;
      }

      flushInline();
      await walkElement(childEl);
    }

    flushInline();
  }

  async function walkElement(node: Element): Promise<void> {
    const tag = getElementTagName(node);
    if (IGNORED_HTML_TAGS.has(tag)) return;

    if (HEADING_TAGS.has(tag)) {
      const text = normalizeWhitespace(node.textContent ?? '');
      if (text) {
        const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
        blocks.push({ type: 'heading', level, text, chapterIndex });
      } else {
        await extractImagesInside(node);
      }
      return;
    }

    if (tag === 'blockquote') {
      const text = normalizeWhitespace(node.textContent ?? '');
      if (text) {
        blocks.push({ type: 'blockquote', text });
      } else {
        await extractImagesInside(node);
      }
      return;
    }

    if (tag === 'hr') {
      blocks.push({ type: 'hr' });
      return;
    }

    if (tag === 'img' || tag === 'image') {
      await pushImageElement(node);
      return;
    }

    if (PARAGRAPH_TAGS.has(tag)) {
      const text = normalizeWhitespace(node.textContent ?? '');
      if (text) {
        pushParagraph(text);
      }
      await extractImagesInside(node);
      return;
    }

    await walkContainer(node);
  }

  await walkElement(root);
  return blocks;
}

export async function parseEpubFile(
  fileName: string,
  fileSize: number,
  buffer: ArrayBuffer,
): Promise<{ book: BookRecord; content: BookContentRecord }> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  const containerEntry = findZipFile(zip, 'META-INF/container.xml');
  if (!containerEntry) {
    throw new Error('Invalid EPUB: missing META-INF/container.xml');
  }

  const containerXml = await containerEntry.async('text');
  const containerDoc = parser.parseFromString(containerXml, 'application/xml');
  const rootfile = findElementsByLocalName(containerDoc, 'rootfile')[0];
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Invalid EPUB: missing OPF rootfile path');
  }

  const opfDir = opfPath.includes('/')
    ? opfPath.slice(0, opfPath.lastIndexOf('/'))
    : '';
  const opfEntry = findZipFile(zip, opfPath);
  if (!opfEntry) {
    throw new Error(`Invalid EPUB: cannot read ${opfPath}`);
  }

  const opfXml = await opfEntry.async('text');
  const opfDoc = parser.parseFromString(opfXml, 'application/xml');

  const fallback = cleanFileTitle(fileName);
  const titleEl =
    opfDoc.getElementsByTagName('dc:title')[0] ??
    findElementsByLocalName(opfDoc, 'title')[0];
  const authorEl =
    opfDoc.getElementsByTagName('dc:creator')[0] ??
    findElementsByLocalName(opfDoc, 'creator')[0];

  const title = normalizeWhitespace(titleEl?.textContent ?? '') || fallback.title;
  const author =
    normalizeWhitespace(authorEl?.textContent ?? '') || fallback.author;

  // Build manifest
  const manifest = new Map<
    string,
    { href: string; mediaType: string; properties: string }
  >();
  for (const item of findElementsByLocalName(opfDoc, 'item')) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      manifest.set(id, {
        href,
        mediaType: item.getAttribute('media-type') ?? '',
        properties: item.getAttribute('properties') ?? '',
      });
    }
  }

  // Locate cover image
  let coverDataUrl: string | undefined;
  const coverMeta = findElementsByLocalName(opfDoc, 'meta').find(
    (m) => m.getAttribute('name') === 'cover',
  );
  const coverId = coverMeta?.getAttribute('content');
  let coverHref: string | undefined;
  if (coverId && manifest.has(coverId)) {
    coverHref = manifest.get(coverId)?.href;
  }
  if (!coverHref) {
    for (const item of manifest.values()) {
      if (
        item.properties.includes('cover-image') ||
        (item.mediaType.startsWith('image/') &&
          item.href.toLowerCase().includes('cover'))
      ) {
        coverHref = item.href;
        break;
      }
    }
  }
  if (coverHref) {
    coverDataUrl = await extractImageDataUrl(
      zip,
      resolveZipPath(opfDir, coverHref),
    );
  }

  // Parse optional NCX TOC for nicer chapter names
  const tocTitleByPath = new Map<string, string>();
  const ncxItem = Array.from(manifest.values()).find(
    (m) => m.mediaType === 'application/x-dtbncx+xml' || m.href.endsWith('.ncx'),
  );
  if (ncxItem) {
    const ncxPath = resolveZipPath(opfDir, ncxItem.href);
    const ncxDir = ncxPath.includes('/')
      ? ncxPath.slice(0, ncxPath.lastIndexOf('/'))
      : '';
    const ncxFile = findZipFile(zip, ncxPath);
    if (ncxFile) {
      const ncxText = await ncxFile.async('text');
      const ncxDoc = parser.parseFromString(ncxText, 'application/xml');
      for (const navPoint of findElementsByLocalName(ncxDoc, 'navPoint')) {
        const navLabel = findElementsByLocalName(navPoint, 'navLabel')[0];
        const label = normalizeWhitespace(
          (navLabel
            ? findElementsByLocalName(navLabel, 'text')[0]?.textContent
            : undefined) ?? '',
        );
        const src = findElementsByLocalName(navPoint, 'content')[0]?.getAttribute(
          'src',
        );
        if (label && src) {
          const resolved = resolveZipPath(ncxDir, src).toLowerCase();
          if (!tocTitleByPath.has(resolved)) {
            tocTitleByPath.set(resolved, label);
          }
        }
      }
    }
  }

  // Read spine chapters
  const spineIds = findElementsByLocalName(opfDoc, 'itemref')
    .map((ref) => ref.getAttribute('idref'))
    .filter((id): id is string => Boolean(id));

  const chapters: ParsedChapter[] = [];
  const toc: TocEntry[] = [];

  for (const idref of spineIds) {
    const item = manifest.get(idref);
    if (!item) continue;
    const chapterPath = resolveZipPath(opfDir, item.href);
    const fileEntry = findZipFile(zip, chapterPath);
    if (!fileEntry) continue;

    const rawHtml = await fileEntry.async('text');
    const htmlDoc = parseMarkupDocument(parser, rawHtml, item.mediaType);
    const chapterDir = chapterPath.includes('/')
      ? chapterPath.slice(0, chapterPath.lastIndexOf('/'))
      : '';

    const chapterIndex = chapters.length;
    const blocks = await extractBlocksFromDocument(
      htmlDoc,
      zip,
      chapterDir,
      chapterIndex,
    );

    if (blocks.length === 0) continue;

    const firstHeading = blocks.find((b) => b.type === 'heading');
    const chapterTitle =
      tocTitleByPath.get(chapterPath.toLowerCase()) ||
      (firstHeading && firstHeading.type === 'heading'
        ? firstHeading.text
        : `Section ${chapterIndex + 1}`);

    chapters.push({ title: chapterTitle, blocks });
    toc.push({ title: chapterTitle, chapterIndex });
  }

  if (chapters.length === 0) {
    throw new Error('Could not extract readable text from this EPUB file.');
  }

  const id = `book-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    book: {
      id,
      title,
      author,
      format: 'epub',
      fileName,
      fileSize,
      coverDataUrl,
      coverAccent: pickCoverAccent(title),
      addedAt: Date.now(),
      lastOpenedAt: null,
      totalPages: Math.max(1, chapters.length * 4),
      currentPage: 0,
      progressRatio: 0,
      bookmarks: [],
      toc,
    },
    content: {
      id,
      format: 'epub',
      chapters,
    },
  };
}

export function parseTextBook(
  fileName: string,
  fileSize: number,
  rawText: string,
  format: 'txt' | 'md',
): { book: BookRecord; content: BookContentRecord } {
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned.split('\n');
  const fallback = cleanFileTitle(fileName);

  let inferredTitle = fallback.title;
  const chapters: ParsedChapter[] = [];
  let currentTitle = 'Chapter 1';
  let currentBlocks: ParsedBlock[] = [];
  let paragraphLines: string[] = [];
  let chapterCounter = 0;

  const chapterRegex =
    format === 'md'
      ? /^#{1,2}\s+(.+)$/
      : /^(chapter\s+[ivxlcdm0-9]+.*|part\s+[ivxlcdm0-9]+.*|prologue|epilogue)$/i;

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const joined = normalizeWhitespace(paragraphLines.join(' '));
    paragraphLines = [];
    if (!joined) return;

    if (joined.startsWith('> ')) {
      currentBlocks.push({
        type: 'blockquote',
        text: joined.slice(2).trim(),
      });
    } else {
      currentBlocks.push({
        type: 'paragraph',
        text: joined,
        isFirstInChapter: !currentBlocks.some((b) => b.type === 'paragraph'),
      });
    }
  };

  const flushChapter = () => {
    flushParagraph();
    if (currentBlocks.length > 0) {
      chapters.push({
        title: currentTitle,
        blocks: currentBlocks,
      });
      currentBlocks = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      currentBlocks.push({ type: 'hr' });
      continue;
    }

    const chapterMatch = trimmed.match(chapterRegex);
    if (chapterMatch) {
      flushChapter();
      const headingText = (chapterMatch[1] ?? trimmed).replace(/^#+\s*/, '').trim();
      if (chapterCounter === 0 && format === 'md' && trimmed.startsWith('# ')) {
        inferredTitle = headingText;
      }
      currentTitle = headingText || `Chapter ${chapters.length + 1}`;
      currentBlocks.push({
        type: 'heading',
        level: 1,
        text: currentTitle,
        chapterIndex: chapters.length,
      });
      chapterCounter++;
      continue;
    }

    if (format === 'md' && /^###\s+(.+)$/.test(trimmed)) {
      flushParagraph();
      currentBlocks.push({
        type: 'heading',
        level: 3,
        text: trimmed.replace(/^###\s+/, '').trim(),
        chapterIndex: chapters.length,
      });
      continue;
    }

    if (trimmed.startsWith('> ')) {
      flushParagraph();
      currentBlocks.push({
        type: 'blockquote',
        text: trimmed.slice(2).trim(),
      });
      continue;
    }

    paragraphLines.push(trimmed);
  }

  flushChapter();

  if (chapters.length === 0) {
    throw new Error('This text file appears to be empty.');
  }

  const toc: TocEntry[] = chapters.map((ch, idx) => ({
    title: ch.title,
    chapterIndex: idx,
  }));

  const id = `book-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  return {
    book: {
      id,
      title: inferredTitle,
      author: fallback.author,
      format,
      fileName,
      fileSize,
      coverAccent: pickCoverAccent(inferredTitle),
      addedAt: Date.now(),
      lastOpenedAt: null,
      totalPages: Math.max(1, chapters.length * 3),
      currentPage: 0,
      progressRatio: 0,
      bookmarks: [],
      toc,
    },
    content: {
      id,
      format,
      chapters,
    },
  };
}

export async function parsePdfFile(
  fileName: string,
  fileSize: number,
  buffer: ArrayBuffer,
): Promise<{ book: BookRecord; content: BookContentRecord }> {
  const loadingTask = pdfjsLib.getDocument(createPdfDocumentParams(buffer));
  const pdf = await loadingTask.promise;

  try {
    const fallback = cleanFileTitle(fileName);
    let title = fallback.title;
    let author = fallback.author;

    try {
      const meta = await pdf.getMetadata();
      const info = meta.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string' && info.Title.trim()) {
        title = info.Title.trim();
      }
      if (info && typeof info.Author === 'string' && info.Author.trim()) {
        author = info.Author.trim();
      }
    } catch {
      // Metadata optional
    }

    // Render page 1 as cover thumbnail
    let coverDataUrl: string | undefined;
    try {
      const firstPage = await pdf.getPage(1);
      const baseViewport = firstPage.getViewport({ scale: 1 });
      const targetWidth = 360;
      const scale = targetWidth / baseViewport.width;
      const viewport = firstPage.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await firstPage.render({
          canvas,
          canvasContext: ctx,
          viewport,
        }).promise;
        coverDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      }
    } catch {
      // Cover render fallback
    }

    const toc: TocEntry[] = [];
    try {
      const outline = await pdf.getOutline();
      if (outline && outline.length > 0) {
        for (const entry of outline.slice(0, 60)) {
          let pageIndex: number | undefined;
          if (Array.isArray(entry.dest)) {
            const ref = entry.dest[0];
            if (ref && typeof ref === 'object') {
              pageIndex = await pdf.getPageIndex(ref as never);
            }
          } else if (typeof entry.dest === 'string') {
            const dest = await pdf.getDestination(entry.dest);
            if (Array.isArray(dest) && dest[0] && typeof dest[0] === 'object') {
              pageIndex = await pdf.getPageIndex(dest[0] as never);
            }
          }
          if (entry.title) {
            toc.push({ title: entry.title, pageIndex });
          }
        }
      }
    } catch {
      // Outline optional
    }

    const id = `book-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return {
      book: {
        id,
        title,
        author,
        format: 'pdf',
        fileName,
        fileSize,
        coverDataUrl,
        coverAccent: pickCoverAccent(title),
        addedAt: Date.now(),
        lastOpenedAt: null,
        totalPages: pdf.numPages,
        currentPage: 0,
        progressRatio: 0,
        bookmarks: [],
        toc,
      },
      content: {
        id,
        format: 'pdf',
        buffer: buffer.slice(0),
      },
    };
  } finally {
    await loadingTask.destroy();
  }
}

export async function parseUploadedBook(
  file: File,
): Promise<{ book: BookRecord; content: BookContentRecord }> {
  const format = detectFormat(file.name);
  if (!format) {
    throw new Error(
      `Unsupported file "${file.name}". Please upload an .epub, .pdf, .txt, or .md book.`,
    );
  }

  const buffer = await file.arrayBuffer();

  if (format === 'epub') {
    return parseEpubFile(file.name, file.size, buffer);
  }
  if (format === 'pdf') {
    return parsePdfFile(file.name, file.size, buffer);
  }

  const text = new TextDecoder('utf-8').decode(buffer);
  return parseTextBook(file.name, file.size, text, format);
}
