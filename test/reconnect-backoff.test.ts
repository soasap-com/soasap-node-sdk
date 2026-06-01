import { describe, expect, it } from 'vitest';
import { ReconnectBackoff } from '../src/internal/reconnect-backoff.js';

describe('ReconnectBackoff', () => {
  it('increases delay sequence up to 30s cap', () => {
    const backoff = new ReconnectBackoff();
    const delays = [
      backoff.nextDelayMs(),
      backoff.nextDelayMs(),
      backoff.nextDelayMs(),
      backoff.nextDelayMs(),
      backoff.nextDelayMs(),
      backoff.nextDelayMs(),
    ];

    expect(delays[0]).toBeGreaterThanOrEqual(800);
    expect(delays[0]).toBeLessThanOrEqual(1200);
    expect(delays[4]).toBeGreaterThanOrEqual(29800);
    expect(delays[4]).toBeLessThanOrEqual(30200);
    expect(delays[5]).toBeGreaterThanOrEqual(29800);
    expect(delays[5]).toBeLessThanOrEqual(30200);
  });

  it('reset restarts sequence', () => {
    const backoff = new ReconnectBackoff();
    backoff.nextDelayMs();
    backoff.nextDelayMs();
    backoff.reset();
    const delay = backoff.nextDelayMs();
    expect(delay).toBeGreaterThanOrEqual(800);
    expect(delay).toBeLessThanOrEqual(1200);
  });
});
