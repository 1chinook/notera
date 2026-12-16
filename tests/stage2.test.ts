import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  computeChunkPlan,
  mergeChunkTranscripts,
  transcribeLectureAudio,
  type AudioFfmpegRunner,
  type TranscribeClientLike,
} from '../src/core/audio/index.js';
import type {
  BoardRecognizer,
  NoteDocument,
  RecognizeResult,
} from '../src/core/board-ocr/types.js';
import { exportLectureToObsidian } from '../src/core/export/obsidian.js';
import type { TranscriptChunkCache } from '../src/core/lecture/cache-schemas.js';
import {
  extractDomainVocabulary,
  lectureGuideToObsidianInput,
  parseLectureGuideDocument,
  type LectureGuideDocument,
} from '../src/core/lecture/index.js';
import {
  runSessionPipeline,
  type PipelineDependencies,
  type SlidesAnalyzerClientLike,
  type SynthesisClientLike,
} from '../src/core/pipeline/index.js';
import { SessionStore } from '../src/core/storage/session-store.js';
import { createServer } from '../src/server/index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function createSampleGuideJson(overrides?: Partial<LectureGuideDocument>): string {
  const doc: LectureGuideDocument = {
    schemaVersion: 1,
    meta: {
      courseName: 'Lineer Cebir',
      lectureTitle: 'O\u0308zdeg\u0306erler ve Ko\u0308s\u0327egenles\u0327tirme',
      language: 'tr',
      estimatedReadMinutes: 12,
      prerequisites: ['Determinant hesabı', 'Matris çarpımı'],
    },
    bigPicture: {
      coreIdea: 'Özvektörler doğrusal dönüşüm altında yönünü değiştirmeyen özel yönlerdir.',
      whyItMatters: 'Matris üsleri, diferansiyel sistemler ve PCA için temeldir.',
      learningObjectives: ['Karakteristik denklemi kurmak', 'Özvektör uzayını bulmak'],
    },
    concepts: [
      {
        term: 'Özdeğer',
        plainExplanation: 'Bir vektörün dönüşüm sonrası kaç kat uzadığını gösteren skaler.',
        formalDefinitionLatex: 'A\\mathbf{v} = \\lambda\\mathbf{v}',
        intuitionAnalogy: 'Esnek bir lastiği yalnız tek bir doğrultuda çekmek gibi.',
        sources: [{ type: 'board', ref: 'Tahta #1' }],
      },
    ],
    sections: [
      {
        id: 'sec-1',
        order: 1,
        title: 'Karakteristik Polinom',
        timeRange: '00:00 - 10:00',
        narrativeMarkdown: 'Burada $\\det(A - \\lambda I) = 0$ eşitliğini inceliyoruz.',
        stepByStepDerivations: [
          {
            title: 'Homojen Sisteme Geçiş',
            steps: [
              { explanation: 'Terimleri sol tarafa toplarız.', mathLatex: '(A - \\lambda I)\\mathbf{v} = \\mathbf{0}' },
            ],
          },
        ],
        professorHighlights: [
          {
            kind: 'exam_hint',
            note: 'Sınavda $3 \\times 3$ matrisin özdeğerleri mutlaka sorulur.',
            timestampSec: 125,
          },
        ],
        linkedBoardIds: [],
        linkedSlidePages: [1],
        checkpointQuestion: {
          question: 'Sıfır vektörü özvektör kabul edilir mi?',
          answer: 'Hayır, $\\mathbf{v} \\neq \\mathbf{0}$ şartı vardır.',
        },
        sources: [{ type: 'audio', ref: 'Ses 00:00' }],
      },
    ],
    formulaSheet: [
      {
        name: 'Karakteristik Denklem',
        latex: '\\det(A - \\lambda I) = 0',
        meaning: 'Özdeğerlerin kök olarak bulunduğu polinom denklemi.',
        whenToUse: 'Matrisin özdeğerlerini bulurken.',
        pitfall: 'Birim matrisi çarpmayı unutmayın.',
        sources: [{ type: 'board', ref: 'Tahta #1' }],
      },
    ],
    workedExamples: [
      {
        title: '2x2 Özdeğer Hesabı',
        problemMarkdown: '$A = \\begin{pmatrix} 2 & 0 \\\\ 0 & 5 \\end{pmatrix}$ matrisinin özdeğerlerini bulun.',
        steps: ['$(2 - \\lambda)(5 - \\lambda) = 0$'],
        finalAnswer: '$\\lambda_1 = 2, \\lambda_2 = 5$',
        takeaway: 'Köşegen matrislerin özdeğerleri doğrudan köşegen elemanlarıdır.',
        sources: [{ type: 'slide', ref: 'Slayt s. 1' }],
      },
    ],
    selfTestQuestions: [
      {
        question: 'Özdeğerleri $1, 4$ olan matrisin izi kaçtır?',
        hint: 'İz = özdeğerler toplamı.',
        answer: '$1 + 4 = 5$.',
        difficulty: 'temel',
      },
    ],
    discrepancies: [],
    gapsAndWarnings: [],
    ...overrides,
  };
  return JSON.stringify(doc);
}

