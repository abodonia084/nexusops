import { describe, expect, it } from 'vitest';
import { presetRange, toIsoFromLocalParts } from './dateTimeFilter';
import { parseDockerLogLine } from './logLineParser';

describe('dateTimeFilter', () => {
  it('converts local date/time parts to ISO', () => {
    const iso = toIsoFromLocalParts({ date: '2026-06-21', time: '14:30' });
    expect(iso).toBeTruthy();
    expect(new Date(iso!).getHours()).toBeTypeOf('number');
  });

  it('builds preset ranges', () => {
    const { from, to } = presetRange(24);
    expect(from.date).toBeTruthy();
    expect(to.date).toBeTruthy();
  });
});

describe('logLineParser', () => {
  it('parses docker timestamp prefix', () => {
    const parsed = parseDockerLogLine('2026-06-21T12:00:00.000000000Z Server started');
    expect(parsed.timestamp).toBeTruthy();
    expect(parsed.message).toBe('Server started');
  });

  it('infers log level from message text', () => {
    expect(parseDockerLogLine('fatal crash').level).toBe('ERROR');
    expect(parseDockerLogLine('warn: slow query').level).toBe('WARN');
  });
});
