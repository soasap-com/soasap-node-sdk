import type { SoasapErrorHandler } from '../types.js';
import { SoasapErrorSource, createErrorContext } from '../types.js';
import type { FileCacheService } from './file-cache.js';

const DEBOUNCE_MS = 2500;

/**
 * Debounces disk writes: keeps only the latest JSON and flushes at most every 2.5s.
 */
export class DiskWriteCoalescer {
  private readonly fileCache: FileCacheService;
  private readonly onError: SoasapErrorHandler;
  private readonly queue: string[] = [];
  private closed = false;
  private wake: (() => void) | null = null;
  readonly loopDone: Promise<void>;

  constructor(fileCache: FileCacheService, onError: SoasapErrorHandler = () => {}) {
    this.fileCache = fileCache;
    this.onError = onError;
    this.loopDone = this.diskWriteLoop();
  }

  /** Queues the latest JSON (older pending values are dropped). */
  enqueue(json: string): void {
    if (this.closed) {
      return;
    }
    this.queue.length = 0;
    this.queue.push(json);
    this.wake?.();
  }

  /** Completes the writer, drains the final payload, and waits up to timeoutMs. */
  async complete(timeoutMs: number): Promise<void> {
    this.closed = true;
    this.notify();

    await Promise.race([
      this.loopDone,
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  private waitForItem(): Promise<void> {
    if (this.queue.length > 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.wake = resolve;
    });
  }

  private notify(): void {
    const wake = this.wake;
    this.wake = null;
    wake?.();
  }

  private save(json: string): void {
    try {
      this.fileCache.save(json);
    } catch (ex) {
      const error = ex instanceof Error ? ex : new Error(String(ex));
      this.onError(createErrorContext(error, SoasapErrorSource.Disk, true));
    }
  }

  private takeLatest(): string | null {
    if (this.queue.length === 0) {
      return null;
    }
    let latest = this.queue.pop()!;
    while (this.queue.length > 0) {
      latest = this.queue.pop()!;
    }
    return latest;
  }

  private delay(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    });
  }

  private async diskWriteLoop(): Promise<void> {
    try {
      while (!this.closed || this.queue.length > 0) {
        await this.waitForItem();

        let latest = this.takeLatest();
        while (latest !== null) {
          this.save(latest);

          if (this.closed) {
            break;
          }

          try {
            await this.delay(DEBOUNCE_MS);
          } catch {
            break;
          }

          latest = this.takeLatest();
          while (latest !== null) {
            this.save(latest);
            latest = this.takeLatest();
          }
        }

        if (this.closed) {
          break;
        }
      }

      let finalJson = this.takeLatest();
      while (finalJson !== null) {
        this.save(finalJson);
        finalJson = this.takeLatest();
      }
    } catch {
      // Expected on shutdown.
    } finally {
      this.notify();
    }
  }
}
