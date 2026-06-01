import type { FlagSnapshot } from './internal/flag-snapshot.js';
import { getInvalidPayloadError, parseFlagSnapshot } from './internal/flag-snapshot.js';
import { DiskWriteCoalescer } from './internal/disk-write-coalescer.js';
import { FileCacheService } from './internal/file-cache.js';
import { SseWorker } from './internal/sse-worker.js';
import type { SoasapClient, SoasapClientOptions } from './types.js';
import { SoasapErrorSource, createErrorContext } from './types.js';

const DISK_SHUTDOWN_TIMEOUT_MS = 5000;

function normalizeOptions(options: SoasapClientOptions): Required<
  Pick<SoasapClientOptions, 'baseUrl' | 'preload' | 'fetch'>
> &
  SoasapClientOptions {
  if (!options.apiKey?.trim()) {
    throw new Error('API key is required.');
  }

  return {
    ...options,
    baseUrl: options.baseUrl ?? 'https://api.soasap.com',
    preload: options.preload ?? false,
    fetch: options.fetch ?? globalThis.fetch,
  };
}

/**
 * Lock-free feature flags client: reads use a local reference to an immutable snapshot;
 * updates atomically replace the snapshot reference.
 */
export class SoasapClientImpl implements SoasapClient {
  private readonly options: ReturnType<typeof normalizeOptions>;
  private readonly fileCache: FileCacheService;
  private readonly diskWriter: DiskWriteCoalescer;
  private readonly onError: NonNullable<SoasapClientOptions['onError']>;
  private readonly abortController = new AbortController();

  private currentSnapshot: FlagSnapshot | null = null;
  private workerStarted = false;
  private workerPromise: Promise<void> | null = null;
  private closed = false;

  constructor(options: SoasapClientOptions) {
    this.options = normalizeOptions(options);
    this.onError = options.onError ?? (() => {});
    this.fileCache = new FileCacheService(this.options.apiKey, this.options.cacheDirectory);
    this.diskWriter = new DiskWriteCoalescer(this.fileCache, this.onError);

    this.tryLoadDiskCache();

    if (this.options.preload) {
      this.ensureWorkerStarted();
    }
  }

  getBool(flagKey: string, defaultValue = false): boolean {
    this.ensureWorkerStarted();
    const snapshot = this.currentSnapshot;
    if (!snapshot) {
      return defaultValue;
    }

    const element = snapshot.flags[flagKey];
    if (element === true) {
      return true;
    }
    if (element === false) {
      return false;
    }
    return defaultValue;
  }

  getNumber(flagKey: string, defaultValue = 0): number {
    this.ensureWorkerStarted();
    const snapshot = this.currentSnapshot;
    if (!snapshot) {
      return defaultValue;
    }

    const element = snapshot.flags[flagKey];
    return typeof element === 'number' && Number.isFinite(element) ? element : defaultValue;
  }

  getString(flagKey: string, defaultValue = ''): string {
    this.ensureWorkerStarted();
    const snapshot = this.currentSnapshot;
    if (!snapshot) {
      return defaultValue;
    }

    const element = snapshot.flags[flagKey];
    return typeof element === 'string' ? element : defaultValue;
  }

  getFlag(flagKey: string, defaultValue = false): boolean {
    return this.getBool(flagKey, defaultValue);
  }

  getJson<T>(flagKey: string, defaultValue?: T): T | undefined {
    this.ensureWorkerStarted();
    const snapshot = this.currentSnapshot;
    if (!snapshot) {
      return defaultValue;
    }

    const element = snapshot.flags[flagKey];
    if (element === null || element === undefined) {
      return defaultValue;
    }

    if (typeof element !== 'object') {
      return defaultValue;
    }

    try {
      return deepCloneJson(element) as T;
    } catch {
      return defaultValue;
    }
  }

  async close(): Promise<void> {
    if (this.closed) {
      return;
    }

    this.closed = true;
    this.abortController.abort();

    if (this.workerPromise) {
      try {
        await this.workerPromise;
      } catch {
        // Expected on abort.
      }
    }

    await this.diskWriter.complete(DISK_SHUTDOWN_TIMEOUT_MS);
  }

  /** Starts the SSE background worker exactly once. */
  ensureWorkerStarted(): void {
    if (this.closed || this.workerStarted) {
      return;
    }

    this.workerStarted = true;

    const worker = new SseWorker({
      apiKey: this.options.apiKey,
      baseUrl: this.options.baseUrl,
      fetchImpl: this.options.fetch,
      onError: this.onError,
      onPayload: (json) => this.onSsePayload(json),
      signal: this.abortController.signal,
    });

    this.workerPromise = this.runSseWorkerSafe(worker);
  }

  private tryLoadDiskCache(): void {
    try {
      const json = this.fileCache.tryLoad();
      if (!json) {
        return;
      }

      const snapshot = parseFlagSnapshot(json);
      if (snapshot) {
        this.currentSnapshot = snapshot;
      }
    } catch (ex) {
      const error = ex instanceof Error ? ex : new Error(String(ex));
      this.onError(createErrorContext(error, SoasapErrorSource.Disk, false));
    }
  }

  private onSsePayload(json: string): void {
    const snapshot = parseFlagSnapshot(json);
    if (!snapshot) {
      this.onError(createErrorContext(getInvalidPayloadError(), SoasapErrorSource.Parser, false));
      return;
    }

    this.currentSnapshot = snapshot;
    this.diskWriter.enqueue(json);
  }

  private async runSseWorkerSafe(worker: SseWorker): Promise<void> {
    try {
      await worker.run();
    } catch (ex) {
      if (this.abortController.signal.aborted) {
        return;
      }
      const error = ex instanceof Error ? ex : new Error(String(ex));
      this.onError(createErrorContext(error, SoasapErrorSource.Network, true));
    }
  }
}

function deepCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
