import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { configurePdfWorker } from '../../core/pdf/renderer.js';

let initialized = false;

export function ensurePdfWorkerConfigured(): void {
  if (!initialized) {
    configurePdfWorker(pdfWorkerUrl);
    initialized = true;
  }
}
