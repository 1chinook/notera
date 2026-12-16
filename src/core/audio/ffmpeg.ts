import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AudioFfmpegRunner, ChunkPlanItem } from './types.js';

const execFileAsync = promisify(execFile);

const MAX_SAFE_CHUNK_WITH_TAIL_SEC = 28 * 60; // stay safely below 30m word-timestamp limit

export const AMPHITHEATER_AUDIO_FILTER =
  'highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11';

export interface BuildFfmpegChunkArgsParams {
  inputPath: string;
  outputPath: string;
  startOffsetSec?: number;
  durationSec?: number;
  enableDenoiseFilter?: boolean;
}

/**
 * Builds deterministic ffmpeg CLI arguments for 16 kHz mono AAC chunking/preprocessing.
 */
export function buildFfmpegChunkArgs(params: BuildFfmpegChunkArgsParams): string[] {
  const args: string[] = ['-y'];
  if (params.startOffsetSec !== undefined && params.startOffsetSec > 0) {
    args.push('-ss', String(params.startOffsetSec));
  }
  if (params.durationSec !== undefined && params.durationSec > 0) {
    args.push('-t', String(params.durationSec));
  }
  args.push('-i', params.inputPath, '-vn');

  if (params.enableDenoiseFilter ?? true) {
    args.push('-af', AMPHITHEATER_AUDIO_FILTER);
  }

  args.push('-ac', '1', '-ar', '16000', '-c:a', 'aac', '-b:a', '64k', params.outputPath);
  return args;
}

/**
 * Computes an overlapped chunking plan.
 * Default: 20 min (1200s) chunks with 18s overlap so explanations are not cut mid-sentence.
 */
export function computeChunkPlan(
  totalDurationSec: number,
  chunkDurationSec = 20 * 60,
  overlapSec = 18,
): ChunkPlanItem[] {
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= 0) {
    return [
      {
        chunkIndex: 0,
        startOffsetSec: 0,
        durationSec: 0,
        overlapSec: 0,
      },
    ];
  }

  const safeChunkDur = Math.max(60, Math.floor(chunkDurationSec));
  const safeOverlap = Math.max(
    0,
    Math.min(Math.floor(overlapSec), Math.floor(safeChunkDur / 4)),
  );

  if (totalDurationSec <= safeChunkDur) {
    return [
      {
        chunkIndex: 0,
        startOffsetSec: 0,
        durationSec: Math.ceil(totalDurationSec),
        overlapSec: 0,
      },
    ];
  }

  const stepSec = Math.max(30, safeChunkDur - safeOverlap);
  const items: ChunkPlanItem[] = [];
  let start = 0;
  let index = 0;

  while (start < totalDurationSec) {
    const remaining = totalDurationSec - start;
    let dur = Math.min(safeChunkDur, Math.ceil(remaining));
    const afterThis = totalDurationSec - (start + stepSec);

    // Absorb tiny trailing remainder into current chunk if still <= 28 minutes
    if (
      afterThis > 0 &&
      afterThis <= Math.max(60, safeOverlap * 3) &&
      Math.ceil(remaining) <= MAX_SAFE_CHUNK_WITH_TAIL_SEC
    ) {
      dur = Math.ceil(remaining);
    }

    items.push({
      chunkIndex: index,
      startOffsetSec: start,
      durationSec: dur,
      overlapSec: index === 0 ? 0 : safeOverlap,
    });

    if (start + dur >= totalDurationSec) {
      break;
    }

    start += stepSec;
    index += 1;
  }

  return items;
}

/**
 * Node child_process implementation wrapping local `ffmpeg` / `ffprobe` binaries.
 */
export class NodeFfmpegRunner implements AudioFfmpegRunner {
  private readonly ffmpegBin: string;
  private readonly ffprobeBin: string;

  constructor(options?: { ffmpegBin?: string; ffprobeBin?: string }) {
    this.ffmpegBin = options?.ffmpegBin ?? 'ffmpeg';
    this.ffprobeBin = options?.ffprobeBin ?? 'ffprobe';
  }

  async isAvailable(): Promise<boolean> {
    try {
      await execFileAsync(this.ffmpegBin, ['-version'], { timeout: 5_000 });
      return true;
    } catch {
      return false;
    }
  }

  async probeDurationSec(filePath: string): Promise<number | null> {
    try {
      const { stdout } = await execFileAsync(
        this.ffprobeBin,
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          filePath,
        ],
        { timeout: 15_000 },
      );
      const parsed = Number.parseFloat(stdout.trim());
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  async splitChunk(params: {
    inputPath: string;
    outputPath: string;
    startOffsetSec: number;
    durationSec: number;
    enableDenoiseFilter?: boolean;
  }): Promise<void> {
    fs.mkdirSync(path.dirname(params.outputPath), { recursive: true });
    const args = buildFfmpegChunkArgs(params);
    await execFileAsync(this.ffmpegBin, args, { timeout: 180_000 });
  }
}
