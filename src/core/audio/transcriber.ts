import fs from 'node:fs';
import path from 'node:path';
import { createGenAIClient } from '../ai/client.js';
import { withRetry } from '../ai/retry.js';
import type { TokenUsage } from '../ai/types.js';
import { extractTokenUsage, mergeTokenUsage } from '../ai/usage.js';
import { normalizeTurkishNfc } from '../board-ocr/schema.js';
import type {
  TranscriptChunkCache,
  TranscriptData,
  TranscriptWord,
} from '../lecture/cache-schemas.js';
import { sha256File, sha256Object } from '../storage/fs-utils.js';
import { computeChunkPlan } from './ffmpeg.js';
import {
  groupWordsIntoSegments,
  mergeChunkTranscripts,
  parseDurationOffsetSec,
} from './merge.js';
import type {
  AudioChunkFile,
  AudioFfmpegRunner,
  TranscribeClientLike,
  TranscribeLectureOptions,
  TranscribeLectureResult,
} from './types.js';

const DEFAULT_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const DEFAULT_CHUNK_DURATION_SEC = 20 * 60;
const DEFAULT_OVERLAP_SEC = 18;
const DEFAULT_CHUNK_THRESHOLD_SEC = 25 * 60;
const WORD_TIMESTAMP_MAX_AUDIO_SEC = 30 * 60;

interface RawAnnotation {
  type?: string;
  text?: string;
  speaker?: string;
  start_offset?: string;
  end_offset?: string;
}

function extractWordAnnotationsFromInteraction(interaction: unknown): TranscriptWord[] {
  if (typeof interaction !== 'object' || interaction === null) return [];
  const steps = (interaction as { steps?: unknown }).steps;
  if (!Array.isArray(steps)) return [];

  const words: TranscriptWord[] = [];
  for (const step of steps) {
    if (typeof step !== 'object' || step === null) continue;
    const typedStep = step as { type?: string; content?: unknown };
    if (typedStep.type !== 'model_output' || !Array.isArray(typedStep.content)) continue;

    for (const part of typedStep.content) {
      if (typeof part !== 'object' || part === null) continue;
      const typedPart = part as { type?: string; annotations?: unknown };
      if (typedPart.type !== 'text' || !Array.isArray(typedPart.annotations)) continue;

      for (const ann of typedPart.annotations as RawAnnotation[]) {
        if (ann.type !== 'word_info' || !ann.text) continue;
        const startSec = parseDurationOffsetSec(ann.start_offset);
        const endSec = Math.max(startSec, parseDurationOffsetSec(ann.end_offset));
        words.push({
          word: normalizeTurkishNfc(ann.text),
          startSec,
          endSec,
          ...(ann.speaker ? { speaker: ann.speaker } : {}),
        });
      }
    }
  }

  return words;
}

/**
 * Creates a Gemini 3.5 Transcribe client backed by `@google/genai` Files API + Interactions API (`v1beta`).
 */
export function createGeminiTranscribeClient(apiKey: string): TranscribeClientLike {
  const ai = createGenAIClient({
    apiKey,
    apiVersion: 'v1beta',
    timeoutMs: 300_000,
  });

  return {
    async uploadAudio(filePath, mimeType) {
      const uploaded = await ai.files.upload({
        file: filePath,
        config: { mimeType },
      });
      if (!uploaded.uri) {
        throw new Error('Files API ses yüklemesi URI döndürmedi.');
      }
      return {
        ...(uploaded.name ? { name: uploaded.name } : {}),
        uri: uploaded.uri,
        mimeType: uploaded.mimeType ?? mimeType,
      };
    },

    async transcribe(params) {
      const interaction = (await ai.interactions.create({
        model: params.model,
        store: false,
        input: [
          {
            type: 'audio',
            uri: params.fileUri,
            mime_type: params.mimeType,
          },
        ],
        generation_config: {
          transcription_config: {
            ...(params.languageCodes.length > 0
              ? { language_codes: params.languageCodes }
              : {}),
            ...(params.customVocabulary.length > 0
              ? { custom_vocabulary: params.customVocabulary.slice(0, 1_000) }
              : {}),
            mode: params.enableWordTimestamps
              ? {
                  type: 'verbatim',
                  timestamp_granularities: ['word'],
                }
              : 'smart',
          },
        },
      } as unknown as Parameters<typeof ai.interactions.create>[0])) as unknown as {
        output_text?: string | null;
        usage?: Parameters<typeof extractTokenUsage>[0];
        steps?: unknown;
      };

      const rawText = normalizeTurkishNfc((interaction.output_text ?? '').trim());
      const words = extractWordAnnotationsFromInteraction(interaction);
      const usage = extractTokenUsage(interaction.usage, params.model);

      return {
        rawText,
        words,
        usage,
      };
    },

    async deleteFile(fileName) {
      try {
        await ai.files.delete({ name: fileName });
      } catch {
        // Best-effort cleanup; Files API objects auto-expire in 48 hours
      }
    },
  };
}

