/**
 * Parses human page range expressions such as "1-3, 5, 10-8" into sorted,
 * deduplicated 1-based page numbers clamped within [1, maxPages].
 */
export function parsePageRange(input: string, maxPages: number): number[] {
  if (maxPages <= 0) {
    return [];
  }

  const pages = new Set<number>();
  const parts = input
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Number.parseInt(startStr ?? '', 10);
      const end = Number.parseInt(endStr ?? '', 10);
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        const lo = Math.max(1, Math.min(start, end));
        const hi = Math.min(maxPages, Math.max(start, end));
        for (let p = lo; p <= hi; p += 1) {
          pages.add(p);
        }
      }
    } else {
      const num = Number.parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= maxPages) {
        pages.add(num);
      }
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
}
