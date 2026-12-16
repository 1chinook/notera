export type {
  AudioChunkFile,
  AudioFfmpegRunner,
  ChunkPlanItem,
  TranscribeClientLike,
  TranscribeLectureOptions,
  TranscribeLectureResult,
  TranscribeRequestParams,
  TranscribeResponseResult,
  UploadedRemoteAudioFile,
} from './types.js';

export {
  AMPHITHEATER_AUDIO_FILTER,
  NodeFfmpegRunner,
  buildFfmpegChunkArgs,
  computeChunkPlan,
  type BuildFfmpegChunkArgsParams,
} from './ffmpeg.js';
export {
  groupWordsIntoSegments,
  mergeChunkTranscripts,
  parseDurationOffsetSec,
} from './merge.js';
export {
  createGeminiTranscribeClient,
  transcribeLectureAudio,
} from './transcriber.js';
