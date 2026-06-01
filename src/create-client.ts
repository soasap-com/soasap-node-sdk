import { SoasapClientImpl } from './client.js';
import type { SoasapClient, SoasapClientOptions } from './types.js';

/**
 * Creates a singleton-ready SOASAP feature flags client.
 *
 * @example
 * ```ts
 * const flags = createSoasapClient({
 *   apiKey: process.env.SOASAP_API_KEY!,
 *   preload: true,
 * });
 * ```
 */
export function createSoasapClient(options: SoasapClientOptions): SoasapClient {
  return new SoasapClientImpl(options);
}
