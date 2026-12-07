import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function resolvePdfJsAssetDir(
  subDir: string,
  baseHref?: string,
): string | undefined {
  const href =
    baseHref ??
    (typeof window !== 'undefined' ? window.location?.href : undefined);
  if (!href) return undefined;
  try {
    const url = new URL(`./pdfjs/${subDir}/`, href);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.href;
    }
  } catch {
    // Ignore non-HTTP base URLs (e.g. about:blank in tests)
  }
  return undefined;
}

export function createPdfDocumentParams(
  buffer: ArrayBuffer,
  baseHref?: string,
) {
  const cMapUrl = resolvePdfJsAssetDir('cmaps', baseHref);
  const standardFontDataUrl = resolvePdfJsAssetDir('standard_fonts', baseHref);
  const wasmUrl = resolvePdfJsAssetDir('wasm', baseHref);
  const iccUrl = resolvePdfJsAssetDir('iccs', baseHref);

  return {
    data: new Uint8Array(buffer.slice(0)),
    ...(cMapUrl ? { cMapUrl, cMapPacked: true } : {}),
    ...(standardFontDataUrl ? { standardFontDataUrl } : {}),
    ...(wasmUrl ? { wasmUrl } : {}),
    ...(iccUrl ? { iccUrl } : {}),
  };
}

export class PdfBookSession {
  private doc: pdfjsLib.PDFDocumentProxy | null = null;
  private cache = new Map<number, string>();
  private inFlight = new Map<number, Promise<string>>();
  private destroyed = false;

  async load(buffer: ArrayBuffer): Promise<number> {
    const task = pdfjsLib.getDocument(createPdfDocumentParams(buffer));
    this.doc = await task.promise;
    return this.doc.numPages;
  }

  async renderPage(
    pageIndex: number,
    targetWidth: number,
    targetHeight: number,
  ): Promise<string> {
    if (this.destroyed || !this.doc) return '';
    if (pageIndex < 0 || pageIndex >= this.doc.numPages) return '';

    const cached = this.cache.get(pageIndex);
    if (cached) {
      // Refresh LRU order
      this.cache.delete(pageIndex);
      this.cache.set(pageIndex, cached);
      return cached;
    }

    const existingPromise = this.inFlight.get(pageIndex);
    if (existingPromise) return existingPromise;

    const renderPromise = (async () => {
      if (this.destroyed || !this.doc) return '';
      const page = await this.doc.getPage(pageIndex + 1);
      const baseViewport = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const effectiveW = Math.max(900, targetWidth);
      const effectiveH = Math.max(1150, targetHeight);
      const scaleW = (effectiveW * dpr) / baseViewport.width;
      const scaleH = (effectiveH * dpr) / baseViewport.height;
      const scale = Math.max(0.75, Math.min(scaleW, scaleH));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      if (!this.destroyed) {
        this.cache.set(pageIndex, dataUrl);
        if (this.cache.size > 28) {
          const oldestKey = this.cache.keys().next().value;
          if (oldestKey !== undefined) {
            this.cache.delete(oldestKey);
          }
        }
      }
      return dataUrl;
    })().finally(() => {
      this.inFlight.delete(pageIndex);
    });

    this.inFlight.set(pageIndex, renderPromise);
    return renderPromise;
  }

  prefetchPages(
    indices: number[],
    targetWidth: number,
    targetHeight: number,
  ): void {
    for (const idx of indices) {
      if (idx >= 0 && this.doc && idx < this.doc.numPages && !this.cache.has(idx)) {
        void this.renderPage(idx, targetWidth, targetHeight);
      }
    }
  }

  getCached(pageIndex: number): string | undefined {
    return this.cache.get(pageIndex);
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.cache.clear();
    this.inFlight.clear();
    if (this.doc) {
      await this.doc.loadingTask.destroy();
      this.doc = null;
    }
  }
}
