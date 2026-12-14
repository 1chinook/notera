import {
  BoardRecognitionError,
  type FormattedUiError,
  type InlineRun,
  type MergeNoteDocumentsOptions,
  type NoteBlock,
  type NoteDocument,
  type RecognitionWarning,
} from './types.js';

/**
 * Serializes inline runs into editable plain text with `$...$` delimiters for inline math.
 */
export function serializeRuns(runs: readonly InlineRun[]): string {
  return runs
    .map((run) => (run.type === 'inlineMath' ? `$${run.latex}$` : run.text))
    .join('');
}

/**
 * Parses editable text with `$...$` inline math spans back into InlineRun[].
 */
export function parseRunsFromText(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const regex = /\$([^$]+)\$/g;
  let lastIndex = 0;

  for (const match of text.matchAll(regex)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      runs.push({ type: 'text', text: text.slice(lastIndex, start) });
    }
    const latex = (match[1] ?? '').trim();
    if (latex.length > 0) {
      runs.push({ type: 'inlineMath', latex });
    }
    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length || runs.length === 0) {
    const trailing = text.slice(lastIndex);
    if (trailing.length > 0 || runs.length === 0) {
      runs.push({ type: 'text', text: trailing });
    }
  }

  return runs;
}

/**
 * Converts a NoteBlock into a human-editable string.
 */
export function getBlockEditableText(block: NoteBlock): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return serializeRuns(block.runs);
    case 'mathBlock':
      return block.latex;
    case 'list':
      return block.items.map((item) => serializeRuns(item.runs)).join('\n');
    case 'divider':
      return '---';
  }
}

/**
 * Applies edited text back onto a NoteBlock, preserving block type, level, and ink color.
 */
export function applyBlockTextEdit(block: NoteBlock, text: string): NoteBlock {
  switch (block.type) {
    case 'heading':
      return {
        ...block,
        runs: parseRunsFromText(text),
      };
    case 'paragraph':
      return {
        ...block,
        runs: parseRunsFromText(text),
      };
    case 'mathBlock':
      return {
        ...block,
        latex: text.trim(),
      };
    case 'list': {
      const lines = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const effectiveLines = lines.length > 0 ? lines : [''];
      return {
        ...block,
        items: effectiveLines.map((line) => ({ runs: parseRunsFromText(line) })),
      };
    }
    case 'divider':
      return block;
  }
}

/**
 * Returns resize dimensions when the image long edge exceeds `maxLongEdge`, otherwise null.
 */
export function computeResizeAction(
  width: number,
  height: number,
  maxLongEdge = 1920,
): { width: number } | { height: number } | null {
  if (width <= 0 || height <= 0 || maxLongEdge <= 0) {
    return null;
  }
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdge) {
    return null;
  }
  return width >= height ? { width: maxLongEdge } : { height: maxLongEdge };
}

/**
 * Computes a centered crop box trimming `trimRatio` from each edge.
 */
export function computeTrimCropRegion(
  width: number,
  height: number,
  trimRatio: number,
): { originX: number; originY: number; width: number; height: number } | null {
  if (
    width <= 0 ||
    height <= 0 ||
    trimRatio <= 0 ||
    trimRatio >= 0.4
  ) {
    return null;
  }
  const dx = Math.round(width * trimRatio);
  const dy = Math.round(height * trimRatio);
  const croppedW = Math.max(1, width - dx * 2);
  const croppedH = Math.max(1, height - dy * 2);
  return {
    originX: dx,
    originY: dy,
    width: croppedW,
    height: croppedH,
  };
}

/**
 * Formats byte counts cleanly for Turkish UI status cards.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Maps internal and Gemini Vision errors to clear Turkish UI alerts without leaking secrets.
 */
