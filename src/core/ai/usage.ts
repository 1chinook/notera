import type {
  GeminiModelId,
  RawInteractionUsage,
  TokenUsage,
  UsageStats,
} from './types.js';

/**
 * Normalizes usage counters returned by @google/genai Interactions API.
 */
export function extractTokenUsage(
  rawUsage: RawInteractionUsage | undefined | null,
  model: GeminiModelId | (string & {}),
): TokenUsage {
  const inputTokens = rawUsage?.total_input_tokens ?? 0;
  const outputTokens = rawUsage?.total_output_tokens ?? 0;
  const thoughtTokens = rawUsage?.total_thought_tokens ?? 0;
  const totalTokens =
    rawUsage?.total_tokens ?? inputTokens + outputTokens + thoughtTokens;

  return {
    inputTokens,
    outputTokens,
    thoughtTokens,
    totalTokens,
    model,
  };
}

/**
 * Aggregates multiple TokenUsage records into cumulative UsageStats.
 */
export function mergeTokenUsage(usages: readonly TokenUsage[]): UsageStats {
  const stats: UsageStats = {
    totalCalls: usages.length,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalThoughtTokens: 0,
    totalTokens: 0,
  };

  for (const usage of usages) {
    stats.totalInputTokens += usage.inputTokens;
    stats.totalOutputTokens += usage.outputTokens;
    stats.totalThoughtTokens += usage.thoughtTokens;
    stats.totalTokens += usage.totalTokens;
  }

  return stats;
}
