/** Parse Docker --timestamps lines and infer log severity. */

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface ParsedLogLine {
  raw: string;
  message: string;
  timestamp: Date | null;
  level: LogLevel;
}

const DOCKER_TS_PREFIX =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)\s+(.*)$/;

export function inferLogLevel(line: string): LogLevel {
  const lower = line.toLowerCase();
  if (lower.includes('error') || lower.includes('fatal')) return 'ERROR';
  if (lower.includes('warn')) return 'WARN';
  if (lower.includes('debug')) return 'DEBUG';
  return 'INFO';
}

export function parseDockerLogLine(line: string): ParsedLogLine {
  const dockerMatch = line.match(DOCKER_TS_PREFIX);
  if (dockerMatch) {
    const ts = new Date(dockerMatch[1]);
    const message = dockerMatch[2];
    return {
      raw: line,
      message,
      timestamp: Number.isNaN(ts.getTime()) ? null : ts,
      level: inferLogLevel(message),
    };
  }

  return {
    raw: line,
    message: line,
    timestamp: null,
    level: inferLogLevel(line),
  };
}

export function parseDockerLogLines(lines: string[]): ParsedLogLine[] {
  return lines.map(parseDockerLogLine);
}
