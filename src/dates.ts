export const HOME_TIMEZONE = "America/Los_Angeles";

export interface TimezoneOption {
  id: string;
  label: string;
  shortLabel: string;
  cityName: string;
}

export const SUPPORTED_TIMEZONES: readonly TimezoneOption[] = [
  {
    id: "America/Los_Angeles",
    label: "San Francisco (PT)",
    shortLabel: "SF / PT",
    cityName: "San Francisco",
  },
  {
    id: "America/Detroit",
    label: "Detroit (ET)",
    shortLabel: "Detroit / ET",
    cityName: "Detroit",
  },
  {
    id: "Europe/London",
    label: "London (UK)",
    shortLabel: "London / UK",
    cityName: "London",
  },
] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTime(value: string): boolean {
  return TIME_RE.test(value);
}

/** Add n days to a YYYY-MM-DD calendar date. */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** ISO weekday for a YYYY-MM-DD date: 1 = Monday .. 7 = Sunday. */
export function getDayOfWeekIso(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  return dow === 0 ? 7 : dow;
}

/** Monday YYYY-MM-DD of the Mon-Sun week containing dateStr. */
export function getMondayOfWeek(dateStr: string): string {
  const iso = getDayOfWeekIso(dateStr);
  return addDays(dateStr, -(iso - 1));
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  let cur = startDate;
  while (cur <= endDate) {
    result.push(cur);
    cur = addDays(cur, 1);
  }
  return result;
}

function getDatePartsInTz(
  utcMs: number,
  tz: string,
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

export function getTodayInTz(tz: string, now: Date = new Date()): string {
  const p = getDatePartsInTz(now.getTime(), tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function getNowSummaryInTz(
  tz: string,
  now: Date = new Date(),
): { date: string; formatted: string; tzAbbrev: string } {
  const date = getTodayInTz(tz, now);
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);
  const abbrevParts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    timeZoneName: "short",
  }).formatToParts(now);
  const tzAbbrev =
    abbrevParts.find((p) => p.type === "timeZoneName")?.value ?? tz;
  return { date, formatted, tzAbbrev };
}

/**
 * Convert a San Francisco (America/Los_Angeles) wall-clock date + HH:MM time
 * to exact UTC epoch milliseconds using iterative Intl offset resolution.
 */
export function sfLocalToUtcMs(
  dateStr: string,
  timeStr: string,
  sourceTz: string = HOME_TIMEZONE,
): number {
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = timeStr.split(":").map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);

  let guess = targetAsUtc;
  for (let i = 0; i < 3; i++) {
    const p = getDatePartsInTz(guess, sourceTz);
    const renderedAsUtc = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    const diff = targetAsUtc - renderedAsUtc;
    guess += diff;
    if (diff === 0) break;
  }
  return guess;
}

export function formatClockTime(hour: number, minute: number): string {
  const period = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const mm = String(minute).padStart(2, "0");
  return `${h12}:${mm} ${period}`;
}

export interface ConvertedTimeResult {
  displayTime: string;
  targetDate: string;
  dayOffset: number;
  targetDateLabel: string;
  sfTime: string;
}

/**
 * Convert a San Francisco wall-clock date + HH:MM time into targetTz.
 * Computes dayOffset relative to the SF calendar date (e.g. +1 when 6pm SF -> 2am London).
 */
export function formatTimeInTz(
  dateStr: string,
  timeStr: string,
  targetTz: string,
): ConvertedTimeResult {
  const [sfH, sfM] = timeStr.split(":").map(Number);
  const sfTime = formatClockTime(sfH, sfM);

  if (targetTz === HOME_TIMEZONE) {
    return {
      displayTime: sfTime,
      targetDate: dateStr,
      dayOffset: 0,
      targetDateLabel: "",
      sfTime,
    };
  }

  const utcMs = sfLocalToUtcMs(dateStr, timeStr, HOME_TIMEZONE);
  const p = getDatePartsInTz(utcMs, targetTz);
  const targetDate = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;

  const [sy, sm, sd] = dateStr.split("-").map(Number);
  const sfMidnight = Date.UTC(sy, sm - 1, sd);
  const targetMidnight = Date.UTC(p.year, p.month - 1, p.day);
  const dayOffset = Math.round((targetMidnight - sfMidnight) / 86_400_000);

  const targetDateLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(targetMidnight));

  return {
    displayTime: formatClockTime(p.hour, p.minute),
    targetDate,
    dayOffset,
    targetDateLabel,
    sfTime,
  };
}

const WEEKDAY_NAME_MAP: Record<string, number> = {
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
  sun: 7,
  sunday: 7,
};

export function normalizeDaysOfWeek(input: Array<number | string>): number[] {
  const out = new Set<number>();
  for (const raw of input) {
    if (typeof raw === "number") {
      if (Number.isInteger(raw) && raw >= 1 && raw <= 7) {
        out.add(raw);
        continue;
      }
      throw new Error(`Invalid weekday number: ${raw}. Must be 1 (Mon) .. 7 (Sun).`);
    }
    const trimmed = String(raw).trim().toLowerCase();
    const num = Number(trimmed);
    if (Number.isInteger(num) && num >= 1 && num <= 7) {
      out.add(num);
      continue;
    }
    const mapped = WEEKDAY_NAME_MAP[trimmed];
    if (mapped) {
      out.add(mapped);
      continue;
    }
    throw new Error(`Invalid weekday value: "${raw}". Use 1..7 or mon..sun.`);
  }
  if (out.size === 0) {
    throw new Error("days_of_week must contain at least one weekday.");
  }
  return Array.from(out).sort((a, b) => a - b);
}
