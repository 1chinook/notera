import fs from 'node:fs';
import { mergeTokenUsage } from '../ai/usage.js';
import type { TokenUsage, UsageStats } from '../ai/types.js';
import {
  NodeFfmpegRunner,
  createGeminiTranscribeClient,
  transcribeLectureAudio,
  type AudioFfmpegRunner,
  type TranscribeClientLike,
} from '../audio/index.js';
import {
  BOARD_PREPROCESS_VERSION,
  createAutoGeminiRecognizer,
  mergeNoteDocuments,
  preprocessBoardImage,
  type BoardRecognizer,
} from '../board-ocr/index.js';
import { exportLectureToObsidian } from '../export/obsidian.js';
import type { ExportAssetInput } from '../export/types.js';
import {
  SYNTHESIS_MODEL_MAP,
  type BoardItemResult,
  type BoardsCacheEnvelope,
  type BoardsData,
  type GuideCacheEnvelope,
  type SlidesCacheEnvelope,
  type SlidesData,
  type SynthesisMode,
  type TranscriptCacheEnvelope,
  type TranscriptData,
} from '../lecture/cache-schemas.js';
import {
  lectureGuideToObsidianInput,
  type LectureGuideDocument,
} from '../lecture/guide-schema.js';
import { extractDomainVocabulary } from '../lecture/vocabulary.js';
import type { PageImagePayload } from '../pdf/types.js';
import { resolveInsideDir, sha256Object } from '../storage/fs-utils.js';
import type { SessionStore } from '../storage/session-store.js';
import type { SessionRecord } from '../storage/types.js';
import {
  analyzeSlidePages,
  createGeminiSlidesAnalyzerClient,
  type SlidesAnalyzerClientLike,
} from './slides-analyzer.js';
import {
  SYNTHESIS_PROMPT_VERSION,
  createGeminiSynthesisClient,
  synthesizeLectureGuide,
  type SynthesisClientLike,
} from './synthesizer.js';

export type PipelineStageName = 'boards' | 'slides' | 'transcript' | 'guide';

export interface PipelineDependencies {
  apiKey?: string;
  boardRecognizer?: BoardRecognizer;
  preprocessBoard?: typeof preprocessBoardImage;
  slidesClient?: SlidesAnalyzerClientLike;
  transcribeClient?: TranscribeClientLike;
  synthesisClient?: SynthesisClientLike;
  ffmpeg?: AudioFfmpegRunner;
  transcribeModel?: string;
  slidesModel?: string;
}

export interface RunPipelineOptions {
  synthesisMode?: SynthesisMode;
  audioDenoiseFilter?: boolean;
  forceStages?: readonly PipelineStageName[];
  signal?: AbortSignal;
}

export interface RunPipelineResult {
  session: SessionRecord;
  guide: LectureGuideDocument;
  transcript: TranscriptData | null;
  boards: BoardsData | null;
  slides: SlidesData | null;
  cacheHits: Record<PipelineStageName, boolean>;
  usage: UsageStats;
  autoExportedPath?: string;
}

function resolveDependencies(deps: PipelineDependencies): {
  boardRecognizer: BoardRecognizer;
  slidesClient: SlidesAnalyzerClientLike;
  transcribeClient: TranscribeClientLike;
  synthesisClient: SynthesisClientLike;
  ffmpeg: AudioFfmpegRunner;
  transcribeModel: string;
  slidesModel: string;
} {
  const apiKey = deps.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
  const needKey =
    !deps.boardRecognizer ||
    !deps.slidesClient ||
    !deps.transcribeClient ||
    !deps.synthesisClient;

  if (needKey && !apiKey) {
    throw new Error(
      'GEMINI_API_KEY tanımlı değil. Lütfen .env dosyasına API anahtarınızı ekleyin.',
    );
  }

  return {
    boardRecognizer:
      deps.boardRecognizer ?? createAutoGeminiRecognizer({ apiKey }),
    slidesClient:
      deps.slidesClient ?? createGeminiSlidesAnalyzerClient(apiKey),
    transcribeClient:
      deps.transcribeClient ?? createGeminiTranscribeClient(apiKey),
    synthesisClient:
      deps.synthesisClient ?? createGeminiSynthesisClient(apiKey),
    ffmpeg: deps.ffmpeg ?? new NodeFfmpegRunner(),
    transcribeModel:
      deps.transcribeModel ??
      process.env.GEMINI_MODEL_TRANSCRIBE ??
      'gemini-3.5-transcribe',
    slidesModel:
      deps.slidesModel ??
      process.env.GEMINI_MODEL_BOARD_DEFAULT ??
      'gemini-4-hydrogen',
  };
}

