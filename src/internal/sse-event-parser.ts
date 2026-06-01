/** Maximum accumulated payload size (5 MB) before the connection is aborted. */
export const MAX_BUFFER_CHARS = 5 * 1024 * 1024;

/**
 * Accumulates SSE `data:` lines until an empty line marks the end of an event.
 */
export class SseEventParser {
  private buffer = '';

  reset(): void {
    this.buffer = '';
  }

  get bufferLength(): number {
    return this.buffer.length;
  }

  /**
   * Appends one line from the SSE stream (without line terminator).
   * @returns `complete` when the event is done; `exceededMemoryCap` when cap was exceeded.
   */
  appendLine(line: string): { complete: boolean; exceededMemoryCap: boolean } {
    if (line.length === 0) {
      return { complete: true, exceededMemoryCap: false };
    }

    if (line.startsWith(':')) {
      return { complete: false, exceededMemoryCap: false };
    }

    if (line.startsWith('data:')) {
      const payload = line.length > 5 && line[5] === ' ' ? line.slice(6) : line.slice(5);
      this.buffer += payload;

      if (this.buffer.length > MAX_BUFFER_CHARS) {
        return { complete: true, exceededMemoryCap: true };
      }
    }

    return { complete: false, exceededMemoryCap: false };
  }

  /** Returns the concatenated `data` payload and clears the buffer. */
  takePayload(): string {
    const result = this.buffer;
    this.buffer = '';
    return result;
  }
}
