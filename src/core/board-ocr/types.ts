/**
 * Three-color semantic ink palette:
 * - 'navy'    -> #00186E (body text / equations)
 * - 'crimson' -> #6E0808 (headings / definitions / emphasis)
 * - 'green'   -> #249150 (examples / proofs / supporting notes)
 */
export type InkColor = 'navy' | 'crimson' | 'green';

export type InlineRun =
  | {
      type: 'text';
      text: string;
      bold?: boolean;
      underline?: boolean;
      color?: InkColor;
    }
  | {
      type: 'inlineMath';
      latex: string;
      color?: InkColor;
    };

export interface ListItem {
  runs: InlineRun[];
  children?: ListItem[];
}

export type NoteBlock =
  | { type: 'heading'; level: 1 | 2 | 3; runs: InlineRun[]; color?: InkColor }
  | { type: 'paragraph'; runs: InlineRun[]; color?: InkColor }
  | { type: 'mathBlock'; latex: string; label?: string; color?: InkColor }
  | { type: 'list'; ordered: boolean; items: ListItem[] }
  | { type: 'divider' };

export type WarningCode =
  | 'LOW_CONFIDENCE'
  | 'UNREADABLE_REGION'
  | 'DIAGRAM_SKIPPED';

export interface RecognitionWarning {
  code: WarningCode;
  message: string;
  approximateLocation?: string;
}

export interface NoteDocument {
  schemaVersion: 1;
  title: string;
  language: 'tr' | 'en' | 'mixed';
  blocks: NoteBlock[];
  warnings: RecognitionWarning[];
}

export type SupportedImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface RecognizeInput {
  imageBase64: string;
  mimeType: SupportedImageMimeType;
  hintLanguage?: 'tr' | 'en' | 'mixed';
  courseHint?: string;
}

export interface RecognizeOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface RecognizeUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export type EscalationOutcome =
  | 'accepted'
  | 'escalated_quality'
  | 'escalated_error';

export interface EscalationAttempt {
  modelId: string;
  outcome: EscalationOutcome;
  reason?: string;
}

export interface RecognizeResult {
  document: NoteDocument;
  rawOutput: string;
  modelId: string;
  latencyMs: number;
  usage?: RecognizeUsage;
  escalationTrace?: EscalationAttempt[];
}

export interface BoardRecognizer {
  readonly id: string;
  readonly mode: 'cloud' | 'local';
  recognize(input: RecognizeInput, options?: RecognizeOptions): Promise<RecognizeResult>;
}

export type BoardRecognitionErrorCode =
  | 'INVALID_INPUT'
  | 'AUTH_ERROR'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'SCHEMA_VALIDATION_ERROR'
  | 'PROVIDER_ERROR';

export interface BoardRecognitionErrorOptions {
  code: BoardRecognitionErrorCode;
  message: string;
  retryable: boolean;
  cause?: unknown;
}

/**
 * Structured error thrown by all BoardRecognizer implementations.
 */
export class BoardRecognitionError extends Error {
  readonly code: BoardRecognitionErrorCode;
  readonly retryable: boolean;

  constructor(options: BoardRecognitionErrorOptions) {
    super(
      options.message,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'BoardRecognitionError';
    this.code = options.code;
    this.retryable = options.retryable;
  }
}

export type BoardGeminiModelId =
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon';

export interface GeminiInteractionInputPart {
  type: 'text' | 'image';
  text?: string;
  data?: string;
  mime_type?: SupportedImageMimeType;
}

export interface GeminiUserInputStep {
  type: 'user_input';
  content: GeminiInteractionInputPart[];
}

export interface GeminiInteractionRequest {
  model: string;
  input: GeminiUserInputStep[];
  system_instruction: string;
  store: false;
  response_format: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
}

export interface GeminiInteractionResponse {
  output_text?: string | null;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
  };
}

export interface GeminiInteractionsClientLike {
  create(request: GeminiInteractionRequest): Promise<GeminiInteractionResponse>;
}

export interface GeminiBoardRecognizerConfig {
  apiKey?: string;
  model?: BoardGeminiModelId;
  defaultTimeoutMs?: number;
  client?: GeminiInteractionsClientLike;
}

export interface AutoEscalatingRecognizerConfig {
  tiers: readonly BoardRecognizer[];
  /** Warning codes that trigger quality escalation. Default: ['LOW_CONFIDENCE', 'UNREADABLE_REGION'] */
  escalateOnWarnings?: readonly WarningCode[];
  /** Minimum count of matching warnings to escalate. Default: 1 */
  minWarningCountToEscalate?: number;
  /** Escalate when recognized document has 0 blocks. Default: true */
  escalateOnEmptyBlocks?: boolean;
}

export interface AutoGeminiRecognizerConfig {
  apiKey?: string;
  models?: readonly BoardGeminiModelId[];
  defaultTimeoutMs?: number;
  client?: GeminiInteractionsClientLike;
  escalateOnWarnings?: readonly WarningCode[];
  minWarningCountToEscalate?: number;
  escalateOnEmptyBlocks?: boolean;
}

export interface MergeNoteDocumentsOptions {
  courseTag?: string;
}

export interface FormattedUiError {
  title: string;
  message: string;
  openSettings: boolean;
}
