import { z } from 'zod';
import { normalizeTurkishNfc } from '../board-ocr/schema.js';
import type {
  ExportAssetInput,
  LectureObsidianExportInput,
} from '../export/types.js';

export const SourceTagSchema = z.object({
  type: z.enum(['audio', 'board', 'slide', 'derived_step']),
  ref: z.string().min(1),
});

export type SourceTag = z.infer<typeof SourceTagSchema>;

export const DiscrepancySchema = z.object({
  topic: z.string().min(1),
  audioClaim: z.string().min(1),
  boardOrSlideClaim: z.string().min(1),
  resolutionNote: z.string().min(1),
});

export type DiscrepancyItem = z.infer<typeof DiscrepancySchema>;

export const MathIssueKindSchema = z.enum([
  'katex_syntax',
  'katex_strict_warning',
  'symbolic_mismatch',
  'symbolic_undefined',
]);

export type MathIssueKind = z.infer<typeof MathIssueKindSchema>;

export const MathVerificationIssueSchema = z.object({
  itemKey: z.string().min(1),
  location: z.string().min(1),
  kind: MathIssueKindSchema,
  severity: z.enum(['error', 'warning']),
  expression: z.string().min(1),
  message: z.string().min(1),
});

export type MathVerificationIssue = z.infer<typeof MathVerificationIssueSchema>;

export const MathItemStatusSchema = z.enum(['verified', 'warning', 'unverifiable']);

export type MathItemStatus = z.infer<typeof MathItemStatusSchema>;

export const MathItemVerificationSchema = z.object({
  status: MathItemStatusSchema,
  checkedCount: z.number().int().min(0),
  verifiedCount: z.number().int().min(0),
  issues: z.array(MathVerificationIssueSchema).default([]),
});

export type MathItemVerification = z.infer<typeof MathItemVerificationSchema>;

export const MathVerificationReportSchema = z.object({
  checkedExpressions: z.number().int().min(0),
  katexErrorCount: z.number().int().min(0),
  katexWarningCount: z.number().int().min(0),
  symbolicVerifiedCount: z.number().int().min(0),
  symbolicMismatchCount: z.number().int().min(0),
  repaired: z.boolean().default(false),
  issues: z.array(MathVerificationIssueSchema).default([]),
  itemStatuses: z.record(z.string(), MathItemVerificationSchema).default({}),
});

export type MathVerificationReport = z.infer<typeof MathVerificationReportSchema>;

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
  sources: z.array(SourceTagSchema).default([]),
});

export type LectureSection = z.infer<typeof LectureSectionSchema>;

export const LectureConceptSchema = z.object({
  term: z.string().min(1),
  plainExplanation: z.string().min(1),
  formalDefinitionLatex: z.string().optional(),
  intuitionAnalogy: z.string().optional(),
  sources: z.array(SourceTagSchema).default([]),
});

export const LectureFormulaSchema = z.object({
  name: z.string().min(1),
  latex: z.string().min(1),
  meaning: z.string().min(1),
  whenToUse: z.string().min(1),
  pitfall: z.string().optional(),
  sources: z.array(SourceTagSchema).default([]),
});

export const LectureWorkedExampleSchema = z.object({
  title: z.string().min(1),
  problemMarkdown: z.string().min(1),
  steps: z.array(z.string().min(1)).min(1),
  finalAnswer: z.string().min(1),
  takeaway: z.string().min(1),
  sources: z.array(SourceTagSchema).default([]),
});

export const LectureSelfTestSchema = z.object({
  question: z.string().min(1),
  hint: z.string().optional(),
  answer: z.string().min(1),
  difficulty: z.enum(['temel', 'orta', 'ileri']),
});

export const LectureGapWarningSchema = z.object({
  message: z.string().min(1),
  sources: z.array(SourceTagSchema).default([]),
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
  discrepancies: z.array(DiscrepancySchema).default([]),
  gapsAndWarnings: z.array(LectureGapWarningSchema).default([]),
  mathVerification: MathVerificationReportSchema.optional(),
});

export type LectureGuideDocument = z.infer<typeof LectureGuideDocumentSchema>;

const SOURCE_TAG_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['type', 'ref'],
  properties: {
    type: {
      type: 'string',
      enum: ['audio', 'board', 'slide', 'derived_step'],
    },
    ref: { type: 'string', minLength: 1 },
  },
};

