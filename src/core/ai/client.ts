import { GoogleGenAI } from '@google/genai';
import { withRetry } from './retry.js';
import type {
  ConnectionTestResult,
  GeminiModelId,
  GenAIClientOptions,
} from './types.js';

const DEFAULT_TIMEOUT_MS = 120_000;

/**
 * Node undici can throw `TypeError: unusable` when @google/genai's internal
 * retry/timeout clones a Request carrying a ReadableStream body.
 * Materializing the Request body into a Uint8Array prevents that failure.
 */
export const safeFetch: typeof fetch = async (input, init) => {
  if (input instanceof Request) {
    const method = (init?.method ?? input.method ?? 'GET').toUpperCase();
    const headers = new Headers(input.headers);
    if (init?.headers) {
      new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    }

    let body: BodyInit | undefined = init?.body ?? undefined;
    if (body === undefined && method !== 'GET' && method !== 'HEAD') {
      const ab = await input.arrayBuffer();
      if (ab.byteLength > 0) {
        body = new Uint8Array(ab);
      }
    }

    return globalThis.fetch(input.url, {
      method,
      headers,
      body,
      signal: init?.signal ?? input.signal,
    });
  }

  return globalThis.fetch(input, init);
};

/**
 * Creates a configured GoogleGenAI v3 client using safeFetch.
 */
export function createGenAIClient(options: GenAIClientOptions): GoogleGenAI {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error('Gemini API anahtarı boş olamaz.');
  }

  return new GoogleGenAI({
    apiKey,
    ...(options.apiVersion !== undefined ? { apiVersion: options.apiVersion } : {}),
    httpOptions: {
      fetch: safeFetch,
      timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    },
  });
}

/**
 * Verifies API key and model connectivity via the Interactions API.
 */
export async function testGeminiConnection(
  apiKey: string,
  model: GeminiModelId = 'gemini-4-hydrogen',
): Promise<ConnectionTestResult> {
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      model,
      message: 'API anahtarı boş olamaz.',
    };
  }

  try {
    const ai = createGenAIClient({ apiKey });
    const interaction = await withRetry(
      () =>
        ai.interactions.create({
          model,
          input: 'Sadece "BAGLANTI_OK" yaz.',
          store: false,
        }),
      { maxAttempts: 2, initialDelayMs: 1_000 },
    );
    const out = (interaction.output_text ?? '').trim();
    return {
      ok: true,
      model,
      message: `Bağlantı başarılı (${model}): ${out || 'OK'}`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      model,
      message: `Bağlantı hatası: ${msg}`,
    };
  }
}
