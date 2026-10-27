/**
 * An idle-timeout watchdog combined with the caller's abort signal. `touch()`
 * resets the timer whenever bytes arrive.
 */
export class RequestSignal {
  readonly signal: AbortSignal;
  timedOut = false;
  private readonly controller = new AbortController();
  private readonly idleMs: number;
  private timer: NodeJS.Timeout | undefined;

  constructor(external: AbortSignal | undefined, idleMs: number) {
    this.idleMs = idleMs;
    this.signal = external
      ? AbortSignal.any([external, this.controller.signal])
      : this.controller.signal;
    this.touch();
  }

  touch(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timedOut = true;
      this.controller.abort(new Error('idle timeout'));
    }, this.idleMs);
  }

  dispose(): void {
    clearTimeout(this.timer);
  }
}
