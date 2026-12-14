import { createGenAIClient } from '../ai/client.js';
import { BOARD_SYSTEM_INSTRUCTION, buildRecognizeUserPrompt } from './prompt.js';
import {
  NOTE_DOCUMENT_JSON_SCHEMA,
  parseNoteDocument,
  validateRecognizeInput,
} from './schema.js';
import {
  BoardRecognitionError,
  type BoardGeminiModelId,
  type BoardRecognizer,
  type GeminiBoardRecognizerConfig,
  type GeminiInteractionRequest,
  type GeminiInteractionResponse,
  type GeminiInteractionsClientLike,
  type RecognizeInput,
  type RecognizeOptions,
  type RecognizeResult,
  type RecognizeUsage,
} from './types.js';

const DEFAULT_MODEL: BoardGeminiModelId = 'gemini-4-hydrogen';
const DEFAULT_TIMEOUT_MS = 30_000;

function redactSecret(message: string, secret: string | undefined): string {
  if (secret === undefined || secret.length === 0) {
    return message;
  }
  return message.split(secret).join('[REDACTED]');
}

function extractNumericStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record['status'] === 'number') return record['status'];
  if (typeof record['statusCode'] === 'number') return record['statusCode'];
  if (typeof record['code'] === 'number') return record['code'];
  return undefined;
}

function mapProviderError(err: unknown, apiKey: string | undefined): BoardRecognitionError {
  if (err instanceof BoardRecognitionError) {
    return err;
  }

  const rawMessage = err instanceof Error ? err.message : String(err);
  const safeMessage = redactSecret(rawMessage, apiKey);
  const status = extractNumericStatus(err);
  const errName = err instanceof Error ? err.name : '';

  if (
    errName === 'AbortError' ||
    errName === 'TimeoutError' ||
    /\b(aborted|timeout|timed out)\b/i.test(safeMessage)
  ) {
    return new BoardRecognitionError({
      code: 'TIMEOUT',
      message: 'Tahta tanıma isteği zaman aşımına uğradı veya iptal edildi.',
      retryable: true,
      cause: err,
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|UNAUTHENTICATED|PERMISSION_DENIED|invalid api key|unauthorized/i.test(
      safeMessage,
    )
  ) {
    return new BoardRecognitionError({
      code: 'AUTH_ERROR',
      message: 'Gemini API anahtarı geçersiz veya yetkisiz.',
      retryable: false,
      cause: err,
    });
  }

  if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|RATE_LIMIT|too many requests|quota/i.test(safeMessage)
  ) {
    return new BoardRecognitionError({
      code: 'RATE_LIMITED',
      message: 'Gemini API hız/kota sınırına ulaşıldı. Lütfen biraz sonra tekrar deneyin.',
      retryable: true,
      cause: err,
    });
  }

  if (
    err instanceof TypeError ||
    /fetch failed|network|ECONNRESET|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|offline/i.test(
      safeMessage,
    )
  ) {
    return new BoardRecognitionError({
      code: 'NETWORK_ERROR',
      message: `Ağ bağlantı hatası: ${safeMessage}`,
      retryable: true,
      cause: err,
    });
  }

  if (status !== undefined && status >= 500) {
    return new BoardRecognitionError({
      code: 'PROVIDER_ERROR',
      message: `Gemini sunucu hatası (HTTP ${status}).`,
      retryable: true,
      cause: err,
    });
  }

  return new BoardRecognitionError({
    code: 'PROVIDER_ERROR',
    message: `Gemini API hatası: ${safeMessage}`,
    retryable: true,
    cause: err,
  });
}

function createSdkClient(apiKey: string, timeoutMs: number): GeminiInteractionsClientLike {
  const ai = createGenAIClient({ apiKey, timeoutMs });
  return {
    create: (request: GeminiInteractionRequest) =>
      ai.interactions.create(
        request as unknown as Parameters<typeof ai.interactions.create>[0],
      ) as Promise<GeminiInteractionResponse>,
  };
}

function raceWithTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(
      new BoardRecognitionError({
        code: 'TIMEOUT',
        message: 'Tahta tanıma isteği iptal edildi.',
        retryable: true,
      }),
    );
  }

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      if (signal !== undefined) signal.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new BoardRecognitionError({
          code: 'TIMEOUT',
          message: 'Tahta tanıma isteği iptal edildi.',
          retryable: true,
        }),
      );
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new BoardRecognitionError({
          code: 'TIMEOUT',
          message: `Tahta tanıma isteği ${timeoutMs} ms içinde tamamlanamadı.`,
          retryable: true,
        }),
      );
    }, timeoutMs);

    if (signal !== undefined) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
    );
  });
}

/**
 * Gemini Vision implementation of BoardRecognizer using @google/genai Interactions API.
 */
export class GeminiBoardRecognizer implements BoardRecognizer {
  readonly id: BoardGeminiModelId;
  readonly mode = 'cloud' as const;

  private readonly client: GeminiInteractionsClientLike;
  private readonly defaultTimeoutMs: number;
  private readonly apiKey: string | undefined;

  constructor(config: GeminiBoardRecognizerConfig) {
    const trimmedKey = config.apiKey?.trim();
    if (config.client === undefined && (trimmedKey === undefined || trimmedKey.length === 0)) {
      throw new BoardRecognitionError({
        code: 'AUTH_ERROR',
        message: 'Gemini API anahtarı gerekli.',
        retryable: false,
      });
    }

    this.id = config.model ?? DEFAULT_MODEL;
    this.defaultTimeoutMs = config.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.apiKey = trimmedKey;
    this.client = config.client ?? createSdkClient(trimmedKey!, this.defaultTimeoutMs);
  }

  async recognize(
    input: RecognizeInput,
    options?: RecognizeOptions,
  ): Promise<RecognizeResult> {
    const cleanBase64 = validateRecognizeInput(input);
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const startedAt = Date.now();

    const request: GeminiInteractionRequest = {
      model: this.id,
      store: false,
      system_instruction: BOARD_SYSTEM_INSTRUCTION,
      input: [
        {
          type: 'user_input',
          content: [
            {
              type: 'text',
              text: buildRecognizeUserPrompt(input),
            },
            {
              type: 'image',
              data: cleanBase64,
              mime_type: input.mimeType,
            },
          ],
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: NOTE_DOCUMENT_JSON_SCHEMA,
      },
    };

    let response: GeminiInteractionResponse;
    try {
      response = await raceWithTimeoutAndAbort(
        this.client.create(request),
        timeoutMs,
        options?.signal,
      );
    } catch (err) {
      throw mapProviderError(err, this.apiKey);
    }

    const rawOutput = response.output_text;
    if (typeof rawOutput !== 'string' || rawOutput.trim().length === 0) {
      throw new BoardRecognitionError({
        code: 'SCHEMA_VALIDATION_ERROR',
        message: 'Model boş yanıt döndürdü.',
        retryable: true,
      });
    }

    const document = parseNoteDocument(rawOutput);
    const latencyMs = Math.max(0, Date.now() - startedAt);

    const result: RecognizeResult = {
      document,
      rawOutput,
      modelId: this.id,
      latencyMs,
    };

    if (response.usage !== undefined) {
      const usage: RecognizeUsage = {};
      if (response.usage.total_input_tokens !== undefined) {
        usage.inputTokens = response.usage.total_input_tokens;
      }
      if (response.usage.total_output_tokens !== undefined) {
        usage.outputTokens = response.usage.total_output_tokens;
      }
      if (usage.inputTokens !== undefined || usage.outputTokens !== undefined) {
        result.usage = usage;
      }
    }

    return result;
  }
}