/**
 * Self-contained JSON Schema passed to Gemini Interactions API `response_format`
 * for generating LectureGuideDocument. (`mathVerification` is intentionally omitted
 * so only the deterministic backend verifier populates it.)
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
    'discrepancies',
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
          sources: { type: 'array', items: SOURCE_TAG_JSON_SCHEMA },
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
          sources: { type: 'array', items: SOURCE_TAG_JSON_SCHEMA },
        },
      },
    },
    formulaSheet: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'latex', 'meaning', 'whenToUse', 'sources'],
        properties: {
          name: { type: 'string', minLength: 1 },
          latex: { type: 'string', minLength: 1 },
          meaning: { type: 'string', minLength: 1 },
          whenToUse: { type: 'string', minLength: 1 },
          pitfall: { type: 'string' },
          sources: { type: 'array', items: SOURCE_TAG_JSON_SCHEMA },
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
          sources: { type: 'array', items: SOURCE_TAG_JSON_SCHEMA },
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
    discrepancies: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'audioClaim', 'boardOrSlideClaim', 'resolutionNote'],
        properties: {
          topic: { type: 'string', minLength: 1 },
          audioClaim: { type: 'string', minLength: 1 },
          boardOrSlideClaim: { type: 'string', minLength: 1 },
          resolutionNote: { type: 'string', minLength: 1 },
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
          sources: { type: 'array', items: SOURCE_TAG_JSON_SCHEMA },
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
 * Extracts timestamp seconds from source refs like "Ses 14:20" or "01:05:10".
 */
export function parseAudioTimestampSec(ref: string): number | undefined {
  const hmsMatch = /\b(\d{1,2}):(\d{2}):(\d{2})\b/.exec(ref);
  if (hmsMatch) {
    const h = Number.parseInt(hmsMatch[1]!, 10);
    const m = Number.parseInt(hmsMatch[2]!, 10);
    const s = Number.parseInt(hmsMatch[3]!, 10);
    if (m < 60 && s < 60) {
      return h * 3600 + m * 60 + s;
    }
  }
  const msMatch = /\b(\d{1,3}):(\d{2})\b/.exec(ref);
  if (msMatch) {
    const m = Number.parseInt(msMatch[1]!, 10);
    const s = Number.parseInt(msMatch[2]!, 10);
    if (s < 60) {
      return m * 60 + s;
    }
  }
  return undefined;
}

/**
 * Parses and validates raw JSON model output into a Turkish-NFC normalized LectureGuideDocument.
 * Strips any untrusted `mathVerification` field from raw model output.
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

  if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
    delete (parsed as Record<string, unknown>)['mathVerification'];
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

function formatSourceTagList(sources: readonly SourceTag[]): string {
  if (sources.length === 0) return '';
  return sources.map((s) => `[${s.ref}]`).join(' ');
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

  if (guide.discrepancies.length > 0) {
    bigPictureParts.push('', '> [!warning] Kaynaklar Arası Çelişki / Hoca Düzeltmesi');
    for (const d of guide.discrepancies) {
      bigPictureParts.push(
        `> - **${d.topic}:** Ses (*${d.audioClaim}*) vs Tahta/Slayt (*${d.boardOrSlideClaim}*) -> ${d.resolutionNote}`,
      );
    }
  }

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
      const refs = formatSourceTagList(c.sources);
      bigPictureParts.push(
        `- **${c.term}**${formula}: ${c.plainExplanation}${analogy}${refs ? ` *(${refs})*` : ''}`,
      );
    }
  }

  const sections = guide.sections.map((section) => {
    const mdParts: string[] = [];
    const sectionRefs = formatSourceTagList(section.sources);
    if (sectionRefs) {
      mdParts.push(`*Kaynaklar: ${sectionRefs}*`, '');
    }
    mdParts.push(section.narrativeMarkdown.trim());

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
    formulas: guide.formulaSheet.map((f) => {
      const refs = formatSourceTagList(f.sources);
      return {
        name: f.name,
        latex: f.latex,
        description: [
          f.meaning,
          `**Ne zaman kullanılır:** ${f.whenToUse}`,
          f.pitfall ? `**Dikkat:** ${f.pitfall}` : '',
          refs ? `**Kaynak:** ${refs}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      };
    }),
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
