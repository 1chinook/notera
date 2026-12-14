import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { z, ZodType } from 'zod';

const SAFE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

/**
 * Validates identifiers used in directory or file names against path traversal.
 */
export function assertSafeId(id: string, label = 'kimlik'): string {
  if (!SAFE_ID_REGEX.test(id)) {
    throw new Error(`Geçersiz ${label}: ${id}`);
  }
  return id;
}

/**
 * Resolves a child path inside `baseDir` and verifies it cannot escape `baseDir`.
 */
export function resolveInsideDir(baseDir: string, ...segments: string[]): string {
  const root = path.resolve(baseDir);
  const target = path.resolve(root, ...segments);
  const relative = path.relative(root, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Dizin sınırı dışına çıkan dosya yolu reddedildi.');
  }
  return target;
}

/**
 * Atomically writes JSON to disk via sibling temp file + rename.
 */
export function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  const payload = JSON.stringify(data, null, 2);
  fs.writeFileSync(tmpPath, payload, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Reads and schema-validates a JSON file; returns null if missing or corrupt.
 */
export function readJsonSafe<TOutput>(
  filePath: string,
  schema: ZodType<TOutput, z.ZodTypeDef, unknown>,
): TOutput | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    const result = schema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function sha256Buffer(buffer: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(64 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
    return hash.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        out[key] = canonicalize(v);
      }
    }
    return out;
  }
  return value;
}

export function sha256Object(value: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');
}

/**
 * Parses EXIF DateTimeOriginal (or DateTime) from a JPEG buffer without external deps.
 * Returns ISO-8601 UTC-less timestamp string ("YYYY-MM-DDTHH:mm:ss") when present.
 */
export function extractJpegExifTimestamp(buffer: Buffer): string | undefined {
  if (buffer.length < 12 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return undefined;
  }

  let offset = 2;
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) break;
    const marker = buffer[offset + 1]!;
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    const segLen = buffer.readUInt16BE(offset + 2);
    if (segLen < 2 || offset + 2 + segLen > buffer.length) break;

    if (
      marker === 0xe1 &&
      segLen > 10 &&
      buffer.subarray(offset + 4, offset + 10).toString('ascii') === 'Exif\0\0'
    ) {
      const tiffStart = offset + 10;
      return parseTiffExifDate(buffer, tiffStart, offset + 2 + segLen);
    }

    offset += 2 + segLen;
  }

  return undefined;
}

function parseTiffExifDate(
  buf: Buffer,
  tiffStart: number,
  tiffEnd: number,
): string | undefined {
  if (tiffStart + 8 > tiffEnd) return undefined;
  const endian = buf.subarray(tiffStart, tiffStart + 2).toString('ascii');
  const le = endian === 'II';
  if (!le && endian !== 'MM') return undefined;

  const u16 = (pos: number) =>
    le ? buf.readUInt16LE(pos) : buf.readUInt16BE(pos);
  const u32 = (pos: number) =>
    le ? buf.readUInt32LE(pos) : buf.readUInt32BE(pos);

  if (u16(tiffStart + 2) !== 42) return undefined;
  const ifd0Rel = u32(tiffStart + 4);
  const ifd0 = tiffStart + ifd0Rel;
  if (ifd0 + 2 > tiffEnd) return undefined;

  let exifIfdOffset: number | undefined;
  let fallbackDate: string | undefined;

  const readAsciiTag = (count: number, valOrOffsetPos: number): string | undefined => {
    const start = count <= 4 ? valOrOffsetPos : tiffStart + u32(valOrOffsetPos);
    if (start < tiffStart || start + count > tiffEnd) return undefined;
    const raw = buf
      .subarray(start, start + count)
      .toString('ascii')
      .replace(/\0+$/, '')
      .trim();
    const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(raw);
    if (!match) return undefined;
    return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}`;
  };

  const count0 = u16(ifd0);
  for (let i = 0; i < count0; i += 1) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > tiffEnd) break;
    const tag = u16(entry);
    const type = u16(entry + 2);
    const count = u32(entry + 4);
    if (tag === 0x8769) {
      exifIfdOffset = tiffStart + u32(entry + 8);
    } else if (tag === 0x0132 && type === 2) {
      fallbackDate = readAsciiTag(count, entry + 8);
    }
  }

  if (exifIfdOffset !== undefined && exifIfdOffset + 2 <= tiffEnd) {
    const countExif = u16(exifIfdOffset);
    for (let i = 0; i < countExif; i += 1) {
      const entry = exifIfdOffset + 2 + i * 12;
      if (entry + 12 > tiffEnd) break;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const count = u32(entry + 4);
      if ((tag === 0x9003 || tag === 0x9004) && type === 2) {
        const dt = readAsciiTag(count, entry + 8);
        if (dt) return dt;
      }
    }
  }

  return fallbackDate;
}
