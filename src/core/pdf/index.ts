export type {
  BoundingBox,
  CropRegionOptions,
  PageImagePayload,
  PdfInputSource,
  PdfRangeSource,
  RenderCompactOptions,
  RenderedPdfPage,
} from './types.js';

export { parsePageRange } from './page-range.js';

export {
  configurePdfWorker,
  createHttpRangeSource,
  openPdfDocument,
  renderAndCropPageRegion,
  renderPdfPagesCompact,
  type PdfDocHandle,
} from './renderer.js';
