import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatGenerationTime, measureAsync } from '../timing';

describe('formatGenerationTime', () => {
  it('formats durations below 1000 ms as rounded milliseconds', () => {
    expect(formatGenerationTime(0)).toBe('0 ms');
    expect(formatGenerationTime(840)).toBe('840 ms');
    expect(formatGenerationTime(840.4)).toBe('840 ms');
    expect(formatGenerationTime(999.4)).toBe('999 ms');
  });

  it('rounds values near 1000 ms cleanly into seconds without displaying 1000 ms', () => {
    expect(formatGenerationTime(999.5)).toBe('1.00 sec');
    expect(formatGenerationTime(999.9)).toBe('1.00 sec');
    expect(formatGenerationTime(1000)).toBe('1.00 sec');
  });

  it('formats durations at or above 1000 ms in seconds with two decimal places', () => {
    expect(formatGenerationTime(1420)).toBe('1.42 sec');
    expect(formatGenerationTime(2354)).toBe('2.35 sec');
    expect(formatGenerationTime(12345)).toBe('12.35 sec');
  });

  it('handles negative or non-finite values safely', () => {
    expect(formatGenerationTime(-10)).toBe('0 ms');
    expect(formatGenerationTime(Number.NaN)).toBe('0 ms');
    expect(formatGenerationTime(Number.POSITIVE_INFINITY)).toBe('0 ms');
  });
});

describe('measureAsync', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns resolved data and elapsed duration using performance.now', async () => {
    const nowSpy = vi
      .spyOn(performance, 'now')
      .mockReturnValueOnce(1000)
      .mockReturnValueOnce(1840);

    const result = await measureAsync(async () => ({ ok: true }));

    expect(nowSpy).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ data: { ok: true }, durationMs: 840 });
  });

  it('propagates errors without returning a duration', async () => {
    vi.spyOn(performance, 'now').mockReturnValueOnce(500);

    await expect(
      measureAsync(async () => {
        throw new Error('Network failure');
      }),
    ).rejects.toThrow('Network failure');
  });
});
