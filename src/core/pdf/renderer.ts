import * as pdfjsLib from 'pdfjs-dist';
import type {
  BoundingBox,
  CropRegionOptions,
  PdfInputSource,
  PdfRangeSource,
  RenderCompactOptions,
  RenderedPdfPage,
} from './types.js';

export type PdfDocHandle = pdfjsLib.PDFDocumentProxy;

/**
 * Sets the pdf.js worker source URL in browser contexts without forcing
 * bundler-specific imports in Node/Vitest environments.
 */
export function configurePdfWorker(workerSrc: string): void {
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
}

class SourceRangeTransport extends pdfjsLib.PDFDataRangeTransport {
  private readonly source: PdfRangeSource;

  constructor(source: PdfRangeSource, length: number) {
    super(length, null);
    this.source = source;
  }

  override requestDataRange(begin: number, end: number): void {
    const length = Math.max(1, end - begin);
    this.source
      .readRange(begin, length)
      .then((chunk) => {
        this.onDataRange(begin, chunk);
      })
      .catch((err) => {
        console.error('PDF aralık okuma hatası:', err);
      });
  }
}

/**
 * Creates a PdfRangeSource backed by HTTP Range requests against a local or remote server.
 */
export function createHttpRangeSource(
  url: string,
  headers: Record<string, string> = {},
): PdfRangeSource {
  return {
    async getSize(): Promise<number> {
      const res = await fetch(url, { method: 'HEAD', headers });
      if (!res.ok) {
        throw new Error(`PDF boyutu alınamadı (HTTP ${res.status}).`);
      }
      const rawLength = res.headers.get('content-length');
      const size = rawLength ? Number.parseInt(rawLength, 10) : Number.NaN;
      if (!Number.isFinite(size) || size <= 0) {
        throw new Error('Sunucu geçerli bir Content-Length başlığı döndürmedi.');
      }
      return size;
    },
    async readRange(offset: number, length: number): Promise<Uint8Array> {
      const end = offset + Math.max(1, length) - 1;
      const res = await fetch(url, {
        headers: {
          ...headers,
          Range: `bytes=${offset}-${end}`,
        },
      });
      if (!res.ok && res.status !== 206) {
        throw new Error(`PDF aralığı okunamadı (HTTP ${res.status}).`);
      }
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

/**
 * Opens a PDF document from raw bytes, a URL, or a custom PdfRangeSource.
 */
export async function openPdfDocument(input: PdfInputSource): Promise<PdfDocHandle> {
  switch (input.type) {
    case 'bytes': {
      const loadingTask = pdfjsLib.getDocument({ data: input.data });
      return loadingTask.promise;
    }
    case 'url': {
      const loadingTask = pdfjsLib.getDocument({
        url: input.url,
        ...(input.headers !== undefined ? { httpHeaders: input.headers } : {}),
      });
      return loadingTask.promise;
    }
    case 'range': {
      const size = await input.source.getSize();
      const rangeTransport = new SourceRangeTransport(input.source, size);
      const loadingTask = pdfjsLib.getDocument({
        range: rangeTransport,
        rangeChunkSize: input.rangeChunkSize ?? 65_536 * 4,
        disableAutoFetch: true,
        disableStream: true,
      });
      return loadingTask.promise;
    }
  }
}

/**
 * Renders requested PDF pages to compact JPEG images (~180-250 KB/page)
 * in a browser canvas context so Gemini analysis stays fast and crisp.
 */
export async function renderPdfPagesCompact(
  pdf: PdfDocHandle,
  pageNumbers: readonly number[],
  options: RenderCompactOptions = {},
): Promise<RenderedPdfPage[]> {
  const maxWidth = options.maxWidth ?? 1280;
  const jpegQuality = options.jpegQuality ?? 0.8;
  const rendered: RenderedPdfPage[] = [];

  for (const pageNum of pageNumbers) {
    if (pageNum < 1 || pageNum > pdf.numPages) continue;
    const page = await pdf.getPage(pageNum);
    const canvas = document.createElement('canvas');
    try {
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(1.6, maxWidth / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale });

      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
      const base64Data = dataUrl.replace(/^data:image\/jpeg;base64,/, '');

      rendered.push({
        pageNumber: pageNum,
        dataUrl,
        base64Data,
        mimeType: 'image/jpeg',
        width: canvas.width,
        height: canvas.height,
      });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }
  }

  return rendered;
}

/**
 * Renders a single PDF page at high DPI and crops a normalized (0-1000) bounding box to PNG.
 */
export async function renderAndCropPageRegion(
  pdf: PdfDocHandle,
  pageNumber: number,
  box: BoundingBox,
  options: CropRegionOptions = {},
): Promise<string | undefined> {
  const paddingPercent = options.paddingPercent ?? 12;
  const maxWidth = options.maxWidth ?? 1800;
  const maxScale = options.maxScale ?? 2.2;

  const ymin = Math.max(0, Math.min(1000, box.ymin - paddingPercent));
  const xmin = Math.max(0, Math.min(1000, box.xmin - paddingPercent));
  const ymax = Math.max(0, Math.min(1000, box.ymax + paddingPercent));
  const xmax = Math.max(0, Math.min(1000, box.xmax + paddingPercent));

  if (ymax <= ymin + 15 || xmax <= xmin + 15) {
    return undefined;
  }
  if (pageNumber < 1 || pageNumber > pdf.numPages) {
    return undefined;
  }

  const page = await pdf.getPage(pageNumber);
  const fullCanvas = document.createElement('canvas');
  const cropCanvas = document.createElement('canvas');
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(maxScale, maxWidth / Math.max(1, baseViewport.width));
    const viewport = page.getViewport({ scale });

    fullCanvas.width = Math.ceil(viewport.width);
    fullCanvas.height = Math.ceil(viewport.height);
    const fullCtx = fullCanvas.getContext('2d');
    if (!fullCtx) return undefined;

    fullCtx.fillStyle = '#ffffff';
    fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
    await page.render({ canvasContext: fullCtx, viewport }).promise;

    const sx = Math.floor((xmin / 1000) * fullCanvas.width);
    const sy = Math.floor((ymin / 1000) * fullCanvas.height);
    const sw = Math.max(1, Math.ceil(((xmax - xmin) / 1000) * fullCanvas.width));
    const sh = Math.max(1, Math.ceil(((ymax - ymin) / 1000) * fullCanvas.height));

    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cropCtx = cropCanvas.getContext('2d');
    if (!cropCtx) return undefined;

    cropCtx.fillStyle = '#ffffff';
    cropCtx.fillRect(0, 0, sw, sh);
    cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    return cropCanvas.toDataURL('image/png');
  } finally {
    fullCanvas.width = 0;
    fullCanvas.height = 0;
    cropCanvas.width = 0;
    cropCanvas.height = 0;
    page.cleanup();
  }
}
