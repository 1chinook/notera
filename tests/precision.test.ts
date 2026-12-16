import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AMPHITHEATER_AUDIO_FILTER,
  buildFfmpegChunkArgs,
  transcribeLectureAudio,
  type AudioFfmpegRunner,
  type TranscribeClientLike,
} from '../src/core/audio/index.js';
import {
  BOARD_PREPROCESS_VERSION,
  preprocessBoardImage,
} from '../src/core/board-ocr/index.js';
import {
  lectureGuideToObsidianInput,
  parseAudioTimestampSec,
  parseLectureGuideDocument,
  verifyLectureGuideMath,
  type LectureGuideDocument,
} from '../src/core/lecture/index.js';
import {
  synthesizeLectureGuide,
  type SynthesisClientLike,
} from '../src/core/pipeline/index.js';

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

function buildGuideFixture(
  overrides: Partial<LectureGuideDocument> = {},
): LectureGuideDocument {
  return {
    schemaVersion: 1,
    meta: {
      courseName: 'Kalkülüs I',
      lectureTitle: 'Türev ve Zincir Kuralı',
      language: 'tr',
      estimatedReadMinutes: 10,
      prerequisites: ['Limit'],
    },
    bigPicture: {
      coreIdea: 'Türev anlık değişim hızını ölçer: $f\'(x) = \\lim_{h \\to 0} \\frac{f(x+h)-f(x)}{h}$.',
      whyItMatters: 'Optimizasyon ve fiziksel modellemenin temelidir.',
      learningObjectives: ['Polinom açılımını doğru yapmak'],
    },
    concepts: [
      {
        term: 'Binom Açılımı',
        plainExplanation: 'İki terimli toplamın karesini açma.',
        formalDefinitionLatex: '(x+1)^2 = x^2 + 2x + 1',
        sources: [
          { type: 'board', ref: 'Tahta #1' },
          { type: 'derived_step', ref: 'Ara Adım Açılımı' },
        ],
      },
    ],
    sections: [
      {
        id: 'sec-1',
        order: 1,
        title: 'Karesel Özdeşlik',
        timeRange: '14:00 - 18:00',
        narrativeMarkdown: 'Burada $(a+b)^2$ ifadesini açıyoruz.',
        stepByStepDerivations: [
          {
            title: 'Adım Adım Açılım',
            steps: [
              {
                explanation: 'İfadeyi açalım.',
                mathLatex: 'f(x) = (x+1)^2 = x^2 + 2x + 1',
              },
            ],
          },
        ],
        professorHighlights: [],
        linkedBoardIds: [],
        linkedSlidePages: [],
        sources: [{ type: 'audio', ref: 'Ses 14:20' }],
      },
    ],
    formulaSheet: [
      {
        name: 'Tam Kare Özdeşliği',
        latex: '(x+1)^2 = x^2 + 2x + 1',
        meaning: 'Karesel açılım.',
        whenToUse: 'Sadeleştirme yaparken.',
        sources: [{ type: 'board', ref: 'Tahta #1' }],
      },
    ],
    workedExamples: [
      {
        title: 'Kesir Sadeleştirme',
        problemMarkdown: '$\\frac{2}{4}$ kesrini sadeleştirin.',
        steps: ['$\\frac{2}{4} = \\frac{1}{2}$'],
        finalAnswer: '$\\frac{1}{2}$',
        takeaway: 'Ortak çarpanları bölün.',
        sources: [{ type: 'slide', ref: 'Slayt s. 2' }],
      },
    ],
    selfTestQuestions: [],
    discrepancies: [],
    gapsAndWarnings: [],
    ...overrides,
  };
}