function emptyUsage(model: string): TokenUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    thoughtTokens: 0,
    totalTokens: 0,
    model,
  };
}

export function buildObsidianAssetsForSession(
  store: SessionStore,
  session: SessionRecord,
): ExportAssetInput[] {
  const paths = store.getSessionPaths(session.id);
  const assets: ExportAssetInput[] = [];

  for (const board of session.boards) {
    const fullPath = resolveInsideDir(paths.boardsDir, board.storedName);
    if (!fs.existsSync(fullPath)) continue;
    assets.push({
      id: board.id,
      fileNameHint: `Tahta ${board.orderIndex}`,
      base64Data: fs.readFileSync(fullPath).toString('base64'),
      mimeType: board.mimeType,
    });
  }

  if (session.slides) {
    for (const page of session.slides.renderedPages) {
      const fullPath = resolveInsideDir(paths.slidePagesDir, page.storedName);
      if (!fs.existsSync(fullPath)) continue;
      assets.push({
        id: `slide-p${page.pageNumber}`,
        fileNameHint: `Slayt s${page.pageNumber}`,
        base64Data: fs.readFileSync(fullPath).toString('base64'),
        mimeType: page.mimeType,
      });
    }
  }

  return assets;
}

/**
 * Executes the multi-stage lecture pipeline with hash-based disk caching:
 * 1) Parallel Board OCR + Slide Page Analysis
 * 2) Domain vocabulary extraction
 * 3) Overlapped chunked Audio Transcription (resume-on-failure per chunk)
 * 4) Pedagogical LectureGuideDocument synthesis
 * 5) Optional Obsidian auto-export (disabled by default)
 */
