export interface TimedResult<T> {
  data: T;
  durationMs: number;
}

/**
 * Measure frontend-observed elapsed time (network + backend processing)
 * for an asynchronous request using a monotonic timer.
 */
export async function measureAsync<T>(task: () => Promise<T>): Promise<TimedResult<T>> {
  const startedAt = performance.now();
  const data = await task();
  const durationMs = Math.max(0, performance.now() - startedAt);
  return { data, durationMs };
}

/**
 * Format an elapsed duration in milliseconds for display.
 * - Below 1000 ms (after rounding): "<n> ms"
 * - At or above 1000 ms: "<s.ss> sec"
 */
export function formatGenerationTime(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '0 ms';
  }

  const roundedMs = Math.round(durationMs);
  if (roundedMs < 1000) {
    return `${roundedMs} ms`;
  }

  return `${(roundedMs / 1000).toFixed(2)} sec`;
}
