import { z } from 'zod';
import {
  BoardRecognitionError,
  type InkColor,
  type InlineRun,
  type ListItem,
  type NoteBlock,
  type NoteDocument,
  type RecognitionWarning,
  type RecognizeInput,
  type SupportedImageMimeType,
} from './types.js';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const SUPPORTED_IMAGE_MIME_TYPES: readonly SupportedImageMimeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

export const InkColorSchema = z.enum(['navy', 'crimson', 'green']);

export const TextRunSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
  bold: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: InkColorSchema.optional(),
});

export const InlineMathRunSchema = z.object({
  type: z.literal('inlineMath'),
  latex: z.string(),
  color: InkColorSchema.optional(),
});

export const InlineRunSchema = z.discriminatedUnion('type', [
  TextRunSchema,
  InlineMathRunSchema,
]);

type ParsedInlineRun = z.infer<typeof InlineRunSchema>;

interface ParsedListItem {
  runs: ParsedInlineRun[];
  children?: ParsedListItem[] | undefined;
}

export const ListItemSchema: z.ZodType<ParsedListItem> = z.lazy(() =>
  z.object({
    runs: z.array(InlineRunSchema).min(1),
    children: z.array(ListItemSchema).optional(),
  }),
);

export const HeadingBlockSchema = z.object({
  type: z.literal('heading'),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  runs: z.array(InlineRunSchema).min(1),
  color: InkColorSchema.optional(),
});

export const ParagraphBlockSchema = z.object({
  type: z.literal('paragraph'),
  runs: z.array(InlineRunSchema).min(1),
  color: InkColorSchema.optional(),
});

export const MathBlockSchema = z.object({
  type: z.literal('mathBlock'),
  latex: z.string().min(1),
  label: z.string().optional(),
  color: InkColorSchema.optional(),
});

export const ListBlockSchema = z.object({
  type: z.literal('list'),
  ordered: z.boolean(),
  items: z.array(ListItemSchema).min(1),
});

export const DividerBlockSchema = z.object({
  type: z.literal('divider'),
});

export const NoteBlockSchema = z.discriminatedUnion('type', [
  HeadingBlockSchema,
  ParagraphBlockSchema,
  MathBlockSchema,
  ListBlockSchema,
  DividerBlockSchema,
]);

export const WarningCodeSchema = z.enum([
  'LOW_CONFIDENCE',
  'UNREADABLE_REGION',
  'DIAGRAM_SKIPPED',
]);

export const RecognitionWarningSchema = z.object({
  code: WarningCodeSchema,
  message: z.string().min(1),
  approximateLocation: z.string().optional(),
});

export const NoteDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  title: z.string().trim().min(1),
  language: z.enum(['tr', 'en', 'mixed']),
  blocks: z.array(NoteBlockSchema),
  warnings: z.array(RecognitionWarningSchema).default([]),
});

const INK_COLOR_JSON_SCHEMA = {
  type: 'string',
  enum: ['navy', 'crimson', 'green'],
};

const INLINE_RUN_JSON_SCHEMA = {
  anyOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'text'],
      properties: {
        type: { type: 'string', enum: ['text'] },
        text: { type: 'string' },
        bold: { type: 'boolean' },
        underline: { type: 'boolean' },
        color: INK_COLOR_JSON_SCHEMA,
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'latex'],
      properties: {
        type: { type: 'string', enum: ['inlineMath'] },
        latex: { type: 'string' },
        color: INK_COLOR_JSON_SCHEMA,
      },
    },
  ],
};

const LEAF_LIST_ITEM_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['runs'],
  properties: {
    runs: { type: 'array', items: INLINE_RUN_JSON_SCHEMA, minItems: 1 },
  },
};

const LIST_ITEM_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['runs'],
  properties: {
    runs: { type: 'array', items: INLINE_RUN_JSON_SCHEMA, minItems: 1 },
    children: { type: 'array', items: LEAF_LIST_ITEM_JSON_SCHEMA },
  },
};

