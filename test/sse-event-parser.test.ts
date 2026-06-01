import { describe, expect, it } from 'vitest';
import { MAX_BUFFER_CHARS, SseEventParser } from '../src/internal/sse-event-parser.js';

describe('SseEventParser', () => {
  it('completes on empty line', () => {
    const parser = new SseEventParser();
    parser.appendLine('data:{"a":1}');
    const result = parser.appendLine('');
    expect(result.complete).toBe(true);
    expect(result.exceededMemoryCap).toBe(false);
    expect(parser.takePayload()).toBe('{"a":1}');
  });

  it('ignores comment lines', () => {
    const parser = new SseEventParser();
    const mid = parser.appendLine(': ping');
    expect(mid.complete).toBe(false);
    parser.appendLine('data:ok');
    parser.appendLine('');
    expect(parser.takePayload()).toBe('ok');
  });

  it('concatenates multiple data lines', () => {
    const parser = new SseEventParser();
    parser.appendLine('data:{"x":');
    parser.appendLine('data:1}');
    parser.appendLine('');
    expect(parser.takePayload()).toBe('{"x":1}');
  });

  it('strips optional space after data:', () => {
    const parser = new SseEventParser();
    parser.appendLine('data: hello');
    parser.appendLine('');
    expect(parser.takePayload()).toBe('hello');
  });

  it('detects memory cap exceeded', () => {
    const parser = new SseEventParser();
    const big = 'x'.repeat(MAX_BUFFER_CHARS);
    parser.appendLine(`data:${big}`);
    const result = parser.appendLine('data:x');
    expect(result.complete).toBe(true);
    expect(result.exceededMemoryCap).toBe(true);
  });

  it('reset clears buffer', () => {
    const parser = new SseEventParser();
    parser.appendLine('data:partial');
    parser.reset();
    expect(parser.bufferLength).toBe(0);
  });
});
