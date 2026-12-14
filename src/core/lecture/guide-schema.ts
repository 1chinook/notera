import { z } from 'zod';
import { normalizeTurkishNfc } from '../board-ocr/schema.js';
import type {
  ExportAssetInput,
  LectureObsidianExportInput,
} from '../export/types.js';

export const SourceRefSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('audio'),
    startSec: z.number().min(0),
    endSec: z.number().min(0),
    excerpt: z.string().optional(),
  }),
  z.object({
    kind: z.literal('board'),
    boardId: z.string().min(1),
    boardIndex: z.number().int().min(1),
  }),
  z.object({
    kind: z.literal('slide'),
    pageNumber: z.number().int().min(1),
  }),
]);

export type SourceRef = z.infer<typeof SourceRefSchema>;

export const DerivationStepSchema = z.object({
  explanation: z.string().min(1),
  mathLatex: z.string().optional(),
});

export const DerivationSchema = z.object({
  title: z.string().min(1),
  steps: z.array(DerivationStepSchema).min(1),
});

export const ProfessorHighlightSchema = z.object({
  kind: z.enum(['exam_hint', 'common_mistake', 'emphasis', 'aside']),
  note: z.string().min(1),
  timestampSec: z.number().min(0).optional(),
});

export const LectureSectionSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().min(1),
  title: z.string().min(1),
  timeRange: z.string().optional(),
  narrativeMarkdown: z.string().min(1),
  stepByStepDerivations: z.array(DerivationSchema).default([]),
  professorHighlights: z.array(ProfessorHighlightSchema).default([]),
  linkedBoardIds: z.array(z.string()).default([]),
  linkedSlidePages: z.array(z.number().int().min(1)).default([]),
  checkpointQuestion: z
    .object({
      question: z.string().min(1),
      answer: z.string().min(1),
    })
    .optional(),
  sources: z.array(SourceRefSchema).default([]),
});

export type LectureSection = z.infer<typeof LectureSectionSchema>;

export const LectureConceptSchema = z.object({
  term: z.string().min(1),
  plainExplanation: z.string().min(1),
  formalDefinitionLatex: z.string().optional(),
  intuitionAnalogy: z.string().optional(),
  sources: z.array(SourceRefSchema).default([]),
});

export const LectureFormulaSchema = z.object({
  name: z.string().min(1),
  latex: z.string().min(1),
  meaning: z.string().min(1),
  whenToUse: z.string().min(1),
  pitfall: z.string().optional(),
});

export const LectureWorkedExampleSchema = z.object({
  title: z.string().min(1),
  problemMarkdown: z.string().min(1),
  steps: z.array(z.string().min(1)).min(1),
  finalAnswer: z.string().min(1),
  takeaway: z.string().min(1),
  sources: z.array(SourceRefSchema).default([]),
});

export const LectureSelfTestSchema = z.object({
  question: z.string().min(1),
  hint: z.string().optional(),
  answer: z.string().min(1),
  difficulty: z.enum(['temel', 'orta', 'ileri']),
});

export const LectureGapWarningSchema = z.object({
  message: z.string().min(1),
  sources: z.array(SourceRefSchema).default([]),
});

export const LectureGuideDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  meta: z.object({
    courseName: z.string().min(1),
    lectureTitle: z.string().min(1),
    language: z.enum(['tr', 'en', 'mixed']),
    estimatedReadMinutes: z.number().int().positive(),
    prerequisites: z.array(z.string()).default([]),
  }),
  bigPicture: z.object({
    coreIdea: z.string().min(1),
    whyItMatters: z.string().min(1),
    learningObjectives: z.array(z.string()).default([]),
  }),
  concepts: z.array(LectureConceptSchema).default([]),
  sections: z.array(LectureSectionSchema).min(1),
  formulaSheet: z.array(LectureFormulaSchema).default([]),
  workedExamples: z.array(LectureWorkedExampleSchema).default([]),
  selfTestQuestions: z.array(LectureSelfTestSchema).default([]),
  gapsAndWarnings: z.array(LectureGapWarningSchema).default([]),
});