export async function runSessionPipeline(
  store: SessionStore,
  sessionId: string,
  deps: PipelineDependencies = {},
  options: RunPipelineOptions = {},
): Promise<RunPipelineResult> {
  let session = store.getSession(sessionId);
  if (!session) {
    throw new Error(`Oturum bulunamadı: ${sessionId}`);
  }

  if (
    !session.audio &&
    session.boards.length === 0 &&
    (!session.slides || session.slides.renderedPages.length === 0)
  ) {
    throw new Error(
      'İşleme başlamak için en az bir ses kaydı, tahta fotoğrafı veya işlenmiş slayt sayfası yükleyin.',
    );
  }

  const resolved = resolveDependencies(deps);
  const preprocessBoard = deps.preprocessBoard ?? preprocessBoardImage;
  const settings = store.getSettings();
  const synthesisMode = options.synthesisMode ?? session.synthesisMode;
  const audioDenoiseFilter =
    options.audioDenoiseFilter ??
    session.audioDenoiseFilter ??
    settings.audioDenoiseFilter;
  const forceSet = new Set<PipelineStageName>(options.forceStages ?? []);
  const paths = store.getSessionPaths(sessionId);

  if (
    session.synthesisMode !== synthesisMode ||
    session.audioDenoiseFilter !== audioDenoiseFilter
  ) {
    session = store.saveSession({
      ...session,
      synthesisMode,
      audioDenoiseFilter,
    });
  }

  const cacheHits: Record<PipelineStageName, boolean> = {
    boards: false,
    slides: false,
    transcript: false,
    guide: false,
  };
  const stageUsages: TokenUsage[] = [];

  const updateStage = (
    stage: PipelineStageName,
    patch: SessionRecord['stages'][PipelineStageName],
  ) => {
    session = store.saveSession({
      ...session!,
      stages: {
        ...session!.stages,
        [stage]: patch,
      },
    });
  };

  // --- Stage 1A: Board OCR ---
  const runBoardsStage = async (): Promise<BoardsCacheEnvelope | null> => {
    if (session!.boards.length === 0) {
      updateStage('boards', {
        status: 'skipped',
        updatedAt: new Date().toISOString(),
        detail: 'Tahta fotoğrafı yok',
      });
      return null;
    }

    const inputHash = sha256Object({
      boards: session!.boards.map((b) => ({
        id: b.id,
        sha256: b.sha256,
        orderIndex: b.orderIndex,
      })),
      courseName: session!.courseName,
      languageHint: session!.languageHint,
      recognizerId: resolved.boardRecognizer.id,
      preprocessVersion: BOARD_PREPROCESS_VERSION,
    });

    const cached = store.readBoardsCache(sessionId);
    if (!forceSet.has('boards') && cached && cached.inputHash === inputHash) {
      cacheHits.boards = true;
      updateStage('boards', {
        status: 'cached',
        updatedAt: cached.generatedAt,
        modelId: cached.modelId,
        detail: `${cached.data.items.length} tahta (önbellek)`,
      });
      return cached;
    }

    updateStage('boards', {
      status: 'running',
      updatedAt: new Date().toISOString(),
    });

    try {
      const prevBySha = new Map<string, BoardItemResult>();
      if (cached && !forceSet.has('boards')) {
        for (const item of cached.data.items) {
          prevBySha.set(item.fileSha256, item);
        }
      }

      const items: BoardItemResult[] = [];
      const usages: TokenUsage[] = [];

      for (const board of session!.boards) {
        const reused = prevBySha.get(board.sha256);
        if (reused) {
          items.push({
            ...reused,
            boardId: board.id,
            boardIndex: board.orderIndex,
            fileName: board.fileName,
            ...(board.capturedAt ? { capturedAt: board.capturedAt } : {}),
          });
          continue;
        }

        const filePath = resolveInsideDir(paths.boardsDir, board.storedName);
        const preprocessed = await preprocessBoard(filePath, {
          cacheDir: paths.preprocessedBoardsDir,
          cacheKey: `${board.sha256}-${BOARD_PREPROCESS_VERSION}`,
        });
        const res = await resolved.boardRecognizer.recognize(
          {
            imageBase64: preprocessed.base64,
            mimeType: preprocessed.mimeType,
            hintLanguage: session!.languageHint,
            courseHint: session!.courseName,
          },
          ...(options.signal ? [{ signal: options.signal }] : []),
        );

        items.push({
          boardId: board.id,
          boardIndex: board.orderIndex,
          fileName: board.fileName,
          ...(board.capturedAt ? { capturedAt: board.capturedAt } : {}),
          fileSha256: board.sha256,
          modelId: res.modelId,
          latencyMs: res.latencyMs,
          document: res.document,
        });

        const inTok = res.usage?.inputTokens ?? 0;
        const outTok = res.usage?.outputTokens ?? 0;
        usages.push({
          inputTokens: inTok,
          outputTokens: outTok,
          thoughtTokens: 0,
          totalTokens: inTok + outTok,
          model: res.modelId,
        });
      }

      const mergedDoc =
        items.length > 0
          ? mergeNoteDocuments(
              items.map((i) => i.document),
              { courseTag: session!.courseName },
            )
          : null;

      const stats = mergeTokenUsage(usages);
      const modelUsed =
        items[items.length - 1]?.modelId ?? resolved.boardRecognizer.id;
      const usage: TokenUsage = {
        inputTokens: stats.totalInputTokens,
        outputTokens: stats.totalOutputTokens,
        thoughtTokens: stats.totalThoughtTokens,
        totalTokens: stats.totalTokens,
        model: modelUsed,
      };
      stageUsages.push(usage);

      const envelope: BoardsCacheEnvelope = {
        schemaVersion: 1,
        stage: 'boards',
        inputHash,
        modelId: modelUsed,
        generatedAt: new Date().toISOString(),
        usage,
        data: { items, mergedDocument: mergedDoc },
      };
      store.writeBoardsCache(sessionId, envelope);
      updateStage('boards', {
        status: 'completed',
        updatedAt: envelope.generatedAt,
        modelId: modelUsed,
        detail: `${items.length} tahta çözümlendi`,
      });
      return envelope;
    } catch (err) {
      updateStage('boards', {
        status: 'failed',
        updatedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  };

  // --- Stage 1B: Slides Analysis ---
  const runSlidesStage = async (): Promise<SlidesCacheEnvelope | null> => {
    const slidesMeta = session!.slides;
    if (!slidesMeta || slidesMeta.renderedPages.length === 0) {
      updateStage('slides', {
        status: 'skipped',
        updatedAt: new Date().toISOString(),
        detail: 'Slayt sayfası yok',
      });
      return null;
    }

    const inputHash = sha256Object({
      sourcePdfName: slidesMeta.fileName,
      pageRange: slidesMeta.pageRange,
      pages: slidesMeta.renderedPages.map((p) => ({
        pageNumber: p.pageNumber,
        sha256: p.sha256,
      })),
      model: resolved.slidesModel,
      languageHint: session!.languageHint,
    });

    const cached = store.readSlidesCache(sessionId);
    if (!forceSet.has('slides') && cached && cached.inputHash === inputHash) {
      cacheHits.slides = true;
      updateStage('slides', {
        status: 'cached',
        updatedAt: cached.generatedAt,
        modelId: cached.modelId,
        detail: `${cached.data.pages.length} sayfa (önbellek)`,
      });
      return cached;
    }

    updateStage('slides', {
      status: 'running',
      updatedAt: new Date().toISOString(),
    });

    try {
      const payloads: PageImagePayload[] = slidesMeta.renderedPages.map((p) => {
        const fullPath = resolveInsideDir(paths.slidePagesDir, p.storedName);
        return {
          pageNumber: p.pageNumber,
          base64Data: fs.readFileSync(fullPath).toString('base64'),
          mimeType: p.mimeType,
          width: p.width,
          height: p.height,
        };
      });

      const analyzed = await analyzeSlidePages(resolved.slidesClient, payloads, {
        sourcePdfName: slidesMeta.fileName,
        pageRange: slidesMeta.pageRange,
        courseName: session!.courseName,
        languageHint: session!.languageHint,
        model: resolved.slidesModel,
        ...(options.signal ? { signal: options.signal } : {}),
      });

      stageUsages.push(analyzed.usage);
      const envelope: SlidesCacheEnvelope = {
        schemaVersion: 1,
        stage: 'slides',
        inputHash,
        modelId: resolved.slidesModel,
        generatedAt: new Date().toISOString(),
        usage: analyzed.usage,
        data: analyzed.slides,
      };
      store.writeSlidesCache(sessionId, envelope);
      updateStage('slides', {
        status: 'completed',
        updatedAt: envelope.generatedAt,
        modelId: resolved.slidesModel,
        detail: `${analyzed.slides.pages.length} sayfa analiz edildi`,
      });
      return envelope;
    } catch (err) {
      updateStage('slides', {
        status: 'failed',
        updatedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  };

  const [boardsEnvelope, slidesEnvelope] = await Promise.all([
    runBoardsStage(),
    runSlidesStage(),
  ]);

  // --- Stage 2: Extract domain vocabulary ---
  const vocabulary = extractDomainVocabulary(
    boardsEnvelope?.data ?? null,
    slidesEnvelope?.data ?? null,
    1_000,
  );

  // --- Stage 3: Audio Transcription (with chunk cache resume) ---
  let transcriptEnvelope: TranscriptCacheEnvelope | null = null;
  if (!session.audio) {
    updateStage('transcript', {
      status: 'skipped',
      updatedAt: new Date().toISOString(),
      detail: 'Ses kaydı yok',
    });
  } else {
    const audioMeta = session.audio;
    const transcriptInputHash = sha256Object({
      audioSha256: audioMeta.sha256,
      model: resolved.transcribeModel,
      languageHint: session.languageHint,
      vocabulary,
      chunkMinutes: settings.audioChunkMinutes,
      overlapSec: settings.audioOverlapSec,
      audioDenoiseFilter,
    });

    const cachedTranscript = store.readTranscriptCache(sessionId);
    if (
      !forceSet.has('transcript') &&
      cachedTranscript &&
      cachedTranscript.inputHash === transcriptInputHash
    ) {
      cacheHits.transcript = true;
      transcriptEnvelope = cachedTranscript;
      updateStage('transcript', {
        status: 'cached',
        updatedAt: cachedTranscript.generatedAt,
        modelId: cachedTranscript.modelId,
        detail: `${cachedTranscript.data.chunkCount} parça (önbellek)`,
      });
    } else {
      updateStage('transcript', {
        status: 'running',
        updatedAt: new Date().toISOString(),
      });

      try {
        const audioPath = resolveInsideDir(paths.audioDir, audioMeta.storedName);
        const result = await transcribeLectureAudio(
          resolved.transcribeClient,
          resolved.ffmpeg,
          {
            sessionId,
            audioId: audioMeta.id,
            audioFileName: audioMeta.fileName,
            audioFilePath: audioPath,
            audioMimeType: audioMeta.mimeType,
            chunksOutputDir: paths.audioChunksDir,
            model: resolved.transcribeModel,
            languageHint: session.languageHint,
            customVocabulary: vocabulary,
            chunkDurationSec: settings.audioChunkMinutes * 60,
            overlapSec: settings.audioOverlapSec,
            audioDenoiseFilter,
            readChunkCache: (idx) =>
              forceSet.has('transcript')
                ? null
                : store.readTranscriptChunkCache(sessionId, idx),
            writeChunkCache: (chunk) =>
              store.writeTranscriptChunkCache(sessionId, chunk),
            ...(options.signal ? { signal: options.signal } : {}),
          },
        );

        stageUsages.push(result.usage);
        transcriptEnvelope = {
          schemaVersion: 1,
          stage: 'transcript',
          inputHash: transcriptInputHash,
          modelId: resolved.transcribeModel,
          generatedAt: new Date().toISOString(),
          usage: result.usage,
          data: result.transcript,
        };
        store.writeTranscriptCache(sessionId, transcriptEnvelope);
        updateStage('transcript', {
          status: 'completed',
          updatedAt: transcriptEnvelope.generatedAt,
          modelId: resolved.transcribeModel,
          detail: `${result.transcript.chunkCount} parça (${result.resumedChunks} önbellekten)`,
        });
      } catch (err) {
        updateStage('transcript', {
          status: 'failed',
          updatedAt: new Date().toISOString(),
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }
  }

  // --- Stage 4: Pedagogical Guide Synthesis ---
  const synthesisModel = SYNTHESIS_MODEL_MAP[synthesisMode];
  const guideInputHash = sha256Object({
    promptVersion: SYNTHESIS_PROMPT_VERSION,
    synthesisMode,
    synthesisModel,
    courseName: session.courseName,
    title: session.title,
    languageHint: session.languageHint,
    boardsHash: boardsEnvelope?.inputHash ?? null,
    slidesHash: slidesEnvelope?.inputHash ?? null,
    transcriptHash: transcriptEnvelope?.inputHash ?? null,
  });

  let guideEnvelope = store.readGuideCache(sessionId);
  if (!forceSet.has('guide') && guideEnvelope && guideEnvelope.inputHash === guideInputHash) {
    cacheHits.guide = true;
    updateStage('guide', {
      status: 'cached',
      updatedAt: guideEnvelope.generatedAt,
      modelId: guideEnvelope.modelId,
      detail: `${guideEnvelope.data.sections.length} bölüm (önbellek)`,
    });
  } else {
    updateStage('guide', {
      status: 'running',
      updatedAt: new Date().toISOString(),
      modelId: synthesisModel,
    });

    try {
      const synthResult = await synthesizeLectureGuide(
        resolved.synthesisClient,
        {
          courseName: session.courseName,
          lectureTitle: session.title,
          languageHint: session.languageHint,
          mode: synthesisMode,
          transcript: transcriptEnvelope?.data ?? null,
          boards: boardsEnvelope?.data ?? null,
          slides: slidesEnvelope?.data ?? null,
        },
        options.signal,
      );

      stageUsages.push(synthResult.usage);
      guideEnvelope = {
        schemaVersion: 1,
        stage: 'guide',
        inputHash: guideInputHash,
        modelId: synthResult.modelId,
        generatedAt: new Date().toISOString(),
        usage: synthResult.usage,
        data: synthResult.guide,
      };
      store.writeGuideCache(sessionId, guideEnvelope);
      updateStage('guide', {
        status: 'completed',
        updatedAt: guideEnvelope.generatedAt,
        modelId: synthResult.modelId,
        detail: `${synthResult.guide.sections.length} bölüm oluşturuldu`,
      });
    } catch (err) {
      updateStage('guide', {
        status: 'failed',
        updatedAt: new Date().toISOString(),
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  // --- Stage 5: Optional Obsidian Auto-Export (default OFF) ---
  let autoExportedPath: string | undefined;
  if (settings.autoExportObsidian && settings.obsidianVaultDir.trim().length > 0) {
    const sourceNames = [
      ...(session.audio ? [session.audio.fileName] : []),
      ...session.boards.map((b) => b.fileName),
      ...(session.slides ? [session.slides.fileName] : []),
    ];
    const assets = buildObsidianAssetsForSession(store, session);
    const exportInput = lectureGuideToObsidianInput(guideEnvelope.data, {
      sessionId: session.id,
      createdAtIso: session.createdAt,
      sourceNames,
      assets,
      ...(session.lastExport?.markdownPath
        ? { existingMarkdownPath: session.lastExport.markdownPath }
        : {}),
    });
    const exportRes = exportLectureToObsidian(
      settings.obsidianVaultDir.trim(),
      exportInput,
    );
    autoExportedPath = exportRes.markdownPath;
    session = store.saveSession({
      ...session,
      lastExport: {
        exportedAt: new Date().toISOString(),
        markdownPath: exportRes.markdownPath,
        assetCount: exportRes.writtenAssets.length,
      },
    });
  }

  const finalStats = mergeTokenUsage(
    stageUsages.length > 0 ? stageUsages : [emptyUsage(synthesisModel)],
  );

  return {
    session,
    guide: guideEnvelope.data,
    transcript: transcriptEnvelope?.data ?? null,
    boards: boardsEnvelope?.data ?? null,
    slides: slidesEnvelope?.data ?? null,
    cacheHits,
    usage: stageUsages.length > 0 ? finalStats : { ...finalStats, totalCalls: 0 },
    ...(autoExportedPath ? { autoExportedPath } : {}),
  };
}
