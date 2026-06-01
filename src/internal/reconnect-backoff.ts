const DELAYS_SECONDS = [1, 2, 5, 10, 30];

/**
 * Exponential reconnect delays with jitter to avoid thundering herd on server recovery.
 */
export class ReconnectBackoff {
  private attempt = 0;

  reset(): void {
    this.attempt = 0;
  }

  /** Returns delay before the next reconnect (1s → 2s → 5s → 10s → 30s cap, ±200ms jitter). */
  nextDelayMs(): number {
    const index = Math.min(this.attempt, DELAYS_SECONDS.length - 1);
    this.attempt++;

    const baseMs = DELAYS_SECONDS[index]! * 1000;
    const jitter = Math.floor(Math.random() * 401) - 200;
    return Math.max(0, baseMs + jitter);
  }
}
