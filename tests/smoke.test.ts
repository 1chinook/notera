import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  extractTokenUsage,
  mergeTokenUsage,
  withRetry,
} from '../src/core/ai/index.js';
import {
  BoardRecognitionError,
  GeminiBoardRecognizer,
  appendBoardDocument,
  createAutoGeminiRecognizer,
  mergeNoteDocuments,
  parseNoteDocument,
  type GeminiInteractionRequest,
  type GeminiInteractionsClientLike,
  type NoteDocument,
} from '../src/core/board-ocr/index.js';
import {
  exportLectureToObsidian,
  slugifyTr,
} from '../src/core/export/index.js';
import {
  createHttpRangeSource,
  parsePageRange,
} from '../src/core/pdf/index.js';
import { FormulaBlock, MathText } from '../src/ui/math/index.js';

const SAMPLE_BASE64_PNG = Buffer.from('fake-png-payload').toString('base64');

describe('chalk-cast Stage 1 smoke tests', () => {
  it('ai: retries transient errors, skips auth errors, and aggregates TokenUsage', async () => {
    let attempts = 0;
    const result = await withRetry(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('503 Service Unavailable / unusable');
        }
        return 'ok';
      },
      { maxAttempts: 3, initialDelayMs: 50, maxDelayMs: 100 },
    );
    expect(result).toBe('ok');
    expect(attempts).toBe(2);

    let authAttempts = 0;
    await expect(
      withRetry(
        async () => {
          authAttempts += 1;
          const err = new Error('Unauthorized') as Error & { status: number };
          err.status = 401;
          throw err;
        },
        { maxAttempts: 3, initialDelayMs: 50 },
      ),
    ).rejects.toThrow('Unauthorized');
    expect(authAttempts).toBe(1);

    const u1 = extractTokenUsage(
      { total_input_tokens: 100, total_output_tokens: 40, total_thought_tokens: 10 },
      'gemini-4-hydrogen',
    );
    const u2 = extractTokenUsage(
      { total_input_tokens: 200, total_output_tokens: 50, total_tokens: 250 },
      'gemini-4-neon',
    );
    expect(u1.totalTokens).toBe(150);
    const stats = mergeTokenUsage([u1, u2]);
    expect(stats).toEqual({
      totalCalls: 2,
      totalInputTokens: 300,
      totalOutputTokens: 90,
      totalThoughtTokens: 10,
      totalTokens: 400,
    });
  });

  it('board-ocr: parses fenced JSON, normalizes Turkish NFC, recognizes, escalates, and merges', async () => {
    const decomposedTitle = 'O\u0308zdeg\u0306erler';
    const rawJson = [
      '```json',
      JSON.stringify({
        schemaVersion: 1,
        title: decomposedTitle,
        language: 'tr',
        blocks: [
          {
            type: 'heading',
            level: 1,
            color: 'crimson',
            runs: [{ type: 'text', text: decomposedTitle }],
          },
          {
            type: 'mathBlock',
            latex: 'A v = \\lambda v',
            color: 'navy',
          },
        ],
        warnings: [],
      }),
      '```',
    ].join('\n');

    const parsed = parseNoteDocument(rawJson);
    expect(parsed.title).toBe('Özdeğerler');
    expect(parsed.blocks).toHaveLength(2);

    expect(() => parseNoteDocument('not json')).toThrow(BoardRecognitionError);

    const requests: GeminiInteractionRequest[] = [];
    const mockClient: GeminiInteractionsClientLike = {
      async create(req) {
        requests.push(req);
        const hasWarning = req.model === 'gemini-3.5-flash-lite';
        const doc: NoteDocument = {
          schemaVersion: 1,
          title: hasWarning ? 'İlk Tahmin' : 'Karakteristik Polinom',
          language: 'tr',
          blocks: [
            {
              type: 'paragraph',
              runs: [
                { type: 'text', text: 'Denklem: ' },
                { type: 'inlineMath', latex: '\\det(A - \\lambda I) = 0' },
              ],
            },
          ],
          warnings: hasWarning
            ? [{ code: 'LOW_CONFIDENCE', message: 'Sağ alt köşe bulanık' }]
            : [],
        };
        return {
          output_text: JSON.stringify(doc),
          usage: { total_input_tokens: 120, total_output_tokens: 45 },
        };
      },
    };

    const single = new GeminiBoardRecognizer({
      model: 'gemini-4-hydrogen',
      client: mockClient,
    });
    const singleResult = await single.recognize({
      imageBase64: SAMPLE_BASE64_PNG,
      mimeType: 'image/png',
      courseHint: 'Lineer Cebir',
    });
    expect(singleResult.document.title).toBe('Karakteristik Polinom');
    expect(singleResult.usage).toEqual({ inputTokens: 120, outputTokens: 45 });
    expect(requests[0]?.store).toBe(false);
    expect(requests[0]?.response_format.mime_type).toBe('application/json');

    const auto = createAutoGeminiRecognizer({ client: mockClient });
    const autoResult = await auto.recognize({
      imageBase64: SAMPLE_BASE64_PNG,
      mimeType: 'image/png',
    });
    expect(autoResult.modelId).toBe('gemini-4-hydrogen');
    expect(autoResult.escalationTrace).toEqual([
      {
        modelId: 'gemini-3.5-flash-lite',
        outcome: 'escalated_quality',
        reason: 'quality_warnings',
      },
      {
        modelId: 'gemini-4-hydrogen',
        outcome: 'accepted',
      },
    ]);

    const merged = mergeNoteDocuments([parsed, autoResult.document], {
      courseTag: 'Lineer Cebir',
    });
    expect(merged.blocks.some((b) => b.type === 'divider')).toBe(true);
    const appended = appendBoardDocument(merged, parsed, 3);
    expect(appended.blocks.length).toBeGreaterThan(merged.blocks.length);
  });

  it('pdf: parses page ranges and builds HTTP range source', () => {
    expect(parsePageRange('1-3, 5, 10-8, 99, 0', 12)).toEqual([
      1, 2, 3, 5, 8, 9, 10,
    ]);
    expect(parsePageRange('1-5', 0)).toEqual([]);

    const source = createHttpRangeSource('http://127.0.0.1:3001/api/slides/demo.pdf');
    expect(typeof source.getSize).toBe('function');
    expect(typeof source.readRange).toBe('function');
  });

  it('export: slugifies Turkish text and exports Obsidian Markdown + assets', () => {
    expect(slugifyTr('Diferansiyel Denklemler — Çözüm Yöntemleri')).toBe(
      'diferansiyel-denklemler-cozum-yontemleri',
    );

    const tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'chalk-cast-vault-'));
    try {
      const exportResult = exportLectureToObsidian(tmpVault, {
        sessionId: 'sess-001',
        courseName: 'Lineer Cebir',
        lectureTitle: 'özdeğerler ve köşegenleştirme',
        createdAtIso: '2026-12-14T18:00:00.000Z',
        sourceNames: ['ders-04.m4a', 'tahta-1.jpg', 'slayt.pdf'],
        bigPicture: 'Bir matrisin özdeğerleri dönüşümün ölçekleme çarpanlarıdır.',
        sections: [
          {
            title: 'Karakteristik Denklem',
            timeRange: '04:10 - 12:30',
            narrativeMarkdown: 'Burada $\\det(A - \\lambda I) = 0$ denklemi çözülür.',
            professorHighlights: ['Sınavda $3 \\times 3$ matris mutlaka çıkar.'],
            assetIds: ['board-1'],
          },
        ],
        formulas: [
          {
            name: 'Özdeğer Tanımı',
            latex: 'A\\mathbf{v} = \\lambda \\mathbf{v}',
            description: 'Sıfırdan farklı $\\mathbf{v}$ vektörü özvektördür.',
          },
        ],
        workedExamples: [
          {
            title: '2x2 Matris Özdeğerleri',
            problemMarkdown: '$A = \\begin{pmatrix} 2 & 1 \\\\ 1 & 2 \\end{pmatrix}$ matrisinin özdeğerlerini bulun.',
            solutionSteps: ['$\\det(A - \\lambda I) = (2-\\lambda)^2 - 1 = 0$'],
            finalAnswer: '$\\lambda_1 = 3, \\lambda_2 = 1$',
          },
        ],
        selfChecks: [
          {
            question: 'Sıfır vektörü özvektör olabilir mi?',
            answer: 'Hayır, tanım gereği $\\mathbf{v} \\neq \\mathbf{0}$ olmalıdır.',
          },
        ],
        assets: [
          {
            id: 'board-1',
            fileNameHint: 'Tahta 1',
            dataUrl: `data:image/png;base64,${SAMPLE_BASE64_PNG}`,
          },
        ],
      });

      expect(fs.existsSync(exportResult.markdownPath)).toBe(true);
      expect(exportResult.writtenAssets).toHaveLength(1);
      expect(fs.existsSync(exportResult.writtenAssets[0]!.fullPath)).toBe(true);

      const md = fs.readFileSync(exportResult.markdownPath, 'utf-8');
      expect(md).toContain('chalk-cast');
      expect(md).toContain('![[');
      expect(md).toContain('> [!important] Hoca Vurgusu');
      expect(md).toContain('> [!tip]- Çözümü Göster');
      expect(md).toContain('> [!question]- 1.');
    } finally {
      fs.rmSync(tmpVault, { recursive: true, force: true });
    }
  });

  it('ui/math: renders MathText and FormulaBlock with KaTeX', () => {
    const inlineHtml = renderToStaticMarkup(
      React.createElement(MathText, { text: 'Özdeğer $\\lambda = 3$ bulunur.' }),
    );
    expect(inlineHtml).toContain('katex');

    const blockHtml = renderToStaticMarkup(
      React.createElement(FormulaBlock, { latex: '\\int_0^1 x^2\\,dx = \\frac{1}{3}' }),
    );
    expect(blockHtml).toContain('katex-display');
  });
});
