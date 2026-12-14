import { z } from 'zod';
import { createGenAIClient } from '../ai/client.js';
import { withRetry } from '../ai/retry.js';
import type { TokenUsage } from '../ai/types.js';
import { extractTokenUsage, mergeTokenUsage } from '../ai/usage.js';
import { normalizeTurkishNfc } from '../board-ocr/schema.js';
import {
  SlidePageAnalysisSchema,
  type SlidePageAnalysis,
  type SlidesData,
} from '../lecture/cache-schemas.js';
import type { PageImagePayload } from '../pdf/types.js';

const DEFAULT_SLIDES_MODEL = 'gemini-4-hydrogen';
const PAGES_PER_BATCH = 8;

const SlideBatchOutputSchema = z.object({
  pages: z.array(SlidePageAnalysisSchema),
  extractedVocabulary: z.array(z.string()).default([]),
});

const SLIDE_BATCH_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['pages', 'extractedVocabulary'],
  properties: {
    pages: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'pageNumber',
          'title',
          'summary',
          'keyPoints',
          'formulasLatex',
          'figures',
        ],
        properties: {
          pageNumber: { type: 'integer', minimum: 1 },
          title: { type: 'string', minLength: 1 },
          summary: { type: 'string', minLength: 1 },
          keyPoints: { type: 'array', items: { type: 'string' } },
          formulasLatex: { type: 'array', items: { type: 'string' } },
          figures: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'description', 'boundingBox'],
              properties: {
                title: { type: 'string', minLength: 1 },
                description: { type: 'string', minLength: 1 },
                boundingBox: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['ymin', 'xmin', 'ymax', 'xmax'],
                  properties: {
                    ymin: { type: 'integer', minimum: 0, maximum: 1000 },
                    xmin: { type: 'integer', minimum: 0, maximum: 1000 },
                    ymax: { type: 'integer', minimum: 0, maximum: 1000 },
                    xmax: { type: 'integer', minimum: 0, maximum: 1000 },
                  },
                },
              },
            },
          },
        },
      },
    },
    extractedVocabulary: { type: 'array', items: { type: 'string' } },
  },
};

const SLIDES_SYSTEM_INSTRUCTION = `Sen üniversite ders slaytlarını/PDF sayfalarını analiz eden bir uzmansın.
Görevin: Verilen her slayt sayfası için başlık, kısa özet, anahtar maddeler, saf LaTeX formüller, varsa diyagram/grafiklerin (0-1000) normalize boundingBox çerçevelerini ve konuşma tanımayı iyileştirecek teknik terim listesini JSON olarak çıkarmak.
Kurallar:
- Türkçe karakterleri (Ç, Ğ, İ, Ö, Ş, Ü, ç, ğ, ı, ö, ş, ü) doğru koru; İngilizce terimleri olduğu gibi bırak.
- \`formulasLatex\` içinde $ veya $$ ayıracı koymadan saf LaTeX yaz.
- Sayfa numaralarını verilen "--- SAYFA N ---" etiketleriyle birebir eşleştir.`;

export interface SlidesBatchRequest {
  model: string;
  courseName: string;
  languageHint: 'tr' | 'en' | 'mixed';
  pages: PageImagePayload[];
}

export interface SlidesBatchResponse {
  outputText: string;
  usage: TokenUsage;
}

export interface SlidesAnalyzerClientLike {
  analyzeBatch(request: SlidesBatchRequest): Promise<SlidesBatchResponse>;
}

/**
 * Creates a Gemini Interactions API client for analyzing rendered PDF/slide pages.
 */
