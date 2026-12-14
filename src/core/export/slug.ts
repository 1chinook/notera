import fs from 'node:fs';
import path from 'node:path';

const TURKISH_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

/**
 * Converts Turkish text to an ASCII-safe kebab-case slug.
 */
export function slugifyTr(input: string, fallback = 'not'): string {
  const mapped = input
    .split('')
    .map((ch) => TURKISH_CHAR_MAP[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return mapped || fallback;
}

/**
 * Strips Windows/POSIX forbidden path characters for clean folder names.
 */
export function sanitizeFolderName(name: string, fallback = 'Genel'): string {
  return name.replace(/[<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
}

/**
 * Normalizes a lecture or file title while preserving Turkish casing rules.
 */
export function toCleanTitleTr(input: string, fallback = 'Ders Notu'): string {
  const cleaned = input.replace(/[<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;

  if (cleaned === cleaned.toLocaleLowerCase('tr-TR')) {
    return cleaned
      .split(' ')
      .map((w) => (w ? w[0]!.toLocaleUpperCase('tr-TR') + w.slice(1) : ''))
      .join(' ');
  }
  return cleaned;
}

/**
 * Resolves a non-colliding file path in `targetDir` (or reuses `existingPath` if present).
 */
export function resolveUniqueFilePath(
  targetDir: string,
  baseName: string,
  extension: string,
  existingPath?: string,
): string {
  if (existingPath && fs.existsSync(existingPath)) {
    return existingPath;
  }

  const ext = extension.startsWith('.') ? extension : `.${extension}`;
  let candidate = path.join(targetDir, `${baseName}${ext}`);
  if (!fs.existsSync(candidate)) {
    return candidate;
  }

  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(targetDir, `${baseName} (${counter})${ext}`);
    counter += 1;
  }
  return candidate;
}
