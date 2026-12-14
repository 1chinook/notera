export type GeminiModelId =
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon'
  | 'gemini-4-argon'
  | 'gemini-4-carbon'
  | 'gemini-3.5-transcribe';

export interface RawInteractionUsage {
  total_input_tokens?: number | null;
  total_output_tokens?: number | null;
  total_thought_tokens?: number | null;
  total_tokens?: number | null;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  model: GeminiModelId | (string & {});
}

export interface UsageStats {
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThoughtTokens: number;
  totalTokens: number;
}

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffFactor?: number;
  signal?: AbortSignal;
  shouldRetry?: (err: unknown, attempt: number) => boolean;
}

export interface GenAIClientOptions {
  apiKey: string;
  apiVersion?: 'v1' | 'v1beta';
  timeoutMs?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  model: GeminiModelId;
}