function resolveLanguageCodes(hint: 'tr' | 'en' | 'mixed' | undefined): string[] {
  if (hint === 'tr') return ['tr-TR'];
  if (hint === 'en') return ['en-US'];
  return []; // automatic detection + dynamic code-switching
}

/**
 * Transcribes lecture audio with optional `ffmpeg` chunking (20 min, 18s overlap),
 * per-chunk disk caching for resume-on-failure, and domain vocabulary biasing.
 */
export async function transcribeLectureAudio(
  client: TranscribeClientLike,
  ffmpeg: AudioFfmpegRunner,
  options: TranscribeLectureOptions,
): Promise<TranscribeLectureResult> {
  const model = options.model ?? DEFAULT_TRANSCRIBE_MODEL;
  const chunkDurationSec = options.chunkDurationSec ?? DEFAULT_CHUNK_DURATION_SEC;
  const overlapSec = options.overlapSec ?? DEFAULT_OVERLAP_SEC;
  const chunkThresholdSec = options.chunkThresholdSec ?? DEFAULT_CHUNK_THRESHOLD_SEC;
  const enableDenoiseFilter = options.audioDenoiseFilter ?? true;
  const filterTag = enableDenoiseFilter ? 'dn' : 'raw';
  const vocabulary = (options.customVocabulary ?? []).slice(0, 1_000);
  const languageCodes = resolveLanguageCodes(options.languageHint);

  const ffmpegAvailable = await ffmpeg.isAvailable();
  const probedDuration = ffmpegAvailable
    ? await ffmpeg.probeDurationSec(options.audioFilePath)
    : null;
  const totalDurationSec = probedDuration ?? 0;

  const warnings: string[] = [];
  const shouldChunk =
    ffmpegAvailable && totalDurationSec > chunkThresholdSec;

  const chunkFiles: AudioChunkFile[] = [];
  let enableWordTimestamps = true;

  if (shouldChunk) {
    const plan = computeChunkPlan(totalDurationSec, chunkDurationSec, overlapSec);
    fs.mkdirSync(options.chunksOutputDir, { recursive: true });

    for (const item of plan) {
      const chunkPath = path.join(
        options.chunksOutputDir,
        `chunk-${String(item.chunkIndex).padStart(3, '0')}-${filterTag}.m4a`,
      );
      if (!fs.existsSync(chunkPath)) {
        await ffmpeg.splitChunk({
          inputPath: options.audioFilePath,
          outputPath: chunkPath,
          startOffsetSec: item.startOffsetSec,
          durationSec: item.durationSec,
          enableDenoiseFilter,
        });
      }
      chunkFiles.push({
        ...item,
        filePath: chunkPath,
        mimeType: 'audio/mp4',
        sha256: sha256File(chunkPath),
      });
    }
  } else {
    if (!ffmpegAvailable) {
      warnings.push(
        'Sistemde ffmpeg bulunamadığı için ses kaydı tek parça olarak işlendi.',
      );
      if (totalDurationSec === 0) {
        // Without ffprobe we don't know if recording exceeds 30 min;
        // keep word timestamps enabled for typical single lectures unless file size suggests >30m.
        const sizeMb = fs.statSync(options.audioFilePath).size / (1024 * 1024);
        if (sizeMb > 45) {
          enableWordTimestamps = false;
          warnings.push(
            'Ses dosyası büyük olduğu ve ffmpeg bulunmadığı için kelime zaman damgaları devre dışı bırakıldı.',
          );
        }
      }
    }

    if (totalDurationSec > WORD_TIMESTAMP_MAX_AUDIO_SEC) {
      enableWordTimestamps = false;
      warnings.push(
        'Ses süresi 30 dakikayı aştığı ve parçalanmadığı için kelime zaman damgaları kapatıldı.',
      );
    }

    let singleFilePath = options.audioFilePath;
    let singleMimeType = options.audioMimeType;

    if (ffmpegAvailable && enableDenoiseFilter) {
      fs.mkdirSync(options.chunksOutputDir, { recursive: true });
      const filteredPath = path.join(options.chunksOutputDir, 'chunk-000-dn.m4a');
      if (!fs.existsSync(filteredPath)) {
        await ffmpeg.splitChunk({
          inputPath: options.audioFilePath,
          outputPath: filteredPath,
          startOffsetSec: 0,
          durationSec: 0,
          enableDenoiseFilter: true,
        });
      }
      singleFilePath = filteredPath;
      singleMimeType = 'audio/mp4';
    }

    chunkFiles.push({
      chunkIndex: 0,
      startOffsetSec: 0,
      durationSec: totalDurationSec,
      overlapSec: 0,
      filePath: singleFilePath,
      mimeType: singleMimeType,
      sha256: sha256File(singleFilePath),
    });
  }

  const vocabHash = sha256Object({ vocabulary, languageCodes });
  const chunkCaches: TranscriptChunkCache[] = [];
  const usages: TokenUsage[] = [];
  let resumedChunks = 0;
  let transcribedChunks = 0;

  for (const chunk of chunkFiles) {
    if (options.signal?.aborted) {
      throw new DOMException('Transkripsiyon iptal edildi.', 'AbortError');
    }

    const chunkInputHash = sha256Object({
      chunkSha256: chunk.sha256,
      startOffsetSec: chunk.startOffsetSec,
      overlapSec: chunk.overlapSec,
      model,
      vocabHash,
      enableWordTimestamps,
      enableDenoiseFilter: ffmpegAvailable ? enableDenoiseFilter : false,
    });

    const cached = options.readChunkCache(chunk.chunkIndex);
    if (cached && cached.inputHash === chunkInputHash) {
      chunkCaches.push(cached);
      usages.push(cached.usage);
      resumedChunks += 1;
      continue;
    }

    const uploaded = await withRetry(
      () => client.uploadAudio(chunk.filePath, chunk.mimeType),
      { maxAttempts: 3, initialDelayMs: 1_000, signal: options.signal },
    );

    try {
      const response = await withRetry(
        () =>
          client.transcribe({
            fileUri: uploaded.uri,
            mimeType: uploaded.mimeType,
            model,
            customVocabulary: vocabulary,
            languageCodes,
            enableWordTimestamps,
          }),
        { maxAttempts: 3, initialDelayMs: 1_500, signal: options.signal },
      );

      const segments = groupWordsIntoSegments(
        response.words,
        chunk.chunkIndex,
        response.rawText,
        chunk.durationSec,
      );

      const chunkCache: TranscriptChunkCache = {
        schemaVersion: 1,
        chunkIndex: chunk.chunkIndex,
        inputHash: chunkInputHash,
        modelId: model,
        startOffsetSec: chunk.startOffsetSec,
        durationSec: chunk.durationSec,
        overlapSec: chunk.overlapSec,
        rawText: response.rawText,
        words: response.words,
        segments,
        generatedAt: new Date().toISOString(),
        usage: response.usage,
      };

      options.writeChunkCache(chunkCache);
      chunkCaches.push(chunkCache);
      usages.push(response.usage);
      transcribedChunks += 1;
    } finally {
      if (uploaded.name && client.deleteFile) {
        await client.deleteFile(uploaded.name);
      }
    }
  }

  const merged = mergeChunkTranscripts(chunkCaches);
  const stats = mergeTokenUsage(usages);
  const aggregateUsage: TokenUsage = {
    inputTokens: stats.totalInputTokens,
    outputTokens: stats.totalOutputTokens,
    thoughtTokens: stats.totalThoughtTokens,
    totalTokens: stats.totalTokens,
    model,
  };

  const effectiveDuration =
    totalDurationSec > 0
      ? totalDurationSec
      : merged.segments.length > 0
        ? merged.segments[merged.segments.length - 1]!.endSec
        : 0;

  const transcript: TranscriptData = {
    audioId: options.audioId,
    fileName: options.audioFileName,
    totalDurationSec: effectiveDuration,
    chunkDurationSec: shouldChunk ? chunkDurationSec : effectiveDuration,
    overlapSec: shouldChunk ? overlapSec : 0,
    usedFfmpeg: shouldChunk,
    wordTimestampsEnabled: enableWordTimestamps,
    customVocabularyCount: vocabulary.length,
    chunkCount: chunkCaches.length,
    fullText: merged.fullText,
    segments: merged.segments,
    warnings: [...warnings, ...merged.warnings],
  };

  return {
    transcript,
    usage: aggregateUsage,
    resumedChunks,
    transcribedChunks,
  };
}