/**
 * Self-contained JSON Schema passed to Gemini Interactions API `response_format`.
 */
export const NOTE_DOCUMENT_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['schemaVersion', 'title', 'language', 'blocks', 'warnings'],
  properties: {
    schemaVersion: { type: 'integer', enum: [1] },
    title: { type: 'string', minLength: 1 },
    language: { type: 'string', enum: ['tr', 'en', 'mixed'] },
    blocks: {
      type: 'array',
      items: {
        anyOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'level', 'runs'],
            properties: {
              type: { type: 'string', enum: ['heading'] },
              level: { type: 'integer', enum: [1, 2, 3] },
              runs: { type: 'array', items: INLINE_RUN_JSON_SCHEMA, minItems: 1 },
              color: INK_COLOR_JSON_SCHEMA,
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'runs'],
            properties: {
              type: { type: 'string', enum: ['paragraph'] },
              runs: { type: 'array', items: INLINE_RUN_JSON_SCHEMA, minItems: 1 },
              color: INK_COLOR_JSON_SCHEMA,
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'latex'],
            properties: {
              type: { type: 'string', enum: ['mathBlock'] },
              latex: { type: 'string', minLength: 1 },
              label: { type: 'string' },
              color: INK_COLOR_JSON_SCHEMA,
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'ordered', 'items'],
            properties: {
              type: { type: 'string', enum: ['list'] },
              ordered: { type: 'boolean' },
              items: { type: 'array', items: LIST_ITEM_JSON_SCHEMA, minItems: 1 },
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: {
              type: { type: 'string', enum: ['divider'] },
            },
          },
        ],
      },
    },
    warnings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['code', 'message'],
        properties: {
          code: {
            type: 'string',
            enum: ['LOW_CONFIDENCE', 'UNREADABLE_REGION', 'DIAGRAM_SKIPPED'],
          },
          message: { type: 'string', minLength: 1 },
          approximateLocation: { type: 'string' },
        },
      },
    },
  },
};

/**
 * Normalizes Turkish and general Unicode text into NFC canonical form.
 */
export function normalizeTurkishNfc(value: string): string {
  return value.normalize('NFC');
}

function normalizeInlineRun(run: ParsedInlineRun): InlineRun {
  const color: InkColor | undefined = run.color;
  if (run.type === 'text') {
    const normalized: InlineRun = {
      type: 'text',
      text: normalizeTurkishNfc(run.text),
    };
    if (run.bold !== undefined) normalized.bold = run.bold;
    if (run.underline !== undefined) normalized.underline = run.underline;
    if (color !== undefined) normalized.color = color;
    return normalized;
  }

  const normalizedMath: InlineRun = {
    type: 'inlineMath',
    latex: normalizeTurkishNfc(run.latex),
  };
  if (color !== undefined) normalizedMath.color = color;
  return normalizedMath;
}

function normalizeListItem(item: ParsedListItem): ListItem {
  const normalized: ListItem = {
    runs: item.runs.map(normalizeInlineRun),
  };
  if (item.children !== undefined && item.children.length > 0) {
    normalized.children = item.children.map(normalizeListItem);
  }
  return normalized;
}

function normalizeBlock(block: z.infer<typeof NoteBlockSchema>): NoteBlock {
  switch (block.type) {
    case 'heading': {
      const normalized: NoteBlock = {
        type: 'heading',
        level: block.level,
        runs: block.runs.map(normalizeInlineRun),
      };
      if (block.color !== undefined) normalized.color = block.color;
      return normalized;
    }
    case 'paragraph': {
      const normalized: NoteBlock = {
        type: 'paragraph',
        runs: block.runs.map(normalizeInlineRun),
      };
      if (block.color !== undefined) normalized.color = block.color;
      return normalized;
    }
    case 'mathBlock': {
      const normalized: NoteBlock = {
        type: 'mathBlock',
        latex: normalizeTurkishNfc(block.latex),
      };
      if (block.label !== undefined) {
        normalized.label = normalizeTurkishNfc(block.label);
      }
      if (block.color !== undefined) normalized.color = block.color;
      return normalized;
    }
    case 'list':
      return {
        type: 'list',
        ordered: block.ordered,
        items: block.items.map(normalizeListItem),
      };
    case 'divider':
      return { type: 'divider' };
  }
}

