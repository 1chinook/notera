export interface BoundingBox {
  ymin: number; // 0-1000
  xmin: number; // 0-1000
  ymax: number; // 0-1000
  xmax: number; // 0-1000
}

export interface PageImagePayload {
  pageNumber: number;
  base64Data: string;
  mimeType: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
}

export interface RenderedPdfPage extends PageImagePayload {
  dataUrl: string;
}

/**
 * Transport abstraction replacing Electron/IPC PDF byte-range reading.
 */
export interface PdfRangeSource {
  getSize(): Promise<number>;
  readRange(offset: number, length: number): Promise<Uint8Array>;
}

export type PdfInputSource =
  | { type: 'url'; url: string; headers?: Record<string, string> }
  | { type: 'bytes'; data: Uint8Array }
  | { type: 'range'; source: PdfRangeSource; rangeChunkSize?: number };

export interface RenderCompactOptions {
  maxWidth?: number;
  jpegQuality?: number;
}

export interface CropRegionOptions {
  paddingPercent?: number;
  maxWidth?: number;
  maxScale?: number;
}
