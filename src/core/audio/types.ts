import type { TokenUsage } from '../ai/types.js';
import type {
  TranscriptChunkCache,
  TranscriptData,
  TranscriptWord,
} from '../lecture/cache-schemas.js';

export interface ChunkPlanItem {
  chunkIndex: number;
  startOffsetSec: number;
  durationSec: number;
  overlapSec: number;
}

export interface AudioChunkFile extends ChunkPlanItem {
  filePath: string;
  mimeType: string;
  sha256: string;
}

export interface AudioFfmpegRunner {
  isAvailable(): Promise<boolean>;
  probeDurationSec(filePath: string): Promise<number | null>;
  splitChunk(params: {
    inputPath: string;
    outputPath: string;
    startOffsetSec: number;
    durationSec: number;
    enableDenoiseFilter?: boolean;
  }): Promise<void>;
}

export interface UploadedRemoteAudioFile {
  name?: string;
  uri: string;
  mimeType: string;
}

export interface TranscribeRequestParams {
  fileUri: string;
  mimeType: string;
  model: string;
  customVocabulary: string[];
  languageCodes: string[];
  enableWordTimestamps: boolean;
}

export interface TranscribeResponseResult {
  rawText: string;
  words: TranscriptWord[];
  usage: TokenUsage;
}

export interface TranscribeClientLike {
  uploadAudio(filePath: string, mimeType: string): Promise<UploadedRemoteAudioFile>;
  transcribe(params: TranscribeRequestParams): Promise<TranscribeResponseResult>;
  deleteFile?(fileName: string): Promise<void>;
}

export interface TranscribeLectureOptions {
  sessionId: string;
  audioId: string;
  audioFileName: string;
  audioFilePath: string;
  audioMimeType: string;
  chunksOutputDir: string;
  model?: string;
  languageHint?: 'tr' | 'en' | 'mixed';
  customVocabulary?: string[];
  chunkDurationSec?: number;
  overlapSec?: number;
  chunkThresholdSec?: number;
  audioDenoiseFilter?: boolean;
  readChunkCache: (chunkIndex: number) => TranscriptChunkCache | null;
  writeChunkCache: (chunk: TranscriptChunkCache) => void;
  signal?: AbortSignal;
}

export interface TranscribeLectureResult {
  transcript: TranscriptData;
  usage: TokenUsage;
  resumedChunks: number;
  transcribedChunks: number;
}
