import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FileCacheService,
  buildCacheFilePath,
  computeCacheId,
} from '../src/internal/file-cache.js';

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'soasap-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('FileCacheService', () => {
  it('computeCacheId returns first 8 hex chars', () => {
    const id = computeCacheId('test-api-key');
    expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(computeCacheId('test-api-key')).toBe(id);
  });

  it('buildCacheFilePath uses hash in filename', () => {
    const dir = tempDir();
    const path = buildCacheFilePath('my-key', dir);
    expect(path).toBe(join(dir, `soasap_cache_${computeCacheId('my-key')}.json`));
  });

  it('tryLoad returns null when missing', () => {
    const cache = new FileCacheService('key', tempDir());
    expect(cache.tryLoad()).toBeNull();
  });

  it('save and tryLoad round-trip', () => {
    const cache = new FileCacheService('key', tempDir());
    const json = '{"feature":true}';
    cache.save(json);
    expect(cache.tryLoad()).toBe(json);
    expect(readFileSync(cache.cacheFilePath, 'utf8')).toBe(json);
  });
});
