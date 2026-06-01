import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSoasapClient } from '../src/create-client.js';
import { SoasapErrorSource } from '../src/types.js';

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'soasap-client-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function sseResponse(payload: string): Response {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`data:${payload}\n\n`));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('SoasapClient', () => {
  it('returns defaults before any snapshot', () => {
    const client = createSoasapClient({
      apiKey: 'test-key',
      preload: false,
      fetch: vi.fn(),
    });

    expect(client.getBool('missing')).toBe(false);
    expect(client.getNumber('missing', 10)).toBe(10);
    expect(client.getString('missing', 'd')).toBe('d');
    expect(client.getJson('missing', { a: 1 })).toEqual({ a: 1 });
  });

  it('applies snapshot from mock SSE', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseResponse('{"new-checkout":true,"rate":42}'));

    const client = createSoasapClient({
      apiKey: 'test-key',
      preload: true,
      cacheDirectory: tempDir(),
      fetch: fetchMock,
    });

    await new Promise((r) => setTimeout(r, 150));

    expect(client.getBool('new-checkout')).toBe(true);
    expect(client.getNumber('rate')).toBe(42);
    expect(client.getFlag('new-checkout')).toBe(true);

    await client.close();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('loads disk cache on startup', async () => {
    const cacheDir = tempDir();
    const { FileCacheService } = await import('../src/internal/file-cache.js');
    const cache = new FileCacheService('disk-key', cacheDir);
    cache.save('{"cached":true}');

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          return;
        }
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
    });

    const client = createSoasapClient({
      apiKey: 'disk-key',
      preload: false,
      cacheDirectory: cacheDir,
      fetch: fetchMock,
    });

    expect(client.getBool('cached')).toBe(true);
    await client.close();
  });

  it('getJson returns object and array values', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(sseResponse('{"cfg":{"theme":"dark"},"ids":[1,2]}'));

    const client = createSoasapClient({
      apiKey: 'json-key',
      preload: true,
      cacheDirectory: tempDir(),
      fetch: fetchMock,
    });

    await new Promise((r) => setTimeout(r, 150));

    expect(client.getJson<{ theme: string }>('cfg')).toEqual({ theme: 'dark' });
    expect(client.getJson<number[]>('ids')).toEqual([1, 2]);
    expect(client.getJson('missing', 'fallback')).toBe('fallback');

    await client.close();
  });

  it('reports parser errors for invalid payload', async () => {
    const errors: SoasapErrorSource[] = [];
    const fetchMock = vi.fn().mockResolvedValue(sseResponse('[1,2,3]'));

    const client = createSoasapClient({
      apiKey: 'parser-key',
      preload: true,
      cacheDirectory: tempDir(),
      fetch: fetchMock,
      onError: (ctx) => errors.push(ctx.source),
    });

    await new Promise((r) => setTimeout(r, 150));
    expect(errors).toContain(SoasapErrorSource.Parser);
    await client.close();
  });

  it('requires api key', () => {
    expect(() => createSoasapClient({ apiKey: '  ' })).toThrow(/API key/i);
  });
});
