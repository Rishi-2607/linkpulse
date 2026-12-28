import { DateTime } from 'luxon';

export interface ScheduleRule {
  /** ISO weekdays: 1 = Monday ... 7 = Sunday */
  daysOfWeek: number[];
  /** Local wall-clock time in HH:mm 24-hour format */
  localTime: string;
  /** IANA timezone name, e.g. "Asia/Kolkata" or "America/New_York" */
  timezone: string;
  /** Deterministic jitter added to spread load across the minute */
  jitterSeconds?: number;
}

/**
 * Computes the next UTC execution timestamp for a recurring IANA timezone schedule.
 * Properly handles Daylight Saving Time transitions.
 */
export function computeNextRunAtUtc(rule: ScheduleRule, afterUtc: Date = new Date()): Date {
  if (!rule.daysOfWeek.length) {
    throw new Error('Schedule must include at least one dayOfWeek (1-7).');
  }

  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(rule.localTime);
  if (!timeMatch) {
    throw new Error(`Invalid localTime format "${rule.localTime}". Expected HH:mm.`);
  }

  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const allowedDays = new Set(rule.daysOfWeek.filter((d) => d >= 1 && d <= 7));
  if (allowedDays.size === 0) {
    throw new Error('Schedule daysOfWeek must contain integers between 1 and 7.');
  }

  const baseLocal = DateTime.fromJSDate(afterUtc, { zone: rule.timezone });
  if (!baseLocal.isValid) {
    throw new Error(`Invalid IANA timezone "${rule.timezone}".`);
  }

  const jitter = Math.max(0, rule.jitterSeconds ?? 0);

  for (let offset = 0; offset <= 14; offset += 1) {
    const candidateDay = baseLocal.plus({ days: offset });
    if (!allowedDays.has(candidateDay.weekday)) continue;

    const candidate = candidateDay
      .set({ hour, minute, second: 0, millisecond: 0 })
      .plus({ seconds: jitter });

    if (candidate.toMillis() > afterUtc.getTime()) {
      return candidate.toUTC().toJSDate();
    }
  }

  throw new Error('Could not compute next run timestamp within 14 days.');
}

export function buildJobIdempotencyKey(scheduleId: string, scheduledForUtc: Date): string {
  return `${scheduleId}:${scheduledForUtc.toISOString()}`;
}

export function shouldSendTokenWarning(expiresAt: Date, lastWarnedStage: number | null): number | null {
  const daysLeft = (expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  if (daysLeft <= 0) return 0;

  const stages = [1, 3, 7];
  for (const stage of stages) {
    if (daysLeft <= stage && (lastWarnedStage === null || lastWarnedStage > stage)) {
      return stage;
    }
  }
  return null;
}