function normalizeWarning(
  warning: z.infer<typeof RecognitionWarningSchema>,
): RecognitionWarning {
  const normalized: RecognitionWarning = {
    code: warning.code,
    message: normalizeTurkishNfc(warning.message),
  };
  if (warning.approximateLocation !== undefined) {
    normalized.approximateLocation = normalizeTurkishNfc(warning.approximateLocation);
  }
  return normalized;
}

/**
 * Recursively normalizes all strings in a validated NoteDocument to NFC
 * and strips undefined optional properties.
 */
export function normalizeNoteDocumentUnicode(
  doc: z.infer<typeof NoteDocumentSchema>,
): NoteDocument {
  return {
    schemaVersion: doc.schemaVersion,
    title: normalizeTurkishNfc(doc.title),
    language: doc.language,
    blocks: doc.blocks.map(normalizeBlock),
    warnings: doc.warnings.map(normalizeWarning),
  };
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch?.[1] !== undefined ? fenceMatch[1].trim() : trimmed;
}

/**
 * Parses and validates raw JSON model output into a normalized NoteDocument.
 */
export function parseNoteDocument(rawJson: string): NoteDocument {
  const cleaned = stripJsonCodeFences(rawJson);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (cause) {
    throw new BoardRecognitionError({
      code: 'SCHEMA_VALIDATION_ERROR',
      message: 'Model yanıtı geçerli JSON değil.',
      retryable: true,
      cause,
    });
  }

  const validated = NoteDocumentSchema.safeParse(parsed);
  if (!validated.success) {
    throw new BoardRecognitionError({
      code: 'SCHEMA_VALIDATION_ERROR',
      message: 'Model yanıtı NoteDocument şemasına uymuyor.',
      retryable: true,
      cause: validated.error,
    });
  }

  return normalizeNoteDocumentUnicode(validated.data);
}

/**
 * Cleans whitespace from base64 and returns normalized base64 string,
 * or throws INVALID_INPUT if malformed or exceeding MAX_IMAGE_BYTES.
 */
export function sanitizeAndValidateBase64(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  if (
    cleaned.length === 0 ||
    cleaned.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)
  ) {
    throw new BoardRecognitionError({
      code: 'INVALID_INPUT',
      message: 'Geçersiz veya boş base64 görsel verisi.',
      retryable: false,
    });
  }

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const byteLength = (cleaned.length * 3) / 4 - padding;
  if (byteLength <= 0) {
    throw new BoardRecognitionError({
      code: 'INVALID_INPUT',
      message: 'Görsel verisi boş.',
      retryable: false,
    });
  }

  if (byteLength > MAX_IMAGE_BYTES) {
    throw new BoardRecognitionError({
      code: 'INVALID_INPUT',
      message: `Görsel boyutu 10 MB sınırını aşıyor (${byteLength} bayt).`,
      retryable: false,
    });
  }

  return cleaned;
}

/**
 * Validates RecognizeInput at the module boundary.
 */
export function validateRecognizeInput(input: RecognizeInput): string {
  if (!SUPPORTED_IMAGE_MIME_TYPES.includes(input.mimeType)) {
    throw new BoardRecognitionError({
      code: 'INVALID_INPUT',
      message: `Desteklenmeyen görsel MIME türü: ${String(input.mimeType)}`,
      retryable: false,
    });
  }

  return sanitizeAndValidateBase64(input.imageBase64);
}
