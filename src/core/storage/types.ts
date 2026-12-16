import { z } from 'zod';
import type { SynthesisMode } from '../lecture/cache-schemas.js';

export const AppSettingsSchema = z.object({
  obsidianVaultDir: z.string().default(''),
  autoExportObsidian: z.boolean().default(false),
  defaultSynthesisMode: z.enum(['fast', 'deep']).default('deep'),
  audioChunkMinutes: z.number().int().min(5).max(28).default(20),
  audioOverlapSec: z.number().int().min(0).max(60).default(18),
  audioDenoiseFilter: z.boolean().default(true),
});

export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const CourseRecordSchema = z.object({
  id: z.string().min(1),
  code: z.string().default(''),
  name: z.string().min(1),
  instructor: z.string().default(''),
  createdAt: z.string().min(1),
});

export type CourseRecord = z.infer<typeof CourseRecordSchema>;

export const UploadedAudioMetaSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  storedName: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().min(0),
  sha256: z.string().min(1),
  uploadedAt: z.string().min(1),
});

export type UploadedAudioMeta = z.infer<typeof UploadedAudioMetaSchema>;

export const UploadedBoardMetaSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  storedName: z.string().min(1),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  sizeBytes: z.number().int().min(0),
  sha256: z.string().min(1),
  capturedAt: z.string().optional(),
  uploadedAt: z.string().min(1),
  orderIndex: z.number().int().min(1),
});

export type UploadedBoardMeta = z.infer<typeof UploadedBoardMetaSchema>;

export const RenderedSlidePageMetaSchema = z.object({
  pageNumber: z.number().int().min(1),
  storedName: z.string().min(1),
  mimeType: z.enum(['image/jpeg', 'image/png']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sha256: z.string().min(1),
});

export type RenderedSlidePageMeta = z.infer<typeof RenderedSlidePageMetaSchema>;

export const UploadedSlideMetaSchema = z.object({
  id: z.string().min(1),
  fileName: z.string().min(1),
  storedName: z.string().default(''),
  sizeBytes: z.number().int().min(0),
  sha256: z.string().min(1),
  pageRange: z.string().default(''),
  renderedPages: z.array(RenderedSlidePageMetaSchema).default([]),
  uploadedAt: z.string().min(1),
});

export type UploadedSlideMeta = z.infer<typeof UploadedSlideMetaSchema>;

export const StageStatusSchema = z.enum([
  'idle',
  'running',
  'completed',
  'cached',
  'skipped',
  'failed',
]);

export type StageStatus = z.infer<typeof StageStatusSchema>;

export const SessionStageInfoSchema = z.object({
  status: StageStatusSchema.default('idle'),
  updatedAt: z.string().optional(),
  modelId: z.string().optional(),
  error: z.string().optional(),
  detail: z.string().optional(),
});

export type SessionStageInfo = z.infer<typeof SessionStageInfoSchema>;

export const SessionRecordSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  courseId: z.string().min(1),
  courseName: z.string().min(1),
  title: z.string().min(1),
  languageHint: z.enum(['tr', 'en', 'mixed']).default('tr'),
  synthesisMode: z.enum(['fast', 'deep']).default('deep'),
  audioDenoiseFilter: z.boolean().default(true),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  audio: UploadedAudioMetaSchema.nullable().default(null),
  boards: z.array(UploadedBoardMetaSchema).default([]),
  slides: UploadedSlideMetaSchema.nullable().default(null),
  stages: z.object({
    boards: SessionStageInfoSchema.default({ status: 'idle' }),
    slides: SessionStageInfoSchema.default({ status: 'idle' }),
    transcript: SessionStageInfoSchema.default({ status: 'idle' }),
    guide: SessionStageInfoSchema.default({ status: 'idle' }),
  }),
  lastExport: z
    .object({
      exportedAt: z.string(),
      markdownPath: z.string(),
      assetCount: z.number().int().min(0),
    })
    .nullable()
    .default(null),
});

export type SessionRecord = z.infer<typeof SessionRecordSchema>;

export interface CreateSessionInput {
  courseId: string;
  title: string;
  languageHint?: 'tr' | 'en' | 'mixed';
  synthesisMode?: SynthesisMode;
  audioDenoiseFilter?: boolean;
}
