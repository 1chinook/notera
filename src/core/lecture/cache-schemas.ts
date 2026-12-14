import { z } from 'zod';
import type { GeminiModelId } from '../ai/types.js';
import { NoteDocumentSchema } from '../board-ocr/schema.js';
import { LectureGuideDocumentSchema } from './guide-schema.js';

export type SynthesisMode = 'fast' | 'deep';

export const SYNTHESIS_MODEL_MAP: Record<SynthesisMode, GeminiModelId> = {
  fast: 'gemini-4-hydrogen',
  deep: 'gemini-4-neon',
};

export const TokenUsageSchema = z.object({
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  thoughtTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  model: z.string().min(1),
});

export function createStageCacheEnvelopeSchema<
  TStage extends string,
  TData extends z.ZodTypeAny,
>(stage: TStage, dataSchema: TData) {
  return z.object({
    schemaVersion: z.literal(1),
    stage: z.literal(stage),
    inputHash: z.string().min(1),
    modelId: z.string().min(1),
    generatedAt: z.string().min(1),
    usage: TokenUsageSchema,
    data: dataSchema,
  });
}

export const TranscriptWordSchema = z.object({
  word: z.string(),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
  speaker: z.string().optional(),
});

export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;

export const TranscriptSegmentSchema = z.object({
  id: z.string().min(1),
  chunkIndex: z.number().int().min(0),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
  speaker: z.string().optional(),
  text: z.string(),
});

export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

export const TranscriptChunkCacheSchema = z.object({
  schemaVersion: z.literal(1),
  chunkIndex: z.number().int().min(0),
  inputHash: z.string().min(1),
  modelId: z.string().min(1),
  startOffsetSec: z.number().min(0),
  durationSec: z.number().min(0),
  overlapSec: z.number().min(0),
  rawText: z.string(),
  words: z.array(TranscriptWordSchema),
  segments: z.array(TranscriptSegmentSchema),
  generatedAt: z.string().min(1),
  usage: TokenUsageSchema,
});

export type TranscriptChunkCache = z.infer<typeof TranscriptChunkCacheSchema>;

export const TranscriptDataSchema = z.object({
  audioId: z.string().min(1),
  fileName: z.string().min(1),
  totalDurationSec: z.number().min(0),
  chunkDurationSec: z.number().min(0),
  overlapSec: z.number().min(0),
  usedFfmpeg: z.boolean(),
  wordTimestampsEnabled: z.boolean(),
  customVocabularyCount: z.number().int().min(0),
  chunkCount: z.number().int().min(1),
  fullText: z.string(),
  segments: z.array(TranscriptSegmentSchema),
  warnings: z.array(z.string()).default([]),
});

export type TranscriptData = z.infer<typeof TranscriptDataSchema>;

export const BoardItemResultSchema = z.object({
  boardId: z.string().min(1),
  boardIndex: z.number().int().min(1),
  fileName: z.string().min(1),
  capturedAt: z.string().optional(),
  fileSha256: z.string().min(1),
  modelId: z.string().min(1),
  latencyMs: z.number().min(0),
  document: NoteDocumentSchema,
});

export type BoardItemResult = z.infer<typeof BoardItemResultSchema>;

export const BoardsDataSchema = z.object({
  items: z.array(BoardItemResultSchema),
  mergedDocument: NoteDocumentSchema.nullable(),
});

export type BoardsData = z.infer<typeof BoardsDataSchema>;

export const SlideFigureSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  boundingBox: z.object({
    ymin: z.number().int().min(0).max(1000),
    xmin: z.number().int().min(0).max(1000),
    ymax: z.number().int().min(0).max(1000),
    xmax: z.number().int().min(0).max(1000),
  }),
});

export const SlidePageAnalysisSchema = z.object({
  pageNumber: z.number().int().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  keyPoints: z.array(z.string()).default([]),
  formulasLatex: z.array(z.string()).default([]),
  figures: z.array(SlideFigureSchema).default([]),
});

export type SlidePageAnalysis = z.infer<typeof SlidePageAnalysisSchema>;

export const SlidesDataSchema = z.object({
  sourcePdfName: z.string(),
  pageRange: z.string(),
  pages: z.array(SlidePageAnalysisSchema),
  extractedVocabulary: z.array(z.string()).default([]),
});

export type SlidesData = z.infer<typeof SlidesDataSchema>;

export const TranscriptCacheEnvelopeSchema = createStageCacheEnvelopeSchema(
  'transcript',
  TranscriptDataSchema,
);
export const BoardsCacheEnvelopeSchema = createStageCacheEnvelopeSchema(
  'boards',
  BoardsDataSchema,
);
export const SlidesCacheEnvelopeSchema = createStageCacheEnvelopeSchema(
  'slides',
  SlidesDataSchema,
);
export const GuideCacheEnvelopeSchema = createStageCacheEnvelopeSchema(
  'guide',
  LectureGuideDocumentSchema,
);

export type TranscriptCacheEnvelope = z.infer<typeof TranscriptCacheEnvelopeSchema>;
export type BoardsCacheEnvelope = z.infer<typeof BoardsCacheEnvelopeSchema>;
export type SlidesCacheEnvelope = z.infer<typeof SlidesCacheEnvelopeSchema>;
export type GuideCacheEnvelope = z.infer<typeof GuideCacheEnvelopeSchema>;
