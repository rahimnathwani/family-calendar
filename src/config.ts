import { HOME_TIMEZONE, SUPPORTED_TIMEZONES, type TimezoneOption } from "./dates";
import type { Env } from "./types";

export interface FamilyConfig {
  calendarTitle: string;
  childName: string;
  childInitial: string;
  parent1Name: string;
  parent1Initial: string;
  parent2Name: string;
  parent2Initial: string;
  lunchProgramName: string;
  homeTimezone: string;
  homeCityName: string;
  homeLabel: string;
  homeShortName: string;
  timezones: TimezoneOption[];
}

function initialOf(name: string, fallback: string): string {
  const ch = name.trim().charAt(0).toUpperCase();
  return ch || fallback;
}

function isValidIanaTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function deriveTimezoneOption(tzId: string): TimezoneOption {
  const existing = SUPPORTED_TIMEZONES.find((t) => t.id === tzId);
  if (existing) return existing;
  const city = tzId.split("/").pop()?.replace(/_/g, " ") || tzId;
  let abbrev = "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tzId,
      timeZoneName: "short",
    }).formatToParts(new Date());
    abbrev = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    abbrev = "";
  }
  return {
    id: tzId,
    label: abbrev ? `${city} (${abbrev})` : city,
    shortLabel: abbrev ? `${city} / ${abbrev}` : city,
    cityName: city,
  };
}

function parseTimezoneOptions(
  raw: string | undefined,
  homeTimezone: string,
): TimezoneOption[] {
  let list: TimezoneOption[] = [];

  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && isValidIanaTimezone(item)) {
            list.push(deriveTimezoneOption(item));
          } else if (
            item &&
            typeof item === "object" &&
            typeof (item as { id?: unknown }).id === "string" &&
            isValidIanaTimezone((item as { id: string }).id)
          ) {
            const obj = item as Partial<TimezoneOption> & { id: string };
            const base = deriveTimezoneOption(obj.id);
            list.push({
              id: obj.id,
              label: obj.label?.trim() || base.label,
              shortLabel: obj.shortLabel?.trim() || base.shortLabel,
              cityName: obj.cityName?.trim() || base.cityName,
            });
          }
        }
      }
    } catch {
      list = [];
    }
  }

  if (list.length === 0) {
    if (homeTimezone === HOME_TIMEZONE) {
      return [...SUPPORTED_TIMEZONES];
    }
    const homeOpt = deriveTimezoneOption(homeTimezone);
    const extras = SUPPORTED_TIMEZONES.filter((t) => t.id !== homeTimezone);
    return [homeOpt, ...extras];
  }

  if (!list.some((t) => t.id === homeTimezone)) {
    return [deriveTimezoneOption(homeTimezone), ...list];
  }

  // Ensure homeTimezone appears first
  const homeItem = list.find((t) => t.id === homeTimezone)!;
  return [homeItem, ...list.filter((t) => t.id !== homeTimezone)];
}

export function resolveFamilyConfig(env: Partial<Env> = {}): FamilyConfig {
  const calendarTitle = env.CALENDAR_TITLE?.trim() || "Family Calendar";
  const childName = env.CHILD_NAME?.trim() || "Rami";
  const parent1Name = env.PARENT1_NAME?.trim() || "Daddy";
  const parent2Name = env.PARENT2_NAME?.trim() || "Mommy";
  const lunchProgramName = env.LUNCH_PROGRAM_NAME?.trim() || "School Foodies";

  const candidateTz = env.DEFAULT_TIMEZONE?.trim() || HOME_TIMEZONE;
  const homeTimezone = isValidIanaTimezone(candidateTz)
    ? candidateTz
    : HOME_TIMEZONE;

  const timezones = parseTimezoneOptions(env.TIMEZONE_OPTIONS, homeTimezone);
  const homeOpt = timezones[0] ?? deriveTimezoneOption(homeTimezone);
  const homeShortName = homeOpt.shortLabel.split(" / ")[0] || homeOpt.cityName;

  return {
    calendarTitle,
    childName,
    childInitial: initialOf(childName, "R"),
    parent1Name,
    parent1Initial: initialOf(parent1Name, "D"),
    parent2Name,
    parent2Initial: initialOf(parent2Name, "M"),
    lunchProgramName,
    homeTimezone,
    homeCityName: homeOpt.cityName,
    homeLabel: homeOpt.label,
    homeShortName,
    timezones,
  };
}
