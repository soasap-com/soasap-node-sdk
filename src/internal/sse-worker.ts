import type { SoasapErrorHandler } from '../types.js';
import { SoasapErrorSource, createErrorContext } from '../types.js';
import { getInvalidPayloadError, parseFlagSnapshot } from './flag-snapshot.js';
import { ReconnectBackoff } from './reconnect-backoff.js';
import { MAX_BUFFER_CHARS, SseEventParser } from './sse-event-parser.js';

export interface SseWorkerOptions {
  apiKey: string;
  baseUrl: string;
  fetchImpl: typeof fetch;
  onError: SoasapErrorHandler;
  onPayload: (json: string) => void;
  signal: AbortSignal;
}

/**
 * Maintains a long-lived SSE connection and pushes JSON payloads to the client.
 */
export class SseWorker {
  private readonly options: SseWorkerOptions;
  private readonly backoff = new ReconnectBackoff();

  constructor(options: SseWorkerOptions) {
    this.options = options;
  }

  async run(): Promise<void> {
    const { signal } = this.options;

    while (!signal.aborted) {
      try {
        const disconnected = await this.connectAndRead();
        this.backoff.reset();

        if (disconnected && !signal.aborted) {
          await this.delay(this.backoff.nextDelayMs());
        }
      } catch (ex) {
        if (signal.aborted) {
          break;
        }

        const error = ex instanceof Error ? ex : new Error(String(ex));
        if (error.message === 'SSE memory cap exceeded.') {
          this.options.onError(createErrorContext(error, SoasapErrorSource.Parser, true));
        } else {
          this.options.onError(createErrorContext(error, SoasapErrorSource.Network, true));
        }

        await this.delay(this.backoff.nextDelayMs());
      }
    }
  }

  private async connectAndRead(): Promise<boolean> {
    const { apiKey, baseUrl, fetchImpl, signal, onError, onPayload } = this.options;
    const requestUri = `${baseUrl.replace(/\/$/, '')}/api/v1/flags/live`;

    const response = await fetchImpl(requestUri, {
      method: 'GET',
      headers: {
        'X-API-Key': apiKey,
        Accept: 'text/event-stream',
        Connection: 'keep-alive',
      },
      signal,
    });

    if (!response.ok) {
      throw new Error(`SSE request failed: ${response.status} ${response.statusText}`);
    }

    const body = response.body;
    if (!body) {
      return true;
    }

    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseEventParser();
    let buffer = '';

    try {
      while (!signal.aborted) {
        const readPromise = reader.read();
        const abortPromise = new Promise<never>((_, reject) => {
          if (signal.aborted) {
            reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
            return;
          }
          signal.addEventListener(
            'abort',
            () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        });

        const { done, value } = await Promise.race([readPromise, abortPromise]);
        if (done) {
          return true;
        }

        buffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
          let line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          if (line.endsWith('\r')) {
            line = line.slice(0, -1);
          }

          const { complete, exceededMemoryCap } = parser.appendLine(line);
          if (complete) {
            if (exceededMemoryCap) {
              onError(
                createErrorContext(
                  new Error(`SSE payload exceeded ${MAX_BUFFER_CHARS} character limit.`),
                  SoasapErrorSource.Parser,
                  true,
                ),
              );
              throw new Error('SSE memory cap exceeded.');
            }

            const payload = parser.takePayload();
            if (payload.trim()) {
              this.processPayload(payload, onPayload, onError);
            }
            parser.reset();
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    return false;
  }

  private processPayload(
    payload: string,
    onPayload: (json: string) => void,
    onError: SoasapErrorHandler,
  ): void {
    if (!parseFlagSnapshot(payload)) {
      onError(createErrorContext(getInvalidPayloadError(), SoasapErrorSource.Parser, false));
      return;
    }

    onPayload(payload);
  }

  private delay(ms: number): Promise<void> {
    const { signal } = this.options;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        },
        { once: true },
      );
    });
  }
}
