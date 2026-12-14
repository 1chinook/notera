import { GeminiBoardRecognizer } from './gemini-recognizer.js';
import {
  BoardRecognitionError,
  type AutoEscalatingRecognizerConfig,
  type AutoGeminiRecognizerConfig,
  type BoardGeminiModelId,
  type BoardRecognizer,
  type EscalationAttempt,
  type GeminiBoardRecognizerConfig,
  type RecognizeInput,
  type RecognizeOptions,
  type RecognizeResult,
  type WarningCode,
} from './types.js';

export const DEFAULT_AUTO_GEMINI_MODELS: readonly BoardGeminiModelId[] = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-4-neon',
];

const DEFAULT_ESCALATE_ON_WARNINGS: readonly WarningCode[] = [
  'LOW_CONFIDENCE',
  'UNREADABLE_REGION',
];

const NON_ESCALATABLE_ERROR_CODES = new Set([
  'INVALID_INPUT',
  'AUTH_ERROR',
  'NETWORK_ERROR',
]);

interface CandidateResult {
  result: RecognizeResult;
  qualityWarningCount: number;
  hasBlocks: boolean;
}

/**
 * Escalates recognition across ordered recognizer tiers (e.g. flash-lite -> hydrogen -> neon)
 * when lower tiers return low-confidence warnings, empty blocks, or transient errors.
 */
export class AutoEscalatingBoardRecognizer implements BoardRecognizer {
  readonly id = 'auto-escalating';
  readonly mode: 'cloud' | 'local';

  private readonly tiers: readonly BoardRecognizer[];
  private readonly escalateOnWarnings: ReadonlySet<WarningCode>;
  private readonly minWarningCountToEscalate: number;
  private readonly escalateOnEmptyBlocks: boolean;

  constructor(config: AutoEscalatingRecognizerConfig) {
    if (config.tiers.length === 0) {
      throw new BoardRecognitionError({
        code: 'INVALID_INPUT',
        message: 'AutoEscalatingBoardRecognizer en az bir model kademesi gerektirir.',
        retryable: false,
      });
    }

    this.tiers = [...config.tiers];
    this.mode = this.tiers[0]!.mode;
    this.escalateOnWarnings = new Set(
      config.escalateOnWarnings ?? DEFAULT_ESCALATE_ON_WARNINGS,
    );
    this.minWarningCountToEscalate = config.minWarningCountToEscalate ?? 1;
    this.escalateOnEmptyBlocks = config.escalateOnEmptyBlocks ?? true;
  }

  async recognize(
    input: RecognizeInput,
    options?: RecognizeOptions,
  ): Promise<RecognizeResult> {
    const trace: EscalationAttempt[] = [];
    let bestCandidate: CandidateResult | undefined;
    let lastError: unknown;

    for (let i = 0; i < this.tiers.length; i += 1) {
      const tier = this.tiers[i]!;
      const isLastTier = i === this.tiers.length - 1;

      try {
        const result = await tier.recognize(input, options);
        const matchingWarnings = result.document.warnings.filter((w) =>
          this.escalateOnWarnings.has(w.code),
        ).length;
        const hasBlocks = result.document.blocks.length > 0;
        const emptyBlocks = this.escalateOnEmptyBlocks && !hasBlocks;
        const needsEscalation =
          emptyBlocks || matchingWarnings >= this.minWarningCountToEscalate;

        if (
          bestCandidate === undefined ||
          (hasBlocks && !bestCandidate.hasBlocks) ||
          (hasBlocks === bestCandidate.hasBlocks &&
            matchingWarnings <= bestCandidate.qualityWarningCount)
        ) {
          bestCandidate = {
            result,
            qualityWarningCount: matchingWarnings,
            hasBlocks,
          };
        }

        if (!needsEscalation) {
          trace.push({ modelId: result.modelId, outcome: 'accepted' });
          return { ...result, escalationTrace: trace };
        }

        if (isLastTier) {
          trace.push({
            modelId: result.modelId,
            outcome: 'accepted',
            reason: 'max_tier_reached',
          });
          return { ...bestCandidate.result, escalationTrace: trace };
        }

        trace.push({
          modelId: result.modelId,
          outcome: 'escalated_quality',
          reason: emptyBlocks ? 'empty_blocks' : 'quality_warnings',
        });
      } catch (err) {
        if (
          err instanceof BoardRecognitionError &&
          NON_ESCALATABLE_ERROR_CODES.has(err.code)
        ) {
          throw err;
        }

        const reason =
          err instanceof BoardRecognitionError ? err.code : 'UNKNOWN_ERROR';
        trace.push({
          modelId: tier.id,
          outcome: 'escalated_error',
          reason,
        });
        lastError = err;
      }
    }

    if (bestCandidate !== undefined) {
      return { ...bestCandidate.result, escalationTrace: trace };
    }

    throw lastError;
  }
}

/**
 * Creates a 3-tier Gemini recognizer that automatically escalates across
 * gemini-3.5-flash-lite -> gemini-4-hydrogen -> gemini-4-neon.
 */
export function createAutoGeminiRecognizer(
  config: AutoGeminiRecognizerConfig,
): AutoEscalatingBoardRecognizer {
  const models = config.models ?? DEFAULT_AUTO_GEMINI_MODELS;
  if (models.length === 0) {
    throw new BoardRecognitionError({
      code: 'INVALID_INPUT',
      message: 'En az bir Gemini modeli seçilmelidir.',
      retryable: false,
    });
  }

  const tiers = models.map((model) => {
    const tierConfig: GeminiBoardRecognizerConfig = { model };
    if (config.apiKey !== undefined) tierConfig.apiKey = config.apiKey;
    if (config.defaultTimeoutMs !== undefined) {
      tierConfig.defaultTimeoutMs = config.defaultTimeoutMs;
    }
    if (config.client !== undefined) tierConfig.client = config.client;
    return new GeminiBoardRecognizer(tierConfig);
  });

  const autoConfig: AutoEscalatingRecognizerConfig = { tiers };
  if (config.escalateOnWarnings !== undefined) {
    autoConfig.escalateOnWarnings = config.escalateOnWarnings;
  }
  if (config.minWarningCountToEscalate !== undefined) {
    autoConfig.minWarningCountToEscalate = config.minWarningCountToEscalate;
  }
  if (config.escalateOnEmptyBlocks !== undefined) {
    autoConfig.escalateOnEmptyBlocks = config.escalateOnEmptyBlocks;
  }

  return new AutoEscalatingBoardRecognizer(autoConfig);
}
