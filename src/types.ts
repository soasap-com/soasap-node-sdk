/** Subsystem that reported a background SDK error. */
export enum SoasapErrorSource {
  Network = 'network',
  Disk = 'disk',
  Parser = 'parser',
}

/** Structured error passed to {@link SoasapClientOptions.onError}. */
export interface SoasapErrorContext {
  readonly exception: Error;
  readonly source: SoasapErrorSource;
  readonly isTransient: boolean;
  readonly timestamp: Date;
}

export type SoasapErrorHandler = (context: SoasapErrorContext) => void;

/** Options for {@link createSoasapClient}. */
export interface SoasapClientOptions {
  /** Environment API key (sent as `X-API-Key` on SSE requests). */
  apiKey: string;
  /** Public API base URL without trailing slash. Default: `https://api.soasap.com`. */
  baseUrl?: string;
  /** Start the SSE worker immediately (recommended). Default: `false`. */
  preload?: boolean;
  /** Override the on-disk cache directory. */
  cacheDirectory?: string;
  /** Handler for background errors (network, disk, parser). Multiple calls can be chained externally. */
  onError?: SoasapErrorHandler;
  /** Custom fetch implementation (for tests). Default: global `fetch`. */
  fetch?: typeof fetch;
}

/** Thread-safe client for reading feature flags from an in-memory snapshot. */
export interface SoasapClient {
  getBool(flagKey: string, defaultValue?: boolean): boolean;
  getNumber(flagKey: string, defaultValue?: number): number;
  getString(flagKey: string, defaultValue?: string): string;
  getJson<T>(flagKey: string, defaultValue?: T): T | undefined;
  /** Alias for {@link getBool}. */
  getFlag(flagKey: string, defaultValue?: boolean): boolean;
  /** Cancels SSE, flushes disk cache (up to 5s), and releases resources. */
  close(): Promise<void>;
}

export function createErrorContext(
  exception: Error,
  source: SoasapErrorSource,
  isTransient: boolean,
): SoasapErrorContext {
  return {
    exception,
    source,
    isTransient,
    timestamp: new Date(),
  };
}
