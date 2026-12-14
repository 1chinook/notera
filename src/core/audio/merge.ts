import type {
  TranscriptChunkCache,
  TranscriptSegment,
  TranscriptWord,
} from '../lecture/cache-schemas.js';

/**
 * Parses protobuf-style duration strings (e.g. "12.345s" or "12") into seconds.
 */
export function parseDurationOffsetSec(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(/s$/i, '');
  const value = Number.parseFloat(cleaned);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Groups chunk-local words into readable timestamped segments (sentence boundaries or max duration).
 */
export function groupWordsIntoSegments(
  words: readonly TranscriptWord[],
  chunkIndex: number,
  fallbackText: string,
  fallbackDurationSec: number,
  maxSegmentSec = 25,
): TranscriptSegment[] {
  if (words.length === 0) {
    const cleaned = fallbackText.trim();
    if (!cleaned) return [];
    return [
      {
        id: `seg-${chunkIndex}-0`,
        chunkIndex,
        startSec: 0,
        endSec: Math.max(0, fallbackDurationSec),
        text: cleaned,
      },
    ];
  }

  const segments: TranscriptSegment[] = [];
  let bucket: TranscriptWord[] = [];
  let segStart = words[0]!.startSec;
  let currentSpeaker = words[0]!.speaker;

  const flush = () => {
    if (bucket.length === 0) return;
    const text = bucket
      .map((w) => w.word)
      .join(' ')
      .replace(/\s+([.,!?;:])/g, '$1')
      .trim();
    if (text.length > 0) {
      segments.push({
        id: `seg-${chunkIndex}-${segments.length}`,
        chunkIndex,
        startSec: Number(segStart.toFixed(2)),
        endSec: Number(bucket[bucket.length - 1]!.endSec.toFixed(2)),
        ...(currentSpeaker ? { speaker: currentSpeaker } : {}),
        text,
      });
    }
    bucket = [];
  };

  for (const word of words) {
    if (bucket.length === 0) {
      segStart = word.startSec;
      currentSpeaker = word.speaker;
    }

    const speakerChanged =
      word.speaker !== undefined &&
      currentSpeaker !== undefined &&
      word.speaker !== currentSpeaker;

    if (speakerChanged) {
      flush();
      segStart = word.startSec;
      currentSpeaker = word.speaker;
    }

    bucket.push(word);

    const elapsed = word.endSec - segStart;
    const endsSentence = /[.!?…]$/.test(word.word.trim());
    if (endsSentence && elapsed >= 6) {
      flush();
    } else if (elapsed >= maxSegmentSec) {
      flush();
    }
  }

  flush();
  return segments;
}

function normalizeToken(word: string): string {
  return word
    .toLocaleLowerCase('tr-TR')
    .replace(/[.,!?;:'"()[\]{}]/g, '')
    .trim();
}

/**
 * Strips leading words from `nextText` that overlap with the trailing n-gram of `prevText`.
 */
function deduplicateLeadingText(prevText: string, nextText: string): string {
  const prevWords = prevText.trim().split(/\s+/).filter(Boolean);
  const nextWords = nextText.trim().split(/\s+/).filter(Boolean);
  if (prevWords.length === 0 || nextWords.length === 0) {
    return nextText.trim();
  }

  const maxCheck = Math.min(18, prevWords.length, nextWords.length);
  for (let len = maxCheck; len >= 2; len -= 1) {
    const prevSlice = prevWords.slice(prevWords.length - len).map(normalizeToken);
    const nextSlice = nextWords.slice(0, len).map(normalizeToken);
    if (prevSlice.every((tok, idx) => tok.length > 0 && tok === nextSlice[idx])) {
      return nextWords.slice(len).join(' ').trim();
    }
  }

  return nextText.trim();
}

/**
 * Merges per-chunk transcript caches into global-timestamped lecture segments,
 * adding each chunk's `startOffsetSec` and deduplicating overlap windows.
 */
export function mergeChunkTranscripts(
  chunks: readonly TranscriptChunkCache[],
): {
  fullText: string;
  segments: TranscriptSegment[];
  warnings: string[];
} {
  const ordered = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  const mergedSegments: TranscriptSegment[] = [];
  const textParts: string[] = [];
  const warnings: string[] = [];

  let coveredUntilGlobalSec = 0;

  for (const chunk of ordered) {
    const offset = chunk.startOffsetSec;

    if (chunk.segments.length > 0) {
      const shiftedSegments = chunk.segments.map((seg, idx) => ({
        ...seg,
        id: `seg-${chunk.chunkIndex}-${idx}`,
        startSec: Number((seg.startSec + offset).toFixed(2)),
        endSec: Number((seg.endSec + offset).toFixed(2)),
      }));

      for (const seg of shiftedSegments) {
        // Skip segments completely inside the previous chunk's non-overlap tail
        if (chunk.chunkIndex > 0 && seg.endSec <= coveredUntilGlobalSec - 0.5) {
          continue;
        }

        let segmentText = seg.text;
        if (
          chunk.chunkIndex > 0 &&
          seg.startSec < coveredUntilGlobalSec &&
          mergedSegments.length > 0
        ) {
          const prevSeg = mergedSegments[mergedSegments.length - 1]!;
          segmentText = deduplicateLeadingText(prevSeg.text, segmentText);
          if (!segmentText) {
            continue;
          }
        }

        const effectiveStart =
          chunk.chunkIndex > 0 && seg.startSec < coveredUntilGlobalSec
            ? Number(coveredUntilGlobalSec.toFixed(2))
            : seg.startSec;

        mergedSegments.push({
          ...seg,
          startSec: effectiveStart,
          endSec: Math.max(effectiveStart, seg.endSec),
          text: segmentText,
        });
        textParts.push(segmentText);
      }
    } else if (chunk.rawText.trim().length > 0) {
      const prev = textParts[textParts.length - 1] ?? '';
      const cleaned =
        chunk.chunkIndex > 0 && prev
          ? deduplicateLeadingText(prev, chunk.rawText)
          : chunk.rawText.trim();
      if (cleaned) {
        const startSec = Number(Math.max(offset, coveredUntilGlobalSec).toFixed(2));
        const endSec = Number((offset + chunk.durationSec).toFixed(2));
        mergedSegments.push({
          id: `seg-${chunk.chunkIndex}-0`,
          chunkIndex: chunk.chunkIndex,
          startSec,
          endSec: Math.max(startSec, endSec),
          text: cleaned,
        });
        textParts.push(cleaned);
      }
    } else {
      warnings.push(`Ses parçası ${chunk.chunkIndex + 1} boş transkript döndürdü.`);
    }

    const chunkLastEnd =
      mergedSegments.length > 0
        ? mergedSegments[mergedSegments.length - 1]!.endSec
        : offset + chunk.durationSec;
    coveredUntilGlobalSec = Math.max(coveredUntilGlobalSec, chunkLastEnd);
  }

  return {
    fullText: textParts.join(' ').replace(/\s+/g, ' ').trim(),
    segments: mergedSegments,
    warnings,
  };
}
