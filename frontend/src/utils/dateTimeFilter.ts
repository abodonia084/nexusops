/** Local date/time filter helpers for audit and container log views. */

export interface DateTimeParts {
  date: string;
  time: string;
}

export const EMPTY_DATE_TIME: DateTimeParts = { date: '', time: '' };

export function combineLocalDateTime(
  parts: DateTimeParts,
  fallbackTime: string
): string {
  if (!parts.date) return '';
  return `${parts.date}T${parts.time || fallbackTime}`;
}

export function toIsoFromLocalParts(
  parts: DateTimeParts,
  options?: { endOfDay?: boolean }
): string | undefined {
  const fallback = options?.endOfDay ? '23:59' : '00:00';
  const combined = combineLocalDateTime(parts, fallback);
  if (!combined) return undefined;
  const parsed = new Date(combined);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function partsFromDate(date: Date): DateTimeParts {
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function presetRange(hours: number): { from: DateTimeParts; to: DateTimeParts } {
  const now = new Date();
  const from = new Date(now.getTime() - hours * 60 * 60 * 1000);
  return { from: partsFromDate(from), to: partsFromDate(now) };
}

export function formatPartsLabel(parts: DateTimeParts, placeholder = 'Any time'): string {
  if (!parts.date) return placeholder;
  const time = parts.time || '00:00';
  return `${parts.date} ${time}`;
}
