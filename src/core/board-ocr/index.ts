export {
  BoardRecognitionError,
  type AutoEscalatingRecognizerConfig,
  type AutoGeminiRecognizerConfig,
  type BoardGeminiModelId,
  type BoardRecognitionErrorCode,
  type BoardRecognitionErrorOptions,
  type BoardRecognizer,
  type EscalationAttempt,
  type EscalationOutcome,
  type FormattedUiError,
  type GeminiBoardRecognizerConfig,
  type GeminiInteractionInputPart,
  type GeminiInteractionRequest,
  type GeminiInteractionResponse,
  type GeminiInteractionsClientLike,
  type GeminiUserInputStep,
  type InkColor,
  type InlineRun,
  type ListItem,
  type MergeNoteDocumentsOptions,
  type NoteBlock,
  type NoteDocument,
  type RecognitionWarning,
  type RecognizeInput,
  type RecognizeOptions,
  type RecognizeResult,
  type RecognizeUsage,
  type SupportedImageMimeType,
  type WarningCode,
} from './types.js';

export {
  HeadingBlockSchema,
  InkColorSchema,
  InlineMathRunSchema,
  InlineRunSchema,
  ListBlockSchema,
  ListItemSchema,
  MAX_IMAGE_BYTES,
  MathBlockSchema,
  NOTE_DOCUMENT_JSON_SCHEMA,
  NoteBlockSchema,
  NoteDocumentSchema,
  ParagraphBlockSchema,
  RecognitionWarningSchema,
  SUPPORTED_IMAGE_MIME_TYPES,
  TextRunSchema,
  WarningCodeSchema,
  normalizeNoteDocumentUnicode,
  normalizeTurkishNfc,
  parseNoteDocument,
  sanitizeAndValidateBase64,
  validateRecognizeInput,
} from './schema.js';

export {
  BOARD_SYSTEM_INSTRUCTION,
  buildRecognizeUserPrompt,
} from './prompt.js';

export { GeminiBoardRecognizer } from './gemini-recognizer.js';

export {
  AutoEscalatingBoardRecognizer,
  DEFAULT_AUTO_GEMINI_MODELS,
  createAutoGeminiRecognizer,
} from './auto-recognizer.js';

export {
  appendBoardDocument,
  applyBlockTextEdit,
  computeResizeAction,
  computeTrimCropRegion,
  formatBytes,
  formatTurkishError,
  getBlockEditableText,
  mergeNoteDocuments,
  parseRunsFromText,
  serializeRuns,
} from './merge.js';

export {
  BOARD_PREPROCESS_VERSION,
  preprocessBoardImage,
  type BoardPreprocessOptions,
  type PreprocessedBoardImage,
} from './preprocess.js';