export type LectureGuideDocument = z.infer<typeof LectureGuideDocumentSchema>;

const SOURCE_REF_JSON_SCHEMA = {
  anyOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'startSec', 'endSec'],
      properties: {
        kind: { type: 'string', enum: ['audio'] },
        startSec: { type: 'number' },
        endSec: { type: 'number' },
        excerpt: { type: 'string' },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'boardId', 'boardIndex'],
      properties: {
        kind: { type: 'string', enum: ['board'] },
        boardId: { type: 'string', minLength: 1 },
        boardIndex: { type: 'integer', minimum: 1 },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'pageNumber'],
      properties: {
        kind: { type: 'string', enum: ['slide'] },
        pageNumber: { type: 'integer', minimum: 1 },
      },
    },
  ],
};

/**
 * Self-contained JSON Schema passed to Gemini Interactions API `response_format`
 * for generating LectureGuideDocument.
 */
export const LECTURE_GUIDE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'schemaVersion',
    'meta',
    'bigPicture',
    'concepts',
    'sections',
    'formulaSheet',
    'workedExamples',
    'selfTestQuestions',
    'gapsAndWarnings',
  ],
  properties: {
    schemaVersion: { type: 'integer', enum: [1] },
    meta: {
      type: 'object',
      additionalProperties: false,
      required: [
        'courseName',
        'lectureTitle',
        'language',
        'estimatedReadMinutes',
        'prerequisites',
      ],
      properties: {
        courseName: { type: 'string', minLength: 1 },
        lectureTitle: { type: 'string', minLength: 1 },
        language: { type: 'string', enum: ['tr', 'en', 'mixed'] },
        estimatedReadMinutes: { type: 'integer', minimum: 1 },
        prerequisites: { type: 'array', items: { type: 'string' } },
      },
    },
    bigPicture: {
      type: 'object',
      additionalProperties: false,
      required: ['coreIdea', 'whyItMatters', 'learningObjectives'],
      properties: {
        coreIdea: { type: 'string', minLength: 1 },
        whyItMatters: { type: 'string', minLength: 1 },
        learningObjectives: { type: 'array', items: { type: 'string' } },
      },
    },
    concepts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['term', 'plainExplanation', 'sources'],
        properties: {
          term: { type: 'string', minLength: 1 },
          plainExplanation: { type: 'string', minLength: 1 },
          formalDefinitionLatex: { type: 'string' },
          intuitionAnalogy: { type: 'string' },
          sources: { type: 'array', items: SOURCE_REF_JSON_SCHEMA },
        },
      },
    },
    sections: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'order',
          'title',
          'narrativeMarkdown',
          'stepByStepDerivations',
          'professorHighlights',
          'linkedBoardIds',
          'linkedSlidePages',
          'sources',
        ],
        properties: {
          id: { type: 'string', minLength: 1 },
          order: { type: 'integer', minimum: 1 },
          title: { type: 'string', minLength: 1 },
          timeRange: { type: 'string' },
          narrativeMarkdown: { type: 'string', minLength: 1 },
          stepByStepDerivations: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'steps'],
              properties: {
                title: { type: 'string', minLength: 1 },
                steps: {
                  type: 'array',
                  minItems: 1,
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['explanation'],
                    properties: {
                      explanation: { type: 'string', minLength: 1 },
                      mathLatex: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
          professorHighlights: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind', 'note'],
              properties: {
                kind: {
                  type: 'string',
                  enum: ['exam_hint', 'common_mistake', 'emphasis', 'aside'],
                },
                note: { type: 'string', minLength: 1 },
                timestampSec: { type: 'number' },
              },
            },
          },
          linkedBoardIds: { type: 'array', items: { type: 'string' } },
          linkedSlidePages: {
            type: 'array',
            items: { type: 'integer', minimum: 1 },
          },
          checkpointQuestion: {
            type: 'object',
            additionalProperties: false,
            required: ['question', 'answer'],
            properties: {
              question: { type: 'string', minLength: 1 },
              answer: { type: 'string', minLength: 1 },
            },
          },
          sources: { type: 'array', items: SOURCE_REF_JSON_SCHEMA },
        },
      },
    },
    formulaSheet: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'latex', 'meaning', 'whenToUse'],
        properties: {
          name: { type: 'string', minLength: 1 },
          latex: { type: 'string', minLength: 1 },
          meaning: { type: 'string', minLength: 1 },
          whenToUse: { type: 'string', minLength: 1 },
          pitfall: { type: 'string' },
        },
      },
    },
    workedExamples: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'title',
          'problemMarkdown',
          'steps',
          'finalAnswer',
          'takeaway',
          'sources',
        ],
        properties: {
          title: { type: 'string', minLength: 1 },
          problemMarkdown: { type: 'string', minLength: 1 },
          steps: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
          finalAnswer: { type: 'string', minLength: 1 },
          takeaway: { type: 'string', minLength: 1 },
          sources: { type: 'array', items: SOURCE_REF_JSON_SCHEMA },
        },
      },
    },
    selfTestQuestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'answer', 'difficulty'],
        properties: {
          question: { type: 'string', minLength: 1 },
          hint: { type: 'string' },
          answer: { type: 'string', minLength: 1 },
          difficulty: { type: 'string', enum: ['temel', 'orta', 'ileri'] },
        },
      },
    },
    gapsAndWarnings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['message', 'sources'],
        properties: {
          message: { type: 'string', minLength: 1 },
          sources: { type: 'array', items: SOURCE_REF_JSON_SCHEMA },
        },
      },
    },
  },
};

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match?.[1] !== undefined ? match[1].trim() : trimmed;
}