export function formatTurkishError(err: unknown): FormattedUiError {
  if (err instanceof BoardRecognitionError) {
    switch (err.code) {
      case 'AUTH_ERROR':
        return {
          title: 'API Anahtarı Gerekli veya Geçersiz',
          message:
            'Gemini API anahtarı eksik ya da doğrulanamadı. Ayarlar ekranından anahtarınızı kontrol edin.',
          openSettings: true,
        };
      case 'RATE_LIMITED':
        return {
          title: 'İstek Limiti Aşıldı',
          message:
            'Gemini API kısa süreli kota sınırına ulaştı. Birkaç saniye bekleyip tekrar deneyin.',
          openSettings: false,
        };
      case 'NETWORK_ERROR':
        return {
          title: 'Bağlantı Hatası',
          message:
            'İnternet bağlantısı kurulamadı. Ağınızı kontrol edip tekrar deneyin.',
          openSettings: false,
        };
      case 'TIMEOUT':
        return {
          title: 'Zaman Aşımı',
          message:
            'Tahta çözümlemesi beklenenden uzun sürdü. Görseli kırpıp tekrar deneyin.',
          openSettings: false,
        };
      case 'INVALID_INPUT':
        return {
          title: 'Görsel Uygun Değil',
          message: err.message,
          openSettings: false,
        };
      case 'SCHEMA_VALIDATION_ERROR':
        return {
          title: 'Çıktı Okunamadı',
          message:
            'Model yanıtı beklenen not biçimine uymadı. Daha yakın çekim yapmayı veya Neon modelini deneyin.',
          openSettings: false,
        };
      case 'PROVIDER_ERROR':
        return {
          title: 'Tanıma Servisi Hatası',
          message: err.message,
          openSettings: false,
        };
    }
  }

  return {
    title: 'Beklenmeyen Hata',
    message:
      err instanceof Error && err.message.trim().length > 0
        ? err.message
        : 'İşlem sırasında bir hata oluştu. Lütfen tekrar deneyin.',
    openSettings: false,
  };
}

function resolveCombinedLanguage(
  languages: readonly NoteDocument['language'][],
): NoteDocument['language'] {
  const unique = new Set(languages);
  if (unique.size === 1) {
    return languages[0]!;
  }
  return 'mixed';
}

function prefixBoardWarnings(
  warnings: readonly RecognitionWarning[],
  boardNumber: number,
): RecognitionWarning[] {
  const prefix = `[Tahta ${boardNumber}] `;
  return warnings.map((warning) => ({
    ...warning,
    message: warning.message.startsWith('[Tahta ')
      ? warning.message
      : `${prefix}${warning.message}`,
  }));
}

function pushAdditionBlocks(
  targetBlocks: NoteBlock[],
  addition: NoteDocument,
  mainTitle: string,
): void {
  targetBlocks.push({ type: 'divider' });

  const subTitle = addition.title.trim();
  const normalizedMain = mainTitle.trim().toLowerCase();
  const firstBlock = addition.blocks[0];
  const firstHeadingMatches =
    firstBlock !== undefined &&
    firstBlock.type === 'heading' &&
    serializeRuns(firstBlock.runs).trim().toLowerCase() === subTitle.toLowerCase();

  if (
    subTitle.length > 0 &&
    subTitle.toLowerCase() !== normalizedMain &&
    !firstHeadingMatches
  ) {
    targetBlocks.push({
      type: 'heading',
      level: 2,
      color: 'crimson',
      runs: [{ type: 'text', text: subTitle }],
    });
  }

  targetBlocks.push(...addition.blocks);
}

/**
 * Merges multiple recognized board documents sequentially into one unified NoteDocument.
 */
export function mergeNoteDocuments(
  documents: readonly NoteDocument[],
  options?: MergeNoteDocumentsOptions,
): NoteDocument {
  if (documents.length === 0) {
    throw new Error('Birleştirilecek en az bir tahta belgesi gereklidir.');
  }
  if (documents.length === 1) {
    return documents[0]!;
  }

  const firstNonEmptyTitle = documents
    .map((doc) => doc.title.trim())
    .find((title) => title.length > 0);
  const trimmedCourse = options?.courseTag?.trim() ?? '';
  const mainTitle =
    firstNonEmptyTitle ?? (trimmedCourse.length > 0 ? trimmedCourse : 'Ders Notu');

  const blocks: NoteBlock[] = [...documents[0]!.blocks];
  const warnings: RecognitionWarning[] = prefixBoardWarnings(
    documents[0]!.warnings,
    1,
  );

  for (let i = 1; i < documents.length; i += 1) {
    const doc = documents[i]!;
    pushAdditionBlocks(blocks, doc, mainTitle);
    warnings.push(...prefixBoardWarnings(doc.warnings, i + 1));
  }

  return {
    schemaVersion: 1,
    title: mainTitle,
    language: resolveCombinedLanguage(documents.map((doc) => doc.language)),
    blocks,
    warnings,
  };
}

/**
 * Appends a newly recognized board document onto an existing NoteDocument.
 */
export function appendBoardDocument(
  base: NoteDocument,
  addition: NoteDocument,
  boardNumber: number,
): NoteDocument {
  const blocks: NoteBlock[] = [...base.blocks];
  pushAdditionBlocks(blocks, addition, base.title);

  return {
    schemaVersion: 1,
    title: base.title,
    language: resolveCombinedLanguage([base.language, addition.language]),
    blocks,
    warnings: [
      ...base.warnings,
      ...prefixBoardWarnings(addition.warnings, boardNumber),
    ],
  };
}
