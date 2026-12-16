import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { SupportedImageMimeType } from './types.js';

export const BOARD_PREPROCESS_VERSION = 'v1';

export interface BoardPreprocessOptions {
  /** Max output width in pixels while preserving aspect ratio. Default: 2400 */
  maxWidth?: number;
  /** Apply mild sharpening to crisp up faint chalk/marker strokes. Default: true */
  sharpen?: boolean;
  /** Apply contrast normalization for dim lecture-hall lighting. Default: true */
  normalise?: boolean;
  /** Output JPEG quality (1-100). Default: 90 */
  jpegQuality?: number;
  /** Optional disk cache directory (never modifies the original input file) */
  cacheDir?: string;
  /** Cache key filename stem (e.g. `<sha256>-v1`) */
  cacheKey?: string;
}

export interface PreprocessedBoardImage {
  base64: string;
  mimeType: SupportedImageMimeType;
  width: number;
  height: number;
  byteLength: number;
  fromCache: boolean;
  cachePath?: string;
}

function writeBufferAtomic(filePath: string, data: Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, filePath);
}

/**
 * Preprocesses a lecture board photo for OCR without touching the original file:
 * - Fixes EXIF orientation (`autoOrient()`)
 * - Caps width at `maxWidth` (default 2400px) without enlargement
 * - Normalizes contrast (`normalise()`) and applies mild sharpening (`sharpen()`)
 * - Caches the processed JPEG on disk when `cacheDir` + `cacheKey` are supplied
 */
export async function preprocessBoardImage(
  input: Buffer | string,
  options: BoardPreprocessOptions = {},
): Promise<PreprocessedBoardImage> {
  const maxWidth = options.maxWidth ?? 2400;
  const doSharpen = options.sharpen ?? true;
  const doNormalise = options.normalise ?? true;
  const jpegQuality = options.jpegQuality ?? 90;

  const cachePath =
    options.cacheDir && options.cacheKey
      ? path.join(options.cacheDir, `${options.cacheKey}.jpg`)
      : undefined;

  if (cachePath && fs.existsSync(cachePath)) {
    const cachedBuf = fs.readFileSync(cachePath);
    const meta = await sharp(cachedBuf).metadata();
    return {
      base64: cachedBuf.toString('base64'),
      mimeType: 'image/jpeg',
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      byteLength: cachedBuf.byteLength,
      fromCache: true,
      cachePath,
    };
  }

  let pipeline = sharp(input);
  const pipelineWithOrient = pipeline as unknown as {
    autoOrient?: () => ReturnType<typeof sharp>;
  };
  if (typeof pipelineWithOrient.autoOrient === 'function') {
    pipeline = pipelineWithOrient.autoOrient();
  } else {
    pipeline = pipeline.rotate();
  }

  pipeline = pipeline.resize({
    width: maxWidth,
    withoutEnlargement: true,
  });

  if (doNormalise) {
    pipeline = pipeline.normalise();
  }

  if (doSharpen) {
    pipeline = pipeline.sharpen({ sigma: 1.0, m1: 0.8, m2: 1.5 });
  }

  const { data, info } = await pipeline
    .jpeg({ quality: jpegQuality, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  if (cachePath) {
    writeBufferAtomic(cachePath, data);
  }

  return {
    base64: data.toString('base64'),
    mimeType: 'image/jpeg',
    width: info.width,
    height: info.height,
    byteLength: data.byteLength,
    fromCache: false,
    ...(cachePath ? { cachePath } : {}),
  };
}