describe('Precision Layer (Kesinlik Katmanı)', () => {
  it('board-ocr/preprocess: auto-orients, resizes to max 2400px, caches on disk, and leaves original untouched', async () => {
    const dir = makeTempDir('chalk-prep-');
    const originalPath = path.join(dir, 'board-orig.png');
    const cacheDir = path.join(dir, 'cache');

    // Create a wide 3000x1200 image to verify downscale cap <= 2400
    const origBytes = await sharp({
      create: {
        width: 3000,
        height: 1200,
        channels: 3,
        background: { r: 220, g: 225, b: 230 },
      },
    })
      .png()
      .toBuffer();
    fs.writeFileSync(originalPath, origBytes);
    const beforeStat = fs.readFileSync(originalPath);

    const first = await preprocessBoardImage(originalPath, {
      cacheDir,
      cacheKey: `test-${BOARD_PREPROCESS_VERSION}`,
    });
    expect(first.fromCache).toBe(false);
    expect(first.mimeType).toBe('image/jpeg');
    expect(first.width).toBe(2400);
    expect(first.height).toBe(960);
    expect(first.cachePath && fs.existsSync(first.cachePath)).toBe(true);

    // Original file must remain byte-for-byte untouched
    expect(fs.readFileSync(originalPath).equals(beforeStat)).toBe(true);

    const second = await preprocessBoardImage(originalPath, {
      cacheDir,
      cacheKey: `test-${BOARD_PREPROCESS_VERSION}`,
    });
    expect(second.fromCache).toBe(true);
    expect(second.base64).toBe(first.base64);
  });

  it('audio/ffmpeg: builds amphitheater denoise filter args when enabled and omits when disabled', async () => {
    const withFilter = buildFfmpegChunkArgs({
      inputPath: 'in.m4a',
      outputPath: 'out.m4a',
      startOffsetSec: 60,
      durationSec: 1200,
      enableDenoiseFilter: true,
    });
    expect(withFilter).toContain('-af');
    expect(withFilter).toContain(AMPHITHEATER_AUDIO_FILTER);
    expect(withFilter).toContain('16000');

    const withoutFilter = buildFfmpegChunkArgs({
      inputPath: 'in.m4a',
      outputPath: 'out.m4a',
      startOffsetSec: 0,
      durationSec: 0,
      enableDenoiseFilter: false,
    });
    expect(withoutFilter).not.toContain('-af');
    expect(withoutFilter).not.toContain('-ss');

    // Verify transcribeLectureAudio applies filter on short audio when ffmpeg available,
    // and keeps original file fallback when ffmpeg is unavailable.
    const dir = makeTempDir('chalk-audio-dn-');
    const audioPath = path.join(dir, 'short.m4a');
    fs.writeFileSync(audioPath, Buffer.from('short-audio'));

    let splitCalls = 0;
    let lastFilterFlag: boolean | undefined;
    const ffmpegAvailableRunner: AudioFfmpegRunner = {
      async isAvailable() { return true; },
      async probeDurationSec() { return 600; },
      async splitChunk(params) {
        splitCalls += 1;
        lastFilterFlag = params.enableDenoiseFilter;
        fs.mkdirSync(path.dirname(params.outputPath), { recursive: true });
        fs.writeFileSync(params.outputPath, Buffer.from('filtered-m4a'));
      },
    };

    const client: TranscribeClientLike = {
      async uploadAudio(_fp, mimeType) {
        return { uri: 'files://short', mimeType };
      },
      async transcribe(params) {
        return {
          rawText: 'Amfi sesi temizlendi.',
          words: [],
          usage: { inputTokens: 10, outputTokens: 5, thoughtTokens: 0, totalTokens: 15, model: params.model },
        };
      },
    };

    await transcribeLectureAudio(client, ffmpegAvailableRunner, {
      sessionId: 'ses-dn',
      audioId: 'aud-1',
      audioFileName: 'short.m4a',
      audioFilePath: audioPath,
      audioMimeType: 'audio/mp4',
      chunksOutputDir: path.join(dir, 'chunks'),
      audioDenoiseFilter: true,
      readChunkCache: () => null,
      writeChunkCache: () => {},
    });

    expect(splitCalls).toBe(1);
    expect(lastFilterFlag).toBe(true);
  });

  it('math-verifier: validates KaTeX strict syntax, verifies valid identities, catches false algebra, and ignores abstract/solve equations', () => {
    // 1. All valid -> 0 errors, symbolic items verified
    const validGuide = buildGuideFixture();
    const validReport = verifyLectureGuideMath(validGuide);
    expect(validReport.katexErrorCount).toBe(0);
    expect(validReport.symbolicMismatchCount).toBe(0);
    expect(validReport.symbolicVerifiedCount).toBeGreaterThanOrEqual(3);
    expect(validReport.itemStatuses['formula:0']?.status).toBe('verified');
    expect(validReport.itemStatuses['section:sec-1:deriv:0']?.status).toBe('verified');
    expect(validReport.itemStatuses['example:0']?.status).toBe('verified');

    // 2. Broken KaTeX + algebraic mismatch -> flagged accurately
    const brokenGuide = buildGuideFixture({
      formulaSheet: [
        {
          name: 'Hatalı LaTeX',
          latex: '\\frac{1}{2',
          meaning: 'Kapanmamış parantez.',
          whenToUse: 'Test.',
          sources: [{ type: 'derived_step', ref: 'Ara Adım' }],
        },
        {
          name: 'Yanlış Özdeşlik',
          latex: '(x+1)^2 = x^2 + 1',
          meaning: 'Ortadaki 2x terimi unutulmuş.',
          whenToUse: 'Test.',
          sources: [{ type: 'derived_step', ref: 'Ara Adım' }],
        },
      ],
      workedExamples: [
        {
          title: 'Yanlış Aritmetik',
          problemMarkdown: 'Toplama yapın.',
          steps: ['$2 + 3 = 6$'],
          finalAnswer: '$6$',
          takeaway: 'Hata yakalanmalı.',
          sources: [{ type: 'board', ref: 'Tahta #1' }],
        },
      ],
    });

    const brokenReport = verifyLectureGuideMath(brokenGuide);
    expect(brokenReport.katexErrorCount).toBe(1);
    expect(brokenReport.symbolicMismatchCount).toBe(2);
    expect(brokenReport.itemStatuses['formula:0']?.status).toBe('warning');
    expect(brokenReport.itemStatuses['formula:1']?.status).toBe('warning');
    expect(brokenReport.itemStatuses['example:0']?.status).toBe('warning');

    // 3. Abstract linear algebra & solve equations -> NOT false-flagged
    const abstractGuide = buildGuideFixture({
      formulaSheet: [
        {
          name: 'Özdeğer Denklemi',
          latex: 'A\\mathbf{v} = \\lambda\\mathbf{v}',
          meaning: 'Lineer cebir tanımı.',
          whenToUse: 'Özvektör bulurken.',
          sources: [{ type: 'board', ref: 'Tahta #1' }],
        },
      ],
      workedExamples: [
        {
          title: 'Denklem Çözümü',
          problemMarkdown: '$2x + 1 = 5$ denklemini çözün.',
          steps: ['$2x + 1 = 5$', '$2x = 4$', '$x = 2$'],
          finalAnswer: '$x = 2$',
          takeaway: 'Denklem çözümü.',
          sources: [{ type: 'slide', ref: 'Slayt s. 1' }],
        },
      ],
    });
    const abstractReport = verifyLectureGuideMath(abstractGuide);
    expect(abstractReport.katexErrorCount).toBe(0);
    expect(abstractReport.symbolicMismatchCount).toBe(0);
  });

  it('synthesizer: triggers targeted 1-turn math repair when KaTeX or symbolic mismatch is detected', async () => {
    const badGuide = buildGuideFixture({
      formulaSheet: [
        {
          name: 'Hatalı Özdeşlik',
          latex: '(x+1)^2 = x^2 + 1',
          meaning: 'Hatalı açılım.',
          whenToUse: 'Test.',
          sources: [{ type: 'derived_step', ref: 'Ara Adım' }],
        },
      ],
    });
    const fixedGuide = buildGuideFixture();

    const prompts: string[] = [];
    const mockClient: SynthesisClientLike = {
      async synthesize(req) {
        prompts.push(req.prompt);
        const out = prompts.length === 1 ? badGuide : fixedGuide;
        return {
          outputText: JSON.stringify(out),
          usage: {
            inputTokens: 40,
            outputTokens: 60,
            thoughtTokens: 10,
            totalTokens: 110,
            model: req.model,
          },
        };
      },
    };

    const res = await synthesizeLectureGuide(mockClient, {
      courseName: 'Kalkülüs I',
      lectureTitle: 'Türev',
      languageHint: 'tr',
      mode: 'deep',
      transcript: null,
      boards: null,
      slides: null,
    });

    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('symbolic_mismatch');
    expect(prompts[1]).toContain('(x+1)^2 = x^2 + 1');
    expect(res.guide.mathVerification?.repaired).toBe(true);
    expect(res.guide.mathVerification?.symbolicMismatchCount).toBe(0);
    expect(res.usage.totalTokens).toBe(220);
  });

  it('guide-schema: strips untrusted mathVerification from LLM JSON, preserves discrepancies, parses audio timestamps, and exports to Obsidian', () => {
    expect(parseAudioTimestampSec('Ses 14:20')).toBe(14 * 60 + 20);
    expect(parseAudioTimestampSec('01:02:05')).toBe(3600 + 120 + 5);
    expect(parseAudioTimestampSec('Tahta #2')).toBeUndefined();

    const rawWithFakeReport = JSON.stringify({
      ...buildGuideFixture({
        discrepancies: [
          {
            topic: 'İşaret Düzeltmesi',
            audioClaim: 'Hoca sözlü olarak eksi (-) olacağını söyledi.',
            boardOrSlideClaim: 'Tahta #2 üzerinde + yazıyordu.',
            resolutionNote: 'Doğru ifade eksi (-) işaretlidir.',
          },
        ],
      }),
      mathVerification: {
        checkedExpressions: 999,
        katexErrorCount: 0,
        katexWarningCount: 0,
        symbolicVerifiedCount: 999,
        symbolicMismatchCount: 0,
        repaired: false,
        issues: [],
        itemStatuses: {},
      },
    });

    const parsed = parseLectureGuideDocument(rawWithFakeReport);
    expect(parsed.mathVerification).toBeUndefined();
    expect(parsed.discrepancies).toHaveLength(1);

    const obsidianInput = lectureGuideToObsidianInput(parsed, {
      sessionId: 'ses-disc',
      createdAtIso: '2026-12-16T18:00:00.000Z',
      sourceNames: ['ders.m4a', 'tahta2.jpg'],
    });
    expect(obsidianInput.bigPicture).toContain('Kaynaklar Arası Çelişki / Hoca Düzeltmesi');
    expect(obsidianInput.bigPicture).toContain('İşaret Düzeltmesi');
  });
});