describe('chalk-cast Stage 2 pipeline, audio chunking, cache & API', () => {
  it('lecture: parses fenced LectureGuideDocument with Turkish NFC and converts to Obsidian export', () => {
    const fenced = '```json\n' + createSampleGuideJson() + '\n```';
    const guide = parseLectureGuideDocument(fenced);
    expect(guide.meta.lectureTitle).toBe('Özdeğerler ve Köşegenleştirme');
    expect(guide.sections).toHaveLength(1);

    expect(() => parseLectureGuideDocument('{"schemaVersion":2}')).toThrow();

    const vaultDir = makeTempDir('chalk-vault-');
    const obsidianInput = lectureGuideToObsidianInput(guide, {
      sessionId: 'ses-test',
      createdAtIso: '2026-12-14T20:00:00.000Z',
      sourceNames: ['ders.m4a', 'tahta1.jpg'],
    });
    const exported = exportLectureToObsidian(vaultDir, obsidianInput);
    expect(fs.existsSync(exported.markdownPath)).toBe(true);
    const md = fs.readFileSync(exported.markdownPath, 'utf-8');
    expect(md).toContain('Özdeğerler ve Köşegenleştirme');
    expect(md).toContain('> [!important] Hoca Vurgusu');
  });

  it('audio: computes 20m overlapped chunk plan, absorbs tiny tail, and merges shifted timestamps', () => {
    // 19 min (<= 20 min chunk size) -> single chunk
    expect(computeChunkPlan(19 * 60, 20 * 60, 18)).toEqual([
      { chunkIndex: 0, startOffsetSec: 0, durationSec: 1140, overlapSec: 0 },
    ]);

    // 60 min -> 3 chunks (tiny 54s tail absorbed into chunk 2, still <= 28m)
    const plan60 = computeChunkPlan(60 * 60, 20 * 60, 18);
    expect(plan60.length).toBe(3);
    expect(plan60[0]).toEqual({
      chunkIndex: 0,
      startOffsetSec: 0,
      durationSec: 1200,
      overlapSec: 0,
    });
    expect(plan60[1]?.startOffsetSec).toBe(1182);
    expect(plan60[1]?.overlapSec).toBe(18);
    expect(plan60[2]?.startOffsetSec).toBe(2364);
    expect(plan60[2]?.durationSec).toBe(1236);

    // 65 min -> 4 chunks
    expect(computeChunkPlan(65 * 60, 20 * 60, 18)).toHaveLength(4);

    // Tiny tail (20m 30s) absorbed cleanly into single chunk <= 28m
    const planTail = computeChunkPlan(20 * 60 + 30, 20 * 60, 18);
    expect(planTail).toHaveLength(1);
    expect(planTail[0]?.durationSec).toBe(1230);

    // Merge chunk transcripts with timestamp shift & overlap deduplication
    const c0: TranscriptChunkCache = {
      schemaVersion: 1,
      chunkIndex: 0,
      inputHash: 'h0',
      modelId: 'gemini-3.5-transcribe',
      startOffsetSec: 0,
      durationSec: 1200,
      overlapSec: 0,
      rawText: 'Merhaba arkadaşlar bugün özdeğer konusunu işliyoruz.',
      words: [],
      segments: [
        {
          id: 'seg-0-0',
          chunkIndex: 0,
          startSec: 1185,
          endSec: 1198,
          text: 'Bugün matrisin özdeğerlerini ve karakteristik polinomu inceliyoruz.',
        },
      ],
      generatedAt: '2026-12-14T20:00:00.000Z',
      usage: { inputTokens: 10, outputTokens: 10, thoughtTokens: 0, totalTokens: 20, model: 'gemini-3.5-transcribe' },
    };

    const c1: TranscriptChunkCache = {
      schemaVersion: 1,
      chunkIndex: 1,
      inputHash: 'h1',
      modelId: 'gemini-3.5-transcribe',
      startOffsetSec: 1182,
      durationSec: 600,
      overlapSec: 18,
      rawText: '',
      words: [],
      segments: [
        {
          id: 'seg-1-0',
          chunkIndex: 1,
          startSec: 3, // global 1185..1195 -> inside covered tail, skipped
          endSec: 13,
          text: 'Bugün matrisin özdeğerlerini ve karakteristik polinomu inceliyoruz.',
        },
        {
          id: 'seg-1-1',
          chunkIndex: 1,
          startSec: 14, // global 1196..1210 -> overlaps boundary, dedupes trailing words
          endSec: 28,
          text: 'karakteristik polinomu inceliyoruz. Şimdi ilk örneği çözelim.',
        },
      ],
      generatedAt: '2026-12-14T20:01:00.000Z',
      usage: { inputTokens: 10, outputTokens: 10, thoughtTokens: 0, totalTokens: 20, model: 'gemini-3.5-transcribe' },
    };

    const merged = mergeChunkTranscripts([c1, c0]);
    expect(merged.segments).toHaveLength(2);
    expect(merged.segments[1]?.startSec).toBe(1198);
    expect(merged.segments[1]?.endSec).toBe(1210);
    expect(merged.segments[1]?.text).toBe('Şimdi ilk örneği çözelim.');
  });

  it('audio: caches per-chunk transcripts and resumes from failed chunk without re-transcribing chunk 0', async () => {
    const dir = makeTempDir('chalk-audio-');
    const audioPath = path.join(dir, 'lecture.m4a');
    fs.writeFileSync(audioPath, Buffer.from('fake-long-audio'));
    const chunksDir = path.join(dir, 'chunks');
    const chunkCacheStore = new Map<number, TranscriptChunkCache>();

    const ffmpegMock: AudioFfmpegRunner = {
      async isAvailable() {
        return true;
      },
      async probeDurationSec() {
        return 35 * 60; // 35 min -> splits into 2 chunks
      },
      async splitChunk({ outputPath, chunkIndex }: { outputPath: string; chunkIndex?: number }) {
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, Buffer.from(`chunk-${path.basename(outputPath)}-${chunkIndex ?? 0}`));
      },
    };

    let callCount = 0;
    let shouldFailSecondChunk = true;
    const transcribeClient: TranscribeClientLike = {
      async uploadAudio(filePath, mimeType) {
        return { name: path.basename(filePath), uri: `files://${path.basename(filePath)}`, mimeType };
      },
      async transcribe(params) {
        callCount += 1;
        if (params.fileUri.includes('chunk-001') && shouldFailSecondChunk) {
          shouldFailSecondChunk = false;
          throw new Error('400 Bad Request'); // non-transient so withRetry stops immediately
        }
        return {
          rawText: `Metin ${params.fileUri}`,
          words: [
            { word: 'Merhaba', startSec: 0.5, endSec: 1.0 },
            { word: 'dünya.', startSec: 1.1, endSec: 1.6 },
          ],
          usage: {
            inputTokens: 100,
            outputTokens: 30,
            thoughtTokens: 0,
            totalTokens: 130,
            model: params.model,
          },
        };
      },
      async deleteFile() {},
    };

    // First attempt: chunk 0 succeeds & caches, chunk 1 fails
    await expect(
      transcribeLectureAudio(transcribeClient, ffmpegMock, {
        sessionId: 'ses-1',
        audioId: 'aud-1',
        audioFileName: 'lecture.m4a',
        audioFilePath: audioPath,
        audioMimeType: 'audio/mp4',
        chunksOutputDir: chunksDir,
        customVocabulary: ['Özdeğer', 'Matris'],
        readChunkCache: (idx) => chunkCacheStore.get(idx) ?? null,
        writeChunkCache: (c) => chunkCacheStore.set(c.chunkIndex, c),
      }),
    ).rejects.toThrow('400 Bad Request');

    expect(callCount).toBe(2); // chunk 0 + failed chunk 1
    expect(chunkCacheStore.has(0)).toBe(true);
    expect(chunkCacheStore.has(1)).toBe(false);

    // Second attempt: resumes from chunk 0 cache and transcribes only chunk 1
    const resumed = await transcribeLectureAudio(transcribeClient, ffmpegMock, {
      sessionId: 'ses-1',
      audioId: 'aud-1',
      audioFileName: 'lecture.m4a',
      audioFilePath: audioPath,
      audioMimeType: 'audio/mp4',
      chunksOutputDir: chunksDir,
      customVocabulary: ['Özdeğer', 'Matris'],
      readChunkCache: (idx) => chunkCacheStore.get(idx) ?? null,
      writeChunkCache: (c) => chunkCacheStore.set(c.chunkIndex, c),
    });

    expect(callCount).toBe(3); // only 1 extra API call!
    expect(resumed.resumedChunks).toBe(1);
    expect(resumed.transcribedChunks).toBe(1);
    expect(resumed.transcript.chunkCount).toBe(2);
    expect(resumed.transcript.usedFfmpeg).toBe(true);
  });

  it('audio: falls back to single file without ffmpeg and disables word timestamps over 30m', async () => {
    const dir = makeTempDir('chalk-audio-nofm-');
    const audioPath = path.join(dir, 'big.m4a');
    fs.writeFileSync(audioPath, Buffer.alloc(46 * 1024 * 1024)); // >45 MB heuristic

    const noFfmpeg: AudioFfmpegRunner = {
      async isAvailable() {
        return false;
      },
      async probeDurationSec() {
        return null;
      },
      async splitChunk() {},
    };

    let sawWordTimestamps: boolean | undefined;
    const client: TranscribeClientLike = {
      async uploadAudio(_fp, mimeType) {
        return { uri: 'files://single', mimeType };
      },
      async transcribe(params) {
        sawWordTimestamps = params.enableWordTimestamps;
        return {
          rawText: 'Tek parça ders kaydı.',
          words: [],
          usage: { inputTokens: 50, outputTokens: 20, thoughtTokens: 0, totalTokens: 70, model: params.model },
        };
      },
    };

    const res = await transcribeLectureAudio(client, noFfmpeg, {
      sessionId: 'ses-2',
      audioId: 'aud-2',
      audioFileName: 'big.m4a',
      audioFilePath: audioPath,
      audioMimeType: 'audio/mp4',
      chunksOutputDir: path.join(dir, 'chunks'),
      readChunkCache: () => null,
      writeChunkCache: () => {},
    });

    expect(sawWordTimestamps).toBe(false);
    expect(res.transcript.usedFfmpeg).toBe(false);
    expect(res.transcript.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('pipeline & vocabulary: runs default deep (neon) mode, caches stages, invalidates selectively, and respects manual vs auto Obsidian export', async () => {
    const dataDir = makeTempDir('chalk-data-');
    const vaultDir = makeTempDir('chalk-obs-');
    const store = new SessionStore(dataDir, { defaultObsidianVaultDir: vaultDir });
    const course = store.createCourse({ name: 'Lineer Cebir' });
    const session = store.createSession({ courseId: course.id, title: 'Özdeğerler' });

    const png1 = await sharp({
      create: { width: 64, height: 48, channels: 3, background: { r: 245, g: 245, b: 245 } },
    })
      .png()
      .toBuffer();
    const png2 = await sharp({
      create: { width: 80, height: 48, channels: 3, background: { r: 230, g: 235, b: 240 } },
    })
      .png()
      .toBuffer();

    // Upload audio, 1 board, and 1 rendered slide page
    store.saveAudioUpload(session.id, 'ders.m4a', 'audio/mp4', Buffer.from('audio-1'));
    store.saveBoardUpload(session.id, 'b1.png', 'image/png', png1);
    store.saveRenderedSlidePages(session.id, '1', [
      {
        pageNumber: 1,
        base64Data: Buffer.from('slide-1').toString('base64'),
        mimeType: 'image/jpeg',
        width: 800,
        height: 600,
      },
    ]);

    const counts = { boards: 0, slides: 0, transcribe: 0, synthesis: 0 };
    const synthesisModels: string[] = [];
    let observedVocab: string[] = [];

    const boardDoc: NoteDocument = {
      schemaVersion: 1,
      title: 'Özdeğer Tanımı',
      language: 'tr',
      blocks: [
        { type: 'heading', level: 1, runs: [{ type: 'text', text: 'Karakteristik Polinom' }] },
        { type: 'mathBlock', latex: '\\det(A - \\lambda I) = 0' },
      ],
      warnings: [],
    };

    const mockBoardRecognizer: BoardRecognizer = {
      id: 'mock-board',
      mode: 'cloud',
      async recognize(): Promise<RecognizeResult> {
        counts.boards += 1;
        return {
          document: boardDoc,
          rawOutput: JSON.stringify(boardDoc),
          modelId: 'gemini-4-hydrogen',
          latencyMs: 5,
          usage: { inputTokens: 10, outputTokens: 5 },
        };
      },
    };

    const mockSlidesClient: SlidesAnalyzerClientLike = {
      async analyzeBatch() {
        counts.slides += 1;
        return {
          outputText: JSON.stringify({
            pages: [
              {
                pageNumber: 1,
                title: 'Köşegenleştirme',
                summary: 'Matrislerin köşegen forma getirilmesi.',
                keyPoints: ['Özvektör: Sıfırdan farklı dönüşüm vektörü'],
                formulasLatex: ['P^{-1}AP = D'],
                figures: [],
              },
            ],
            extractedVocabulary: ['Köşegenleştirme', 'Özvektör'],
          }),
          usage: { inputTokens: 20, outputTokens: 10, thoughtTokens: 0, totalTokens: 30, model: 'gemini-4-hydrogen' },
        };
      },
    };

    const mockTranscribeClient: TranscribeClientLike = {
      async uploadAudio(_fp, mimeType) {
        return { uri: 'files://mock', mimeType };
      },
      async transcribe(params) {
        counts.transcribe += 1;
        observedVocab = params.customVocabulary;
        return {
          rawText: 'Bugün özdeğer ve köşegenleştirme çalışacağız.',
          words: [],
          usage: { inputTokens: 15, outputTokens: 10, thoughtTokens: 0, totalTokens: 25, model: params.model },
        };
      },
    };

    const mockSynthesisClient: SynthesisClientLike = {
      async synthesize(req) {
        counts.synthesis += 1;
        synthesisModels.push(req.model);
        return {
          outputText: createSampleGuideJson(),
          usage: { inputTokens: 50, outputTokens: 80, thoughtTokens: 20, totalTokens: 150, model: req.model },
        };
      },
    };

    const deps: PipelineDependencies = {
      boardRecognizer: mockBoardRecognizer,
      slidesClient: mockSlidesClient,
      transcribeClient: mockTranscribeClient,
      synthesisClient: mockSynthesisClient,
      ffmpeg: {
        async isAvailable() { return false; },
        async probeDurationSec() { return null; },
        async splitChunk() {},
      },
    };

    // Run 1 (default deep -> gemini-4-neon, autoExportObsidian = false)
    const run1 = await runSessionPipeline(store, session.id, deps);
    expect(synthesisModels[0]).toBe('gemini-4-neon');
    expect(observedVocab).toContain('Köşegenleştirme');
    expect(observedVocab).toContain('Karakteristik Polinom');
    expect(run1.autoExportedPath).toBeUndefined();
    expect(counts).toEqual({ boards: 1, slides: 1, transcribe: 1, synthesis: 1 });

    // Run 2 -> 100% cache hit
    const run2 = await runSessionPipeline(store, session.id, deps);
    expect(run2.cacheHits).toEqual({
      boards: true,
      slides: true,
      transcript: true,
      guide: true,
    });
    expect(counts).toEqual({ boards: 1, slides: 1, transcribe: 1, synthesis: 1 });

    // Add a 2nd board -> only new board OCR + guide re-run (slides & transcript stay cached!)
    store.saveBoardUpload(session.id, 'b2.png', 'image/png', png2);
    const run3 = await runSessionPipeline(store, session.id, deps, {
      synthesisMode: 'fast',
    });
    expect(synthesisModels[1]).toBe('gemini-4-hydrogen');
    expect(run3.cacheHits.slides).toBe(true);
    expect(run3.cacheHits.transcript).toBe(true);
    expect(counts).toEqual({ boards: 2, slides: 1, transcribe: 1, synthesis: 2 });

    // Test extractDomainVocabulary deduplication directly
    const vocab = extractDomainVocabulary(run3.boards, run3.slides, 50);
    expect(vocab.length).toBeGreaterThan(0);

    // Enable autoExportObsidian and force guide re-run -> auto exports .md
    store.updateSettings({ autoExportObsidian: true });
    const run4 = await runSessionPipeline(store, session.id, deps, {
      forceStages: ['guide'],
    });
    expect(run4.autoExportedPath).toBeDefined();
    expect(fs.existsSync(run4.autoExportedPath!)).toBe(true);
  });

  it('server: handles health, settings, courses, sessions, and manual Obsidian export via Fastify inject', async () => {
    const dataDir = makeTempDir('chalk-srv-data-');
    const vaultDir = makeTempDir('chalk-srv-vault-');

    const { app, store } = await createServer({
      dataDir,
      obsidianVaultDir: vaultDir,
      apiKey: 'test-key',
      logger: false,
      pipelineDeps: {
        ffmpeg: {
          async isAvailable() { return false; },
          async probeDurationSec() { return null; },
          async splitChunk() {},
        },
        boardRecognizer: {
          id: 'mock',
          mode: 'cloud',
          async recognize() {
            const doc: NoteDocument = {
              schemaVersion: 1,
              title: 'Tahta 1',
              language: 'tr',
              blocks: [{ type: 'paragraph', runs: [{ type: 'text', text: 'Not' }] }],
              warnings: [],
            };
            return { document: doc, rawOutput: '{}', modelId: 'gemini-4-hydrogen', latencyMs: 1 };
          },
        },
        synthesisClient: {
          async synthesize() {
            return {
              outputText: createSampleGuideJson(),
              usage: { inputTokens: 10, outputTokens: 20, thoughtTokens: 0, totalTokens: 30, model: 'gemini-4-neon' },
            };
          },
        },
      },
    });

    try {
      const healthRes = await app.inject({ method: 'GET', url: '/api/health' });
      expect(healthRes.statusCode).toBe(200);
      expect(healthRes.json().service).toBe('chalk-cast');

      const settingsRes = await app.inject({ method: 'GET', url: '/api/settings' });
      expect(settingsRes.json().autoExportObsidian).toBe(false);
      expect(settingsRes.json().defaultSynthesisMode).toBe('deep');

      const courseRes = await app.inject({
        method: 'POST',
        url: '/api/courses',
        payload: { name: 'Lineer Cebir' },
      });
      expect(courseRes.statusCode).toBe(201);
      const courseId = courseRes.json().id as string;

      const sesRes = await app.inject({
        method: 'POST',
        url: '/api/sessions',
        payload: { courseId, title: 'Hafta 4' },
      });
      expect(sesRes.statusCode).toBe(201);
      const sessionId = sesRes.json().id as string;

      const pngBuf = await sharp({
        create: { width: 64, height: 48, channels: 3, background: { r: 240, g: 240, b: 240 } },
      })
        .png()
        .toBuffer();
      store.saveBoardUpload(sessionId, 't1.png', 'image/png', pngBuf);

      const runRes = await app.inject({
        method: 'POST',
        url: `/api/sessions/${sessionId}/run`,
        payload: { synthesisMode: 'deep' },
      });
      expect(runRes.statusCode).toBe(200);
      expect(runRes.json().guide.meta.courseName).toBe('Lineer Cebir');

      const exportRes = await app.inject({
        method: 'POST',
        url: `/api/sessions/${sessionId}/export/obsidian`,
        payload: {},
      });
      expect(exportRes.statusCode).toBe(200);
      expect(fs.existsSync(exportRes.json().markdownPath as string)).toBe(true);
    } finally {
      await app.close();
    }
  });
});
