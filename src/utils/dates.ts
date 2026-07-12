import { AppError } from '../types/responses';

export function parseDateParam(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new AppError(`Invalid date format: ${dateStr}. Expected YYYY-MM-DD`, 400);
  }
  const [, year, month, day] = match;
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

export function formatDateUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function startOfDayUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function endOfDayUTC(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999),
  );
}

// Convert fill/funding timestamp to UTC date string for grouping
export function getDayKey(timestampMs: number): string {
  return formatDateUTC(new Date(timestampMs));
}

export function iterateDays(start: Date, end: Date): string[] {
  const days: string[] = [];
  const current = startOfDayUTC(start);
  const endDay = startOfDayUTC(end);

  while (current <= endDay) {
    days.push(formatDateUTC(current));
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return days;
}

export function daysBetween(start: Date, end: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((startOfDayUTC(end).getTime() - startOfDayUTC(start).getTime()) / msPerDay) + 1;
}

export function dateToMs(dateStr: string): number {
  return startOfDayUTC(parseDateParam(dateStr)).getTime();
}

export function dateEndToMs(dateStr: string): number {
  return endOfDayUTC(parseDateParam(dateStr)).getTime();
}
