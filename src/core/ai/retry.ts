import type { RetryOptions } from './types.js';

const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

function extractStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record['status'] === 'number') return record['status'];
  if (typeof record['statusCode'] === 'number') return record['statusCode'];
  if (typeof record['code'] === 'number') return record['code'];
  return undefined;
}

/**
 * Determines whether a Gemini API / network error is transient and safe to retry.
 */
export function isTransientGeminiError(err: unknown): boolean {
  if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
    return false;
  }

  const status = extractStatus(err);
  if (status !== undefined) {
    return TRANSIENT_STATUS_CODES.has(status);
  }

  const msg = err instanceof Error ? err.message : String(err);
  return /unusable|ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|fetch failed|503|429|RESOURCE_EXHAUSTED|RATE_LIMIT|timeout|timed out/i.test(
    msg,
  );
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('İşlem iptal edildi.', 'AbortError'));
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('İşlem iptal edildi.', 'AbortError'));
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Executes an async operation with exponential backoff and jitter on transient errors.
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const initialDelayMs = Math.max(50, options.initialDelayMs ?? 1_000);
  const maxDelayMs = Math.max(initialDelayMs, options.maxDelayMs ?? 12_000);
  const backoffFactor = options.backoffFactor ?? 2;
  const shouldRetry = options.shouldRetry ?? ((err) => isTransientGeminiError(err));

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('İşlem iptal edildi.', 'AbortError');
    }

    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err, attempt)) {
        throw err;
      }
      const baseDelay = Math.min(
        maxDelayMs,
        initialDelayMs * Math.pow(backoffFactor, attempt - 1),
      );
      const jitter = Math.round(baseDelay * (0.75 + Math.random() * 0.5));
      await sleepWithAbort(jitter, options.signal);
    }
  }

  throw lastError;
}
