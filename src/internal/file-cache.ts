import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Persists the latest flat JSON flags payload to a single file per API key.
 */
export class FileCacheService {
  readonly cacheFilePath: string;

  constructor(apiKey: string, cacheDirectory?: string) {
    this.cacheFilePath = buildCacheFilePath(apiKey, cacheDirectory);
  }

  /** Reads the cache file if it exists. Never throws. */
  tryLoad(): string | null {
    try {
      if (!existsSync(this.cacheFilePath)) {
        return null;
      }

      const json = readFileSync(this.cacheFilePath, 'utf8');
      return json.trim() ? json : null;
    } catch {
      return null;
    }
  }

  /** Atomically writes JSON via a temporary file. */
  save(json: string): void {
    const directory = join(this.cacheFilePath, '..');
    mkdirSync(directory, { recursive: true });

    const tempPath = `${this.cacheFilePath}.tmp`;
    writeFileSync(tempPath, json, 'utf8');
    renameSync(tempPath, this.cacheFilePath);
  }
}

/** First 8 hex characters of SHA-256 over the full API key. */
export function computeCacheId(apiKey: string): string {
  return createHash('sha256').update(apiKey, 'utf8').digest('hex').slice(0, 8);
}

export function buildCacheFilePath(apiKey: string, cacheDirectory?: string): string {
  const hash = computeCacheId(apiKey);
  const directory = resolveCacheDirectory(cacheDirectory);
  return join(directory, `soasap_cache_${hash}.json`);
}

export function resolveCacheDirectory(configured?: string): string {
  if (configured?.trim()) {
    return configured.trim();
  }

  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    return join(localAppData, 'soasap', 'cache');
  }

  const home = homedir();
  if (home) {
    return join(home, '.local', 'share', 'soasap', 'cache');
  }

  return join(process.cwd(), 'soasap', 'cache');
}