function normalizeStringsDeep<T>(value: T): T {
  if (typeof value === 'string') {
    return normalizeTurkishNfc(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeStringsDeep(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = normalizeStringsDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Parses and validates raw JSON model output into a Turkish-NFC normalized LectureGuideDocument.
 */
export function parseLectureGuideDocument(rawJson: string): LectureGuideDocument {
  const cleaned = stripJsonCodeFences(rawJson);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (cause) {
    throw new Error(
      `Ders anlatımı yanıtı geçerli JSON değil: ${cause instanceof Error ? cause.message : String(cause)}`,
    );
  }

  const validated = LectureGuideDocumentSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error(
      `Ders anlatımı şeması doğrulanamadı: ${validated.error.issues
        .slice(0, 4)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')}`,
    );
  }

  return normalizeStringsDeep(validated.data);
}

const HIGHLIGHT_LABELS: Record<
  z.infer<typeof ProfessorHighlightSchema>['kind'],
  string
> = {
  exam_hint: 'Sınav İpucu',
  common_mistake: 'Sık Yapılan Hata',
  emphasis: 'Önemli Vurgu',
  aside: 'Yan Not',
};

function formatSecClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface LectureObsidianConversionMeta {
  sessionId: string;
  createdAtIso: string;
  sourceNames: string[];
  assets?: ExportAssetInput[];
  existingMarkdownPath?: string;
}

/**
 * Converts a LectureGuideDocument into ExportInput consumable by `exportLectureToObsidian`.
 */
export function lectureGuideToObsidianInput(
  guide: LectureGuideDocument,
  meta: LectureObsidianConversionMeta,
): LectureObsidianExportInput {
  const bigPictureParts: string[] = [
    guide.bigPicture.coreIdea.trim(),
    '',
    `**Neden Önemli:** ${guide.bigPicture.whyItMatters.trim()}`,
  ];

  if (guide.meta.prerequisites.length > 0) {
    bigPictureParts.push(
      '',
      `**Ön Bilgiler:** ${guide.meta.prerequisites.join(', ')}`,
    );
  }

  if (guide.bigPicture.learningObjectives.length > 0) {
    bigPictureParts.push('', '**Öğrenme Hedefleri:**');
    for (const obj of guide.bigPicture.learningObjectives) {
      bigPictureParts.push(`- ${obj}`);
    }
  }

  if (guide.concepts.length > 0) {
    bigPictureParts.push('', '### Temel Kavramlar', '');
    for (const c of guide.concepts) {
      const formula = c.formalDefinitionLatex
        ? ` ($${c.formalDefinitionLatex.replace(/^\$+|\$+$/g, '')}$)`
        : '';
      const analogy = c.intuitionAnalogy ? ` — *Sezgi:* ${c.intuitionAnalogy}` : '';
      bigPictureParts.push(`- **${c.term}**${formula}: ${c.plainExplanation}${analogy}`);
    }
  }

  const sections = guide.sections.map((section) => {
    const mdParts: string[] = [section.narrativeMarkdown.trim()];

    for (const deriv of section.stepByStepDerivations) {
      mdParts.push('', `#### ${deriv.title}`, '');
      deriv.steps.forEach((step, idx) => {
        mdParts.push(`${idx + 1}. ${step.explanation}`);
        if (step.mathLatex?.trim()) {
          mdParts.push('', '$$', step.mathLatex.trim(), '$$', '');
        }
      });
    }

    if (section.checkpointQuestion) {
      mdParts.push(
        '',
        `> [!question]- Ara Kontrol: ${section.checkpointQuestion.question}`,
        `> ${section.checkpointQuestion.answer}`,
      );
    }

    const highlights = section.professorHighlights.map((h) => {
      const ts = h.timestampSec !== undefined ? ` (${formatSecClock(h.timestampSec)})` : '';
      return `**${HIGHLIGHT_LABELS[h.kind]}${ts}:** ${h.note}`;
    });

    const assetIds = [
      ...section.linkedBoardIds,
      ...section.linkedSlidePages.map((p) => `slide-p${p}`),
    ];

    return {
      title: `${section.order}. ${section.title}`,
      ...(section.timeRange ? { timeRange: section.timeRange } : {}),
      narrativeMarkdown: mdParts.join('\n'),
      ...(highlights.length > 0 ? { professorHighlights: highlights } : {}),
      ...(assetIds.length > 0 ? { assetIds } : {}),
    };
  });

  if (guide.gapsAndWarnings.length > 0) {
    sections.push({
      title: 'Eksikler ve Uyarılar',
      narrativeMarkdown: guide.gapsAndWarnings
        .map((w) => `- ${w.message}`)
        .join('\n'),
    });
  }

  return {
    sessionId: meta.sessionId,
    courseName: guide.meta.courseName,
    lectureTitle: guide.meta.lectureTitle,
    createdAtIso: meta.createdAtIso,
    sourceNames: meta.sourceNames,
    bigPicture: bigPictureParts.join('\n'),
    sections,
    formulas: guide.formulaSheet.map((f) => ({
      name: f.name,
      latex: f.latex,
      description: [
        f.meaning,
        `**Ne zaman kullanılır:** ${f.whenToUse}`,
        f.pitfall ? `**Dikkat:** ${f.pitfall}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    })),
    workedExamples: guide.workedExamples.map((ex) => ({
      title: ex.title,
      problemMarkdown: `${ex.problemMarkdown}\n\n*Altın Çıkarım:* ${ex.takeaway}`,
      solutionSteps: ex.steps,
      finalAnswer: ex.finalAnswer,
    })),
    selfChecks: guide.selfTestQuestions.map((q) => ({
      question: `[${q.difficulty.toUpperCase()}] ${q.question}`,
      ...(q.hint ? { hint: q.hint } : {}),
      answer: q.answer,
    })),
    ...(meta.assets ? { assets: meta.assets } : {}),
    ...(meta.existingMarkdownPath ? { existingMarkdownPath: meta.existingMarkdownPath } : {}),
  };
}
