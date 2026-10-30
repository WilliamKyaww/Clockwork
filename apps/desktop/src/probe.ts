/**
 * Looks at the port before starting a server. A running Clockwork is reused,
 * because the port is what keeps a second server off the same data folder: a
 * second one would treat the first one's running tasks as interrupted.
 */

export type PortState = 'free' | 'clockwork' | 'other';

const PROBE_TIMEOUT_MS = 1_500;

export async function probePort(origin: string, fetcher: typeof fetch = fetch): Promise<PortState> {
  let response: Response;
  try {
    response = await fetcher(`${origin}/api/system/status`, {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
  } catch (error) {
    // Refused means free. A listener that never answers still holds the port.
    return (error as Error).name === 'TimeoutError' ? 'other' : 'free';
  }
  if (!response.ok) {
    return 'other';
  }
  try {
    const status = (await response.json()) as Record<string, unknown>;
    return typeof status.dataDir === 'string' && typeof status.executionLocation === 'string'
      ? 'clockwork'
      : 'other';
  } catch {
    return 'other';
  }
}

export interface WaitOptions {
  timeoutMs: number;
  intervalMs: number;
  /** Stops waiting early, for example when the server has already exited. */
  isAbandoned: () => boolean;
  fetcher?: typeof fetch;
}

/** Waits for Clockwork to answer on the port; false if it never does. */
export async function waitForClockwork(origin: string, options: WaitOptions): Promise<boolean> {
  const deadline = Date.now() + options.timeoutMs;
  while (Date.now() < deadline && !options.isAbandoned()) {
    if ((await probePort(origin, options.fetcher)) === 'clockwork') {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, options.intervalMs));
  }
  return false;
}