export function createGeminiSlidesAnalyzerClient(
  apiKey: string,
): SlidesAnalyzerClientLike {
  const ai = createGenAIClient({ apiKey, timeoutMs: 120_000 });

  return {
    async analyzeBatch(request) {
      const contentParts: Array<
        | { type: 'text'; text: string }
        | {
            type: 'image';
            data: string;
            mime_type: 'image/jpeg' | 'image/png';
            resolution?: 'low' | 'medium' | 'high';
          }
      > = [
        {
          type: 'text',
          text: [
            `Ders: ${request.courseName}`,
            `Beklenen dil: ${request.languageHint}`,
            'Aşağıdaki slayt sayfalarını analiz et ve JSON şemasına göre döndür.',
          ].join('\n'),
        },
      ];

      for (const page of request.pages) {
        contentParts.push({
          type: 'text',
          text: `--- SAYFA ${page.pageNumber} ---`,
        });
        contentParts.push({
          type: 'image',
          data: page.base64Data,
          mime_type: page.mimeType,
          resolution: 'medium',
        });
      }

      const interaction = (await ai.interactions.create({
        model: request.model,
        store: false,
        system_instruction: SLIDES_SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'low',
        },
        input: [
          {
            type: 'user_input',
            content: contentParts,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SLIDE_BATCH_JSON_SCHEMA,
        },
      } as unknown as Parameters<typeof ai.interactions.create>[0])) as unknown as {
        output_text?: string | null;
        usage?: Parameters<typeof extractTokenUsage>[0];
      };

      const outputText = (interaction.output_text ?? '').trim();
      if (!outputText) {
        throw new Error('Slayt analizi boş yanıt döndürdü.');
      }

      return {
        outputText,
        usage: extractTokenUsage(interaction.usage, request.model),
      };
    },
  };
}

function parseSlideBatchOutput(rawJson: string): z.infer<typeof SlideBatchOutputSchema> {
  const cleaned = rawJson
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as unknown;
  const validated = SlideBatchOutputSchema.parse(parsed);
  return {
    pages: validated.pages.map((p) => ({
      ...p,
      title: normalizeTurkishNfc(p.title),
      summary: normalizeTurkishNfc(p.summary),
      keyPoints: p.keyPoints.map(normalizeTurkishNfc),
      formulasLatex: p.formulasLatex.map(normalizeTurkishNfc),
      figures: p.figures.map((f) => ({
        ...f,
        title: normalizeTurkishNfc(f.title),
        description: normalizeTurkishNfc(f.description),
      })),
    })),
    extractedVocabulary: validated.extractedVocabulary.map(normalizeTurkishNfc),
  };
}

export async function analyzeSlidePages(
  client: SlidesAnalyzerClientLike,
  pages: readonly PageImagePayload[],
  options: {
    sourcePdfName: string;
    pageRange: string;
    courseName: string;
    languageHint: 'tr' | 'en' | 'mixed';
    model?: string;
    signal?: AbortSignal;
  },
): Promise<{ slides: SlidesData; usage: TokenUsage }> {
  const model = options.model ?? DEFAULT_SLIDES_MODEL;
  const allPages: SlidePageAnalysis[] = [];
  const vocab = new Set<string>();
  const usages: TokenUsage[] = [];

  for (let i = 0; i < pages.length; i += PAGES_PER_BATCH) {
    const batch = pages.slice(i, i + PAGES_PER_BATCH);
    const res = await withRetry(
      () =>
        client.analyzeBatch({
          model,
          courseName: options.courseName,
          languageHint: options.languageHint,
          pages: batch,
        }),
      { maxAttempts: 2, initialDelayMs: 1_200, signal: options.signal },
    );
    const parsed = parseSlideBatchOutput(res.outputText);
    allPages.push(...parsed.pages);
    for (const term of parsed.extractedVocabulary) {
      if (term.trim()) vocab.add(term.trim());
    }
    usages.push(res.usage);
  }

  const stats = mergeTokenUsage(usages);
  return {
    slides: {
      sourcePdfName: options.sourcePdfName,
      pageRange: options.pageRange,
      pages: allPages.sort((a, b) => a.pageNumber - b.pageNumber),
      extractedVocabulary: Array.from(vocab),
    },
    usage: {
      inputTokens: stats.totalInputTokens,
      outputTokens: stats.totalOutputTokens,
      thoughtTokens: stats.totalThoughtTokens,
      totalTokens: stats.totalTokens,
      model,
    },
  };
}
